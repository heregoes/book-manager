/* Turns whatever a person has (a Goodreads export, a spreadsheet saved as CSV,
   a books.json from an earlier site, or a pasted list) into library books. */

import { STORES, titleCaseWords } from '../config.js';

export const MAX_BOOKS = 5000;

/* ---------- CSV ---------- */
export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

const COLS = {
  title: ['title', 'book title', 'book', 'name', 'book name'],
  author: ['author', 'authors', 'author(s)', 'writer', 'by'],
  category: ['category', 'genre', 'room', 'section', 'subject', 'bookshelves', 'collection', 'type'],
  sub: ['subcategory', 'sub category', 'sub-category', 'shelf', 'topic', 'sub'],
  price: ['price', 'list price', 'cost'],
  link: ['link', 'url', 'amazonurl', 'amazon url', 'amazon link', 'buy link'],
  rel: ['relevance', 'priority', 'rating', 'my rating', 'stars', 'importance'],
  exclusive: ['exclusive shelf'],
  isbn: ['isbn13', 'isbn'],
};

function findColumns(header) {
  const h = header.map(c => c.trim().toLowerCase());
  const out = {};
  for (const [key, names] of Object.entries(COLS)) {
    const i = h.findIndex(c => names.includes(c));
    if (i !== -1) out[key] = i;
  }
  return out;
}

const GOODREADS_DEFAULT = new Set(['to-read', 'read', 'currently-reading', 'favorites', 'favourites', 'owned', 'wishlist', 'did-not-finish']);
const EXCLUSIVE_NAMES = { 'read': 'Read', 'to-read': 'To Read', 'currently-reading': 'Reading Now' };

function relFrom(value) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return 'med';
  if (['high', 'essential', 'must read', 'must-read', 'top'].includes(v)) return 'high';
  if (['low', 'further', 'further reading', 'maybe'].includes(v)) return 'low';
  if (['med', 'medium', 'recommended'].includes(v)) return 'med';
  const n = parseFloat(v);
  if (Number.isFinite(n)) return n >= 5 ? 'high' : n >= 4 ? 'med' : n > 0 ? 'low' : 'med';
  return 'med';
}

function cleanTitle(t) {
  return String(t ?? '').replace(/\s+/g, ' ').trim();
}

function cleanAuthor(a) {
  return String(a ?? '').replace(/\s+/g, ' ').replace(/^by\s+/i, '').trim();
}

function rowsToBooks(rows) {
  const cols = findColumns(rows[0]);
  const hasHeader = cols.title !== undefined;
  const body = hasHeader ? rows.slice(1) : rows;
  if (!hasHeader) { cols.title = 0; cols.author = 1; cols.category = rows[0].length > 2 ? 2 : undefined; }
  const isGoodreads = rows[0].some(c => /^(exclusive shelf|bookshelves|my rating)$/i.test(c.trim()));
  const books = [];
  let skipped = 0;
  for (const r of body) {
    const get = k => (cols[k] === undefined ? '' : (r[cols[k]] ?? '').trim());
    const title = cleanTitle(get('title'));
    if (!title) { skipped++; continue; }
    let category = get('category');
    if (isGoodreads) {
      const shelves = category.split(',').map(s => s.trim()).filter(s => s && !GOODREADS_DEFAULT.has(s.toLowerCase()));
      category = shelves[0] || EXCLUSIVE_NAMES[get('exclusive').toLowerCase()] || '';
    } else if (category.includes(',')) {
      category = category.split(',')[0].trim();
    }
    books.push({
      title,
      author: cleanAuthor(get('author')),
      category: category ? titleCaseWords(category) : '',
      sub: get('sub') ? titleCaseWords(get('sub')) : '',
      price: get('price'),
      link: get('link'),
      rel: relFrom(get('rel')),
    });
  }
  return { books, skipped };
}

