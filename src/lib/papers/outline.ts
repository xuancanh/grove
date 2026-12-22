/**
 * Outlines: a table of contents for any PDF the reader opens, from the best source it has.
 *
 * 1. The PDF's own outline (bookmarks), each destination resolved to a page and a height on it.
 * 2. Otherwise the reading guide's sections, which name their pages.
 * 3. Otherwise headings detected in the text: the text view's reflow already tells headings from prose (by size,
 *    weight and numbering), so detection runs it over each page in idle time and keeps the section headings, with
 *    their numbering deciding how deep each one sits. Running heads, captions, page numbers and numbering that runs
 *    backwards are dropped.
 *
 * Every entry is also found in its page's text (by its words), which gives its exact height and a box the reader can
 * click on the printed page. Outlines are cached per document in memory, and detected ones in localStorage too.
 */
import { reflowPage, documentBodySize, type OpsLike } from './reflow';
import type { Guide } from './guide';

export type OutlineSource = 'pdf' | 'guide' | 'detected';
/** [x, y, width, height] as fractions of the page, like a highlight's rectangles. */
export type Box = [number, number, number, number];
export interface OutlineEntry {
  title: string;
  page: number;
  /** Nesting: 0 a section, 1 a sub-section, 2 deeper. */
  depth: number;
  /** Top of the heading as a fraction of the page height, when known. */
  y?: number;
  /** Where the heading's line sits on the page, when found in the text. */
  box?: Box;
  /** The reading guide section this entry stands for (guide outlines). */
  section?: number;
}
export interface Outline { source: OutlineSource; entries: OutlineEntry[] }

interface TextItemLike { str: string; transform: number[]; width: number; height: number }
interface PageLike {
  view: number[];
  getViewport(o: { scale: number }): { width: number; height: number };
  getTextContent(): Promise<{ items: unknown[]; styles: Record<string, { fontFamily?: string }> }>;
  cleanup?(): boolean;
}
type Dest = unknown[] | string | null;
interface OutlineNode { title: string; dest: Dest; items: OutlineNode[] }
export interface DocLike {
  numPages: number;
  getPage(n: number): Promise<PageLike>;
  getOutline(): Promise<OutlineNode[] | null>;
  getDestination(id: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
}

/** Letters and digits only, lower case (the same folding the guide uses to find quotes). */
export const fold = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Letters only: a title without its numbering. */
const words = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, '');
/** A title folded without its numbering ("3.2 Data Model" and "Data Model" alike). */
export const bare = (s: string) => fold(s.replace(NUMBERED, ''));
const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/(\p{L})- (\p{L})/gu, '$1$2').replace(/[.:\s]+$/, '').trim();
const clamp = (v: number) => Math.max(0, Math.min(1, v));

// ── 1. the PDF's own outline ──

export async function pdfOutline(doc: DocLike): Promise<OutlineEntry[]> {
  let nodes: OutlineNode[] | null;
  try { nodes = await doc.getOutline(); } catch { return []; }
  if (!nodes?.length) return [];
  // A single top entry (the document's title) holding everything else: its children are the contents.
  while (nodes.length === 1 && nodes[0].items?.length) nodes = nodes[0].items;
  const out: OutlineEntry[] = [];
  const walk = async (list: OutlineNode[], depth: number) => {
    for (const node of list) {
      const title = clean(node.title ?? '');
      const at = await resolve(doc, node.dest).catch(() => null);
      if (title && at) out.push({ title, page: at.page, depth, ...(at.y != null ? { y: at.y } : {}) });
      if (node.items?.length) await walk(node.items, depth + 1);
      if (out.length > 2000) return;
    }
  };
  await walk(nodes, 0);
  return out;
}

async function resolve(doc: DocLike, dest: Dest): Promise<{ page: number; y?: number } | null> {
  const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
  if (!Array.isArray(explicit) || explicit[0] == null) return null;
  const ref = explicit[0];
  const index = typeof ref === 'number' ? ref : await doc.getPageIndex(ref);
  const page = index + 1;
  if (!(page >= 1 && page <= doc.numPages)) return null;
  const mode = (explicit[1] as { name?: string } | undefined)?.name;
  const top = mode === 'XYZ' ? explicit[3] : mode === 'FitH' || mode === 'FitBH' ? explicit[2] : null;
  if (typeof top !== 'number') return { page };
  const view = (await doc.getPage(page)).view;
  const h = (view[3] ?? 792) - (view[1] ?? 0);
  return { page, y: clamp((view[3] - top) / h) };
}

