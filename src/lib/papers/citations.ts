/**
 * Citations in the paper reader: the bibliography read from the open PDF (once per document, in idle time), the
 * citations marked in a page's text layer, the PDF's own citation links, and what each cited work links to.
 *
 * The parsing itself is in references.ts (pure, unit-tested). Nothing here fetches anything: the links a card shows
 * are plain links the reader may click.
 */
import { Util, type PDFDocumentProxy } from 'pdfjs-dist';
import { papers, type Paper } from './catalog';
import {
  buildCatalogIndex, extractBibliography, linesFromTextContent, matchCatalog, referenceLink, resolvedCitations,
  type Bibliography, type CatalogIndex, type RefEntry, type RefLine,
} from './references';

export type { Bibliography, RefEntry } from './references';

/** Waits for the browser to be idle (or a short while, where there is no idle callback). */
const idle = () => new Promise<void>((resolve) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(() => resolve(), { timeout: 600 });
  else window.setTimeout(resolve, 30);
});

const bibCache = new WeakMap<object, Promise<Bibliography | null>>();

/**
 * The document's bibliography, read once per open document. Reads the text of every page of a paper (the last 40
 * pages of a long book), one page per idle moment, so opening the paper is never slowed down.
 */
export function bibliographyFor(doc: PDFDocumentProxy): Promise<Bibliography | null> {
  let p = bibCache.get(doc);
  if (!p) {
    p = readBibliography(doc).catch(() => null);
    bibCache.set(doc, p);
  }
  return p;
}

async function readBibliography(doc: PDFDocumentProxy): Promise<Bibliography | null> {
  const n = doc.numPages;
  const from = n <= 60 ? 1 : n - 39;
  const lines: RefLine[] = [];
  for (let i = from; i <= n; i++) {
    await idle();
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    // Into viewport space (top-left origin), then flipped back so the line reader sees y going up the page.
    const items = (tc.items as { str?: string; transform?: number[] }[]).map((it) => {
      if (!it.transform) return it;
      const t = Util.transform(vp.transform, it.transform) as number[];
      return { ...it, transform: [it.transform[0], it.transform[1], it.transform[2], it.transform[3], t[4], vp.height - t[5]] };
    });
    lines.push(...linesFromTextContent(items, i, { width: vp.width, height: vp.height }));
  }
  return extractBibliography(lines);
}

let index: CatalogIndex<Paper> | null = null;
const catalogIndex = () => (index ??= buildCatalogIndex(papers));

const matchCache = new WeakMap<RefEntry, Paper | null>();
/** The catalogue paper an entry cites (not the paper being read), or null. */
export function catalogMatch(entry: RefEntry, paperId: string): Paper | null {
  if (!matchCache.has(entry)) matchCache.set(entry, matchCatalog(entry, catalogIndex(), { exclude: paperId }));
  return matchCache.get(entry) ?? null;
}

export { referenceLink };

/** The entries a `data-cite` attribute names. */
export function entriesFor(bib: Bibliography, keys: string): RefEntry[] {
  return keys.split(' ').map((k) => bib.byKey.get(k)).filter((e): e is RefEntry => !!e);
}

/** How an entry is labelled in the card and for screen readers: "[12]", "[Lam78]" or "Lamport 1978". */
export function entryLabel(bib: Bibliography, e: RefEntry): string {
  if (bib.style !== 'author-year') return `[${e.key}]`;
  const first = e.authors?.split(/,|\band\b|&/)[0]?.trim() ?? '';
  const surname = e.surnames?.[0] ? first.split(/\s+/).find((w) => w.toLowerCase().replace(/[^a-z]/g, '') === e.surnames![0].replace(/[^a-z]/g, '')) ?? e.surnames[0] : 'Anon';
  const more = (e.surnames?.length ?? 0) > 2 ? ' et al.' : e.surnames?.length === 2 ? ` and ${e.surnames[1].charAt(0).toUpperCase()}${e.surnames[1].slice(1)}` : '';
  return `${surname}${more}${e.year ? ` ${e.year}${e.yearSuffix ?? ''}` : ''}`;
}