/* ---------- pasted text ---------- */
export function parseText(text) {
  if (/^\s*(title|book)\s*[,;\t]/i.test(text)) return rowsToBooks(parseCSV(text));
  const books = [];
  let skipped = 0;
  let category = '';
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line) continue;
    // "# Fiction" or "Fiction:" on its own line starts a category
    const heading = line.match(/^#+\s*(.+)$/) || line.match(/^([^:]{2,40}):$/);
    if (heading) { category = titleCaseWords(heading[1].trim()); continue; }
    line = line.replace(/^(\d+[.)]|[-*•–])\s+/, '');
    let title = line, author = '';
    for (const sep of ['\t', ' — ', ' – ', ' by ', ' - ', ' / ']) {
      const at = sep === ' by ' ? line.toLowerCase().lastIndexOf(sep) : line.indexOf(sep);
      if (at > 0) { title = line.slice(0, at); author = line.slice(at + sep.length); break; }
    }
    title = cleanTitle(title.replace(/^["“]|["”]$/g, ''));
    if (!title) { skipped++; continue; }
    books.push({ title, author: cleanAuthor(author), category, sub: '', price: '', link: '', rel: 'med' });
  }
  return { books, skipped };
}

/* ---------- a books.json from an earlier site ---------- */
function fromLibraryJSON(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.books) ? data.books : null;
  if (!list) throw new Error('This JSON file doesn’t look like a list of books.');
  const books = [];
  let skipped = 0;
  for (const b of list) {
    const title = cleanTitle(b?.title);
    if (!title) { skipped++; continue; }
    books.push({
      title,
      author: cleanAuthor(b.author),
      category: b.cat ? titleCaseWords(String(b.cat)) : (b.category ? titleCaseWords(String(b.category)) : ''),
      categoryKey: b.cat ? String(b.cat) : '',
      sub: String(b.sub || ''),
      price: String(b.price || ''),
      link: String(b.link || b.amazonUrl || ''),
      rel: ['high', 'med', 'low'].includes(b.rel) ? b.rel : relFrom(b.rel),
      id: Number.isFinite(b.id) ? b.id : undefined,
    });
  }
  return { books, skipped, config: Array.isArray(data) ? null : data.config ?? null };
}

/* ---------- entry point ---------- */
export async function readFile(file) {
  const name = file.name.toLowerCase();
  if (/\.(xlsx|xls|numbers|ods)$/.test(name)) {
    throw new Error('Spreadsheet files need to be saved as CSV first. In Excel or Google Sheets, choose File, then Download or Save As, then CSV.');
  }
  const text = await file.text();
  if (name.endsWith('.json')) {
    const data = JSON.parse(text);
    if (!Array.isArray(data) && !data.books && (data.name || data.headline)) return { kind: 'config', config: data };
    return { kind: 'books', ...fromLibraryJSON(data) };
  }
  if (name.endsWith('.csv') || name.endsWith('.tsv')) return { kind: 'books', ...rowsToBooks(parseCSV(text)) };
  return { kind: 'books', ...parseText(text) };
}

export const slug = s => s.replace(/['’]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';

/* Final shape written to books.json, plus the rooms that go in site.json. */
export function toLibrary(items, store) {
  const seen = new Set();
  const rooms = new Map();
  const books = [];
  let id = 0;
  for (const it of items.slice(0, MAX_BOOKS)) {
    const key = `${it.title.toLowerCase()}|${it.author.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const roomName = it.category || 'Library';
    const cat = it.categoryKey || slug(roomName);
    if (!rooms.has(cat)) rooms.set(cat, roomName);
    const price = /\d/.test(it.price) ? (/^[$£€]/.test(it.price.trim()) ? it.price.trim() : `$${parseFloat(it.price.replace(/[^0-9.]/g, '')).toFixed(2)}`) : '';
    let link = '';
    try { if (/^https:\/\//.test(it.link)) link = new URL(it.link).href; } catch { /* ignore */ }
    books.push({
      id: ++id,
      title: it.title,
      author: it.author,
      cat,
      sub: it.sub || '',
      rel: it.rel,
      price: price || '–',
      link: link || STORES[store].search(`${it.title} ${it.author}`.trim()),
    });
  }
  return { books, rooms: [...rooms].map(([key, name]) => ({ key, name })) };
}
