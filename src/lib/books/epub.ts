/**
 * EPUB to Grove's import format, in the browser (and in Node for tests).
 *
 * container.xml → OPF (metadata, manifest, spine) → each spine XHTML document → blocks of text →
 * chapters cut at the table of contents' targets → "# Heading" plus blank-line paragraphs, the format
 * src/lib/text-import.ts reads.
 *
 * It parses XML with a small tolerant parser of its own instead of DOMParser: the same code then runs
 * in Node's test runner, and a stray HTML entity or unclosed tag in an old EPUB does not reject the
 * whole document the way an XHTML DOMParser does.
 *
 * Verse: lines inside a stanza are joined with LINE_BREAK (U+2028) and each stanza is its own
 * paragraph. That keeps a stanza together for highlights and cards (one paragraph, sentences as
 * usual) while the reader still draws every line on its own; anything that ignores the sentinel just
 * sees a space.
 */
import { unzipSync } from 'fflate';
import { LINE_BREAK, importText, looksLikeHeading } from '../text-import';

export interface EpubChapter { title: string; paragraphs: number; words: number }

export interface EpubBook {
  title: string;
  author: string;
  language?: string;
  /** Only when the EPUB's date is plausibly the work's own (Gutenberg and Standard Ebooks date their editions). */
  year?: number;
  summary?: string;
  /** The book in the import format: "# Chapter" lines and blank-line paragraphs. */
  text: string;
  /** What the importer will find, for a summary before importing. */
  chapters: EpubChapter[];
}

/** Parses an EPUB file (EPUB 2 or 3; Gutenberg, Standard Ebooks or other packaging). */
export async function epubToBook(buffer: ArrayBuffer | Uint8Array): Promise<EpubBook> {
  // Let the caller's "Reading…" state paint before the synchronous unzip and parse.
  await new Promise((r) => setTimeout(r, 0));
  return parseEpub(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer));
}

/**
 * The text of an EPUB, ready for api.importBook({ text }). For importing Gutenberg books from their
 * EPUB (cleaner chapters, verse and no licence text) instead of the plain-text file.
 */
export async function textFromEpubForImport(buffer: ArrayBuffer | Uint8Array): Promise<string> {
  return (await epubToBook(buffer)).text;
}

// ── XML ───────────────────────────────────────────────────────────────────

interface XEl { name: string; attrs: Record<string, string>; children: XNode[] }
type XNode = XEl | string;

// HTML's empty elements, for documents that leave them unclosed. Not meta or link: an OPF <meta> has content.
const VOID = new Set(['br', 'img', 'hr', 'input', 'col', 'area', 'base', 'wbr', 'source', 'embed', 'param', 'track']);

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '', zwj: '',
  mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', prime: '′', Prime: '″',
  laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', bull: '•', middot: '·', dagger: '†', Dagger: '‡', sect: '§', para: '¶',
  copy: '©', reg: '®', trade: '™', deg: '°', times: '×', divide: '÷', minus: '−', plusmn: '±', frac12: '½', frac14: '¼', frac34: '¾',
  pound: '£', euro: '€', cent: '¢', yen: '¥', iexcl: '¡', iquest: '¿', oelig: 'œ', OElig: 'Œ', aelig: 'æ', AElig: 'Æ', szlig: 'ß',
};
// Latin-1 letters (À…ÿ) by their HTML names.
'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'
  .split(' ').forEach((n, i) => { NAMED[n] ??= String.fromCharCode(0xc0 + i); });

function decode(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e] ?? m;
  });
}

