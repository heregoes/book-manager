/* Library builder: list in, website out. Runs entirely in the browser. */

import { DEFAULT_CONFIG, ACCENTS, normalizeConfig, applyConfig, buildRooms } from '../config.js';
import { readFile, parseText, toLibrary, slug, MAX_BOOKS } from './import.js';
import { makeZip } from './zip.js';

const STATE_KEY = 'library-builder:state';
const PREVIEW_KEY = 'library-builder:preview';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const form = $('[data-form]');

let state = loadState() ?? {
  items: [],
  source: '',
  skipped: 0,
  config: { ...DEFAULT_CONFIG, headline: DEFAULT_CONFIG.headline.join('\n') },
  roomInfo: [],
};

/* ---------- persistence ---------- */
function loadState() {
  try { return JSON.parse(localStorage.getItem(STATE_KEY) || 'null'); } catch { return null; }
}
function saveState() {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* storage full: keep working in memory */ }
}

/* ---------- derived site ---------- */
function currentConfig() {
  const c = state.config;
  return normalizeConfig({
    name: c.name || 'My Library',
    tagline: c.tagline,
    headline: String(c.headline || '').split('\n'),
    intro: c.intro,
    accent: Number(c.accent),
    store: c.store,
  });
}

function buildSite() {
  const config = currentConfig();
  const { books, rooms } = toLibrary(state.items, config.store);
  const known = new Map((state.roomInfo || []).map(r => [r.key, r]));
  config.rooms = rooms.map(r => ({ ...r, ...(known.get(r.key) || {}), key: r.key }));
  return { config, books };
}

/* ---------- step 1: books ---------- */
const ui = {
  drop: $('[data-drop]'),
  file: $('[data-file]'),
  paste: $('[data-paste]'),
  summary: $('[data-summary]'),
  error: $('[data-error]'),
};

function showError(msg) {
  ui.error.textContent = msg;
  ui.error.hidden = !msg;
}

async function takeFiles(files) {
  showError('');
  let items = null, skipped = 0, source = [];
  for (const file of files) {
    try {
      const res = await readFile(file);
      if (res.kind === 'config') {
        const c = normalizeConfig(res.config);
        state.config = { name: c.name, tagline: c.tagline, headline: c.headline.join('\n'), intro: c.intro, accent: c.accent, store: c.store };
        state.roomInfo = c.rooms;
        source.push(file.name);
        continue;
      }
      items = [...(items || []), ...res.books];
      skipped += res.skipped;
      source.push(file.name);
    } catch (err) {
      showError(err instanceof SyntaxError ? `${file.name} couldn’t be read. Is it the right file?` : err.message);
      return;
    }
  }
  fillForm();
  if (items) setItems(items, source.join(' + '), skipped);
  else { saveState(); refresh(); }
}

function setItems(items, source, skipped = 0) {
  if (!items.length) {
    showError('No books were found. Make sure the file has a column called Title, or one book per line.');
    return;
  }
  state.items = items.slice(0, MAX_BOOKS);
  state.source = source;
  state.skipped = skipped + Math.max(0, items.length - MAX_BOOKS);
  saveState();
  refresh();
}

ui.file.addEventListener('change', () => { if (ui.file.files.length) takeFiles([...ui.file.files]); ui.file.value = ''; });
['dragenter', 'dragover'].forEach(t => ui.drop.addEventListener(t, e => { e.preventDefault(); ui.drop.classList.add('is-over'); }));
['dragleave', 'drop'].forEach(t => ui.drop.addEventListener(t, () => ui.drop.classList.remove('is-over')));
ui.drop.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) takeFiles([...e.dataTransfer.files]); });
// Dropping anywhere else on the page shouldn't navigate away from it.
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => e.preventDefault());

$('[data-paste-go]').addEventListener('click', () => {
  showError('');
  const { books, skipped } = parseText(ui.paste.value);
  setItems(books, 'your typed list', skipped);
});

$$('[data-sample]').forEach(b => b.addEventListener('click', async () => {
  const [books, site] = await Promise.all([fetch('../books.json').then(r => r.json()), fetch('../site.json').then(r => r.json()).catch(() => ({}))]);
  const names = new Map((site.rooms || []).map(r => [r.key, r.label || r.name]));
  const sample = books.filter((_, i) => i % 9 === 0).slice(0, 40).map(x => ({
    title: x.title, author: x.author, category: names.get(x.cat) || x.cat, sub: x.sub, price: x.price, link: '', rel: x.rel,
  }));
  if (!state.config.name || state.config.name === DEFAULT_CONFIG.name) state.config.name = 'The Reading Room';
  fillForm();
  setItems(sample, 'a sample list');
}));