// ── 2. the reading guide's sections ──

export const guideOutline = (g: Guide): OutlineEntry[] =>
  g.sections.map((s, i) => ({ title: s.title, page: s.page, depth: 0, section: i }));

// ── 3. headings detected in the text ──

const CAPTION = /^(Figure|Fig\.?|Table|Listing|Algorithm|Exhibit)\s*\d/i;
/** "3", "3.2", "3.2.1" (with an optional trailing dot), "IV.", "A.", "Appendix A". */
const NUMBERED = /^(?:(\d{1,2}(?:\.\d{1,2}){0,3})\.?|([IVX]{1,5})\.|([A-H])(?:\.\d{1,2})*\.?|Appendix\s+([A-H]|\d))\s+(?=\S)/;
/** The standard parts of a paper, which are often left unnumbered in a numbered paper. */
const NAMED = /^(abstract|introduction|conclusions?|acknowledge?ments?|references|bibliography|appendix|appendices)\b/i;

/** The numbering of a heading and how deep it says the heading sits; null when it has none. */
export function numbering(title: string): { num: string; depth: number; kind: 'arabic' | 'roman' | 'letter' | 'appendix' } | null {
  const m = NUMBERED.exec(title);
  if (!m) return null;
  if (m[1]) return { num: m[1], depth: m[1].split('.').length - 1, kind: 'arabic' };
  if (m[2]) return { num: m[2], depth: 0, kind: 'roman' };
  if (m[3]) { const num = m[0].trim().replace(/\.$/, ''); return { num, depth: num.split('.').length - 1, kind: 'letter' }; }
  return { num: m[4], depth: 0, kind: 'appendix' };
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10 };
const romanValue = (s: string) => [...s].reduce((n, c, i, a) => n + (ROMAN[c] < (ROMAN[a[i + 1]] ?? 0) ? -ROMAN[c] : ROMAN[c]), 0);

interface Found { title: string; page: number; level: number }

/**
 * Keeps the headings that make a table of contents: section and sub-section heads, numbered consistently, without
 * running heads (the same line on many pages), captions, numbers or sentences.
 */
export function tidyDetected(found: Found[]): OutlineEntry[] {
  const pages = new Map<string, Set<number>>();
  for (const f of found) { const k = fold(f.title); pages.set(k, (pages.get(k) ?? new Set()).add(f.page)); }
  const cands = found.map((f) => ({ ...f, title: clean(f.title) })).filter((f) => {
    const letters = (f.title.match(/\p{L}/gu) ?? []).length;
    if (letters < 2 || f.title.length > 120 || CAPTION.test(f.title)) return false;
    if ((pages.get(fold(f.title))?.size ?? 0) >= 3 && !NAMED.test(f.title)) return false; // a running head
    if (/^(page\s*)?\d+$/i.test(f.title) || /^(arxiv|doi|https?:|www\.|©|copyright|proceedings|permission)/i.test(f.title)) return false;
    // A sentence, not a title: it ends in a full stop after many words, or starts lower case.
    if (/^[a-z]/.test(f.title) || (f.title.split(' ').length > 14)) return false;
    return true;
  });
  const numbered = cands.filter((f) => { const n = numbering(f.title); return n && n.kind !== 'appendix'; });
  const usesNumbers = numbered.length >= 3;
  const roman = numbered.filter((f) => numbering(f.title)!.kind === 'roman').length >= 2;
  const out: OutlineEntry[] = [];
  let top = 0, inBack = false;
  for (const f of cands) {
    const n = numbering(f.title);
    const named = NAMED.test(f.title);
    if (/^(references|bibliography)\b/i.test(f.title)) inBack = true;
    let depth: number;
    if (n && n.kind === 'arabic' && usesNumbers && !roman) {
      const head = +n.num.split('.')[0];
      // Numbering runs forward: a number far ahead or behind is a list item, a year or a quantity.
      if (head > top + 2 || (head < top && !inBack) || head === 0) continue;
      if (n.depth > 0 && head !== top) { if (head !== top + 1) continue; }
      top = Math.max(top, head);
      if (n.depth > 2) continue;
      depth = n.depth;
    } else if (n && n.kind === 'roman' && roman) {
      const v = romanValue(n.num);
      if (v > top + 2 || (v < top && !inBack)) continue;
      top = Math.max(top, v);
      depth = 0;
    } else if (n && n.kind === 'letter') {
      depth = roman && !inBack ? 1 + n.depth : n.depth;
      if (depth > 2) continue;
    } else if (n && n.kind === 'appendix') {
      depth = 0;
    } else if (n && n.kind === 'arabic') {
      // Numbers in a document that does not number its sections: a heading only if it reads like one.
      if (n.depth > 2) continue;
      depth = n.depth;
    } else {
      // Unnumbered: in a numbered document only the standard parts (abstract, references, appendix); the rest are
      // a cover page, a boxed figure's labels or run-in heads.
      if (usesNumbers && !named) continue;
      if (f.level >= 4 && !named) continue;
      depth = named || f.level <= 2 ? 0 : 1;
    }
    out.push({ title: f.title, page: f.page, depth });
  }
  // The same heading twice on one page (a heading split by the reflow) is listed once.
  return out.filter((e, i) => !out.slice(0, i).some((o) => o.page === e.page && fold(o.title) === fold(e.title)));
}

