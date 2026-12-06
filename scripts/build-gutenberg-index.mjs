// Builds the SQL for Grove's server-side index of Project Gutenberg (Cloudflare D1, with full-text search).
//
//   curl -sSLO https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz && gunzip pg_catalog.csv.gz
//   node scripts/build-gutenberg-index.mjs --csv pg_catalog.csv [--top top.html] --out gutenberg.sql
//   npx wrangler d1 execute grove-catalog --remote --file gutenberg.sql
//
// --csv  Gutenberg's own catalog export (the feed they publish for exactly this use, instead of crawling the site).
// --top  optional saved copy of https://www.gutenberg.org/browse/scores/top: books listed there get a popularity
//        rank, so the classics shelf and empty searches start with books people actually read.
// Only "Text" items are indexed (no audio books). The index holds catalogue facts only; book files are fetched on
// demand by the worker and cached in R2 (Gutenberg's US public-domain texts may be redistributed).
import { readFileSync, writeFileSync } from 'node:fs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const csv = readFileSync(arg('csv'), 'utf8');
const out = arg('out', 'gutenberg.sql');

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and newlines. */
function* rows(text) {
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); yield row; row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); yield row; }
}

const rank = new Map();
const topFile = arg('top');
if (topFile) {
  // The first list on the page is "Top 100 EBooks yesterday"; take every /ebooks/<n> link in page order.
  let r = 0;
  for (const m of readFileSync(topFile, 'utf8').matchAll(/href="\/ebooks\/(\d+)"/g)) if (!rank.has(+m[1])) rank.set(+m[1], ++r);
}

const q = (s) => (s == null || s === '' ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`);
/** "Austen, Jane, 1775-1817; Smith, J." → "Jane Austen; J. Smith" */
const people = (s) => s.split(/;\s*/).map((a) => {
  const parts = a.replace(/\[[^\]]*\]/g, '').split(/,\s*/).filter((x) => x && !/^\d|^(BCE?|-)/.test(x) && !/^\d{3,4}\??-/.test(x));
  return parts.length >= 2 ? `${parts.slice(1).join(' ')} ${parts[0]}`.trim() : (parts[0] ?? '').trim();
}).filter(Boolean).join('; ');
const shelves = (s) => s.split(/;\s*/).map((x) => x.replace(/^Category:\s*/, '').trim()).filter(Boolean);

const lines = [
  'DROP TABLE IF EXISTS pg_fts;',
  'DROP TABLE IF EXISTS pg_books;',
  'CREATE TABLE pg_books (id INTEGER PRIMARY KEY, title TEXT NOT NULL, authors TEXT, language TEXT, subjects TEXT, shelves TEXT, issued TEXT, rank INTEGER);',
  'CREATE INDEX pg_books_rank ON pg_books(rank);',
  'CREATE INDEX pg_books_language ON pg_books(language);',
];
let n = 0, batch = [];
const flush = () => { if (batch.length) lines.push(`INSERT INTO pg_books VALUES\n${batch.join(',\n')};`); batch = []; };
let header = true;
for (const r of rows(csv)) {
  if (header) { header = false; continue; }
  const [id, type, issued, title, language, authors, subjects, , bookshelves] = r;
  if (type !== 'Text' || !+id || !title) continue;
  batch.push(`(${+id},${q(title.replace(/\s+/g, ' ').trim())},${q(people(authors ?? ''))},${q(language)},${q((subjects ?? '').replace(/\s+/g, ' '))},${q([...new Set(shelves(bookshelves ?? ''))].join('; '))},${q(issued)},${rank.get(+id) ?? 'NULL'})`);
  n++;
  if (batch.length === 200) flush();
}
flush();
lines.push(
  "CREATE VIRTUAL TABLE pg_fts USING fts5(title, authors, subjects, shelves, content='pg_books', content_rowid='id', tokenize='unicode61 remove_diacritics 2');",
  "INSERT INTO pg_fts(pg_fts) VALUES('rebuild');",
);
writeFileSync(out, lines.join('\n') + '\n');
console.log(`${n} books, ${rank.size} ranked, written to ${out}`);
