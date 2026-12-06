// Builds the SQL for two more server-side book indexes (Cloudflare D1, full-text search), next to Gutenberg's:
//
//   se_books    Standard Ebooks: carefully produced public-domain editions (CC0). Built from their public listing
//               pages (https://standardebooks.org/ebooks?view=list&per-page=48&page=N, saved as <dir>/<n>.html).
//               Their robots.txt asks AI agents not to fetch /text and /downloads, so Grove reads the books from
//               each book's CC0 source repository on GitHub and sends downloads to standardebooks.org itself.
//   open_books  Open textbooks and open-access academic books: the Open Textbook Library catalogue
//               (open.umn.edu/opentextbooks/textbooks.json pages, saved as <dir>/<n>.json) and the Directory of
//               Open Access Books export (directory.doabooks.org/download-export?format=csv). Only books with a
//               PDF and an open licence are kept.
//
// --fetchable  optional JSON from a probe run: {goodHosts: {host: {ok}}, otl: {id: bool}}. Many publishers (OAPEN,
//              MDPI, JSTOR, MUSE) refuse scripted requests, so only books whose PDF Grove's server can fetch are read in
//              the app (`in_app`); the rest link out to the publisher in the reader's own browser.
//
// Covers: se_books.cover is the book's cover path on standardebooks.org (from the listing page); open_books.isbn holds
// up to three valid ISBNs (space-separated, in the catalogue's order) that the worker looks up in Open Library's covers
// API one at a time, on demand, when a reader first sees the book.
//
//   node scripts/build-open-index.mjs --se <dir> --otl <dir> --doab <doab.csv> [--fetchable hosts.json] --out open.sql
//   npx wrangler d1 execute grove-catalog --remote --file open.sql
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const q = (s) => (s == null || s === '' ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`);
const int = (n) => (Number.isFinite(+n) && n !== '' && n != null ? Math.trunc(+n) : 'NULL');
const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);
const lines = [];
const fetchable = arg('fetchable') && existsSync(arg('fetchable')) ? JSON.parse(readFileSync(arg('fetchable'), 'utf8')) : { goodHosts: {}, otl: {} };
const hostOf = (u) => { try { return new URL(u.replace(/\s+/g, '')).host; } catch { return ''; } };
const inApp = (id, url) => (url ? (id.startsWith('otl-') ? !!fetchable.otl[id] : !!fetchable.goodHosts[hostOf(url)]?.ok) : false);
/** "Joustra, Jelle||Bessai, Riel" → "Jelle Joustra; Riel Bessai" */
/** Valid ISBN-10 or ISBN-13 (checksum checked), digits only; otherwise null. */
const isbnOf = (raw) => {
  const s = String(raw ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{13}$/.test(s)) return [...s].reduce((t, d, i) => t + +d * (i % 2 ? 3 : 1), 0) % 10 === 0 ? s : null;
  if (/^\d{9}[\dX]$/.test(s)) return [...s].reduce((t, d, i) => t + (d === 'X' ? 10 : +d) * (10 - i), 0) % 11 === 0 ? s : null;
  return null;
};
/** Up to three distinct valid ISBNs, space-separated (Open Library often knows only one of a book's editions). */
const isbns = (...raw) => [...new Set(raw.flatMap((r) => String(r ?? '').split(/\|\||[,;\s]+/)).map(isbnOf).filter(Boolean))].slice(0, 3).join(' ') || null;
const names = (s) => s.split('||').map((n) => n.trim()).filter(Boolean).slice(0, 6).map((n) => (/^[^,]+,\s*[^,]+$/.test(n) ? n.split(/,\s*/).reverse().join(' ') : n)).join('; ');
// D1 rejects statements over 100 KB: batch rows by size.
const insert = (table, rows) => {
  let batch = [], bytes = 0;
  const flush = () => { if (batch.length) lines.push(`INSERT INTO ${table} VALUES\n${batch.join(',\n')};`); batch = []; bytes = 0; };
  for (const r of rows) { if (bytes + r.length > 80_000) flush(); batch.push(r); bytes += r.length + 2; }
  flush();
};

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and newlines. */
function* csvRows(text) {
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); yield row; row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); yield row; }
}

/** Creative Commons URL or name → "CC BY-NC-SA 4.0". */
function licenceName(s) {
  if (!s) return null;
  const t = s.toLowerCase();
  const m = t.match(/creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/?([\d.]+)?/);
  if (m) return m[1] === 'publicdomain' ? 'CC0 (public domain)' : `CC ${m[2].toUpperCase()}${m[3] ? ` ${m[3]}` : ''}`;
  if (/attribution/.test(t)) {
    const parts = ['BY'];
    if (/noncommercial/.test(t)) parts.push('NC');
    if (/noderiv/.test(t)) parts.push('ND');
    if (/sharealike/.test(t)) parts.push('SA');
    return `CC ${parts.join('-')}`;
  }
  if (/public domain|cc0/.test(t)) return 'public domain';
  if (/gnu free documentation|gfdl/.test(t)) return 'GFDL';
  return null;
}

// ── Standard Ebooks ──
const seDir = arg('se');
if (seDir) {
  const books = new Map();
  for (const f of readdirSync(seDir).filter((f) => f.endsWith('.html')).sort((a, b) => parseInt(a) - parseInt(b))) {
    const html = readFileSync(`${seDir}/${f}`, 'utf8');
    for (const block of html.split('<li typeof="schema:Book"').slice(1)) {
      const slug = block.match(/about="\/ebooks\/([^"]+)"/)?.[1];
      const title = block.match(/<span property="schema:name">([^<]+)<\/span>/)?.[1];
      if (!slug || !title || books.has(slug)) continue;
      const authors = [...block.matchAll(/<p class="author">([\s\S]*?)<\/p>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim()).join('; ');
      const words = block.match(/([\d,]+) words/)?.[1]?.replace(/,/g, '');
      const subjects = [...block.matchAll(/href="\/subjects\/[^"]+">([^<]+)</g)].map((m) => m[1]).join('; ');
      // The 1x cover (242x363 JPEG); the worker fetches it from standardebooks.org once and keeps it in R2.
      const cover = block.match(/\/images\/covers\/[a-z0-9_-]+\/[0-9a-f]+\/cover\.jpg/)?.[0];
      const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#039;|&apos;/g, "'").replace(/&quot;/g, '"');
      books.set(slug, `(${q(slug)},${q(decode(title))},${q(decode(authors))},${int(words)},${q(decode(subjects))},${q(cover)})`);
    }
  }
  lines.push(
    'DROP TABLE IF EXISTS se_fts;', 'DROP TABLE IF EXISTS se_books;',
    'CREATE TABLE se_books (slug TEXT PRIMARY KEY, title TEXT NOT NULL, authors TEXT, words INTEGER, subjects TEXT, cover TEXT);',
  );
  insert('se_books', [...books.values()]);
  lines.push(
    "CREATE VIRTUAL TABLE se_fts USING fts5(title, authors, subjects, content='se_books', tokenize='unicode61 remove_diacritics 2');",
    "INSERT INTO se_fts(rowid, title, authors, subjects) SELECT rowid, title, authors, subjects FROM se_books;",
  );
  console.log(`Standard Ebooks: ${books.size} books, ${[...books.values()].filter((r) => !r.endsWith(',NULL)')).length} with a cover`);
}

// ── Open textbooks and open-access books ──
const open = [];
const otlDir = arg('otl');
if (otlDir) {
  let n = 0;
  for (const f of readdirSync(otlDir).filter((f) => f.endsWith('.json'))) {
    for (const b of JSON.parse(readFileSync(`${otlDir}/${f}`, 'utf8')).data ?? []) {
      const pdf = b.formats?.find((x) => /pdf/i.test(x.type) && /^https?:/.test(x.url))?.url;
      const online = b.formats?.find((x) => /online|web/i.test(x.type))?.url;
      const licence = licenceName(b.license);
      if (!licence || (!pdf && !online)) continue;
      const authors = (b.contributors ?? []).filter((c) => !c.contribution || /author/i.test(c.contribution)).map((c) => [c.first_name, c.last_name].filter(Boolean).join(' ')).filter(Boolean).join('; ');
      open.push(`(${q(`otl-${b.id}`)},'textbook',${q(b.title)},${q(authors)},${q(b.publishers?.[0]?.name)},${int(b.copyright_year)},${q((b.language ?? '').slice(0, 2))},${q((b.subjects ?? []).map((s) => s.name).join('; '))},${q(licence)},${q(clip(b.description, 1200))},${q(pdf)},${q(online ?? `https://open.umn.edu/opentextbooks/textbooks/${b.id}`)},NULL,${inApp(`otl-${b.id}`, pdf) ? 1 : 0},${q(isbns(b.isbn13, b.isbn10))})`);
      n++;
    }
  }
  console.log(`Open Textbook Library: ${n} textbooks`);
}
const doabFile = arg('doab');
if (doabFile && existsSync(doabFile)) {
  let header = null, n = 0;
  const seen = new Set();
  for (const r of csvRows(readFileSync(doabFile, 'utf8'))) {
    if (!header) { header = Object.fromEntries(r.map((h, i) => [h, i])); continue; }
    const get = (k) => (header[k] != null ? (r[header[k]] ?? '').trim() : '');
    if (get('dc.type') && !/book/i.test(get('dc.type'))) continue;
    const pdf = (get('BITSTREAM Download URL') || get('oapen.identifier.downloadUrl')).split('||')[0].trim();
    if (!/^https?:\/\//.test(pdf)) continue;
    const licence = licenceName(get('BITSTREAM License') || get('dc.rights.uri') || get('dc.rights'));
    if (!licence) continue;
    const id = `doab-${get('id') || n}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const subjects = [...new Set([...get('dc.subject.classification').split('||').map((s) => s.split('::').pop().replace(/^(bic|thema)\s+/i, '').replace(/^[A-Z0-9]{1,6}\s+/, '').trim()), ...get('dc.subject.other').split('||').map((s) => s.trim())].filter(Boolean))].slice(0, 12).join('; ');
    const year = get('dc.date.issued').match(/\d{4}/)?.[0];
    const handle = get('dc.identifier.uri').split('||').find((u) => /handle|doabooks/.test(u));
    open.push(`(${q(id)},'academic',${q(get('dc.title'))},${q(names(get('dc.contributor.author')) || names(get('dc.contributor.editor')))},${q(get('dc.publisher').split('||')[0])},${int(year)},${q(get('dc.language').split('||')[0].slice(0, 2).toLowerCase())},${q(subjects)},${q(licence)},${q(clip(get('dc.description.abstract').split('||')[0], 1200))},${q(pdf.replace(/\s+/g, ''))},${q(handle)},${q(get('oapen.identifier.doi').split('||')[0])},${inApp(id, pdf) ? 1 : 0},${q(isbns(get('BITSTREAM ISBN'), get('dc.identifier.isbn'), get('oapen.relation.isbn')))})`);
    n++;
  }
  console.log(`DOAB: ${n} open-access books with a PDF and an open licence`);
}
if (open.length) {
  lines.push(
    'DROP TABLE IF EXISTS open_fts;', 'DROP TABLE IF EXISTS open_books;',
    'CREATE TABLE open_books (id TEXT PRIMARY KEY, kind TEXT, title TEXT NOT NULL, authors TEXT, publisher TEXT, year INTEGER, language TEXT, subjects TEXT, licence TEXT, abstract TEXT, pdf_url TEXT, read_url TEXT, doi TEXT, in_app INTEGER, isbn TEXT);',
    'CREATE INDEX open_books_kind ON open_books(kind);',
  );
  insert('open_books', open);
  console.log(`Open books: ${open.filter((r) => !r.endsWith(',NULL)')).length} of ${open.length} with an ISBN for a cover lookup`);
  lines.push(
    "CREATE VIRTUAL TABLE open_fts USING fts5(title, authors, subjects, abstract, content='open_books', tokenize='unicode61 remove_diacritics 2');",
    "INSERT INTO open_fts(rowid, title, authors, subjects, abstract) SELECT rowid, title, authors, subjects, abstract FROM open_books;",
  );
}
const out = arg('out') ?? 'open.sql';
writeFileSync(out, lines.join('\n') + '\n');
console.log(`written to ${out}`);
