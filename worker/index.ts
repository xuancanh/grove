/**
 * Grove on Cloudflare Workers: serves the built app (static assets, SPA fallback) and the reading API.
 *
 *   GET /api/papers/:id/pdf            a catalog document's PDF (papers and open books). Fetched from the catalog's
 *                                      own sources only; openly licensed files are kept in R2, others are cached at
 *                                      the edge. ?download=1 sends it as an attachment.
 *   GET /api/books/search?q=&lang=&shelf=&page=
 *                                      search the server's index of Project Gutenberg (D1, full-text).
 *   GET /api/books/:pg                 one book's catalogue entry.
 *   GET /api/books/:pg/text            the book's plain text (for the in-app reader), kept in R2 after first use.
 *   GET /api/books/:pg/epub            the EPUB, kept in R2 after first use, sent as a download.
 *   GET /api/se/search?q=&subject=&page=   search Standard Ebooks (D1).
 *   GET /api/se/text?slug=             a Standard Ebooks book's chapters (XHTML), built once from its CC0 source
 *                                      repository on GitHub and kept in R2. (Standard Ebooks asks AI agents not to
 *                                      fetch its /text and /downloads pages; readers download from their site.)
 *   GET /api/open/search?q=&kind=&page=  search open textbooks and open-access books (D1).
 *   GET /api/open/:id                  one open book's entry; /api/open/:id/pdf its PDF, kept in R2 (all open licences).
 *   GET /api/define?word=              dictionary entry from Open English WordNet (CC BY 4.0), held in D1.
 *   GET /api/cover/:kind/:id           a book's cover (kind pg | se | open | doc), fetched once from its own source and
 *                                      kept in R2; a miss is remembered too, so the source is not asked again and again.
 *   GET /api/library/*                 the interview library (catalog, articles, connecting an account): through the
 *                                      LIBRARY service binding only, see worker/library.ts. Article text is never
 *                                      cached, logged or stored here.
 *
 *   POST /api/import {url}             a book or paper from a link the reader pasted, streamed to their browser
 *                                      (worker/import.ts, which lists what keeps it from being an open proxy).
 *
 * No other route fetches an address a visitor supplies: PDFs come from the bundled catalog and book files from
 * gutenberg.org's own cache paths for a numeric id. Gutenberg's texts are public domain
 * in the US and may be redistributed; keeping them in R2 means each file is fetched from Gutenberg once, not once
 * per reader. Reading state and notes stay in the browser.
 */
import { unzipSync, strFromU8 } from 'fflate';
import catalog from '../src/assets/papers.json';
import { importLink, type RateLimit } from './import';
import { library, type LibraryEnv } from './library';

