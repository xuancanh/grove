/**
 * POST /api/import { url } — downloads a book or paper from a link the reader pasted, and hands the file to their
 * browser. Most hosts send no CORS headers, so the browser cannot fetch these files itself.
 *
 * This is the one route that fetches an address a visitor supplies, so it is kept from being an open proxy:
 *   - only Grove's own pages may call it (JSON body and a same-origin check), and each address is rate limited;
 *   - only public http(s) hosts on their default port, checked again on every redirect;
 *   - only PDF, EPUB, MOBI/AZW and plain text come back, recognised by their bytes, never HTML or scripts;
 *   - nothing is stored or cached, and the link travels in the body so it does not reach request logs.
 *
 * It uses only web APIs: the Vite dev server runs the same handler (vite.config.ts).
 */
export const IMPORT_MAX_BYTES = 80 * 1024 * 1024;
const SNIFF_BYTES = 1024;
const HTML_BYTES = 512 * 1024;
const MAX_REDIRECTS = 5;
const HEADER_TIMEOUT = 25_000;
const UA = 'Mozilla/5.0 (compatible; GroveReader/1.0; reading app)';

export interface RateLimit { limit(options: { key: string }): Promise<{ success: boolean }> }
export type ImportKind = 'pdf' | 'epub' | 'mobi' | 'text';

class ImportError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** A public web address, or an error the reader can act on. */
export function checkAddress(input: string): URL {
  let url: URL;
  try { url = new URL(input); } catch { throw new ImportError(400, 'That does not look like a link.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ImportError(400, 'Use a link that starts with https:// or http://.');
  if (url.username || url.password) throw new ImportError(400, 'Links with a user name or password in them are not supported.');
  // URL has already turned every spelling of an IPv4 address (hex, octal, one number) into dotted decimals.
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const address = host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host);
  const local = !host.includes('.') || /\.(localhost|local|internal|intranet|lan|home|corp|test|invalid|onion|home\.arpa)$/.test(host);
  if (address || local || url.port) throw new ImportError(400, 'Grove can only download from public websites.');
  url.hash = '';
  return url;
}

/** Pages people copy from the address bar, turned into the file behind them. */
export function fileAddress(url: URL): URL {
  const out = new URL(url);
  const path = url.pathname;
  if (url.hostname === 'github.com' && /^\/[^/]+\/[^/]+\/blob\//.test(path)) out.pathname = path.replace('/blob/', '/raw/');
  else if (/(^|\.)dropbox\.com$/.test(url.hostname)) out.searchParams.set('dl', '1');
  else if (/^(www\.)?arxiv\.org$/.test(url.hostname) && path.startsWith('/abs/')) out.pathname = path.replace('/abs/', '/pdf/');
  else if (/^(www\.)?gutenberg\.org$/.test(url.hostname) && /^\/ebooks\/\d+\/?$/.test(path)) out.pathname = `${path.replace(/\/$/, '')}.epub3.images`;
  return out;
}

/** What the file is, from its first bytes; its name and type only settle what the bytes leave open. */
export function fileKind(head: Uint8Array, name: string, type: string): ImportKind | 'html' | null {
  const latin = new TextDecoder('latin1').decode(head);
  if (latin.includes('%PDF-')) return 'pdf';
  if (latin.slice(60, 68) === 'BOOKMOBI') return 'mobi';
  if (latin.startsWith('PK\x03\x04')) {
    return latin.includes('application/epub+zip') || /\.epub$/i.test(name) || /epub/i.test(type) ? 'epub' : null;
  }
  if (/html/i.test(type) || /^[\s\uFEFF\u00EF\u00BB\u00BF]*<(!doctype html|html|head|body)/i.test(latin)) return 'html';
  if ((/^text\/(plain|markdown|x-markdown)/i.test(type) || /\.(txt|md)$/i.test(name)) && !latin.includes('\0')) return 'text';
  return null;
}

const EXTENSION: Record<ImportKind, string> = { pdf: 'pdf', epub: 'epub', mobi: 'mobi', text: 'txt' };

function fileName(res: Response, url: URL): string {
  const header = res.headers.get('content-disposition') ?? '';
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)?.[1];
  const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(header);
  let name = encoded ?? plain?.[1] ?? plain?.[2] ?? url.pathname.split('/').pop() ?? '';
  try { name = decodeURIComponent(name); } catch { /* keep it as written */ }
  // eslint-disable-next-line no-control-regex
  return name.replace(/[\x00-\x1f\x7f/\\]/g, ' ').trim().slice(-120);
}

const named = (name: string, kind: ImportKind) => {
  const fits = { pdf: /\.pdf$/i, epub: /\.epub$/i, mobi: /\.(mobi|azw3?|prc)$/i, text: /\.(txt|md)$/i }[kind];
  return fits.test(name) ? name : `${name || 'download'}.${EXTENSION[kind]}`;
};

/** Follows redirects by hand so that every hop is checked, not just the first address. */
async function open(start: URL, get: typeof fetch): Promise<{ res: Response; url: URL }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), HEADER_TIMEOUT);
    let res: Response;
    try {
      res = await get(url.href, {
        redirect: 'manual', signal: abort.signal,
        headers: { 'User-Agent': UA, Accept: 'application/pdf,application/epub+zip,application/x-mobipocket-ebook,text/plain;q=0.9,*/*;q=0.8' },
      });
    } catch {
      throw new ImportError(502, `${url.hostname} did not answer.`);
    } finally {
      clearTimeout(timer);
    }
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      let next: URL;
      try { next = new URL(location, url); } catch { throw new ImportError(502, `${url.hostname} sent a broken redirect.`); }
      url = checkAddress(next.href);
      continue;
    }
    if (res.ok && res.body) return { res, url };
    await res.body?.cancel();
    if (res.status === 401 || res.status === 403) throw new ImportError(502, `${url.hostname} does not let Grove download this file. Download it in your browser, then choose the file here.`);
    if (res.status === 404 || res.status === 410) throw new ImportError(502, `${url.hostname} has no file at this link.`);
    throw new ImportError(502, `${url.hostname} answered with an error (${res.status}).`);
  }
  throw new ImportError(502, 'This link redirects too many times.');
}

