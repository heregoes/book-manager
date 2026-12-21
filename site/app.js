/* Library storefront behaviour. No dependencies. Text, rooms and picks come from site.json. */

document.documentElement.classList.add('js');

import { normalizeConfig, buildRooms, applyConfig, linkLabel, STORES } from './config.js';

let CONFIG = normalizeConfig();
let ROOMS = {};
let PICKS = [];

const REL = {
  high: 'Essential',
  med: 'Recommended',
  low: 'Further reading',
};

const PAGE = 48;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'vars') for (const [p, val] of Object.entries(v)) n.style.setProperty(p, val);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function titleCase(s) {
  if (!/[a-z]/.test(s) && /[A-Z]/.test(s)) {
    const small = new Set(['of', 'the', 'a', 'an', 'and', 'in', 'on', 'to', 'for']);
    return s.toLowerCase().replace(/\b[\p{L}']+/gu, (w, i) => (i > 0 && small.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
  }
  return s;
}

function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
}

const priceText = b => (b.priceNum == null ? 'See listing' : `$${b.priceNum.toFixed(2)}`);
const numberWord = n => ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'][n] ?? String(n);

/* ---------- covers & spines ---------- */
function palette(b) {
  const room = ROOMS[b.cat] ?? { h: 40, c: 0.05 };
  const hv = b.hash;
  return {
    '--h': String(room.h + ((hv % 25) - 12)),
    '--c': String(room.c * (0.85 + ((hv >>> 5) % 4) * 0.1)),
    '--l': String([0.34, 0.41, 0.48][(hv >>> 9) % 3]),
  };
}

function cover(b) {
  const len = b.display.length;
  const size = len < 16 ? 'is-short' : len > 40 ? 'is-long' : '';
  const initial = (b.display.replace(/^(the|a|an)\s+/i, '').match(/\p{L}/u) || ['M'])[0];
  return el('div', { class: `cover ${size}`, 'data-tpl': String(b.hash % 4), vars: palette(b), 'aria-hidden': 'true' },
    el('div', { class: 'cover__in' },
      el('span', { class: 'cover__mono', text: initial }),
      el('span', { class: 'cover__kicker', text: ROOMS[b.cat]?.name ?? CONFIG.name }),
      el('span', { class: 'cover__title', text: b.display }),
      el('span', { class: 'cover__rule' }),
      el('span', { class: 'cover__author', text: b.author }),
    ),
  );
}

function spine(b) {
  const hv = b.hash;
  const surname = b.author.split(/,|&| and /)[0].trim().split(/\s+/).pop();
  return el('button', {
    class: `spine${(hv >>> 3) % 5 === 0 ? ' is-light' : ''}`,
    type: 'button',
    'data-band': String((hv >>> 11) % 3),
    'aria-label': `${b.display} by ${b.author}`,
    vars: { ...palette(b), '--sh': `${clamp(210 + (hv % 130), 210, 340)}px`, '--sw': `${44 + ((hv >>> 7) % 30)}px` },
    onclick: () => openBook(b.id),
  },
    el('span', { class: 'spine__title', text: b.display }),
    el('span', { class: 'spine__author', text: surname }),
  );
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- state ---------- */
let BOOKS = [];
let BY_ID = new Map();
const state = { q: '', cat: '', sub: '', rel: '', sort: 'curated', limit: PAGE };

/* ---------- boot ---------- */
init().catch(err => {
  console.error(err);
  const g = $('[data-status]');
  if (g) g.textContent = 'The shelves could not be loaded. Please refresh the page.';
});

async function loadData() {
  if (new URLSearchParams(location.search).has('preview')) {
    // The builder at /create/ stores the site being made in this browser only.
    const saved = JSON.parse(localStorage.getItem('library-builder:preview') || 'null');
    if (saved) return saved;
  }
  const [cfg, books] = await Promise.all([
    fetch('./site.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})),
    fetch('./books.json').then(r => { if (!r.ok) throw new Error(`books.json ${r.status}`); return r.json(); }),
  ]);
  return { config: cfg, books };
}

async function init() {
  const data = await loadData();
  const raw = Array.isArray(data.books) ? data.books : [];
  CONFIG = normalizeConfig(data.config);
  document.documentElement.style.setProperty('--accent-h', String(CONFIG.accent));
  applyConfig(document, CONFIG);
  BASE_TITLE = document.title;

  BOOKS = raw.map((b, i) => {
    const n = parseFloat(String(b.price).replace(/[^0-9.]/g, ''));
    const display = titleCase(String(b.title).trim());
    return {
      ...b,
      order: i,
      display,
      author: String(b.author || 'Unknown').trim(),
      cat: String(b.cat || 'general'),
      sub: String(b.sub || ''),
      rel: ['high', 'med', 'low'].includes(b.rel) ? b.rel : 'med',
      priceNum: Number.isFinite(n) ? n : null,
      url: safeUrl(b.link || b.amazonUrl) || STORES[CONFIG.store].search(`${display} ${b.author || ''}`.trim()),
      hash: hash(display + b.author),
      search: fold(`${display} ${b.author} ${b.sub}`),
    };
  });
  BY_ID = new Map(BOOKS.map(b => [b.id, b]));
  ROOMS = buildRooms(CONFIG, BOOKS);
  const configured = CONFIG.picks.filter(p => BY_ID.has(p.id));
  PICKS = configured.length ? configured
    : [...BOOKS].sort((a, b) => RANK[a.rel] - RANK[b.rel] || a.order - b.order).slice(0, 5).map(b => ({ id: b.id, note: '' }));

  renderStats();
  renderHeroStack();
  renderRibbon();
  renderShelf();
  renderPicks();
  renderRooms();
  setupCatalogue();
  setupDialog();
  setupHeader();
  setupReveal();
  $('[data-year]').textContent = new Date().getFullYear();

  const params = new URLSearchParams(location.search);
  const bookId = Number(params.get('book'));
  if (BY_ID.has(bookId)) openBook(bookId, { push: false });
}

/* ---------- stats ---------- */
function renderStats() {
  const rooms = new Set(BOOKS.map(b => b.cat)).size;
  const shelves = new Set(BOOKS.map(b => `${b.cat}|${b.sub}`)).size;
  const values = {
    books: BOOKS.length,
    rooms,
    shelves,
    essentials: shelfBooks().length,
    'rooms-word': numberWord(rooms),
    'rooms-noun': rooms === 1 ? 'room' : 'rooms',
    'picks-word': numberWord(PICKS.length),
    'picks-noun': PICKS.length === 1 ? 'door' : 'doors',
  };
  $$('[data-stat]').forEach(n => { n.textContent = values[n.dataset.stat]; });
}

/* ---------- hero ---------- */
function renderHeroStack() {
  const host = $('[data-hero-stack]');
  PICKS.slice(0, 4).reverse().forEach((p, i) => {
    const b = BY_ID.get(p.id);
    if (!b) return;
    const c = cover(b);
    c.style.setProperty('--i', String(i));
    host.append(c);
  });
}

function renderRibbon() {
  const track = $('[data-ribbon]');
  let subs = [...new Set(BOOKS.map(b => b.sub))].filter(Boolean);
  if (subs.length < 3) subs = [...new Set([...subs, ...Object.values(ROOMS).map(r => r.label)])];
  let pick = subs.length > 14 ? subs.filter((_, i) => i % 2 === 0).slice(0, 14) : subs;
  while (pick.length && pick.length < 10) pick = [...pick, ...pick];
  const run = () => pick.map(s => el('span', { text: s }));
  track.append(...run(), ...run());
}

/* ---------- shelf ---------- */
function shelfBooks() {
  const essentials = BOOKS.filter(b => b.rel === 'high');
  return essentials.length >= 12 ? essentials : BOOKS;
}

function renderShelf() {
  const scroller = $('[data-shelf]');
  const essentials = shelfBooks();
  // interleave rooms so the shelf reads as a mixed library, not grouped blocks
  const buckets = Object.keys(ROOMS).map(k => essentials.filter(b => b.cat === k));
  const mixed = [];
  while (mixed.length < 64 && buckets.some(x => x.length)) {
    for (const bucket of buckets) if (bucket.length && mixed.length < 64) mixed.push(bucket.shift());
  }
  scroller.append(...mixed.map(spine));

  const prev = $('[data-shelf-prev]');
  const next = $('[data-shelf-next]');
  const bar = $('[data-shelf-progress]');
  const update = () => {
    const max = scroller.scrollWidth - scroller.clientWidth;
    const p = max > 0 ? scroller.scrollLeft / max : 1;
    bar.style.setProperty('--p', String(0.08 + p * 0.92));
    prev.disabled = scroller.scrollLeft < 4;
    next.disabled = scroller.scrollLeft > max - 4;
  };
  const step = dir => scroller.scrollBy({ left: dir * scroller.clientWidth * 0.75, behavior: reduceMotion ? 'auto' : 'smooth' });
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  scroller.addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();

  // drag to browse, mouse only (touch scrolls natively)
  let down = null;
  scroller.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    down = { x: e.clientX, left: scroller.scrollLeft, moved: false };
  });
  addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - down.x;
    if (!down.moved && Math.abs(dx) > 6) { down.moved = true; scroller.classList.add('is-dragging'); }
    if (down.moved) scroller.scrollLeft = down.left - dx;
  });
  addEventListener('pointerup', () => {
    if (!down) return;
    const moved = down.moved;
    down = null;
    // keep the class for one frame so the click that ends a drag is ignored
    requestAnimationFrame(() => scroller.classList.remove('is-dragging'));
    if (moved) scroller.addEventListener('click', e => e.stopPropagation(), { capture: true, once: true });
  });
}