interface R2Object { body: ReadableStream; uploaded: Date; httpMetadata?: { contentType?: string } }
interface R2Bucket {
  get(key: string): Promise<R2Object | null>;
  put(key: string, value: ArrayBuffer | string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
}
interface D1Statement { bind(...values: unknown[]): D1Statement; all<T>(): Promise<{ results: T[] }>; first<T>(): Promise<T | null> }
interface D1Database { prepare(sql: string): D1Statement }
interface Env extends LibraryEnv { ASSETS: { fetch(request: Request): Promise<Response> }; FILES?: R2Bucket; CATALOG?: D1Database; IMPORT_LIMIT?: RateLimit }
interface Ctx { waitUntil(promise: Promise<unknown>): void }

interface Doc { id: string; pdfSource?: string; pdfAlternates?: string[]; redistributable?: boolean; cover?: string }
const docs = new Map((catalog.papers as Doc[]).filter((p) => p.pdfSource).map((p) => [p.id, p]));
// Old ids of merged entries keep serving the entry's PDF (cached links, downloads, offline copies).
for (const [from, to] of Object.entries((catalog as { aliases?: Record<string, string> }).aliases ?? {})) { const d = docs.get(to); if (d) docs.set(from, d); }
const docCovers = new Map((catalog.papers as Doc[]).filter((p) => p.cover).map((p) => [p.id, p.cover!]));
const MAX_BYTES = 80 * 1024 * 1024;
const DAY = 86_400;
const UA = 'Mozilla/5.0 (compatible; GroveReader/1.0; reading app)';

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/api/import') return importLink(request, env.IMPORT_LIMIT);
    if (path.startsWith('/api/') && request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Method not allowed');
    if (path.startsWith('/api/library/')) return library(request, url, env, ctx);
    let m = /^\/api\/papers\/([a-z0-9-]{1,80})\/pdf$/.exec(path);
    if (m) return docPdf(m[1], url.searchParams.has('download'), env, ctx);
    if (path === '/api/books/search') return bookSearch(url, env);
    m = /^\/api\/books\/(\d{1,6})(?:\/(text|epub|epub-lite))?$/.exec(path);
    if (m) return m[2] ? bookFile(+m[1], m[2] as 'text' | 'epub' | 'epub-lite', env, ctx) : bookInfo(+m[1], env);
    if (path === '/api/se/search') return seSearch(url, env);
    if (path === '/api/se/text') return seText(url.searchParams.get('slug') ?? '', env, ctx);
    if (path === '/api/open/search') return openSearch(url, env);
    if (path === '/api/define') return define(url.searchParams.get('word') ?? '', env);
    m = /^\/api\/open\/((?:otl|doab)-[a-z0-9-]{1,60})(\/pdf)?$/.exec(path);
    if (m) return m[2] ? openPdf(m[1], url.searchParams.has('download'), env, ctx) : openInfo(m[1], env);
    m = /^\/api\/cover\/(pg|se|open|doc)\/([a-z0-9_-]{1,200})$/.exec(path);
    if (m) return cover(m[1] as CoverKind, m[2], env, ctx);
    if (path.startsWith('/api/')) return text(404, 'Not found');
    return withScriptNonce(await page(request, path, env));
  },
};

/** Built files. A name that is not in this version belongs to another one: during a deploy, edges serve both for a while. */
const FILES = /^\/(?:assets|guides|icons|covers)\/|^\/(?:sw|sw-heal|recover|workbox-[\w-]+)\.js$|^\/(?:glossary\.json|manifest\.webmanifest)$/;

/** A built file, or the app's page for every other address (the app routes it). */
async function page(request: Request, path: string, env: Env): Promise<Response> {
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 404) return res;
  if (FILES.test(path)) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  return env.ASSETS.fetch(new Request(new URL('/', request.url), request));
}

/**
 * Cloudflare's bot checks (JavaScript Detections) inject an inline script into every HTML page. Its text carries the
 * request's ray id, so no hash can allow it, and Grove's CSP forbids inline script. Cloudflare reads a nonce from the
 * page's CSP header and stamps it on the script it injects, so each HTML response gets a fresh one. Grove's own code
 * never uses the nonce: its scripts stay allowed only by 'self' and the listed hosts.
 */
function withScriptNonce(res: Response): Response {
  const csp = res.headers.get('content-security-policy');
  if (!csp || !(res.headers.get('content-type') ?? '').includes('text/html')) return res;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...bytes));
  const out = new Response(res.body, res);
  out.headers.set('content-security-policy', csp.replace(/(^|;\s*)script-src /, `$1script-src 'nonce-${nonce}' `));
  return out;
}

// ── catalog PDFs (papers and open books) ──

