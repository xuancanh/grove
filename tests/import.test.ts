/** Adding a file from a link: the server's guards (worker/import.ts), the pasted link, and MOBI/AZW3 files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { IMPORT_MAX_BYTES, checkAddress, fileAddress, fileKind, importLink, pagePdf } from '../worker/import';
import { linkFrom } from '../src/lib/books/link';
import { mobiToBook } from '../src/lib/books/mobi';

const bytes = (s: string) => new TextEncoder().encode(s);
const PDF = '%PDF-1.7\nhello';
const ask = (url: unknown, headers: Record<string, string> = {}) => new Request('https://grove.example/api/import', {
  method: 'POST', body: JSON.stringify({ url }), headers: { 'content-type': 'application/json', origin: 'https://grove.example', ...headers },
});
/** A pretend web: address → response. Records every address asked for. */
function web(pages: Record<string, () => Response>) {
  const asked: string[] = [];
  const get = (async (input: string) => {
    asked.push(input);
    return pages[input]?.() ?? new Response('missing', { status: 404 });
  }) as unknown as typeof fetch;
  return { get, asked };
}
const redirect = (to: string) => () => new Response(null, { status: 302, headers: { location: to } });

test('only public web addresses are fetched', () => {
  for (const bad of [
    'ftp://example.com/a.pdf', 'file:///etc/passwd', 'http://localhost/a.pdf', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/',
    'http://[::1]/', 'http://169.254.169.254/latest', 'http://intranet/a.pdf', 'http://printer.local/', 'http://a.localhost./',
    'https://user:pass@example.com/a.pdf', 'https://example.com:8443/a.pdf', 'nonsense',
  ]) assert.throws(() => checkAddress(bad), undefined, bad);
  assert.equal(checkAddress('https://example.com:443/a.pdf#page=2').href, 'https://example.com/a.pdf');
});

test('page addresses become file addresses', () => {
  const at = (u: string) => fileAddress(new URL(u)).href;
  assert.equal(at('https://arxiv.org/abs/1706.03762v7'), 'https://arxiv.org/pdf/1706.03762v7');
  assert.equal(at('https://github.com/a/b/blob/main/blob/x.pdf'), 'https://github.com/a/b/raw/main/blob/x.pdf');
  assert.equal(at('https://www.dropbox.com/s/x/a.epub?dl=0'), 'https://www.dropbox.com/s/x/a.epub?dl=1');
  assert.equal(at('https://www.gutenberg.org/ebooks/84'), 'https://www.gutenberg.org/ebooks/84.epub3.images');
  assert.equal(at('https://notgithub.com/a/b/blob/x.pdf'), 'https://notgithub.com/a/b/blob/x.pdf');
});

test('the type comes from the bytes, not from what the host claims', () => {
  assert.equal(fileKind(bytes(PDF), 'x', 'text/html'), 'pdf');
  assert.equal(fileKind(bytes(`${'\0'.repeat(60)}BOOKMOBI`), 'x', ''), 'mobi');
  assert.equal(fileKind(bytes('PK\x03\x04....mimetypeapplication/epub+zip'), 'x', ''), 'epub');
  assert.equal(fileKind(bytes('PK\x03\x04....word/document.xml'), 'x.docx', ''), null);
  assert.equal(fileKind(bytes('  <!DOCTYPE html><p>'), 'book.pdf', 'application/pdf'), 'html');
  assert.equal(fileKind(bytes('<script>alert(1)</script>'), 'x', 'text/html'), 'html');
  assert.equal(fileKind(bytes('Chapter 1'), 'x.txt', ''), 'text');
  assert.equal(fileKind(bytes('MZ\0\0'), 'x.exe', 'application/octet-stream'), null);
});

test('a download is streamed with its name, and never as something the browser would render', async () => {
  const { get } = web({ 'https://example.com/a': () => new Response(PDF, { headers: { 'content-type': 'application/pdf', 'content-length': String(PDF.length), 'content-disposition': "attachment; filename*=UTF-8''L%C3%A9vy%20flights.pdf" } }) });
  const res = await importLink(ask('https://example.com/a'), undefined, get);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), PDF);
  assert.equal(decodeURIComponent(res.headers.get('x-grove-file')!), 'Lévy flights.pdf');
  assert.equal(res.headers.get('x-grove-size'), String(PDF.length));
  assert.equal(res.headers.get('content-type'), 'application/octet-stream');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('every redirect is checked', async () => {
  const ok = web({ 'https://example.com/a': redirect('/b.pdf'), 'https://example.com/b.pdf': () => new Response(PDF) });
  assert.equal((await importLink(ask('https://example.com/a'), undefined, ok.get)).status, 200);
  const inside = web({ 'https://example.com/a': redirect('http://169.254.169.254/latest/meta-data') });
  assert.equal((await importLink(ask('https://example.com/a'), undefined, inside.get)).status, 400);
  assert.deepEqual(inside.asked, ['https://example.com/a']);
  const loop = web({ 'https://example.com/a': redirect('https://example.com/a') });
  assert.equal((await importLink(ask('https://example.com/a'), undefined, loop.get)).status, 502);
  assert.equal(loop.asked.length, 6);
});