/* ---------- picks ---------- */
function renderPicks() {
  const list = $('[data-picks]');
  $('[data-picks-section]').hidden = PICKS.length < 3;
  PICKS.forEach((p, i) => {
    const b = BY_ID.get(p.id);
    if (!b) return;
    list.append(el('li', { class: 'pick', 'data-reveal': true },
      el('button', { class: 'pick__cover-btn', type: 'button', 'aria-label': `Open ${b.display}`, onclick: () => openBook(b.id) }, cover(b)),
      el('p', { class: 'pick__no', text: `No. ${String(i + 1).padStart(2, '0')} — ${ROOMS[b.cat].name}` }),
      el('h3', { class: 'pick__title', text: b.display }),
      el('p', { class: 'pick__author', text: b.author }),
      p.note && el('p', { class: 'pick__note', text: p.note }),
      el('div', { class: 'pick__meta' },
        el('span', { class: 'price', text: priceText(b) }),
        b.url && el('a', { class: 'link-arrow', href: b.url, target: '_blank', rel: 'noopener noreferrer' }, linkLabel(b.url, CONFIG), el('span', { 'aria-hidden': 'true', text: '↗' })),
      ),
    ));
  });
}

/* ---------- rooms ---------- */
function roomList() {
  return Object.entries(ROOMS)
    .map(([key, r]) => {
      const books = BOOKS.filter(b => b.cat === key);
      const subs = [...new Set(books.map(b => b.sub))].filter(Boolean);
      return { key, ...r, books, subs };
    })
    .filter(r => r.books.length)
    .sort((a, b) => b.books.length - a.books.length);
}