async function docPdf(id: string, download: boolean, env: Env, ctx: Ctx): Promise<Response> {
  const doc = docs.get(id);
  if (!doc) return text(404, 'No PDF for this document');
  const list = [doc.pdfSource!, ...(doc.pdfAlternates ?? [])];
  const headers = pdfHeaders(id, download);

  // Openly licensed files live in R2 for good; everything else is cached at the edge.
  const r2Key = `docs/${doc.id}.pdf`;
  if (doc.redistributable && env.FILES) {
    const stored = await env.FILES.get(r2Key);
    if (stored) return new Response(stored.body, { headers });
  }
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`https://grove-cache.internal/papers/${doc.id}.pdf?src=${encodeURIComponent(list.join(' '))}`);
  const hit = await cache.match(key);
  if (hit) return download ? new Response(hit.body, { headers }) : hit;

  // Try each copy in turn; some hosts refuse fetches from Cloudflare (526/530) or rate-limit them.
  let body: ArrayBuffer | null = null;
  let problem = 'No copy answered';
  for (const source of list) {
    const got = await fetchPdf(source);
    if (got instanceof ArrayBuffer) { body = got; break; }
    problem = got;
  }
  if (!body) return text(502, problem);

  if (doc.redistributable && env.FILES) ctx.waitUntil(env.FILES.put(r2Key, body, { httpMetadata: { contentType: 'application/pdf' } }));
  const response = new Response(body, { headers: pdfHeaders(id, false) });
  ctx.waitUntil(cache.put(key, response.clone()));
  return download ? new Response(body, { headers }) : response;
}

const pdfHeaders = (id: string, download: boolean) => ({
  'Content-Type': 'application/pdf',
  'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${id}.pdf"`,
  'Cache-Control': `public, max-age=${30 * DAY}`,
  'X-Content-Type-Options': 'nosniff',
});

async function fetchPdf(source: string): Promise<ArrayBuffer | string> {
  let body: ArrayBuffer;
  // A host can stall halfway through the file, so the limit and the catch cover the body too; the next copy is then tried.
  try {
    const upstream = await fetch(source, { redirect: 'follow', signal: AbortSignal.timeout(25_000), headers: { 'User-Agent': UA, Accept: 'application/pdf,*/*;q=0.8' } });
    if (!upstream.ok) return `The host answered ${upstream.status}`;
    if (Number(upstream.headers.get('content-length') ?? 0) > MAX_BYTES) return 'The PDF is too large';
    body = await upstream.arrayBuffer();
  } catch {
    return 'The host did not answer in time';
  }
  const head = new TextDecoder().decode(new Uint8Array(body, 0, Math.min(1024, body.byteLength)));
  if (!head.includes('%PDF-')) return 'The host did not return a PDF';
  if (body.byteLength > MAX_BYTES) return 'The PDF is too large';
  return body;
}

// ── Project Gutenberg: the server's own index, and book files kept in R2 ──

interface BookRow { id: number; title: string; authors: string | null; language: string | null; subjects: string | null; shelves: string | null; issued: string | null; rank: number | null }

/** Turns free text into a safe FTS5 query: every word must match, as a prefix. */
const ftsQuery = (q: string) =>
  q.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 8).map((w) => `"${w}"*`).join(' ');

async function bookSearch(url: URL, env: Env): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  const q = ftsQuery(url.searchParams.get('q') ?? '');
  const lang = (url.searchParams.get('lang') ?? 'en').slice(0, 5);
  const shelf = (url.searchParams.get('shelf') ?? '').slice(0, 60);
  const page = Math.max(0, Math.min(50, Number(url.searchParams.get('page') ?? 0) || 0));
  const size = 30;
  const langClause = lang === 'any' ? '' : 'AND b.language = ?';
  const langArgs = lang === 'any' ? [] : [lang];
  let rows: BookRow[];
  if (q) {
    rows = (await env.CATALOG.prepare(
      `SELECT b.* FROM pg_fts JOIN pg_books b ON b.id = pg_fts.rowid WHERE pg_fts MATCH ? ${langClause}
       ORDER BY (b.rank IS NULL), b.rank, bm25(pg_fts, 8.0, 4.0, 1.0, 1.0) LIMIT ? OFFSET ?`,
    ).bind(q, ...langArgs, size + 1, page * size).all<BookRow>()).results;
  } else if (shelf) {
    rows = (await env.CATALOG.prepare(
      `SELECT b.* FROM pg_books b WHERE (b.shelves LIKE ? OR b.subjects LIKE ?) ${langClause}
       ORDER BY (b.rank IS NULL), b.rank, b.id LIMIT ? OFFSET ?`,
    ).bind(`%${shelf}%`, `%${shelf}%`, ...langArgs, size + 1, page * size).all<BookRow>()).results;
  } else {
    rows = (await env.CATALOG.prepare(
      `SELECT b.* FROM pg_books b WHERE b.rank IS NOT NULL ${langClause} ORDER BY b.rank LIMIT ? OFFSET ?`,
    ).bind(...langArgs, size + 1, page * size).all<BookRow>()).results;
  }
  return json({ books: rows.slice(0, size), more: rows.length > size }, 300);
}

