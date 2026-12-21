// Dev mode for server.js (`npm run dev`).
//   /         the public storefront, served straight from site/ (no build step)
//   /admin    the book manager admin UI from public/
// Pages reload when files in site/ or public/ change; CSS is swapped in place.
// Saving a book in the admin refreshes open storefront tabs.
// server.js itself is restarted by `node --watch`, and open pages reload after that.
const express = require('express');
const fs = require('fs');
const path = require('path');

const CLIENT = `
(() => {
  const scope = document.currentScript.dataset.scope;
  let connected = false;
  const es = new EventSource('/__dev/events');
  es.addEventListener('open', () => {
    if (connected) location.reload(); // server restarted
    connected = true;
  });
  es.addEventListener('change', e => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'css' && msg.scope === scope) {
      document.querySelectorAll('link[rel="stylesheet"]').forEach(link => {
        const url = new URL(link.href);
        if (url.origin !== location.origin) return;
        url.searchParams.set('t', Date.now());
        link.href = url.href;
      });
      return;
    }
    // The admin re-renders after its own saves, so only the storefront follows data changes.
    if (msg.scope === scope || (msg.scope === 'data' && scope === 'site')) location.reload();
  });
})();
`;

module.exports = function devMode(app, { SITE_DIR, ADMIN_DIR, DATA_FILE }) {
  const clients = new Set();
  const send = msg => {
    const line = `event: change\ndata: ${JSON.stringify(msg)}\n\n`;
    for (const res of clients) res.write(line);
  };

  // Batch the bursts of events editors and fs.writeFileSync produce.
  const timers = new Map();
  const queue = (key, msg) => {
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => {
      timers.delete(key);
      console.log(`[dev] ${msg.scope}: ${msg.file || 'changed'} -> ${msg.type === 'css' ? 'css swap' : 'reload'}`);
      send(msg);
    }, 80));
  };

  const watchDir = (dir, scope) => {
    fs.watch(dir, { recursive: true }, (_event, file) => {
      if (!file || path.basename(file).startsWith('.')) return;
      const type = file.endsWith('.css') ? 'css' : 'reload';
      queue(`${scope}:${type}`, { type, scope, file });
    });
  };
  watchDir(SITE_DIR, 'site');
  watchDir(ADMIN_DIR, 'admin');
  fs.watch(path.dirname(DATA_FILE), (_event, file) => {
    if (file === path.basename(DATA_FILE)) queue('data', { type: 'reload', scope: 'data', file });
  });

  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/__dev/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
    res.flushHeaders();
    res.write('retry: 500\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });

  app.get('/__dev/client.js', (req, res) => res.type('js').send(CLIENT));

  const page = (file, scope, status = 200) => (req, res) => {
    const html = fs.readFileSync(file, 'utf8')
      .replace('</body>', `<script src="/__dev/client.js" data-scope="${scope}"></script>\n</body>`);
    res.status(status).type('html').send(html);
  };

  // Admin UI (its API calls already use absolute /api paths).
  app.get(['/admin', '/admin/', '/admin/index.html'], page(path.join(ADMIN_DIR, 'index.html'), 'admin'));
  app.use('/admin', express.static(ADMIN_DIR));

  // Storefront, reading the live books.json so admin edits show up straight away.
  app.get(['/', '/index.html'], page(path.join(SITE_DIR, 'index.html'), 'site'));
  // The builder uses relative paths, so it must be served at /create/ (with the slash).
  app.use((req, res, next) => (req.path === '/create' ? res.redirect(301, '/create/') : next()));
  app.get(['/create/', '/create/index.html'], page(path.join(SITE_DIR, 'create', 'index.html'), 'site'));
  app.get('/books.json', (req, res) => res.sendFile(DATA_FILE));
  app.use(express.static(SITE_DIR));
  app.use(page(path.join(SITE_DIR, '404.html'), 'site', 404));
};