function renderRooms() {
  const list = $('[data-rooms]');
  const preview = $('[data-rooms-preview]');
  const rooms = roomList();

  rooms.forEach((r, i) => {
    const btn = el('button', {
      class: 'room__btn', type: 'button',
      'aria-label': `${r.label}: ${r.books.length} books. Show in catalogue`,
      onclick: () => { setFilters({ cat: r.key, sub: '', q: '', rel: '' }); $('#catalogue').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); },
    },
      el('span', { class: 'room__no', text: String(i + 1).padStart(2, '0') }),
      el('span', { class: 'room__name', text: r.name }),
      el('span', { class: 'room__shelves', text: r.subs.join(' · ') }),
      el('span', { class: 'room__count' }, `${r.books.length} books`, el('i', { 'aria-hidden': 'true', text: '→' })),
    );
    if (finePointer && !reduceMotion) {
      btn.addEventListener('pointerenter', () => {
        const picks = [...r.books].sort((a, b) => (a.rel === 'high' ? -1 : 0) - (b.rel === 'high' ? -1 : 0)).slice(0, 3);
        preview.replaceChildren(...picks.map((b, j) => { const c = cover(b); c.style.setProperty('--i', String(j)); return c; }));
        preview.classList.add('is-on');
      });
    }
    list.append(el('li', { class: 'room', 'data-reveal': true }, btn));
  });

  if (finePointer && !reduceMotion) {
    let x = 0, y = 0, cx = 0, cy = 0, raf = 0;
    const loop = () => {
      cx += (x - cx) * 0.18; cy += (y - cy) * 0.18;
      preview.style.transform = `translate3d(${cx + 28}px, ${cy - 120}px, 0)`;
      raf = Math.abs(x - cx) + Math.abs(y - cy) > 0.5 ? requestAnimationFrame(loop) : 0;
    };
    list.addEventListener('pointermove', e => { x = e.clientX; y = e.clientY; if (!raf) raf = requestAnimationFrame(loop); });
    list.addEventListener('pointerleave', () => preview.classList.remove('is-on'));
    addEventListener('scroll', () => preview.classList.remove('is-on'), { passive: true });
  }
}