test('article pages lead to their PDF once; other pages are refused', async () => {
  const page = (link: string) => () => new Response(`<html><head><meta content="${link}" name="citation_pdf_url"></head></html>`, { headers: { 'content-type': 'text/html' } });
  const article = web({ 'https://example.com/paper': page('/paper.pdf?a=1&amp;b=2'), 'https://example.com/paper.pdf?a=1&b=2': () => new Response(PDF) });
  assert.equal((await importLink(ask('https://example.com/paper'), undefined, article.get)).status, 200);
  const circle = web({ 'https://example.com/paper': page('/paper') });
  assert.equal((await importLink(ask('https://example.com/paper'), undefined, circle.get)).status, 415);
  assert.equal(circle.asked.length, 2);
  assert.equal((await importLink(ask('https://example.com/paper'), undefined, web({ 'https://example.com/paper': page('http://localhost/x.pdf') }).get)).status, 400);
  assert.equal(pagePdf('<meta name="description" content="x">', new URL('https://example.com')), null);
});

test('files over the limit are refused, whether or not the host admits their size', async () => {
  const declared = web({ 'https://example.com/a': () => new Response(PDF, { headers: { 'content-length': String(IMPORT_MAX_BYTES + 1) } }) });
  assert.equal((await importLink(ask('https://example.com/a'), undefined, declared.get)).status, 413);
  const chunk = new Uint8Array(8 * 1024 * 1024);
  let sent = 0;
  const silent = web({ 'https://example.com/a': () => new Response(new ReadableStream({ pull(c) { c.enqueue(sent++ ? chunk : bytes(PDF.padEnd(2000))); } })) });
  const res = await importLink(ask('https://example.com/a'), undefined, silent.get);
  await assert.rejects(res.arrayBuffer());
  assert.ok(sent < 14);
});

test('only Grove’s own pages may ask, and not too often', async () => {
  const { get, asked } = web({});
  const call = (r: Request, limiter?: Parameters<typeof importLink>[1]) => importLink(r, limiter, get).then((x) => x.status);
  assert.equal(await call(ask('https://example.com/a', { origin: 'https://evil.example' })), 403);
  assert.equal(await call(ask('https://example.com/a', { 'content-type': 'text/plain' })), 403);
  assert.equal(await call(new Request('https://grove.example/api/import')), 405);
  assert.equal(await call(ask('https://example.com/a'), { limit: async () => ({ success: false }) }), 429);
  assert.equal(await call(ask(42)), 400);
  assert.equal(asked.length, 0);
});

test('a pasted link is recognised with or without https://', () => {
  assert.equal(linkFrom(' example.com/a.pdf '), 'https://example.com/a.pdf');
  assert.equal(linkFrom('Read this: https://example.com/a.pdf'), 'https://example.com/a.pdf');
  assert.equal(linkFrom('javascript:alert(1)'), null);
  assert.equal(linkFrom('just some words'), null);
  assert.equal(linkFrom(''), null);
});

// Real files: Project Gutenberg's own Kindle builds, downloaded once into the system temp folder (as in epub.test.ts).
// The final address, because loading jsdom stops Node's fetch from following redirects.
const dom = new JSDOM('');
// Two things every browser has and jsdom lacks; both are read by foliate-js.
Object.defineProperty(dom.window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
Object.assign(globalThis, {
  CSS: { escape: (s: string) => s.replace(/[^\w-]/g, '\\$&') },
  DOMParser: dom.window.DOMParser, XMLSerializer: dom.window.XMLSerializer, document: dom.window.document });
async function gutenberg(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const dir = join(tmpdir(), 'grove-mobi-fixtures');
  const file = join(dir, name);
  if (!existsSync(file)) {
    const res = await fetch(`https://www.gutenberg.org/cache/epub/11/${name}`).catch(() => null);
    if (!res?.ok) return null;
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, new Uint8Array(await res.arrayBuffer()));
  }
  return new Uint8Array(readFileSync(file));
}

for (const [name, kind] of [['KF8 (AZW3)', 'pg11-images-kf8.mobi'], ['Mobipocket', 'pg11-images.mobi']] as const) {
  test(`a real ${name} file becomes a book with its chapters`, async (t) => {
    const file = await gutenberg(kind);
    if (!file) return t.skip('Project Gutenberg could not be reached');
    const book = await mobiToBook(file.buffer);
    assert.match(book.title, /Alice/);
    assert.match(book.author, /Carroll/);
    assert.equal(book.language, 'en');
    assert.equal(book.chapters.length, 12, book.chapters.map((c) => c.title).join(' | '));
    assert.match(book.chapters[0].title, /Rabbit-Hole/i);
    assert.match(book.text, /Alice was beginning to get very tired/);
    assert.ok(!/Project Gutenberg/i.test(book.text));
    const words = book.chapters.reduce((n, c) => n + c.words, 0);
    assert.ok(words > 25_000 && words < 28_500, String(words));
  });

  test(`a DRM-protected ${name} file is refused`, async (t) => {
    const file = await gutenberg(kind);
    if (!file) return t.skip('Project Gutenberg could not be reached');
    const at = new DataView(file.buffer).getUint32(78);
    file[at + 13] = 2;
    await assert.rejects(mobiToBook(file.buffer), /DRM/);
  });
}

test('other files are not taken for MOBI', async () => {
  await assert.rejects(mobiToBook(bytes(PDF).buffer), /not a MOBI/);
});