/** A forgiving XML/XHTML parser: lower-cased names, entities decoded, comments and doctypes dropped. */
export function parseXml(src: string): XEl {
  const root: XEl = { name: '#root', attrs: {}, children: [] };
  const stack: XEl[] = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { top().children.push(decode(src.slice(i))); break; }
    if (lt > i) top().children.push(decode(src.slice(i, lt)));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) {
      const e = src.indexOf(']]>', lt + 9);
      top().children.push(src.slice(lt + 9, e < 0 ? src.length : e));
      i = e < 0 ? src.length : e + 3;
      continue;
    }
    if (src[lt + 1] === '?' || src[lt + 1] === '!') {
      const bracket = src.indexOf('[', lt);
      const close = src.indexOf('>', lt);
      // A doctype with an internal subset ends at "]>".
      const e = bracket >= 0 && bracket < close && src[lt + 1] === '!' ? src.indexOf(']>', bracket) + 1 : close;
      i = e <= 0 ? src.length : e + 1;
      continue;
    }
    const gt = findTagEnd(src, lt);
    const raw = src.slice(lt + 1, gt);
    i = gt + 1;
    if (raw[0] === '/') {
      const name = raw.slice(1).trim().toLowerCase();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) { stack.length = k; break; }
      }
      continue;
    }
    const m = /^([^\s/>]+)/.exec(raw);
    if (!m) continue;
    const name = m[1].toLowerCase();
    const attrs: Record<string, string> = {};
    const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    re.lastIndex = m[1].length;
    let a: RegExpExecArray | null;
    while ((a = re.exec(raw))) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    const el: XEl = { name, attrs, children: [] };
    top().children.push(el);
    const selfClosing = raw.endsWith('/') || VOID.has(name);
    if (selfClosing) continue;
    if (name === 'script' || name === 'style') {
      const e = src.toLowerCase().indexOf(`</${name}`, i);
      i = e < 0 ? src.length : src.indexOf('>', e) + 1;
      continue;
    }
    stack.push(el);
  }
  return root;
}

function findTagEnd(src: string, from: number): number {
  let q: string | null = null;
  for (let k = from + 1; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') return k;
  }
  return src.length;
}

const local = (name: string) => name.slice(name.indexOf(':') + 1);
const isEl = (n: XNode): n is XEl => typeof n !== 'string';
const kids = (el: XEl) => el.children.filter(isEl);

function find(el: XEl, pred: (e: XEl) => boolean): XEl | undefined {
  for (const c of kids(el)) {
    if (pred(c)) return c;
    const f = find(c, pred);
    if (f) return f;
  }
  return undefined;
}
function findAll(el: XEl, pred: (e: XEl) => boolean, out: XEl[] = []): XEl[] {
  for (const c of kids(el)) {
    if (pred(c)) out.push(c);
    findAll(c, pred, out);
  }
  return out;
}
const byName = (n: string) => (e: XEl) => local(e.name) === n;
function textOf(n: XNode): string {
  return typeof n === 'string' ? n : n.children.map(textOf).join('');
}
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const tokens = (v: string | undefined) => (v ?? '').toLowerCase().split(/\s+/).filter(Boolean);

// ── Package ───────────────────────────────────────────────────────────────