async function bookInfo(id: number, env: Env): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  const row = await env.CATALOG.prepare('SELECT * FROM pg_books WHERE id = ?').bind(id).first<BookRow>();
  return row ? json(row, DAY) : text(404, 'No such book');
}

/**
 * `epub-lite` is Gutenberg's EPUB without images (often a few hundred KB instead of tens of MB): what the app imports
 * into its reader. `epub` (with images) is the download.
 */
async function bookFile(id: number, kind: 'text' | 'epub' | 'epub-lite', env: Env, ctx: Ctx): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  // Only books in the index: the id must be a real Gutenberg text, never an arbitrary path.
  const row = await env.CATALOG.prepare('SELECT id, title FROM pg_books WHERE id = ?').bind(id).first<{ id: number; title: string }>();
  if (!row) return text(404, 'No such book');
  const type = kind === 'text' ? 'text/plain; charset=utf-8' : 'application/epub+zip';
  const name = `${row.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 60).replace(/\s+/g, '-') || `book-${id}`}.${kind === 'text' ? 'txt' : 'epub'}`;
  const lite = kind === 'epub-lite';
  const headers = {
    'Content-Type': type,
    'Content-Disposition': `${kind === 'epub' ? 'attachment' : 'inline'}; filename="${name}"`,
    'Cache-Control': `public, max-age=${7 * DAY}`,
    'X-Content-Type-Options': 'nosniff',
  };
  const key = `gutenberg/${id}${lite ? '-lite' : ''}.${kind === 'text' ? 'txt' : 'epub'}`;
  const stored = await env.FILES?.get(key);
  if (stored) return new Response(stored.body, { headers });

  const sources = kind === 'text'
    ? [`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, `https://www.gutenberg.org/ebooks/${id}.txt.utf-8`]
    : lite
      ? [`https://www.gutenberg.org/cache/epub/${id}/pg${id}.epub`, `https://www.gutenberg.org/ebooks/${id}.epub.noimages`]
      : [`https://www.gutenberg.org/cache/epub/${id}/pg${id}-images-3.epub`, `https://www.gutenberg.org/ebooks/${id}.epub3.images`];
  for (const source of sources) {
    try {
      const upstream = await fetch(source, { redirect: 'follow', headers: { 'User-Agent': UA } });
      if (!upstream.ok) continue;
      const body = await upstream.arrayBuffer();
      if (body.byteLength < 200 || body.byteLength > MAX_BYTES) continue;
      if (kind !== 'text' && new Uint8Array(body, 0, 2).join() !== '80,75') continue; // a zip starts with "PK"
      if (env.FILES) ctx.waitUntil(env.FILES.put(key, body, { httpMetadata: { contentType: type } }));
      return new Response(body, { headers });
    } catch { /* next source */ }
  }
  return text(502, 'Project Gutenberg did not return this book');
}

// ── Standard Ebooks ──

interface SeRow { slug: string; title: string; authors: string | null; words: number | null; subjects: string | null }

async function seSearch(url: URL, env: Env): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  const q = ftsQuery(url.searchParams.get('q') ?? '');
  const subject = (url.searchParams.get('subject') ?? '').slice(0, 40);
  const page = Math.max(0, Math.min(60, Number(url.searchParams.get('page') ?? 0) || 0));
  const size = 30;
  const rows = q
    ? (await env.CATALOG.prepare('SELECT b.* FROM se_fts JOIN se_books b ON b.rowid = se_fts.rowid WHERE se_fts MATCH ? ORDER BY bm25(se_fts, 8.0, 4.0, 1.0) LIMIT ? OFFSET ?')
      .bind(q, size + 1, page * size).all<SeRow>()).results
    : (await env.CATALOG.prepare(`SELECT * FROM se_books ${subject ? 'WHERE subjects LIKE ?' : ''} ORDER BY rowid LIMIT ? OFFSET ?`)
      .bind(...(subject ? [`%${subject}%`] : []), size + 1, page * size).all<SeRow>()).results;
  return json({ books: rows.slice(0, size), more: rows.length > size }, 600);
}

