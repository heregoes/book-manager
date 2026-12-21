const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DEV = process.argv.includes('--dev');
const DATA_FILE = path.join(__dirname, 'books.json');
const SITE_DIR = path.join(__dirname, 'site');
const ADMIN_DIR = path.join(__dirname, 'public');

app.use(cors());
app.use(express.json());

function readBooks() {
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeBooks(books) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(books, null, 2));
}

// GET all books
app.get('/api/books', (req, res) => {
  res.json(readBooks());
});

// POST add a book
app.post('/api/books', (req, res) => {
  const books = readBooks();
  const maxId = books.reduce((m, b) => Math.max(m, b.id), 0);
  const book = { id: maxId + 1, ...req.body };
  books.push(book);
  writeBooks(books);
  res.status(201).json(book);
});

// PUT update a book
app.put('/api/books/:id', (req, res) => {
  const books = readBooks();
  const idx = books.findIndex(b => b.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  books[idx] = { ...books[idx], ...req.body, id: books[idx].id };
  writeBooks(books);
  res.json(books[idx]);
});

// DELETE a book
app.delete('/api/books/:id', (req, res) => {
  let books = readBooks();
  const before = books.length;
  books = books.filter(b => b.id !== parseInt(req.params.id));
  if (books.length === before) return res.status(404).json({ error: 'Not found' });
  writeBooks(books);
  res.json({ ok: true });
});

if (DEV) {
  require('./scripts/dev')(app, { SITE_DIR, ADMIN_DIR, DATA_FILE });
} else {
  app.use(express.static(ADMIN_DIR));
}

// In dev mode, listen on this machine only: the API has no authentication.
const HOST = DEV ? '127.0.0.1' : undefined;
app.listen(PORT, HOST, () => {
  if (DEV) {
    console.log(`Dev mode, with live reload`);
    console.log(`  Storefront  http://localhost:${PORT}/`);
    console.log(`  Admin       http://localhost:${PORT}/admin`);
  } else {
    console.log(`Book manager running at http://localhost:${PORT}`);
  }
});
