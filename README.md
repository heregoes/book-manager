# Book Manager

A simple local web app for managing your book list. All data is stored in `books.json`.

## Setup

```bash
npm install
npm start
```

Then open **http://localhost:3000** in your browser.

## Features

- Browse books organized by category and subcategory
- Search by title or author
- Filter by category or relevance
- Add, edit, delete books
- Move books between categories
- Create new subcategories on the fly
- All changes saved immediately to `books.json`

## Structure

```
book-manager/
├── server.js        # Express API server
├── books.json       # Your data (edit or back this up directly)
├── public/
│   └── index.html   # Frontend UI
└── package.json
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/books | Get all books |
| POST | /api/books | Add a book |
| PUT | /api/books/:id | Update a book |
| DELETE | /api/books/:id | Delete a book |

## Data Format

Each book in `books.json`:
```json
{
  "id": 1,
  "title": "Book Title",
  "author": "Author Name",
  "cat": "theology",
  "sub": "Orthodox Spirituality",
  "rel": "high",
  "price": "$14.99"
}
```

**Categories:** `theology`, `philosophy`, `media`, `africa`, `tech`, `history`, `finance`, `fiction`, `other`

**Relevance:** `high`, `med`, `low`