/** Pages the detection reads: long books without an outline are read only so far. */
export const DETECT_MAX_PAGES = 400;

export async function detectOutline(doc: DocLike, ops: OpsLike, opts: { idle?: () => Promise<void>; cancelled?: () => boolean } = {}): Promise<OutlineEntry[]> {
  const body = await documentBodySize(doc as never).catch(() => undefined);
  const found: Found[] = [];
  const N = Math.min(doc.numPages, DETECT_MAX_PAGES);
  for (let n = 1; n <= N; n++) {
    if (opts.cancelled?.()) return [];
    await opts.idle?.();
    try {
      const page = await doc.getPage(n);
      const blocks = await reflowPage(page as never, ops, { body });
      for (const b of blocks) if (b.type === 'h' && b.level && b.level >= 2) found.push({ title: b.text, page: n, level: b.level });
      // A run-in "Abstract" opens the first paragraph in many styles ("Abstract—We present…", "ABSTRACT. …").
      if (n <= 2 && !found.some((f) => /^abstract$/i.test(clean(f.title)))) {
        const lead = blocks.find((b) => b.type === 'p' && /^abstract\b/i.test(b.text.trim()));
        if (lead) found.splice(found.findIndex((f) => f.page === n) < 0 ? found.length : found.findIndex((f) => f.page === n), 0, { title: 'Abstract', page: n, level: 2 });
      }
      // A long document's pages are let go as they are read, so its fonts and drawings do not pile up.
      if (doc.numPages > 60) page.cleanup?.();
    } catch { /* an unreadable page has no headings */ }
  }
  const entries = tidyDetected(found);
  // A few lines on a single page (a scan's misread letters, a form) are not a table of contents.
  return new Set(entries.map((e) => e.page)).size >= 2 ? entries : [];
}

// ── finding entries in their page's text ──

/**
 * Finds each entry's words in its page's text and records the line's box (and its height, when the source gave
 * none). Titles that do not appear as written (a guide's "Abstract and 1 Introduction") are tried by their first part.
 */
export async function locateEntries(doc: DocLike, entries: OutlineEntry[], opts: { idle?: () => Promise<void>; cancelled?: () => boolean; maxPages?: number } = {}): Promise<OutlineEntry[]> {
  const byPage = new Map<number, number[]>();
  entries.forEach((e, i) => byPage.set(e.page, [...(byPage.get(e.page) ?? []), i]));
  const out = entries.map((e) => ({ ...e }));
  let read = 0;
  for (const [n, idx] of [...byPage].sort((a, b) => a[0] - b[0])) {
    if (opts.cancelled?.() || read++ >= (opts.maxPages ?? 600)) break;
    await opts.idle?.();
    try {
      const page = await doc.getPage(n);
      const lines = await pageLines(page);
      let from = 0;
      for (const i of idx) {
        const e = out[i];
        const hit = findLine(lines, e.title, e.y, from);
        if (!hit) continue;
        from = hit.index;
        e.box = hit.box;
        if (e.y == null || Math.abs(e.y - hit.box[1]) < 0.08) e.y = hit.box[1];
      }
    } catch { /* leave the entries as they were */ }
  }
  return out;
}