/* ---------- catalogue ---------- */
const ui = {};

function setupCatalogue() {
  ui.search = $('[data-search]');
  ui.sort = $('[data-sort]');
  ui.rel = $('[data-rel]');
  ui.cats = $('[data-cats]');
  ui.subs = $('[data-subs]');
  ui.grid = $('[data-grid]');
  ui.status = $('[data-status]');
  ui.empty = $('[data-empty]');
  ui.more = $('[data-more]');

  // relevance segmented control
  [['', 'All'], ['high', REL.high], ['med', REL.med], ['low', 'Further']].forEach(([v, label]) => {
    ui.rel.append(el('button', { type: 'button', role: 'radio', 'data-value': v, 'aria-checked': 'false', text: label, onclick: () => setFilters({ rel: v }) }));
  });
  ui.rel.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const btns = $$('button', ui.rel);
    const i = btns.indexOf(document.activeElement);
    const n = btns[(i + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length];
    n.focus(); n.click();
  });

  // room chips
  ui.cats.append(chip('All rooms', '', BOOKS.length, null, () => setFilters({ cat: '', sub: '' })));
  roomList().forEach(r => ui.cats.append(chip(r.name, r.key, r.books.length, r, () => setFilters({ cat: state.cat === r.key ? '' : r.key, sub: '' }))));

  let t;
  ui.search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => setFilters({ q: ui.search.value }), 120); });
  ui.sort.addEventListener('change', () => setFilters({ sort: ui.sort.value }));
  ui.more.addEventListener('click', () => { state.limit += PAGE; renderGrid({ append: true }); });
  $('[data-clear]').addEventListener('click', () => { ui.search.value = ''; setFilters({ q: '', cat: '', sub: '', rel: '' }); });

  addEventListener('keydown', e => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName) && !$('[data-dialog]').open) {
      e.preventDefault();
      ui.search.focus({ preventScroll: true });
      $('#catalogue').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  });

  // restore from URL
  const p = new URLSearchParams(location.search);
  state.q = p.get('q') ?? '';
  state.cat = ROOMS[p.get('cat')] ? p.get('cat') : '';
  state.sub = p.get('shelf') ?? '';
  state.rel = REL[p.get('rel')] ? p.get('rel') : '';
  state.sort = [...ui.sort.options].some(o => o.value === p.get('sort')) ? p.get('sort') : 'curated';
  ui.search.value = state.q;
  ui.sort.value = state.sort;
  syncControls();
  renderGrid();
}

function chip(label, value, count, room, onclick) {
  return el('button', {
    class: 'chip', type: 'button', 'data-value': value, 'aria-pressed': 'false', onclick,
    vars: room ? { '--h': String(room.h), '--c': String(Math.max(room.c, 0.05)) } : null,
  }, room && el('i', { 'aria-hidden': 'true' }), label, el('small', { text: String(count) }));
}

