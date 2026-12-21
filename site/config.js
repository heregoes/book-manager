/* Site configuration shared by the storefront (app.js) and the builder (create/).
   A site is two files: site.json (this config) and books.json (the list). */

export const DEFAULT_CONFIG = {
  name: 'My Library',
  tagline: 'A personal, hand-picked library',
  headline: ['Books for', 'the *long*', 'conversation.'],
  intro: 'A shelf of books worth reading slowly, gathered one recommendation at a time.',
  accent: 33,
  store: 'amazon',
  rooms: [],
  picks: [],
};

export const ACCENTS = [
  { h: 33, name: 'Vermilion' },
  { h: 262, name: 'Ultramarine' },
  { h: 150, name: 'Forest' },
  { h: 330, name: 'Plum' },
  { h: 70, name: 'Ochre' },
];

export const STORES = {
  amazon:   { label: 'Amazon',        search: q => `https://www.amazon.com/s?${new URLSearchParams({ k: q })}` },
  bookshop: { label: 'Bookshop.org',  search: q => `https://bookshop.org/search?${new URLSearchParams({ keywords: q })}` },
};

// Hue and chroma for rooms that the config doesn't describe, in order of size.
const PALETTE = [[262, 0.09], [150, 0.07], [33, 0.13], [66, 0.11], [315, 0.07], [8, 0.11], [195, 0.07], [100, 0.08], [55, 0.05]];

export function normalizeConfig(raw = {}) {
  const c = { ...DEFAULT_CONFIG, ...raw };
  c.name = String(c.name || DEFAULT_CONFIG.name).trim().slice(0, 60);
  c.tagline = String(c.tagline ?? '').trim().slice(0, 120);
  c.intro = String(c.intro ?? '').trim().slice(0, 600);
  const lines = Array.isArray(c.headline) ? c.headline : String(c.headline || '').split('\n');
  c.headline = lines.map(l => String(l).trim()).filter(Boolean).slice(0, 4);
  if (!c.headline.length) c.headline = [...DEFAULT_CONFIG.headline];
  c.accent = Number.isFinite(Number(c.accent)) ? Number(c.accent) : DEFAULT_CONFIG.accent;
  c.store = STORES[c.store] ? c.store : 'amazon';
  c.rooms = Array.isArray(c.rooms) ? c.rooms : [];
  c.picks = Array.isArray(c.picks) ? c.picks : [];
  return c;
}

// "literary-fiction" -> "Literary Fiction", but "sci-fi" -> "Sci-Fi" and "non-fiction" -> "Non-Fiction"
export const titleCaseWords = s => s.replace(/_+/g, ' ')
  .replace(/(\p{L}+)-(\p{L}+)/gu, (m, a, b) => (a.length <= 3 || b.length <= 3 ? `${a}-${b}` : `${a} ${b}`))
  .replace(/\s+/g, ' ').trim()
  .replace(/(^|[\s-])(\p{Ll})/gu, (m, sp, ch) => sp + ch.toUpperCase());

/* Rooms (categories) keyed by book.cat. Config rooms keep their order and colour;
   any other category found in the books gets one from the palette. */
export function buildRooms(config, books) {
  const rooms = {};
  config.rooms.forEach(r => { if (r && r.key) rooms[r.key] = { name: r.name || titleCaseWords(r.key), label: r.label || r.name || titleCaseWords(r.key), h: Number(r.h ?? 30), c: Number(r.c ?? 0.08) }; });
  const counts = new Map();
  books.forEach(b => counts.set(b.cat, (counts.get(b.cat) || 0) + 1));
  [...counts.keys()].filter(k => !rooms[k]).sort((a, b) => counts.get(b) - counts.get(a)).forEach((k, i) => {
    const [h, c] = PALETTE[i % PALETTE.length];
    const name = titleCaseWords(k || 'General');
    rooms[k] = { name, label: name, h: (h + Math.floor(i / PALETTE.length) * 20) % 360, c };
  });
  return rooms;
}

export function linkLabel(url, config) {
  try {
    const host = new URL(url).hostname;
    if (/(^|\.)amazon\./.test(host)) return 'Amazon';
    if (/(^|\.)bookshop\.org$/.test(host)) return 'Bookshop.org';
  } catch { /* fall through */ }
  return STORES[config.store]?.label ?? 'the shop';
}

/* Writes the config into a document: the live page at runtime, or a parsed
   template when the builder generates a site. */
export function applyConfig(doc, config) {
  const $ = s => doc.querySelector(s);
  const set = (s, text) => { const n = $(s); if (n) n.textContent = text; };
  const meta = (sel, value) => { const n = $(sel); if (n) n.setAttribute('content', value); };
  const store = STORES[config.store];
  const description = config.intro || config.tagline || config.name;

  doc.title = config.title || (config.tagline ? `${config.name} — ${config.tagline}` : config.name);
  meta('meta[name="description"]', description);
  meta('meta[property="og:title"]', doc.title);
  meta('meta[property="og:description"]', description);

  doc.querySelectorAll('[data-cfg="name"]').forEach(n => { n.textContent = config.name; });
  doc.querySelectorAll('[data-cfg="wordmark"]').forEach(n => {
    n.replaceChildren(doc.createTextNode(config.name), Object.assign(doc.createElement('span'), { textContent: '.' }));
    n.querySelector('span').setAttribute('aria-hidden', 'true');
    if (n.tagName === 'A') n.setAttribute('aria-label', `${config.name}, home`);
  });
  set('[data-cfg="tagline"]', config.tagline);
  const eyebrow = $('[data-cfg="tagline"]')?.parentElement;
  if (eyebrow) eyebrow.hidden = !config.tagline;
  set('[data-cfg="intro"]', config.intro);

  const h1 = $('[data-cfg="headline"]');
  if (h1) {
    h1.replaceChildren(...config.headline.map(line => {
      const outer = doc.createElement('span');
      outer.className = 'line';
      const inner = doc.createElement('span');
      line.split(/(\*[^*]+\*)/).filter(Boolean).forEach(part => {
        if (/^\*[^*]+\*$/.test(part)) inner.append(Object.assign(doc.createElement('em'), { textContent: part.slice(1, -1) }));
        else inner.append(doc.createTextNode(part));
      });
      outer.append(inner);
      return outer;
    }));
  }

  set('[data-cfg="buy-label"]', `Find it on ${store.label}`);
  set('[data-cfg="buy-note"]', `Opens ${store.label} in a new tab. Prices are indicative.`);
  set('[data-cfg="buying"]', `${config.name} doesn't sell books directly. Each title links to its listing on ${store.label}. Prices are indicative and may have changed.`);

  doc.querySelectorAll('[data-promote]').forEach(n => { n.hidden = !config.promoteBuilder; });
}

export function accentVars(h) {
  return { '--accent-h': String(h) };
}