function resolvePath(base: string, href: string): string {
  let clean = href.split('#')[0];
  try { clean = decodeURIComponent(clean); } catch { /* keep as written */ }
  if (clean.startsWith('/')) return clean.slice(1);
  const parts = base ? base.split('/') : [];
  for (const seg of clean.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}
const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const fragmentOf = (href: string) => (href.includes('#') ? href.slice(href.indexOf('#') + 1) : '');

export interface TocEntry { file: string; fragment: string; label: string; depth: number }

/** Document types that are never reading matter. */
const SKIP_TYPES = new Set([
  'cover', 'toc', 'title-page', 'titlepage', 'halftitlepage', 'halftitle', 'copyright-page', 'copyright', 'imprint', 'colophon',
  'loi', 'lot', 'landmarks', 'page-list', 'uncopyright', 'other.ms-coverimage', 'other.ms-coverimage-standard', 'other.ms-titlepage',
]);

function decodeText(bytes: Uint8Array): string {
  // UTF-16 EPUBs exist in the wild; honour a BOM, otherwise UTF-8.
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

export function parseEpub(bytes: Uint8Array): EpubBook {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('This is not an EPUB file (it is not a zip archive).');
  let files: Record<string, Uint8Array>;
  try {
    // Only the text parts: a Gutenberg EPUB with illustrations is mostly images we never look at.
    files = unzipSync(bytes, { filter: (f) => /\.(xml|opf|ncx|x?html?|xht)$/i.test(f.name) });
  } catch {
    throw new Error('This EPUB could not be opened (the zip archive is damaged).');
  }
  const lower = new Map(Object.keys(files).map((k) => [k.toLowerCase(), k]));
  const read = (path: string): string | null => {
    const key = files[path] ? path : lower.get(path.toLowerCase());
    return key ? decodeText(files[key]) : null;
  };

  const container = read('META-INF/container.xml');
  let opfPath = container ? find(parseXml(container), byName('rootfile'))?.attrs['full-path'] : undefined;
  if (!opfPath) opfPath = Object.keys(files).find((f) => f.toLowerCase().endsWith('.opf'));
  const opfText = opfPath ? read(opfPath) : null;
  if (!opfPath || !opfText) throw new Error('This EPUB has no package file (content.opf), so its chapters cannot be found.');
  const opfDir = dirOf(opfPath);
  const opf = parseXml(opfText);

  // Metadata.
  const metadata = find(opf, byName('metadata')) ?? opf;
  const metas = findAll(metadata, byName('meta'));
  const refined = (id: string | undefined, prop: string) =>
    id ? metas.find((m) => m.attrs.refines === `#${id}` && m.attrs.property === prop) : undefined;
  const dc = (n: string) => findAll(metadata, (e) => e.name === `dc:${n}` || (local(e.name) === n && e.name.includes(':')));
  const titles = dc('title');
  const mainTitle = titles.find((t) => squash(textOf(refined(t.attrs.id, 'title-type') ?? '')) === 'main') ?? titles[0];
  const title = cleanBookTitle(squash(textOf(mainTitle ?? '')).replace(/\s*\n\s*/g, ': ')) || 'Untitled';
  const creators = dc('creator');
  const authors = creators.filter((c) => {
    const role = c.attrs['opf:role'] ?? c.attrs.role ?? squash(textOf(refined(c.attrs.id, 'role') ?? ''));
    return !role || role === 'aut';
  });
  const names = (authors.length ? authors : creators).map((c) => squash(textOf(c))).filter(Boolean);
  const author = names.length > 2 ? `${names.slice(0, 2).join(', ')} and others` : names.join(' and ');
  const language = squash(textOf(dc('language')[0] ?? '')) || undefined;
  const identifiers = dc('identifier').map((e) => textOf(e)).join(' ') + ' ' + dc('source').map((e) => textOf(e)).join(' ');
  const isEditionDated = /gutenberg\.org|standardebooks\.org/i.test(identifiers) || /Standard Ebooks|Project Gutenberg/i.test(textOf(dc('publisher')[0] ?? ''));
  const pubDate = dc('date').find((d) => /publication|original/i.test(d.attrs['opf:event'] ?? '')) ?? (isEditionDated ? undefined : dc('date')[0]);
  const yearMatch = /-?\d{3,4}/.exec(textOf(pubDate ?? ''));
  const year = yearMatch ? Number(yearMatch[0]) : undefined;
  const descRaw = textOf(dc('description')[0] ?? '');
  // Descriptions are often escaped HTML; drop the tags.
  const summary = squash(decode(descRaw.replace(/<[^>]+>/g, ' '))) || undefined;

  // Manifest and spine.
  const manifest = new Map<string, { path: string; type: string; props: string[] }>();
  for (const it of findAll(opf, byName('item'))) {
    if (!it.attrs.id || !it.attrs.href) continue;
    manifest.set(it.attrs.id, { path: resolvePath(opfDir, it.attrs.href), type: it.attrs['media-type'] ?? '', props: tokens(it.attrs.properties) });
  }
  const spineEl = find(opf, byName('spine'));
  const skip = new Set<string>();
  for (const it of manifest.values()) if (it.props.includes('nav')) skip.add(it.path);
  // EPUB 2 guide.
  for (const ref of findAll(opf, byName('reference'))) {
    if (SKIP_TYPES.has((ref.attrs.type ?? '').toLowerCase()) && ref.attrs.href && !fragmentOf(ref.attrs.href)) skip.add(resolvePath(opfDir, ref.attrs.href));
  }

  // Table of contents: EPUB 3 nav first, then the EPUB 2 NCX.
  let toc: TocEntry[] = [];
  const navItem = [...manifest.values()].find((m) => m.props.includes('nav'));
  const navText = navItem ? read(navItem.path) : null;
  if (navItem && navText) {
    const navDoc = parseXml(navText);
    const navDir = dirOf(navItem.path);
    const navs = findAll(navDoc, byName('nav'));
    const tocNav = navs.find((n) => tokens(n.attrs['epub:type']).includes('toc')) ?? navs[0];
    if (tocNav) {
      const walk = (ol: XEl, depth: number) => {
        for (const li of kids(ol).filter(byName('li'))) {
          const a = kids(li).find((c) => byName('a')(c) || byName('span')(c));
          if (a?.attrs.href) toc.push({ file: resolvePath(navDir, a.attrs.href), fragment: fragmentOf(a.attrs.href), label: squash(textOf(a)), depth });
          for (const sub of kids(li).filter(byName('ol'))) walk(sub, depth + 1);
        }
      };
      for (const ol of kids(tocNav).filter(byName('ol'))) walk(ol, 1);
    }
    const landmarks = navs.find((n) => tokens(n.attrs['epub:type']).includes('landmarks'));
    for (const a of landmarks ? findAll(landmarks, byName('a')) : []) {
      if (tokens(a.attrs['epub:type']).some((t) => SKIP_TYPES.has(t)) && a.attrs.href && !fragmentOf(a.attrs.href)) skip.add(resolvePath(navDir, a.attrs.href));
    }
  }
  if (toc.length === 0) {
    const ncxId = spineEl?.attrs.toc;
    const ncxItem = (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml');
    const ncxText = ncxItem ? read(ncxItem.path) : null;
    if (ncxItem && ncxText) {
      const ncxDir = dirOf(ncxItem.path);
      const navMap = find(parseXml(ncxText), byName('navmap'));
      const walk = (el: XEl, depth: number) => {
        for (const np of kids(el).filter(byName('navpoint'))) {
          const src = find(np, byName('content'))?.attrs.src;
          const label = squash(textOf(find(np, byName('navlabel')) ?? ''));
          if (src) toc.push({ file: resolvePath(ncxDir, src), fragment: fragmentOf(src), label, depth });
          walk(np, depth + 1);
        }
      };
      if (navMap) walk(navMap, 1);
    }
  }
  // Deeper levels are usually sections inside a chapter.
  toc = toc.filter((t) => t.depth <= 2);

  const spine: string[] = [];
  for (const ref of spineEl ? kids(spineEl).filter(byName('itemref')) : []) {
    const item = manifest.get(ref.attrs.idref ?? '');
    if (!item || ref.attrs.linear === 'no') continue;
    if (!/html|xml/.test(item.type) || skip.has(item.path)) continue;
    spine.push(item.path);
  }
  if (spine.length === 0) throw new Error('This EPUB has no readable chapters in its spine.');

  const documents = spine.flatMap((path) => { const src = read(path); return src == null ? [] : [{ path, src }]; });
  return bookFromDocuments(documents, toc, { title, author, language, year, summary });
}

/** The reading documents of a book, in order, to chapters in the import format. Shared with MOBI files (mobi.ts). */
export function bookFromDocuments(
  documents: { path: string; src: string }[], toc: TocEntry[], meta: Pick<EpubBook, 'title' | 'author' | 'language' | 'year' | 'summary'>,
): EpubBook {
  const blocks: Block[] = [];
  const docStart = new Map<string, number>();
  for (const { path, src } of documents) {
    const found = extractBlocks(parseXml(src));
    // Documents with nothing to read (a cover, a title page) must not lend their contents label to the next one.
    if (found.length) docStart.set(path, blocks.length);
    for (const b of found) blocks.push({ ...b, doc: path });
  }

  // Gutenberg's licence: keep only what lies between the START and END markers when they are present.
  const startIdx = findLastIndex(blocks, (b) => /\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG/i.test(b.text));
  const endIdx = blocks.findIndex((b) => /\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG|^End of (the )?Project Gutenberg'?s?\b/i.test(b.text));
  const first = startIdx >= 0 ? startIdx + 1 : 0;
  const last = endIdx > first ? endIdx : blocks.length;

  const chapters = buildChapters(blocks, first, last, toc, docStart, meta.title);
  if (chapters.length === 0) throw new Error('No readable text was found in this book.');

  const text = chapters
    .map((c) => `# ${c.title}\n\n${c.paragraphs.map(escapeBody).join('\n\n')}`)
    .join('\n\n');
  // Report what the importer will actually make of it.
  const parsed = importText(text);
  return {
    ...meta, text,
    chapters: parsed.map((c) => ({ title: c.title, paragraphs: c.paragraphs.length, words: c.paragraphs.flat().join(' ').split(/\s+/).length })),
  };
}

function findLastIndex<T>(arr: T[], pred: (t: T) => boolean): number {
  for (let k = arr.length - 1; k >= 0; k--) if (pred(arr[k])) return k;
  return -1;
}

/** Body text that would read as a heading in the import format gets the backslash escape. */
function escapeBody(p: string): string {
  return looksLikeHeading(p) ? `\\${p}` : p;
}

/** Older archives still publish Windows-1252 files. Parse saved HTML as text only, without loading resources. */
export function archiveText(bytes: Uint8Array, html: boolean) {
  let text = decodeText(bytes);
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(bytes);
  if (!html) return text;
  const blocks = extractBlocks(parseXml(text));
  if (!blocks.some((b) => b.kind === 'p')) throw Error('No readable paragraphs found. Try another format.');
  return blocks.map((block) => block.kind === 'h' ? '# ' + block.text : escapeBody(block.text)).join('\n\n');
}

/**
 * Standard Ebooks supplies the spine as separate XHTML files. One file can be a whole
 * poetry anthology. Keep each titled poem addressable, and use the same block reader
 * as EPUBs so stanzas, stage directions and speakers survive the import.
 */
export function textFromStandardChapters(chapters: { xhtml: string }[]): string {
  return chapters.map(({ xhtml }, i) => {
    const doc = parseXml(xhtml);
    const blocks = extractBlocks(doc);
    const poems = new Set(findAll(doc, (e) => local(e.name) === 'article' && tokens(e.attrs['epub:type']).includes('z3998:poem'))
      .map((e) => e.attrs.id).filter(Boolean));
    const title = find(doc, byName('title'));
    const parts: string[] = [];
    if (blocks[0]?.kind !== 'h') parts.push(`# ${title ? squash(textOf(title)).slice(0, 90) : `Part ${i + 1}`}`);
    for (const [k, block] of blocks.entries()) {
      const heading = block.kind === 'h' && (k === 0 || block.ids.some((id) => poems.has(id)));
      parts.push(heading ? `# ${block.text.slice(0, 90)}` : escapeBody(block.text));
    }
    return parts.join('\n\n');
  }).join('\n\n');
}

function cleanBookTitle(t: string): string {
  return t.replace(/\s*;\s*or,?\s*/i, ': ');
}

// ── Documents to blocks ────────────────────────────────────────────────────

interface Block { kind: 'h' | 'p'; level: number; text: string; ids: string[]; doc?: string }

const BLOCK = new Set([
  'p', 'div', 'section', 'article', 'main', 'body', 'header', 'footer', 'aside', 'blockquote', 'center', 'address',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'pre', 'hr', 'hgroup', 'figure', 'details', 'summary',
]);
const DROP = new Set(['head', 'script', 'style', 'svg', 'math', 'nav', 'figure', 'figcaption', 'audio', 'video', 'object', 'iframe', 'button', 'form', 'input', 'select', 'textarea', 'template', 'noscript', 'rt', 'rp']);
const DROP_CLASS = /^(pg-boilerplate|pgheader|pgfooter|pagenum|pageno|x-ebookmaker-pageno|page-?num(ber)?|caption|fig\w*|illus\w*|toc|footnote\w*|fnanchor|noteref|sidenote|marginnote|hidden)$/i;
const DROP_TYPE = new Set(['pagebreak', 'noteref', 'footnote', 'footnotes', 'rearnote', 'toc', 'landmarks', 'loi', 'page-list', 'cover', 'titlepage', 'halftitlepage', 'copyright-page', 'imprint', 'colophon', 'z3998:publisher-logo']);
const VERSE = /\b(poem|poetry|verse|stanza|lg|song|hymn|lyrics|z3998:poem|z3998:verse|z3998:song|z3998:hymn|z3998:lyrics)\b/i;
const HEADING = /^h([1-6])$/;

function dropped(el: XEl): boolean {
  const name = local(el.name);
  if (DROP.has(name)) return true;
  if (el.attrs.id === 'pg-header' || el.attrs.id === 'pg-footer') return true;
  if (tokens(el.attrs.class).some((c) => DROP_CLASS.test(c))) return true;
  if (tokens(el.attrs['epub:type']).some((t) => DROP_TYPE.has(t))) return true;
  return el.attrs.hidden != null;
}

/** Has a block-level element or a line break somewhere inside: a stanza or a poem, not a single line. */
function hasLines(el: XEl): boolean {
  return kids(el).some((c) => { const n = local(c.name); return n === 'br' || BLOCK.has(n) || hasLines(c); });
}

function headingText(el: XEl): string {
  let alt = '';
  const walk = (n: XNode): string => {
    if (typeof n === 'string') return n;
    const name = local(n.name);
    if (name === 'img') { alt ||= squash(n.attrs.alt ?? ''); return ''; }
    if (name === 'br') return ' ';
    if (dropped(n)) return '';
    // hgroup: "I" + "The Beginning" → "I: The Beginning".
    if (name === 'hgroup') return kids(n).map((c) => squash(walk(c))).filter(Boolean).join(': ');
    return n.children.map(walk).join('');
  };
  return squash(walk(el)) || alt;
}

export function extractBlocks(doc: XEl): Block[] {
  const out: Block[] = [];
  let buf = '';
  let ids: string[] = [];
  let linkChars = 0;
  const flush = () => {
    const text = buf
      .replace(/[^\S\u2028]+/g, ' ')
      .replace(/ ?\u2028 ?/g, LINE_BREAK)
      .replace(/\u2028{2,}/g, LINE_BREAK)
      .replace(/^[ \u2028]+|[ \u2028]+$/g, '');
    const chars = text.replace(/\s/g, '').length;
    // A paragraph that is mostly links is a contents list or a list of illustrations.
    if (text && !(linkChars > 0 && linkChars / Math.max(1, chars) > 0.6)) out.push({ kind: 'p', level: 0, text, ids });
    if (text) ids = [];
    buf = '';
    linkChars = 0;
  };
  const lineBreak = () => { if (buf.trim()) buf += LINE_BREAK; };

  const walk = (n: XNode, verse: boolean, pre: boolean, inLink: boolean) => {
    if (typeof n === 'string') {
      const t = pre ? n.replace(/\n/g, LINE_BREAK) : n;
      buf += t;
      if (inLink) linkChars += t.replace(/\s/g, '').length;
      return;
    }
    const name = local(n.name);
    // Record anchors even on dropped elements (page markers often carry the id a contents entry points to).
    if (n.attrs.id) ids.push(n.attrs.id);
    if (dropped(n)) return;
    if (name === 'br') { lineBreak(); return; }
    if (name === 'img') {
      // Drop caps drawn as images ("M" + "R. BENNET"); other images mean nothing without the picture.
      const alt = (n.attrs.alt ?? '').trim();
      if (buf.trim() === '' && /^\p{Lu}{1,2}$/u.test(alt)) buf += alt;
      return;
    }
    const h = HEADING.exec(name);
    if (h || name === 'hgroup') {
      flush();
      const text = headingText(n);
      const inner = findAll(n, (e) => !!e.attrs.id).map((e) => e.attrs.id);
      if (text) { out.push({ kind: 'h', level: h ? Number(h[1]) : (Number(/h([1-6])/.exec(kids(n)[0]?.name ?? '')?.[1]) || 2), text, ids: [...ids, ...inner] }); ids = []; }
      return;
    }
    const isVerse = verse || VERSE.test(`${n.attrs.class ?? ''} ${n.attrs['epub:type'] ?? ''}`);
    const isPre = pre || name === 'pre';
    const isLink = inLink || (name === 'a' && !!n.attrs.href);
    if (name === 'td' || name === 'th') {
      for (const c of n.children) walk(c, isVerse, isPre, isLink);
      buf += ' ';
      return;
    }
    const block = BLOCK.has(name);
    // Verse lines styled as spans ("i0", "line") break like blocks.
    const verseSpan = isVerse && !block && tokens(n.attrs.class).some((c) => /^(i\d+|line\w*|verse\w*|l)$/.test(c));
    if (block || verseSpan) {
      // Inside verse, a line ends with a line break; a stanza or poem is a paragraph.
      const asLine = isVerse && (verseSpan || !hasLines(n));
      if (asLine) lineBreak(); else flush();
      for (const c of n.children) walk(c, isVerse, isPre, isLink);
      if (asLine) lineBreak(); else flush();
      return;
    }
    for (const c of n.children) walk(c, isVerse, isPre, isLink);
  };
  const body = find(doc, byName('body')) ?? doc;
  // Whole documents marked as cover, title page, copyright, contents.
  if (tokens(body.attrs['epub:type']).some((t) => DROP_TYPE.has(t))) return out;
  walk(body, false, false, false);
  flush();
  return out;
}

// ── Blocks to chapters ─────────────────────────────────────────────────────

interface Chunk { title: string; paragraphs: string[] }

const ROMAN = /^M{0,4}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i;
const ROMAN_OR_NUMBER = /^([ivxlcdm]+|\d+)\.?$/i;
const NOT_READING = /^((table of )?contents|list of (illustrations|plates|figures|maps)|illustrations|copyright|imprint|colophon|uncopyright|licen[cs]e|(the )?full project gutenberg licen[cs]e|project gutenberg)\b/i;

function tidyTitle(t: string): string {
  // Drop a closing full stop or colon ("CHAPTER V."), but not the one after an initial ("To Mrs. S. W.").
  let s = squash(t.replace(/\u2028/g, ' ')).replace(/:$/, '');
  if (/^(chapter|book|part|volume|canto|letter|act|scene|section)\s*([ivxlcdm]+|\d+)\.$/i.test(s) || /(?<!(^|\s)\p{Lu})\.$/u.test(s)) s = s.slice(0, -1);
  // "CHAPTERXXVII" (a typo in more than one Gutenberg file).
  s = s.replace(/^(chapter|book|part|volume|canto|letter)\s*([ivxlcdm]+|\d+)$/i, '$1 $2');
  // "CHAPTER II" → "Chapter II": shouting headings read badly in a contents list.
  s = s.replace(/^(CHAPTER|BOOK|PART|VOLUME|CANTO|LETTER|ACT|SCENE|SECTION)\b/, (w) => w[0] + w.slice(1).toLowerCase());
  if (s.length > 3 && !/\p{Ll}/u.test(s)) {
    s = s.toLowerCase().replace(/(^|[\s(“"'-])(\p{Ll})/gu, (_m, a: string, b: string) => a + b.toUpperCase())
      .replace(/\b[ivxlcdm]+\b/gi, (w) => (ROMAN.test(w) && !/^mix$/i.test(w) ? w.toUpperCase() : w));
  }
  return s.slice(0, 90);
}

/** A printer's imprint ("CHISWICK PRESS: CHARLES WHITTINGHAM AND CO. …"): several words, no lower case. "THE END" stays. */
const isImprint = (p: string) => !/\p{Ll}/u.test(p) && p.split(/\s+/).length > 3;
const DIVISION = /^(book|part|volume|vol\.|canto|act|section|division|period|epoch|first|second|third|fourth|fifth)\b/i;
const normal = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const words = (ps: string[]) => ps.join(' ').split(/\s+/).filter(Boolean).length;

function buildChapters(blocks: Block[], first: number, last: number, toc: TocEntry[], docStart: Map<string, number>, bookTitle: string): Chunk[] {
  const idAt = new Map<string, number>();
  for (let k = first; k < last; k++) for (const id of blocks[k].ids) idAt.set(`${blocks[k].doc}#${id}`, k);

  // Table-of-contents targets as block positions, with their labels.
  const labels = new Map<number, string>();
  for (const t of toc) {
    const pos = t.fragment ? idAt.get(`${t.file}#${t.fragment}`) : docStart.get(t.file);
    if (pos == null || pos < first || pos >= last) continue;
    if (!labels.has(pos)) labels.set(pos, t.label);
  }
  const starts = new Set<number>([first]);
  for (const pos of labels.keys()) starts.add(pos);

  // Headings as prominent as the usual chapter heading also start chapters (prefaces and appendices
  // are often missing from the contents); without a contents list, the top heading level does.
  const targetLevels = [...labels.keys()].filter((p) => blocks[p].kind === 'h').map((p) => blocks[p].level);
  let chapterLevel: number;
  if (targetLevels.length) {
    const counts = new Map<number, number>();
    for (const l of targetLevels) counts.set(l, (counts.get(l) ?? 0) + 1);
    chapterLevel = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  } else {
    // The top level, unless it is used once (the book's own title), then the level under it.
    const levels = blocks.slice(first, last).filter((b) => b.kind === 'h').map((b) => b.level);
    const distinct = [...new Set(levels)].sort((a, b) => a - b);
    chapterLevel = distinct.length > 1 && levels.filter((l) => l === distinct[0]).length === 1 ? distinct[1] : distinct[0] ?? 0;
  }
  for (let k = first; k < last; k++) {
    const b = blocks[k];
    if (b.kind === 'h' && b.level <= chapterLevel) starts.add(k);
    // A document that opens with a heading is a chapter of its own.
    if (b.kind === 'h' && docStart.get(b.doc ?? '') === k) starts.add(k);
  }
  // Documents with no target at all but a fresh start (no contents list): one chapter each.
  if (labels.size === 0) for (const pos of docStart.values()) if (pos >= first && pos < last) starts.add(pos);

  const sorted = [...starts].sort((a, b) => a - b);
  const chunks: Chunk[] = [];
  for (let s = 0; s < sorted.length; s++) {
    const from = sorted[s];
    const to = s + 1 < sorted.length ? sorted[s + 1] : last;
    let k = from;
    let title = '';
    if (blocks[k]?.kind === 'h') {
      title = blocks[k].text;
      k++;
      // A subtitle heading right under the chapter heading ("Chapter I" / "In Which…").
      if (k < to && blocks[k].kind === 'h' && blocks[k].level > blocks[from].level && !ROMAN_OR_NUMBER.test(blocks[k].text)) {
        title = `${title}: ${blocks[k].text}`;
        k++;
      }
    }
    const label = labels.get(from);
    if (!title || (ROMAN_OR_NUMBER.test(title) && label && !ROMAN_OR_NUMBER.test(label))) title = label || title;
    if (ROMAN_OR_NUMBER.test(title)) title = `Chapter ${title.replace(/\.$/, '').toUpperCase()}`;
    const paragraphs = blocks.slice(k, to).map((b) => b.text);
    chunks.push({ title: tidyTitle(title), paragraphs });
  }

  const book = normal(bookTitle);
  const out: Chunk[] = [];
  let prefix = '';
  for (let c = 0; c < chunks.length; c++) {
    const ch = chunks[c];
    const n = words(ch.paragraphs);
    if (!ch.title && c === 0 && n < 120) continue; // a stray title or dedication before the contents
    if (NOT_READING.test(ch.title)) continue;
    if (ch.title && book && (normal(ch.title) === book || normal(ch.title).startsWith(book)) && n < 400) continue; // the title page
    if (ch.paragraphs.length === 0) {
      // "Book One" followed straight by "Chapter 1": carry the part into the chapter's title. Other empty
      // headings (a byline, an edition note) are title-page leftovers.
      if (DIVISION.test(ch.title)) prefix = prefix ? `${prefix} · ${ch.title}` : ch.title;
      continue;
    }
    let t = ch.title || (out.length === 0 ? 'Front matter' : `Part ${out.length + 1}`);
    if (prefix) { t = `${prefix} · ${t}`.length <= 90 ? `${prefix} · ${t}` : t; prefix = ''; }
    out.push({ title: t, paragraphs: ch.paragraphs });
  }
  // A printer's imprint after the last chapter.
  const end = out[out.length - 1];
  while (end && end.paragraphs.length > 1 && isImprint(end.paragraphs[end.paragraphs.length - 1])) end.paragraphs.pop();
  return out;
}