interface PageLine { text: string; flat: string; bare: string; box: Box }

/** The page's text as lines (items sharing a baseline and adjacent), top to bottom in reading order. */
async function pageLines(page: PageLike): Promise<PageLine[]> {
  const { width: W, height: H } = page.getViewport({ scale: 1 });
  const [vx0, vy0] = [page.view[0] ?? 0, page.view[1] ?? 0];
  const content = await page.getTextContent();
  const lines: { text: string; x0: number; x1: number; y: number; size: number }[] = [];
  for (const raw of content.items as TextItemLike[]) {
    if (typeof raw.str !== 'string' || !raw.str.trim()) continue;
    const [a, b, , d, e, f] = raw.transform;
    if (Math.abs(b) > Math.abs(a) * 0.5) continue;
    const size = Math.hypot(b, d) || raw.height || 10;
    const x = e - vx0, y = H - (f - vy0);
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - y) < size * 0.4 && x >= last.x1 - size && x - last.x1 < size * 2.5) {
      last.text += (/\s$/.test(last.text) || x - last.x1 < size * 0.12 ? '' : ' ') + raw.str;
      last.x1 = Math.max(last.x1, x + raw.width);
      last.size = Math.max(last.size, size);
    } else lines.push({ text: raw.str, x0: x, x1: x + raw.width, y, size });
  }
  return lines.map((l) => ({
    text: l.text, flat: fold(l.text), bare: bare(l.text),
    box: [clamp(l.x0 / W), clamp((l.y - l.size * 0.95) / H), clamp((l.x1 - l.x0) / W), clamp((l.size * 1.25) / H)] as Box,
  }));
}

function findLine(lines: PageLine[], title: string, y: number | undefined, from: number): { index: number; box: Box } | null {
  const first = title.split(/\s+(?:and|to)\s+|[,:;]\s+/)[0];
  const tries = [fold(title), fold(first), bare(title)].filter((t, i, a) => t.length >= 3 && a.indexOf(t) === i);
  for (const t of tries) {
    const want = t.slice(0, 28);
    // The same words, with or without the numbering on either side ("Introduction" and "1 Introduction").
    const match = (l: PageLine) => l.flat.startsWith(want) || (want.startsWith(l.flat) && l.flat.length >= Math.min(8, want.length))
      || (want.length >= 6 && l.bare.startsWith(want));
    // Prefer the match nearest the height the source gave, then the first after the previous entry.
    const hits = lines.map((l, index) => ({ l, index })).filter(({ l }) => match(l));
    if (!hits.length) continue;
    const pick = y != null
      ? hits.sort((p, q) => Math.abs(p.l.box[1] - y) - Math.abs(q.l.box[1] - y))[0]
      : hits.find((h) => h.index >= from) ?? hits[0];
    // A heading wrapped onto a second line: widen the box to cover it.
    const box: Box = [...pick.l.box];
    const next = lines[pick.index + 1];
    if (next && t.length > pick.l.flat.length + 3 && t.slice(pick.l.flat.length).startsWith(next.flat.slice(0, 10)) && next.flat.length) {
      const x0 = Math.min(box[0], next.box[0]);
      box[2] = Math.max(box[0] + box[2], next.box[0] + next.box[2]) - x0;
      box[0] = x0;
      box[3] = next.box[1] + next.box[3] - box[1];
    }
    return { index: pick.index, box };
  }
  return null;
}

// ── the reader's entry point ──

/** Lets the browser breathe between pages: the next idle moment, or a short timeout where there is none. */
export const idle = () => new Promise<void>((done) => {
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(() => done(), { timeout: 400 }); else setTimeout(done, 16);
});