function setFilters(patch) {
  Object.assign(state, patch, { limit: PAGE });
  if ('q' in patch && ui.search.value !== patch.q) ui.search.value = patch.q;
  syncControls();
  renderGrid();
  writeUrl();
}

function writeUrl() {
  const p = new URLSearchParams(location.search);
  const set = (k, v) => (v ? p.set(k, v) : p.delete(k));
  set('q', state.q.trim()); set('cat', state.cat); set('shelf', state.sub); set('rel', state.rel);
  set('sort', state.sort === 'curated' ? '' : state.sort);
  const qs = p.toString();
  history.replaceState(history.state, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
}

function syncControls() {
  $$('button', ui.rel).forEach(b => b.setAttribute('aria-checked', String(b.dataset.value === state.rel)));
  $$('.chip', ui.cats).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === state.cat)));

  if (state.cat) {
    const books = BOOKS.filter(b => b.cat === state.cat);
    const subs = [...new Set(books.map(b => b.sub))].filter(Boolean).sort();
    if (state.sub && !subs.includes(state.sub)) state.sub = '';
    ui.subs.replaceChildren(
      chip('Every shelf', '', books.length, null, () => setFilters({ sub: '' })),
      ...subs.map(s => chip(s, s, books.filter(b => b.sub === s).length, null, () => setFilters({ sub: state.sub === s ? '' : s }))),
    );
    $$('.chip', ui.subs).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === state.sub)));
    ui.subs.hidden = subs.length < 2;
  } else {
    state.sub = '';
    ui.subs.hidden = true;
    ui.subs.replaceChildren();
  }
}

const RANK = { high: 0, med: 1, low: 2 };
const lastName = a => fold(a.split(/,|&| and /)[0].trim().split(/\s+/).pop() || a);

function results() {
  const terms = fold(state.q).split(/\s+/).filter(Boolean);
  let list = BOOKS.filter(b =>
    (!state.cat || b.cat === state.cat) &&
    (!state.sub || b.sub === state.sub) &&
    (!state.rel || b.rel === state.rel) &&
    terms.every(t => b.search.includes(t)));

  const byPrice = dir => (a, b) => (a.priceNum == null) - (b.priceNum == null) || dir * ((a.priceNum ?? 0) - (b.priceNum ?? 0));
  const sorters = {
    curated: (a, b) => RANK[a.rel] - RANK[b.rel] || a.order - b.order,
    title: (a, b) => fold(a.display.replace(/^(the|a|an)\s+/i, '')).localeCompare(fold(b.display.replace(/^(the|a|an)\s+/i, ''))),
    author: (a, b) => lastName(a.author).localeCompare(lastName(b.author)) || a.display.localeCompare(b.display),
    'price-asc': byPrice(1),
    'price-desc': byPrice(-1),
  };
  return list.sort(sorters[state.sort] ?? sorters.curated);
}