/** The book's chapters in reading order, from its source repository (one zip from GitHub), kept in R2 as JSON. */
async function seText(slug: string, env: Env, ctx: Ctx): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+){1,3}$/.test(slug)) return text(400, 'Bad book');
  const row = await env.CATALOG.prepare('SELECT slug FROM se_books WHERE slug = ?').bind(slug).first<{ slug: string }>();
  if (!row) return text(404, 'No such book');
  const key = `se/${slug.replace(/\//g, '_')}.json`;
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${7 * DAY}` };
  const stored = await env.FILES?.get(key);
  if (stored) return new Response(stored.body, { headers });

  const repo = slug.replace(/\//g, '_');
  let zip: Uint8Array;
  try {
    const r = await fetch(`https://github.com/standardebooks/${repo}/archive/HEAD.zip`, { redirect: 'follow', headers: { 'User-Agent': UA } });
    if (!r.ok) return text(502, `GitHub answered ${r.status}`);
    zip = new Uint8Array(await r.arrayBuffer());
  } catch {
    return text(502, 'GitHub did not answer');
  }
  const files = unzipSync(zip, { filter: (f) => /\/src\/epub\/(content\.opf|text\/[^/]+\.xhtml)$/.test(f.name) });
  const name = (end: string) => Object.keys(files).find((k) => k.endsWith(end));
  const opfName = name('/src/epub/content.opf');
  if (!opfName) return text(502, 'This book has no source package');
  const opf = strFromU8(files[opfName]);
  // Attribute order varies between packages: read id and href from each <item> separately.
  const hrefs = new Map([...opf.matchAll(/<item\b[^>]*>/g)].map((m) => [m[0].match(/\bid="([^"]+)"/)?.[1] ?? '', m[0].match(/\bhref="([^"]+)"/)?.[1] ?? '']));
  const skip = /^(titlepage|imprint|halftitlepage|colophon|uncopyright|toc|loi|endnotes)\b/;
  const chapters = [...opf.matchAll(/<itemref [^>]*idref="([^"]+)"/g)]
    .map((m) => hrefs.get(m[1]) ?? '')
    .filter((h) => h.startsWith('text/') && !skip.test(h.slice(5)))
    .map((h) => ({ file: h.slice(5), xhtml: files[name(`/src/epub/${h}`) ?? '']?.length ? strFromU8(files[name(`/src/epub/${h}`)!]) : '' }))
    .filter((c) => c.xhtml);
  if (!chapters.length) return text(502, 'Could not read this book\'s chapters');
  const body = JSON.stringify({ slug, chapters });
  if (env.FILES) ctx.waitUntil(env.FILES.put(key, body, { httpMetadata: { contentType: 'application/json' } }));
  return new Response(body, { headers });
}

// ── open textbooks and open-access books ──

interface OpenRow { id: string; kind: string; title: string; authors: string | null; publisher: string | null; year: number | null; language: string | null; subjects: string | null; licence: string | null; abstract: string | null; pdf_url: string | null; read_url: string | null; doi: string | null; in_app: number }

