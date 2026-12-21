// Builds the public, read-only storefront into dist/.
// The storefront is static: it never talks to the local Express API.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'site'), out, { recursive: true });

// Publish only the fields the storefront uses.
const books = JSON.parse(readFileSync(join(root, 'books.json'), 'utf8'));
const fields = ['id', 'title', 'author', 'cat', 'sub', 'rel', 'price', 'amazonUrl', 'link'];
const slim = books.map(b => Object.fromEntries(fields.map(f => [f, b[f]])));
writeFileSync(join(out, 'books.json'), JSON.stringify(slim));

console.log(`Built dist/ with ${slim.length} books.`);