function card(b, i) {
  return el('li', { class: 'card', vars: { '--i': String(i) } },
    el('button', { class: 'card__open', type: 'button', 'aria-label': `Open ${b.display} by ${b.author}`, onclick: () => openBook(b.id) }, cover(b)),
    el('div', { class: 'card__body' },
      el('h3', { class: 'card__title', text: b.display }),
      el('p', { class: 'card__author', text: b.author }),
      el('div', { class: 'card__foot' },
        el('span', { class: 'price', text: priceText(b) }),
        b.rel === 'high' ? el('span', { class: 'tag', text: REL.high }) : (b.url && el('a', { class: 'link-arrow', href: b.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${b.display} on ${linkLabel(b.url, CONFIG)} (opens in a new tab)` }, `${linkLabel(b.url, CONFIG)} ↗`)),
      ),
    ),
  );
}

function renderGrid({ append = false } = {}) {
  const list = results();
  const shown = list.slice(0, state.limit);
  if (append) {
    const start = ui.grid.children.length;
    ui.grid.append(...shown.slice(start).map((b, i) => card(b, i)));
  } else {
    ui.grid.replaceChildren(...shown.map((b, i) => card(b, i)));
  }
  const total = list.length;
  const room = state.cat ? ROOMS[state.cat].label : 'all rooms';
  ui.status.textContent = total
    ? `${shown.length === total ? total : `${shown.length} of ${total}`} ${total === 1 ? 'book' : 'books'} · ${state.sub || room}${state.q.trim() ? ` · “${state.q.trim()}”` : ''}`
    : 'No books found';
  ui.empty.hidden = total > 0;
  ui.more.hidden = shown.length >= total;
  ui.more.textContent = `Show more books (${total - shown.length} left)`;
}

/* ---------- dialog ---------- */
const dlg = {};

function setupDialog() {
  dlg.root = $('[data-dialog]');
  dlg.cover = $('[data-dialog-cover]');
  dlg.meta = $('[data-dialog-meta]');
  dlg.title = $('[data-dialog-title]');
  dlg.author = $('[data-dialog-author]');
  dlg.shelf = $('[data-dialog-shelf]');
  dlg.rel = $('[data-dialog-rel]');
  dlg.price = $('[data-dialog-price]');
  dlg.buy = $('[data-dialog-buy]');
  dlg.related = $('[data-dialog-related]');
  dlg.relatedWrap = $('[data-dialog-related-wrap]');

  $('[data-dialog-close]').addEventListener('click', () => dlg.root.close());
  dlg.root.addEventListener('click', e => { if (e.target === dlg.root) dlg.root.close(); });
  dlg.root.addEventListener('close', () => {
    const p = new URLSearchParams(location.search);
    p.delete('book');
    const qs = p.toString();
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
    document.title = BASE_TITLE;
  });
}

let BASE_TITLE = document.title;

function openBook(id, { push = true } = {}) {
  const b = BY_ID.get(id);
  if (!b) return;
  const room = ROOMS[b.cat];
  dlg.cover.replaceChildren(cover(b));
  dlg.meta.textContent = `${room.label}`;
  dlg.title.textContent = b.display;
  dlg.author.textContent = b.author;
  dlg.shelf.textContent = b.sub || '—';
  dlg.rel.textContent = REL[b.rel] ?? '—';
  dlg.price.textContent = priceText(b);
  if (b.url) { dlg.buy.href = b.url; dlg.buy.hidden = false; $('[data-cfg="buy-label"]', dlg.buy).textContent = `Find it on ${linkLabel(b.url, CONFIG)}`; } else { dlg.buy.hidden = true; }

  const related = BOOKS.filter(x => (b.sub ? x.sub === b.sub : x.cat === b.cat) && x.id !== b.id).sort((x, y) => RANK[x.rel] - RANK[y.rel]).slice(0, 4);
  dlg.relatedWrap.hidden = !related.length;
  dlg.related.replaceChildren(...related.map(r => el('li', {},
    el('button', { type: 'button', 'aria-label': `${r.display} by ${r.author}`, onclick: () => openBook(r.id) }, cover(r)))));

  if (push) {
    const p = new URLSearchParams(location.search);
    p.set('book', String(id));
    history.replaceState(null, '', `${location.pathname}?${p}${location.hash}`);
  }
  document.title = `${b.display} — ${CONFIG.name}`;
  if (!dlg.root.open) dlg.root.showModal();
  dlg.root.scrollTop = 0;
}

/* ---------- header ---------- */
function setupHeader() {
  const header = $('.site-header');
  let last = scrollY;
  let ticking = false;
  const onScroll = () => {
    const y = scrollY;
    header.classList.toggle('is-scrolled', y > 24);
    const hide = y > last && y > innerHeight * 0.6 && !header.contains(document.activeElement);
    header.classList.toggle('is-hidden', hide);
    document.body.classList.toggle('header-hidden', hide);
    last = y;
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
}

/* ---------- reveal ---------- */
function setupReveal() {
  const items = $$('[data-reveal]');
  if (reduceMotion || !('IntersectionObserver' in window)) { items.forEach(n => n.classList.add('is-in')); return; }
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  items.forEach((n, i) => {
    if (n.classList.contains('room')) n.style.transitionDelay = `${(i % 9) * 50}ms`;
    io.observe(n);
  });
}
