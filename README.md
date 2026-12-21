# Book Manager

A simple local web app for managing your book list. All data is stored in `books.json`.

## Make your own library (/create/)

Anyone can turn their own reading list into a site like Marginalia at **/create/**, with no code:

1. Drop in a Goodreads export, a spreadsheet saved as CSV, a pasted list, or the
   `books.json` + `site.json` of a site they made before.
2. Choose a name, headline, accent colour and where "buy" links go (Amazon or Bookshop.org).
3. Watch the live preview, then download a ready-to-host `.zip`.
4. Drag the unzipped folder onto https://app.netlify.com/drop (free) to put it online.

It all runs in the browser: lists are never uploaded. Work in progress is kept in the
browser's local storage. The builder lives in `site/create/`. Generated sites run the same
storefront code (`app.js`, `config.js`, `styles.css`) driven by their own `site.json` and `books.json`.

## Public storefront (Marginalia)

`site/` holds the public, read-only storefront: generated typographic covers, a browsable shelf,
rooms, a filterable catalogue and shareable book links (`?book=<id>`, `?cat=`, `?q=`).
Its name, headline, colour, rooms and featured picks are set in `site/site.json`.
It is deployed to Vercel as static files; it never talks to the Express API.

```bash
npm run build     # copies site/ + books.json into dist/
npm run preview   # builds and serves dist/ at http://localhost:4791
```

Deploy with `vercel --prod`. `vercel.json` sets the build and security headers, and
`.vercelignore` keeps `server.js` (which has unauthenticated write endpoints) out of the deployment.
Edit books locally with `npm start`, then redeploy to publish changes.

## Setup

```bash
npm install
npm run dev     # recommended while working
```

Dev mode serves everything on port 3000 and reloads the browser by itself, so you never need to restart:

- **http://localhost:3000/**: the public storefront, live from `site/` (no build step)
- **http://localhost:3000/admin**: the book manager, for adding and editing books

Editing files in `site/` or `public/` reloads the page (CSS changes swap in without a reload),
saving a book in the admin refreshes the storefront, and editing `server.js` restarts the server.

`npm start` runs the plain admin at **http://localhost:3000** with no reloading.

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
│   └── index.html   # Local admin UI
├── site/            # Public storefront (deployed to Vercel)
├── scripts/
│   └── build-site.mjs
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