$('[data-reset]').addEventListener('click', () => {
  state.items = []; state.source = ''; state.skipped = 0; state.roomInfo = [];
  saveState(); refresh();
  ui.drop.focus?.();
});

function renderSummary(site) {
  const has = site.books.length > 0;
  ui.summary.hidden = !has;
  if (!has) return;
  $('[data-count]').textContent = site.books.length.toLocaleString();
  $('[data-count-label]').textContent = site.books.length === 1 ? 'book' : 'books';
  const dupes = state.items.length - site.books.length;
  const bits = [`from ${state.source}`];
  if (state.skipped) bits.push(`${state.skipped} row${state.skipped === 1 ? '' : 's'} without a title skipped`);
  if (dupes > 0) bits.push(`${dupes} duplicate${dupes === 1 ? '' : 's'} removed`);
  $('[data-summary-meta]').textContent = bits.join(' · ');
  const rooms = buildRooms(site.config, site.books);
  const counts = new Map();
  site.books.forEach(b => counts.set(b.cat, (counts.get(b.cat) || 0) + 1));
  $('[data-summary-rooms]').replaceChildren(...[...counts].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => {
    const li = document.createElement('li');
    li.append(rooms[k]?.label || k, Object.assign(document.createElement('small'), { textContent: n }));
    return li;
  }));
}

/* ---------- steps 2 and 3: name and look ---------- */
const swatches = $('[data-swatches]');
ACCENTS.forEach(a => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-label', a.name);
  b.dataset.h = a.h;
  b.style.setProperty('--h', String(a.h));
  b.addEventListener('click', () => { state.config.accent = a.h; saveState(); refresh(); });
  swatches.append(b);
});
swatches.addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const all = $$('.swatch', swatches);
  const i = all.indexOf(document.activeElement);
  const n = all[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length];
  n.focus(); n.click();
});

function fillForm() {
  const c = state.config;
  form.elements.name.value = c.name === DEFAULT_CONFIG.name ? '' : c.name || '';
  form.elements.tagline.value = c.tagline ?? '';
  form.elements.headline.value = c.headline ?? '';
  form.elements.intro.value = c.intro ?? '';
  const store = form.querySelector(`input[name="store"][value="${c.store || 'amazon'}"]`);
  if (store) store.checked = true;
}

form.addEventListener('input', e => {
  const t = e.target;
  if (!t.name || t.type === 'file' || t.hasAttribute('data-paste')) return;
  state.config[t.name] = t.type === 'radio' ? form.elements[t.name].value : t.value;
  if (t.name === 'name' && !t.value.trim()) state.config.name = DEFAULT_CONFIG.name;
  saveState();
  refresh({ debounce: true });
});
form.addEventListener('submit', e => e.preventDefault());

/* ---------- preview ---------- */
const frame = $('[data-frame]');
const stage = $('[data-stage]');
let mode = 'desktop';
let timer = 0;

function layoutFrame() {
  const W = stage.clientWidth, H = stage.clientHeight;
  if (mode === 'mobile') {
    const w = 390, h = 844, s = Math.min(1, (H - 32) / h, (W - 48) / w);
    Object.assign(frame.style, { width: `${w}px`, height: `${h}px`, transform: `translateX(-50%) scale(${s})` });
  } else {
    const w = 1280, s = W / w;
    Object.assign(frame.style, { width: `${w}px`, height: `${H / s}px`, transform: `translateX(-50%) scale(${s})` });
  }
  stage.classList.toggle('is-mobile', mode === 'mobile');
}