/** Reads at least `want` bytes (or the whole body) without consuming more than it needs. */
async function readHead(reader: ReadableStreamDefaultReader<Uint8Array>, want: number, chunks: Uint8Array[] = []) {
  let size = chunks.reduce((n, c) => n + c.length, 0);
  while (size < want) {
    const { done, value } = await reader.read();
    if (done) return { chunks, size, done: true };
    chunks.push(value);
    size += value.length;
  }
  return { chunks, size, done: false };
}

function join(chunks: Uint8Array[], size: number) {
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** Publishers and preprint servers name the PDF in their article pages (the tag Google Scholar reads). */
export function pagePdf(html: string, base: URL): string | null {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/\bname\s*=\s*["']?citation_pdf_url\b/i.test(tag)) continue;
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const link = (content?.[1] ?? content?.[2] ?? '').replace(/&amp;/g, '&');
    if (link) try { return new URL(link, base).href; } catch { return null; }
  }
  return null;
}

async function download(link: string, get: typeof fetch, fromPage = false): Promise<Response> {
  const { res, url } = await open(fileAddress(checkAddress(link)), get);
  const tooLarge = () => new ImportError(413, `This file is larger than ${IMPORT_MAX_BYTES / 1024 / 1024} MB.`);
  const length = Number(res.headers.get('content-length') ?? 0);
  if (length > IMPORT_MAX_BYTES) { await res.body!.cancel(); throw tooLarge(); }

  const reader = res.body!.getReader();
  let read;
  try { read = await readHead(reader, SNIFF_BYTES); } catch { throw new ImportError(502, `${url.hostname} stopped sending the file.`); }
  const { chunks } = read;
  let { size } = read;
  const name = fileName(res, url);
  const kind = fileKind(join(chunks, size).subarray(0, SNIFF_BYTES), name, res.headers.get('content-type') ?? '');
  if (kind === 'html') {
    if (!read.done) ({ size } = await readHead(reader, HTML_BYTES, chunks));
    await reader.cancel();
    const pdf = fromPage ? null : pagePdf(new TextDecoder().decode(join(chunks, size)), url);
    if (pdf) return download(pdf, get, true);
    throw new ImportError(415, 'This link opens a web page, not a file. Copy the link of its download button instead.');
  }
  if (!kind) { await reader.cancel(); throw new ImportError(415, 'This file is not a PDF, EPUB, MOBI, AZW3 or text file.'); }

  // Stream the rest: a large PDF never sits in the Worker's memory. Hosts may understate or omit the length.
  const body = new ReadableStream<Uint8Array>({
    start(out) { for (const c of chunks) out.enqueue(c); if (read.done) out.close(); },
    async pull(out) {
      const { done, value } = await reader.read();
      if (done) { out.close(); return; }
      size += value.length;
      if (size > IMPORT_MAX_BYTES) { await reader.cancel(); out.error(tooLarge()); return; }
      out.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  const encoded = res.headers.get('content-encoding');
  return new Response(body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Grove-File': encodeURIComponent(named(name, kind)),
      // Only for the progress bar, and only when it counts the bytes the browser will see.
      ...(length && !encoded ? { 'X-Grove-Size': String(length) } : {}),
    },
  });
}

const refuse = (status: number, message: string) =>
  new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export async function importLink(request: Request, limiter?: RateLimit, get: typeof fetch = (...args) => fetch(...args)): Promise<Response> {
  if (request.method !== 'POST') return refuse(405, 'Method not allowed');
  const origin = request.headers.get('origin');
  if (origin !== new URL(request.url).origin || !/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return refuse(403, 'Only Grove can use this address');
  if (limiter && !(await limiter.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })).success) {
    return refuse(429, 'Too many downloads in a row. Wait a minute and try again.');
  }
  try {
    const { url } = await request.json() as { url?: unknown };
    if (typeof url !== 'string' || url.length > 4000) throw new ImportError(400, 'That does not look like a link.');
    return await download(url.trim(), get);
  } catch (err) {
    if (err instanceof ImportError) return refuse(err.status, err.message);
    if (err instanceof SyntaxError) return refuse(400, 'That does not look like a link.');
    return refuse(502, 'The download failed. Try again.');
  }
}