// ── the text view ──

/**
 * Citation ranges in a run of reflowed text, for the text view: [from, to) and the entry keys for `data-cite`. A
 * reference list's own entry ("[12] Lamport, L. ...") does not get its label marked.
 */
export function citeRanges(text: string, bib: Bibliography | null | undefined): { from: number; to: number; keys: string }[] {
  if (!bib || text.length < 3) return [];
  const isEntry = /^\s*(?:\[[^\]]{1,40}\]|\d{1,3}\.)\s+\S/.test(text) && text.length > 30;
  return resolvedCitations(text, bib, isEntry).map((c) => ({ from: c.start, to: c.end, keys: c.entries.map((e) => e.key).join(' ') }));
}

/** Props for the element that wraps one citation (text view): keyboard-focusable, opens the card. */
export const citeProps = (keys: string) => ({ 'data-cite': keys, tabIndex: 0, role: 'button', className: 'grove-cite' });

// ── the page view: the text layer ──

/**
 * Wraps each citation in a page's pdf.js text layer in a `span.pr-cite[data-cite]`, splitting the text nodes, so the
 * citation can be hovered, clicked and focused while the text stays selectable. Returns how many were marked.
 * Run once per rendered layer.
 */
export function decorateTextLayer(layer: HTMLElement, bib: Bibliography, pageNo: number): number {
  if (layer.dataset.cites) return 0;
  layer.dataset.cites = '1';
  // The layer's text as one string: items joined with a space (pdf.js gives words of a line as separate items),
  // lines with a newline.
  const nodes: { node: Text; at: number }[] = [];
  let flat = '';
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const v = n.nodeValue ?? '';
    if (!v) continue;
    if (flat) {
      const prevBr = n.parentElement?.previousElementSibling?.tagName === 'BR';
      if (prevBr) flat += '\n';
      else if (!/\s$/.test(flat) && !/^\s/.test(v)) flat += ' ';
    }
    nodes.push({ node: n, at: flat.length });
    flat += v;
  }
  if (!flat) return 0;
  const found = resolvedCitations(flat, bib).filter((c) => {
    // On the reference pages, an entry's own label at the start of a line is not a citation.
    if (pageNo < bib.page) return true;
    const before = flat.slice(Math.max(0, c.start - 2), c.start);
    return !(c.start === 0 || /\n\s*$/.test(before));
  });
  for (let k = found.length - 1; k >= 0; k--) {
    const c = found[k];
    const keys = c.entries.map((e) => e.key).join(' ');
    const label = c.entries.map((e) => entryLabel(bib, e)).join(', ');
    // The pieces of the citation inside each text node, last first (splitting keeps earlier offsets valid).
    const pieces: { node: Text; a: number; b: number }[] = [];
    for (const { node, at } of nodes) {
      const len = node.nodeValue!.length;
      const a = Math.max(c.start, at), b = Math.min(c.end, at + len);
      if (a < b) pieces.push({ node, a: a - at, b: b - at });
    }
    for (let i = pieces.length - 1; i >= 0; i--) {
      const { node, a, b } = pieces[i];
      const mid = a > 0 ? node.splitText(a) : node;
      // Earlier citations in the same node only reach the part before `a`, which stays in `node`.
      if (b - a < mid.nodeValue!.length) mid.splitText(b - a);
      const wrap = document.createElement('span');
      wrap.className = 'pr-cite';
      wrap.dataset.cite = keys;
      if (i === 0) { wrap.tabIndex = 0; wrap.setAttribute('role', 'button'); wrap.setAttribute('aria-label', `Reference ${label}`); }
      mid.replaceWith(wrap);
      wrap.append(mid);
    }
  }
  return found.length;
}

// ── the page view: the PDF's own citation links ──