const memory = new Map<string, Promise<Outline | null>>();
const listeners = new Map<string, Set<(o: Outline) => void>>();
const STORE = 'grove.papers.outline.v1:';

/** Hears about an outline again once its entries have been found in the text (their heights and boxes). */
export function onOutlineUpdate(key: string, fn: (o: Outline) => void) {
  const set = listeners.get(key) ?? new Set();
  listeners.set(key, set.add(fn));
  return () => { set.delete(fn); };
}

/**
 * A detected outline good enough to stand in for a reading guide's sections: the guide groups sections ("5.5 … and
 * 5.6 …") for its summaries, while the paper's own numbered headings make the better table of contents.
 */
export function confident(entries: OutlineEntry[], guideSections: number) {
  const numbered = entries.filter((e) => numbering(e.title)).length;
  return numbered >= 4 && numbered >= entries.length * 0.6 && entries.length >= guideSections * 0.6;
}

/** Headings detected and found in the text, kept per document in localStorage (detection reads every page). */
function detected(key: string, doc: DocLike, ops: OpsLike, cancelled?: () => boolean): Promise<OutlineEntry[]> {
  try {
    const saved = localStorage.getItem(STORE + key);
    if (saved) return Promise.resolve((JSON.parse(saved) as Outline).entries ?? []);
  } catch { /* storage blocked or damaged */ }
  return (async () => {
    const found = await detectOutline(doc, ops, { idle, cancelled });
    const entries = found.length ? await locateEntries(doc, found, { idle, cancelled }) : [];
    if (cancelled?.()) throw new Error('closed');
    try { localStorage.setItem(STORE + key, JSON.stringify({ source: 'detected', entries })); } catch { /* storage full or blocked */ }
    return entries;
  })();
}

/**
 * The outline for an open document: the PDF's own; else the reading guide's sections at once, replaced by the
 * detected headings when those are numbered and complete; else the detected headings. `key` identifies the document
 * (its id and fingerprint); `cancelled` says the document has been closed, so a half-done detection is not kept.
 * Listeners (onOutlineUpdate) hear when entries have been found in the text or the guide's list is replaced.
 */
export function outlineFor(key: string, doc: DocLike, ops: OpsLike, guide: Promise<Guide | null>, cancelled?: () => boolean): Promise<Outline | null> {
  const hit = memory.get(key);
  if (hit) return hit;
  const notify = (o: Outline) => { for (const fn of listeners.get(key) ?? []) fn({ ...o }); };
  const located = (o: Outline, maxPages?: number) => {
    const from = o.entries;
    locateEntries(doc, from, { idle, cancelled, maxPages }).then((entries) => {
      if (cancelled?.()) { memory.delete(key); return; } // closed before the end: start afresh next time
      if (o.entries !== from) return; // replaced meanwhile
      o.entries = entries;
      notify(o);
    }).catch(() => undefined);
    return o;
  };
  const job = (async (): Promise<Outline | null> => {
    const own = await pdfOutline(doc);
    // Scanned reports can carry a couple of bookmarks for the cover pages alone; the guide's sections say more.
    const stub = own.length < 6 && own.length * 3 < ((await guide.catch(() => null))?.sections.length ?? 0);
    if (own.length >= 2 && !stub) return located({ source: 'pdf', entries: own }, 300);
    const g = await guide.catch(() => null);
    if (g?.sections.length) {
      const o = located({ source: 'guide', entries: guideOutline(g) });
      detected(key, doc, ops, cancelled).then((entries) => {
        if (cancelled?.()) { memory.delete(key); return; }
        if (!confident(entries, g.sections.length)) return;
        o.source = 'detected';
        o.entries = entries;
        notify(o);
      }).catch(() => memory.delete(key));
      return o;
    }
    const entries = await detected(key, doc, ops, cancelled);
    return entries.length ? { source: 'detected', entries } : null;
  })();
  memory.set(key, job);
  job.catch(() => memory.delete(key));
  return job;
}