async function openSearch(url: URL, env: Env): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  const q = ftsQuery(url.searchParams.get('q') ?? '');
  const kind = url.searchParams.get('kind') === 'textbook' ? 'textbook' : url.searchParams.get('kind') === 'academic' ? 'academic' : '';
  const lang = (url.searchParams.get('lang') ?? 'en').slice(0, 2);
  const page = Math.max(0, Math.min(60, Number(url.searchParams.get('page') ?? 0) || 0));
  const size = 30;
  const where = [kind ? 'b.kind = ?' : '', lang !== 'an' ? 'b.language = ?' : ''].filter(Boolean);
  const args = [...(kind ? [kind] : []), ...(lang !== 'an' ? [lang] : [])];
  const cols = 'b.id, b.kind, b.title, b.authors, b.publisher, b.year, b.subjects, b.licence, substr(b.abstract, 1, 320) AS abstract, b.in_app AS pdf, b.pdf_url, b.read_url';
  const rows = q
    ? (await env.CATALOG.prepare(`SELECT ${cols} FROM open_fts JOIN open_books b ON b.rowid = open_fts.rowid WHERE open_fts MATCH ? ${where.map((w) => `AND ${w}`).join(' ')} ORDER BY bm25(open_fts, 8.0, 3.0, 2.0, 1.0) LIMIT ? OFFSET ?`)
      .bind(q, ...args, size + 1, page * size).all()).results
    : (await env.CATALOG.prepare(`SELECT ${cols} FROM open_books b ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY b.in_app DESC, (b.kind = 'textbook') DESC, b.year DESC LIMIT ? OFFSET ?`)
      .bind(...args, size + 1, page * size).all()).results;
  return json({ books: rows.slice(0, size), more: rows.length > size }, 600);
}

async function openInfo(id: string, env: Env): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  const row = await env.CATALOG.prepare('SELECT * FROM open_books WHERE id = ?').bind(id).first<OpenRow>();
  return row ? json(row, DAY) : text(404, 'No such book');
}

/** Every book in this index carries an open licence, so its PDF is kept in R2 after the first fetch. */
async function openPdf(id: string, download: boolean, env: Env, ctx: Ctx): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The book index is not available here');
  const row = await env.CATALOG.prepare('SELECT id, pdf_url, in_app FROM open_books WHERE id = ?').bind(id).first<{ id: string; pdf_url: string | null; in_app: number }>();
  if (!row?.pdf_url || !row.in_app) return text(404, 'This publisher does not let Grove fetch the PDF; open it on their site');
  const headers = pdfHeaders(id, download);
  const key = `open/${id}.pdf`;
  const stored = await env.FILES?.get(key);
  if (stored) return new Response(stored.body, { headers });
  let upstream: Response;
  try {
    upstream = await fetch(row.pdf_url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'application/pdf,*/*;q=0.8' } });
  } catch {
    return text(502, 'The publisher did not answer');
  }
  if (!upstream.ok || !upstream.body) return text(502, `The publisher answered ${upstream.status}`);
  const length = Number(upstream.headers.get('content-length') ?? 0);
  if (length > 300 * 1024 * 1024) return text(502, 'The PDF is too large');
  // Large books stream straight through; the copy for R2 streams alongside when the size is known.
  const type = upstream.headers.get('content-type') ?? '';
  if (length && env.FILES && /pdf|octet-stream/i.test(type)) {
    const [toReader, toStore] = upstream.body.tee();
    const fixed = new FixedLengthStream(length);
    ctx.waitUntil(toStore.pipeTo(fixed.writable));
    ctx.waitUntil(env.FILES.put(key, fixed.readable as unknown as ArrayBuffer, { httpMetadata: { contentType: 'application/pdf' } }).catch(() => undefined));
    return new Response(toReader, { headers });
  }
  const body = await upstream.arrayBuffer();
  if (!new TextDecoder().decode(new Uint8Array(body, 0, Math.min(1024, body.byteLength))).includes('%PDF-')) return text(502, 'The publisher did not return a PDF');
  if (env.FILES) ctx.waitUntil(env.FILES.put(key, body, { httpMetadata: { contentType: 'application/pdf' } }));
  return new Response(body, { headers });
}

// ── covers ──

type CoverKind = 'pg' | 'se' | 'open' | 'doc';
const COVER_MAX = 2 * 1024 * 1024;
/** How long a remembered miss stands before the source is asked again (a cover may be added later). */
const COVER_RETRY = 30 * DAY * 1000;