type Rect4 = [number, number, number, number];
const destCache = new WeakMap<object, Map<string, Promise<{ page: number; x?: number; y?: number } | null>>>();

/** Where a link destination points: its page and, when it says, the spot on that page (page fractions). */
function resolveDest(doc: PDFDocumentProxy, dest: unknown): Promise<{ page: number; x?: number; y?: number } | null> {
  const key = typeof dest === 'string' ? dest : JSON.stringify(dest, (_k, v) => (typeof v === 'object' && v && 'num' in v ? `${v.num}R${v.gen}` : v));
  let map = destCache.get(doc);
  if (!map) { map = new Map(); destCache.set(doc, map); }
  let p = map.get(key);
  if (!p) {
    p = (async () => {
      const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : (dest as unknown[]);
      if (!Array.isArray(explicit) || !explicit.length) return null;
      const ref = explicit[0];
      const index = typeof ref === 'number' ? ref : await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      const page = await doc.getPage(index + 1);
      const vp = page.getViewport({ scale: 1 });
      const kind = (explicit[1] as { name?: string } | undefined)?.name;
      let left: number | null = null, top: number | null = null;
      if (kind === 'XYZ') { left = explicit[2] as number | null; top = explicit[3] as number | null; }
      else if (kind === 'FitH' || kind === 'FitBH') top = explicit[2] as number | null;
      else if (kind === 'FitR') { left = explicit[2] as number; top = explicit[5] as number; }
      if (top == null) return { page: index + 1 };
      const [vx, vy] = vp.convertToViewportPoint(left ?? 0, top);
      return { page: index + 1, x: left == null ? undefined : vx / vp.width, y: vy / vp.height };
    })().catch(() => null);
    map.set(key, p);
  }
  return p;
}

/**
 * The page's link annotations that point into the bibliography, as rectangles (page fractions) and the entries they
 * point at. A link counts when its destination is a `cite.` name, or lands on a reference page next to an entry.
 */
export async function pageCiteLinks(doc: PDFDocumentProxy, pageNo: number, bib: Bibliography): Promise<{ rect: Rect4; keys: string }[]> {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  const annots = (await page.getAnnotations({ intent: 'display' })) as { subtype?: string; rect?: number[]; dest?: unknown; url?: string }[];
  const out: { rect: Rect4; keys: string }[] = [];
  for (const a of annots) {
    if (a.subtype !== 'Link' || !a.rect || a.url || a.dest == null) continue;
    const named = typeof a.dest === 'string' ? a.dest : '';
    if (named && !/^cite\./i.test(named) && /^(section|figure|table|equation|page|subsection|appendix|chapter|item|footnote|lstlisting|algorithm|theorem|lemma|definition|Hfootnote|Item|figure\.caption)\./i.test(named)) continue;
    const to = await resolveDest(doc, a.dest);
    if (!to || to.page < bib.page) continue;
    let entry: RefEntry | undefined;
    if (to.y != null) {
      let best = Infinity;
      for (const e of bib.entries) {
        if (e.page !== to.page || e.y == null) continue;
        if (to.x != null && e.x != null && Math.abs(e.x - to.x) > 0.25) continue;
        const d = e.y - to.y;
        if (d < -0.03 || d > 0.06) continue;
        if (Math.abs(d) < best) { best = Math.abs(d); entry = e; }
      }
    }
    // A `cite.Key` name with no usable spot: the key itself (alpha and numeric lists use their labels as keys).
    if (!entry && /^cite\./i.test(named)) entry = bib.byKey.get(named.slice(5));
    if (!entry) continue;
    const [x1, y1, x2, y2] = Util.normalizeRect(vp.convertToViewportRectangle(a.rect)) as number[];
    out.push({ rect: [x1 / vp.width, y1 / vp.height, (x2 - x1) / vp.width, (y2 - y1) / vp.height], keys: entry.key });
  }
  return out;
}