/** The entry being read: the last one that starts at or above the reading line (page plus fraction down it). */
export function currentEntry(entries: OutlineEntry[], page: number, frac: number): number {
  let best = -1;
  entries.forEach((e, i) => {
    if (e.page < page || (e.page === page && (e.y ?? 0) <= frac + 0.02)) {
      if (best < 0 || e.page > entries[best].page || (e.page === entries[best].page && (e.y ?? 0) >= (entries[best].y ?? 0))) best = i;
    }
  });
  return best;
}

/** The entry whose heading line is under a point on a page (fractions of the page), or -1. */
export function entryAt(entries: OutlineEntry[], page: number, fx: number, fy: number): number {
  const pad = 0.004;
  return entries.findIndex((e) => e.page === page && !!e.box && fx >= e.box[0] - pad && fx <= e.box[0] + e.box[2] + pad && fy >= e.box[1] - pad && fy <= e.box[1] + e.box[3] + pad);
}

/**
 * The text of a section, from its heading to the next entry's (at most a few pages and about 14,000 characters), for
 * asking AI about it.
 */
export async function sectionText(doc: DocLike, entries: OutlineEntry[], i: number): Promise<{ text: string; from: number; to: number }> {
  const e = entries[i];
  const next = entries.slice(i + 1).find((x) => x.page > e.page || (x.page === e.page && (x.y ?? 0) > (e.y ?? 0)));
  const last = Math.min(doc.numPages, next ? next.page : e.page + 3, e.page + 5);
  const parts: string[] = [];
  for (let n = e.page; n <= last; n++) {
    const lines = await pageLines(await doc.getPage(n));
    let from = 0, to = lines.length;
    if (n === e.page) { const h = findLine(lines, e.title, e.y, 0); if (h) from = h.index; }
    if (next && n === next.page) { const h = findLine(lines, next.title, next.y, n === e.page ? from + 1 : 0); if (h && h.index > from) to = h.index; }
    parts.push(lines.slice(from, to).map((l) => l.text).join('\n'));
    if (parts.join('\n').length > 14000) break;
  }
  const text = parts.join('\n').replace(/-\n(?=[a-z])/g, '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 14000);
  return { text, from: e.page, to: last };
}

// ── reading guide summaries for headings ──

/**
 * The reading guide section a heading belongs to: by its number ("5.2" in "5.2 Leader election", or in a guide
 * section titled "5.1 to 5.3 …" or "5.5 … and 5.6 …"), else by its words, near its page. A sub-section with no
 * section of its own falls back to its parent's ("5.2.1" to "5.2"), marked as such.
 */
export function guideSectionFor(g: Guide, title: string, page: number): { index: number; parent: boolean } | null {
  const n = numbering(title);
  const near = (i: number) => Math.abs(g.sections[i].page - page) <= 2;
  if (n && (n.kind === 'arabic' || n.kind === 'roman' || n.kind === 'letter')) {
    const has = (t: string, num: string) => new RegExp(`(^|[\\s,(])${num.replace(/\./g, '\\.')}(?=[\\s,:)]|$)`).test(t);
    const inRange = (t: string, num: string) => {
      const r = /(\d+(?:\.\d+)*)\s*(?:to|-|–)\s*(\d+(?:\.\d+)*)/.exec(t);
      if (!r) return false;
      const parts = (s: string) => s.split('.').map(Number);
      const [a, b, x] = [parts(r[1]), parts(r[2]), parts(num)];
      if (a.length !== x.length || a.slice(0, -1).join('.') !== x.slice(0, -1).join('.')) return false;
      return x[x.length - 1] >= a[a.length - 1] && x[x.length - 1] <= b[b.length - 1];
    };
    let num = n.num;
    for (let up = 0; num; up++) {
      const i = g.sections.findIndex((s, k) => (has(s.title, num) || inRange(s.title, num)) && (near(k) || up === 0));
      if (i >= 0) return { index: i, parent: up > 0 };
      num = num.includes('.') ? num.slice(0, num.lastIndexOf('.')) : '';
    }
  }
  const w = words(title.replace(NUMBERED, ''));
  if (w.length >= 5) {
    const i = g.sections.findIndex((s, k) => near(k) && (words(s.title).includes(w) || (words(s.title).length >= 5 && w.includes(words(s.title)))));
    if (i >= 0) return { index: i, parent: false };
  }
  return null;
}