$$('[data-mode]').forEach(b => b.addEventListener('click', () => {
  mode = b.dataset.mode;
  $$('[data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  layoutFrame();
}));
addEventListener('resize', layoutFrame);

function updatePreview(site) {
  const has = site.books.length > 0;
  $('[data-preview-empty]').hidden = has;
  frame.hidden = !has;
  if (!has) return;
  try { localStorage.setItem(PREVIEW_KEY, JSON.stringify(site)); } catch { /* ignore */ }
  $('[data-preview-url]').textContent = `${slug(site.config.name)}.netlify.app`;
  layoutFrame();
  if (!frame.src) frame.src = '../?preview=1';
  else frame.contentWindow?.location.reload();
}

/* ---------- step 4: download ---------- */
const downloadBtn = $('[data-download]');

downloadBtn.addEventListener('click', async () => {
  const site = buildSite();
  if (!site.books.length) return;
  const label = $('[data-download-label]');
  downloadBtn.disabled = true;
  label.textContent = 'Building your site…';
  try {
    const blob = await buildZip(site);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${slug(site.config.name)}-site.zip` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    label.textContent = 'Downloaded. Now follow the steps below';
  } catch (err) {
    console.error(err);
    showError('Something went wrong while building the download. Please try again.');
    label.textContent = 'Download my site';
  } finally {
    downloadBtn.disabled = false;
  }
});

const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function fetchText(path) {
  const r = await fetch(path, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.text();
}

async function buildZip({ config, books }) {
  const [html, css, app, cfg, icon, notFound] = await Promise.all(
    ['../index.html', '../styles.css', '../app.js', '../config.js', '../favicon.svg', '../404.html'].map(fetchText),
  );

  // The storefront page, with this library's text written in for search engines and link previews.
  const doc = new DOMParser().parseFromString(html.replace(/<script[^>]*__dev\/client\.js[^>]*><\/script>\s*/g, ''), 'text/html');
  applyConfig(doc, { ...config, promoteBuilder: false });
  doc.querySelectorAll('[data-promote]').forEach(n => n.remove());
  const page = `<!DOCTYPE html>\n${doc.documentElement.outerHTML}\n`;

  const name = escapeHtml(config.name);
  const siteJson = { name: config.name, tagline: config.tagline, headline: config.headline, intro: config.intro, accent: config.accent, store: config.store, rooms: config.rooms, picks: [] };

  const files = [
    ['index.html', page],
    ['404.html', notFound.replaceAll('Marginalia', name)],
    ['styles.css', `${css}\n/* This library's accent colour */\n:root { --accent-h: ${Number(config.accent) || 33}; }\n`],
    ['app.js', app],
    ['config.js', cfg],
    ['favicon.svg', icon],
    ['site.json', `${JSON.stringify(siteJson, null, 2)}\n`],
    ['books.json', `${JSON.stringify(books, null, 2)}\n`],
    ['_headers', HEADERS],
    ['READ ME FIRST.txt', readme(config, books.length)],
  ];
  const folder = `${slug(config.name)}-site/`;
  return makeZip(files.map(([n, data]) => ({ name: folder + n, data })));
}

const HEADERS = `/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;

function readme(config, count) {
  return `${config.name}
${'='.repeat(config.name.length)}

This folder is your library website (${count} books). It is a normal static
website, so it can go on almost any web host.

PUT IT ONLINE (free, about 2 minutes)
1. Go to https://app.netlify.com/drop and create a free account.
2. Drag this whole folder onto that page.
3. Your site is live. Netlify shows you its address.
4. To choose a nicer address: Site configuration > Change site name.

CHANGE IT LATER
- Easiest: go back to the page where you made this site. Your list is saved
  in that browser. Make changes, download again, then in Netlify open your
  site, go to Deploys, and drag the new folder onto the box at the bottom.
- On another computer: drop books.json and site.json from this folder into
  step 1 of that page.

WHAT'S IN HERE
  books.json   your books
  site.json    name, headline, colour and rooms
  the rest     the website itself (no need to touch these)

Opening index.html straight from your computer won't show the books, because
browsers block that. Once it's online, it works.
`;
}

/* ---------- refresh everything ---------- */
function refresh({ debounce = false } = {}) {
  const site = buildSite();
  renderSummary(site);
  $$('.swatch', swatches).forEach(b => {
    const on = Number(b.dataset.h) === Number(state.config.accent ?? 33);
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  document.documentElement.style.setProperty('--accent-h', String(state.config.accent ?? 33));
  const has = site.books.length > 0;
  downloadBtn.disabled = !has;
  $('[data-download-label]').textContent = has ? `Download my site (${site.books.length} books)` : 'Add your books first';
  clearTimeout(timer);
  if (debounce) timer = setTimeout(() => updatePreview(buildSite()), 500);
  else updatePreview(site);
}

fillForm();
refresh();