/**
 * Where a book's cover may come from, worked out from Grove's own data only (the D1 row, the bundled catalog, or a
 * fixed Gutenberg path for a numeric id), never from the request. An empty list means the book has no known cover.
 */
async function coverSources(kind: CoverKind, id: string, env: Env): Promise<string[] | null> {
  if (kind === 'doc') {
    const url = docCovers.get(id);
    return url ? [url] : null;
  }
  if (!env.CATALOG) return null;
  if (kind === 'pg') {
    if (!/^\d{1,6}$/.test(id)) return null;
    const row = await env.CATALOG.prepare('SELECT id FROM pg_books WHERE id = ?').bind(+id).first<{ id: number }>();
    return row ? [`https://www.gutenberg.org/cache/epub/${row.id}/pg${row.id}.cover.medium.jpg`] : null;
  }
  if (kind === 'se') {
    // Grove's ids for Standard Ebooks write the slug's slashes as underscores (no slug contains one).
    const row = await env.CATALOG.prepare('SELECT cover FROM se_books WHERE slug = ?').bind(id.replace(/_/g, '/')).first<{ cover: string | null }>();
    if (!row) return null;
    // standardebooks.org refuses requests from Cloudflare's network; the same cover art is in the book's CC0 source
    // repository on GitHub (without the title lettering), so that is the fallback.
    const repo = id.replace(/[^a-z0-9_-]/g, '');
    return [
      ...(row.cover && /^\/images\/covers\/[a-z0-9_-]+\/[0-9a-f]+\/cover\.jpg$/.test(row.cover) ? [`https://standardebooks.org${row.cover}`] : []),
      `https://raw.githubusercontent.com/standardebooks/${repo}/master/images/cover.jpg`,
    ];
  }
  if (!/^(otl|doab)-[a-z0-9-]{1,60}$/.test(id)) return null;
  const row = await env.CATALOG.prepare('SELECT isbn FROM open_books WHERE id = ?').bind(id).first<{ isbn: string | null }>();
  if (!row) return null;
  // Open Library asks for no bulk downloads: one lookup per ISBN, only when a reader first sees the book.
  return (row.isbn ?? '').split(' ').filter((i) => /^\d{9}[\dX]$|^\d{13}$/.test(i)).slice(0, 3)
    .map((i) => `https://covers.openlibrary.org/b/isbn/${i}-M.jpg?default=false`);
}

/** The image's type from its first bytes: JPEG, PNG, GIF, WebP or AVIF only (never SVG, which can carry script). */
function imageType(body: ArrayBuffer): string | null {
  const b = new Uint8Array(body, 0, Math.min(12, body.byteLength));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  if (String.fromCharCode(...b.slice(4, 8)) === 'ftyp' && /^avi[fs]$/.test(String.fromCharCode(...b.slice(8, 12)))) return 'image/avif';
  return null;
}

/** One source: the image, `missing` when the host says it has none, or `failed` for errors worth retrying later. */
async function fetchCover(source: string): Promise<{ body: ArrayBuffer; type: string } | 'missing' | 'failed'> {
  let upstream: Response;
  try {
    upstream = await fetch(source, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'image/*' } });
  } catch {
    return 'failed';
  }
  if (upstream.status === 404 || upstream.status === 410) return 'missing';
  if (!upstream.ok) return 'failed';
  if (!/^image\//i.test(upstream.headers.get('content-type') ?? '') || Number(upstream.headers.get('content-length') ?? 0) > COVER_MAX) return 'missing';
  const body = await upstream.arrayBuffer();
  const type = imageType(body);
  // Under 1 KB is a placeholder pixel or a broken file, not a cover.
  return type && body.byteLength >= 1024 && body.byteLength <= COVER_MAX ? { body, type } : 'missing';
}

