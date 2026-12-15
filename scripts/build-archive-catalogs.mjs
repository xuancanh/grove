/**
 * Build Grove's two regional indexes from the publishers' own metadata. Never fetch or bundle book content.
 * Run with node scripts/build-archive-catalogs.mjs. Pass --cache DIR to reuse downloaded index pages.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

const output = new URL('../src/assets/archives/', import.meta.url);
const cache = process.argv.includes('--cache') ? process.argv[process.argv.indexOf('--cache') + 1] : null;
const fp = 'https://www.fadedpage.com';
const pga = 'https://gutenberg.net.au';

async function source(url, name) {
  const path = cache && join(cache, name);
  let bytes;
  if (path && existsSync(path)) {
    bytes = readFileSync(path);
  } else {
    await pause(600);
    const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw Error(url + ' returned ' + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
    if (path) {
      mkdirSync(cache, { recursive: true });
      writeFileSync(path, bytes);
    }
  }
  const charset = url.startsWith(pga) ? 'windows-1252' : 'utf-8';
  return new TextDecoder(charset).decode(bytes);
}

const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
const tidy = (s) => s.replace(/\s+/g, ' ').trim();
const doc = (html, url = pga) => new JSDOM(html, { url }).window.document;
const name = (s) => s.replace(/^([^,]+),\s*(.+)$/, '$2 $1');
const fpId = (a) => a?.getAttribute('href').match(/showbook\.php\?pid=([A-Z0-9]{8})$/)?.[1];

async function canada() {
  const all = doc(await source(fp + '/allbooks.php', 'faded-list-0.html'), fp);
  const pages = [...all.querySelectorAll('a[href^="/allbooks.php?range="]')].map((a) => new URL(a.href, fp));
  const total = Number(pages[0]?.searchParams.get('n'));
  if (!total) throw Error('Faded Page did not return an index');
  const books = new Map();
  for (const page of pages) {
    const offset = page.searchParams.get('range');
    const table = offset === '0' ? all : doc(await source(page.href, 'faded-list-' + offset + '.html'), fp);
    for (const row of table.querySelectorAll('tr')) {
      const id = fpId(row.querySelector('a[href*="showbook.php"]'));
      if (!id) continue;
      const [author, title, year] = [...row.cells].map(text);
      books.set(id, { id, title, author: name(author), year: Number(year) || undefined });
    }
    table.defaultView.close();
  }
  if (books.size !== total) throw Error('Expected ' + total + ' distinct Faded Page records, received ' + books.size);

  const aliasPage = doc(await source(fp + '/author-map.php', 'fp-aliases.html'), fp);
  const aliases = {};
  for (const a of aliasPage.querySelectorAll('li > a[href*="author="]')) {
    const pseudonyms = [...a.parentElement.querySelectorAll('ul li')].map((li) => name(text(li)));
    if (pseudonyms.length) aliases[name(text(a))] = pseudonyms;
  }
  aliasPage.defaultView.close();

  const popular = doc(await source(fp + '/topdownloads.php?mode=title', 'fp-top.html'), fp);
  const featured = [...popular.querySelectorAll('a[href*="showbook.php"]')].map(fpId);
  popular.defaultView.close();
  return { books, featured, aliases };
}

// The Australian postings index supplies numbered books. Author pages add formats, dates and older,
// unnumbered works. Some postings repeat a book when another format is added, or mistype its bracketed ID.
// The linked file stem identifies the edition across both indexes.
function identity(path) {
  const stem = /^\/ebooks(?:\d+)?\/([a-z]+\d+[ab]?|\d{7})/.exec(path)?.[1];
  if (stem === '1000621' && path.startsWith('/ebooks11/')) return '1100621';
  if (stem === '1100731' && path.includes('/V6/')) return '1100731v6';
  return stem;
}

function filesFor(path) {
  const ext = path.match(/\.(html|txt|epub|pdf|mobi)$/i)?.[1].toLowerCase();
  if (ext === 'epub' && !path.startsWith('/epub-ebooks/')) return {};
  return ext ? { [ext]: path } : {};
}

function indexRows(raw) {
  const books = new Map();
  for (const block of raw.replaceAll('\r', '').split(/(?=^[^\n[]+\[\d{6})/m)) {
    const line = block.split('\n')[0];
    const entry = line.match(/^(?:[a-z]{3}\s*\d{4}\s+)?(.+?)\s*\[\d{6}/i);
    if (!entry) continue;
    const paths = [...block.matchAll(/gutenberg\.net\.au(\/ebooks\d+\/[\w/.]+\.(?:html|txt|pdf))\b/gi)].map((m) => m[1]);
    const id = paths.map(identity).find(Boolean);
    if (!id) continue;
    const description = tidy(block.slice(line.length).replace(/https?:\/\/\S+/g, ''));
    const record = entry[1].replace(/\s+/g, ' ');
    const sep = record.lastIndexOf(',');
    const author = description.match(/\[(?:authors?(?:'s)?(?: full)?(?: names?)?|full name):\s*([^\]]+)\]/i)?.[1]
      ?? (sep < 0 ? '' : record.slice(sep + 1));
    const title = description.match(/\[(?:full )?title:\s*([^\]]+)\]/i)?.[1] ?? (sep < 0 ? record : record.slice(0, sep));
    const files = books.get(id)?.files ?? {};
    for (const path of paths) if (identity(path) === id) Object.assign(files, filesFor(path));
    books.set(id, { id, title: tidy(title), author: tidy(author).replace(/^(?:by\s+)+/i, ''), files });
  }
  return books;
}

async function australianTitles() {
  const authors = new Map();
  for (const letter of ['a', 'b', 'c', 'd-e', 'f-g', 'h-j', 'k-l', 'm', 'n-p', 'q-r', 's', 't', 'u-z']) {
    const file = 'titles-' + letter + '.html';
    const titles = doc(await source(pga + '/' + file, 'pga-' + file));
    for (const a of titles.querySelectorAll('li a[href*="plusfifty-"]')) {
      const author = text(a.closest('li')).slice(text(a).length).match(/^\s*\((.+)\)\s*$/)?.[1];
      const key = a.hash.slice(1);
      if (!key || !author) continue;
      const counts = authors.get(key) ?? new Map();
      counts.set(author, (counts.get(author) ?? 0) + 1);
      authors.set(key, counts);
    }
    titles.defaultView.close();
  }
  return new Map([...authors].map(([key, counts]) => [key, [...counts].sort((a, b) => b[1] - a[1])[0][0]]));
}

// These volumes have no numbered entry, or the HTML is an omnibus with separate e-books.
const volumes = {
  'Anthony-Adverse-Vol-1': ['adverse1', 'Anthony Adverse, Vol. 1', 'Hervey Allen'],
  'Anthony-Adverse-Vol-2': ['adverse2', 'Anthony Adverse, Vol. 2', 'Hervey Allen'],
  'Anthony-Adverse-Vol-3': ['adverse3', 'Anthony Adverse, Vol. 3', 'Hervey Allen'],
  'The-Forsyte-Saga-Volume-1': ['forsyte1', 'The Forsyte Saga, Vol. 1 — The Man of Property', 'John Galsworthy'],
  'The-Forsyte-Saga-Volume-2': ['forsyte2', 'The Forsyte Saga, Vol. 2 — In Chancery', 'John Galsworthy'],
  'The-Forsyte-Saga-Volume-3': ['forsyte3', 'The Forsyte Saga, Vol. 3 — To Let', 'John Galsworthy'],
  'The-South-Pole': ['southpole', 'The South Pole, Vols. 1 and 2', 'Roald Amundsen'],
  'John-Carter-and-the-Giant-of-Mars': ['0600581', 'John Carter and the Giant of Mars', 'Edgar Rice Burroughs'],
  'Skeleton-Men-of-Jupiter': ['0600591', 'Skeleton Men of Jupiter', 'Edgar Rice Burroughs'],
};

function addFormats(books, page, authors) {
  let anchor = '';
  const groups = new Map();
  for (const a of page.querySelectorAll('a')) {
    if (a.name || a.id) anchor = a.name || a.id;
    const path = a.pathname;
    if (a.origin !== pga || !/^\/(?:ebooks\d*\/|(?:epub|mobi)-ebooks\/)/.test(path)) continue;
    const el = a.closest('li, p, td');
    if (!el) continue;
    const group = groups.get(el) ?? { anchor, links: [] };
    group.links.push(path);
    groups.set(el, group);
  }
  for (const [el, { anchor, links }] of groups) {
    const ids = new Set(links.map(identity).filter(Boolean));
    const heading = text(el).split(/(?:--|==|\s)(?:HTML|HTM|Text|PDF|EPUB)\b/i)[0].replace(/[-\s=]+$/, '');
    const year = Number(heading.match(/\((\d{4})\)/)?.[1]);
    const title = heading.replace(/\s*\(\d{4}\)\s*$/, '');
    // Several series share one list item. Each EPUB/MOBI belongs to the preceding numbered edition.
    let current = ids.size === 1 ? [...ids][0] : null;
    for (const path of links) {
      const volume = volumes[path.split('/').at(-1).split('--')[0]];
      current = identity(path) ?? current;
      const id = volume?.[0] ?? current;
      if (!id || path.endsWith('/contents.html')) continue;
      const book = books.get(id) ?? { id, title: volume?.[1] ?? title, author: volume?.[2] ?? authors.get(anchor) ?? '', files: {} };
      if (!book.author) book.author = authors.get(anchor) ?? '';
      if (year && year < 2026 && ids.size === 1) book.year = year;
      Object.assign(book.files, filesFor(path));
      books.set(id, book);
    }
  }
}

// The official author index and edition title pages resolve mistakes in gutindex_aus.txt,
// missing bylines and multi-volume titles sharing a single paragraph on the author page.
function reconcile(books) {
  for (const [id, title] of Object.entries({
    '1305571': 'Short Stories Volume 4', '0700281': 'The Winter Murder Case', '0200771': 'Collected Essays',
    '1700981': 'The Three Snails', '1700971': 'Saul and the Spinster', '0800231': 'The Garden Party and Other Stories',
    '1202341': 'Enoch Strone (Master of Men)', '0601311': 'Darkness and the Light', '1402061': 'The Grey Woman (Sinister House)',
    '2000721': 'Humorous Verses', '2000711': 'Popular Verses',
    '1100731': 'Pictorial History of the Second World War, Vols. 1–5', '1100731v6': 'Pictorial History of the Second World War, Vol. 6',
    fr100260: 'The Star-Chamber - An Historical Romance Vol 2', e00111a: 'The South Pole, Vol. 1', e00111b: 'The South Pole, Vol. 2',
    n00009: 'The Inheritors', n00010: 'Romance', n00008: 'The Fifth Queen', n00011: 'Privy Seal', n00007: 'The Fifth Queen Crowned',
    e00038: 'Discoveries in Australia, Vol. 1', e00039: 'Discoveries in Australia, Vol. 2',
    e00102: "The Workingman's Paradise: An Australian Labour Novel",
  })) books.get(id).title = title;
  for (const [id, author] of Object.entries({
    '1300291': 'Anonymous', '0601181': 'H P Lovecraft',
    '2100281': 'Kathleen Ainslie', '0200411': 'Gregory Blaxland', '1300231': 'G K Chesterton and W Robertson Nicoll',
    '1100731v6': 'W. Wise', n00009: 'Joseph Conrad and Ford Madox Ford', n00010: 'Joseph Conrad and Ford Madox Ford',
    e00102: 'William Lane', fr100119: 'Elia W Peattie',
  })) books.get(id).author = author;
  // Dead duplicate link, then reissued copies for which the other entry has every format.
  for (const id of ['2000661', '0608491', '0601791', 'fr100297']) books.delete(id);
  // Files in the posting log that are missing from the author index and returned HTTP 404.
  // Keep a book if another edition format is still available.
  const unavailable = new Set([
    '1401731h.html', '1306621h.html', '1306551h.html', '1305971h.html', '1305961h.html', '1305931h.html',
    '1305911h.html', '1305901h.html', '1305771h.html', '1305731h.html', '1305721h.html', '1100831h.html',
    '1100031p.html', '0800811h.html', '0700551.txt', '0700211h.html', '0700201h.html', '0609041h.html',
    '0608731.txt', '0604241.txt', '0604231.txt', '0601341.txt', '0601341h.html', '0601091.txt',
    '0601081.txt', '0601041.txt', '0601001.txt', '0600991.txt', '0600731.txt', '0600081p.pdf',
    '0501041p.pdf', '0501001p.pdf', '0300071p.pdf', '0500991p.pdf', '0500701p.pdf',
  ]);
  for (const [id, book] of books) {
    for (const [format, path] of Object.entries(book.files)) {
      if (unavailable.has(path.split('/').at(-1))) delete book.files[format];
    }
    if (!Object.keys(book.files).length) books.delete(id);
  }
}

async function australia() {
  const books = indexRows(await source(pga + '/gutindex_aus.txt', 'pga-gutindex_aus.txt'));
  const authors = await australianTitles();
  for (const [key, author] of Object.entries({
    ainsliek: 'William Harrison Ainsworth', bennette: 'Emerson Bennett', brontea: 'Anne Brontë',
    buckcn: 'Charles Neville Buck', carroll: 'Lewis Carroll', eliotg: 'George Eliot', ellises: 'Edward S Ellis',
    richardsonj: 'John Richardson', swift: 'Jonathan Swift',
  })) authors.set(key, author);
  for (const group of ['a-m', 'n-z']) {
    const file = 'plusfifty-' + group + '.html';
    const page = doc(await source(pga + '/' + file, 'pga-' + file));
    addFormats(books, page, authors);
    page.defaultView.close();
  }
  reconcile(books);
  const home = doc(await source(pga + '/', 'pga-home.html'));
  const featured = [...home.querySelectorAll('a[href^="/ebooks"]')].filter((a) => a.closest('li') && text(a.closest('li')).includes(' by ')).map((a) => identity(a.pathname));
  home.defaultView.close();
  return { books, featured };
}

function writeCatalog(key, { books, featured, aliases = {} }) {
  const rows = [...new Set([...featured, ...books.keys()])].map((id) => books.get(id)).filter(Boolean);
  if (!featured.length || !rows.length) throw Error('Missing source index or featured books for ' + key);
  const links = new Set();
  for (const book of rows) {
    if (!book.title || !book.author || (book.files && !Object.keys(book.files).length)) throw Error('Incomplete record ' + book.id);
    for (const path of Object.values(book.files ?? {})) {
      if (links.has(path)) throw Error('Repeated book link ' + path);
      links.add(path);
    }
  }
  const content = '{\n"aliases": ' + JSON.stringify(aliases) + ',\n"books": [\n' +
    rows.map((row) => JSON.stringify(row)).join(',\n') + '\n]}\n';
  mkdirSync(output, { recursive: true });
  writeFileSync(new URL(key + '.json', output), content);
  console.log(key, rows.length, 'books,', Object.keys(aliases).length, 'names with aliases');
  return { count: rows.length, samples: rows.slice(0, 5).map((r) => r.title) };
}

const summaries = {
  'faded-page': writeCatalog('faded-page', await canada()),
  'gutenberg-australia': writeCatalog('gutenberg-australia', await australia()),
};
writeFileSync(new URL('summary.json', output), JSON.stringify(summaries, null, 2) + '\n');