async function cover(kind: CoverKind, id: string, env: Env, ctx: Ctx): Promise<Response> {
  const key = `covers/${kind}/${id}`;
  const stored = await env.FILES?.get(key);
  if (stored) {
    const type = stored.httpMetadata?.contentType ?? '';
    if (type.startsWith('image/')) return coverResponse(stored.body, type);
    if (Date.now() - stored.uploaded.getTime() < COVER_RETRY) return noCover();
  }
  const sources = await coverSources(kind, id, env);
  if (!sources) return text(404, 'No such book');
  if (!sources.length) return noCover();
  let failed = false;
  for (const source of sources) {
    const got = await fetchCover(source);
    if (got === 'failed') { failed = true; continue; }
    if (got === 'missing') continue;
    if (env.FILES) ctx.waitUntil(env.FILES.put(key, got.body, { httpMetadata: { contentType: got.type } }));
    return coverResponse(got.body, got.type);
  }
  // Remember a miss only when every source answered that it has none, not when one was down or rate-limiting.
  if (failed) return text(502, 'The cover source did not answer');
  if (env.FILES) ctx.waitUntil(env.FILES.put(key, 'none', { httpMetadata: { contentType: 'text/plain' } }));
  return noCover();
}

const coverResponse = (body: ReadableStream | ArrayBuffer, type: string) =>
  new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': `public, max-age=${30 * DAY}`, 'X-Content-Type-Options': 'nosniff' } });
/** Browsers keep the miss for a day, so a page of results does not ask again on every visit. */
const noCover = () =>
  new Response('No cover', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': `public, max-age=${DAY}` } });

// ── dictionary ──

/** The word as written, then likely base forms (replicas → replica, committed → commit, easier → easy). */
function baseForms(raw: string): string[] {
  const w = raw.toLowerCase().normalize('NFKC').replace(/[“”"'’‘()[\]{},.;:!?]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!w) return [];
  const out = [w, w.replace(/-/g, ' '), w.replace(/ /g, '-')];
  const add = (s: string) => { if (s.length > 1) out.push(s); };
  if (!w.includes(' ')) {
    if (w.endsWith('ies')) add(`${w.slice(0, -3)}y`);
    if (w.endsWith('es')) add(w.slice(0, -2));
    if (w.endsWith('s') && !w.endsWith('ss')) add(w.slice(0, -1));
    if (w.endsWith('ing')) { add(w.slice(0, -3)); add(`${w.slice(0, -3)}e`); add(w.slice(0, -4)); }
    if (w.endsWith('ed')) { add(w.slice(0, -2)); add(w.slice(0, -1)); add(w.slice(0, -3)); if (w.endsWith('ied')) add(`${w.slice(0, -3)}y`); }
    if (w.endsWith('er')) { add(w.slice(0, -2)); add(w.slice(0, -1)); if (w.endsWith('ier')) add(`${w.slice(0, -3)}y`); }
    if (w.endsWith('est')) { add(w.slice(0, -3)); add(w.slice(0, -2)); }
    if (w.endsWith('ly')) add(w.slice(0, -2));
  } else {
    // Phrases: also try the phrase with its last word reduced ("leader elections" → "leader election").
    const parts = w.split(' ');
    const last = parts.pop()!;
    if (last.endsWith('s') && !last.endsWith('ss')) add(`${parts.join(' ')} ${last.slice(0, -1)}`);
  }
  return [...new Set(out)].slice(0, 12);
}

async function define(word: string, env: Env): Promise<Response> {
  if (!env.CATALOG) return text(503, 'The dictionary is not available here');
  const forms = baseForms(word);
  if (!forms.length) return text(400, 'No word');
  const rows = (await env.CATALOG.prepare(`SELECT word, data FROM wn_words WHERE word IN (${forms.map(() => '?').join(',')})`).bind(...forms).all<{ word: string; data: string }>()).results;
  const best = forms.map((f) => rows.find((r) => r.word === f)).find(Boolean);
  if (!best) return json({ found: false, tried: forms }, DAY);
  return json({ found: true, ...JSON.parse(best.data) }, 7 * DAY);
}

const json = (value: unknown, maxAge: number) =>
  new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${maxAge}` } });
const text = (status: number, message: string) =>
  new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
