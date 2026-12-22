/**
 * Finding text on screen: a sentence or symbol of the paper as a DOM range, in the printed page's text layer or the
 * reflowed text, and marking it with the browser's own highlights (no change to the page's elements).
 */
import { isUnnamed, termPattern } from './trace';

interface Flat { text: string; nodes: Text[]; at: number[] }

/** Letters, digits and symbols only: spacing, hyphens and line breaks differ between the page and its text. */
const keep = (ch: string) => ch.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u2010-\u2015-]/g, '');

function walk(root: Element) {
  return document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest('.grove-chrome, [data-gap], figcaption + button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
}

function squash(root: Element): Flat {
  const out: Flat = { text: '', nodes: [], at: [] };
  const w = walk(root);
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    const v = n.nodeValue ?? '';
    for (let i = 0; i < v.length; i++) for (const ch of keep(v[i])) { out.text += ch; out.nodes.push(n); out.at.push(i); }
  }
  return out;
}

const rangeOf = (f: Flat, from: number, to: number) => {
  const r = document.createRange();
  r.setStart(f.nodes[from], f.at[from]);
  r.setEnd(f.nodes[to - 1], f.at[to - 1] + 1);
  return r;
};

/** The element a page's text is in: the text layer of a printed page, or the section of the text view. */
export function pageText(root: ParentNode | null, page: number): HTMLElement | null {
  const node = root?.querySelector<HTMLElement>(`[data-page="${page}"]`);
  return node ? node.querySelector<HTMLElement>('.textLayer') ?? node : null;
}

/** A sentence on screen, or as much of its start as can be found. */
export function findText(root: Element, text: string): Range | null {
  const f = squash(root);
  const q = [...text].map(keep).join('');
  if (!q || !f.text) return null;
  const at = f.text.indexOf(q);
  if (at >= 0) return rangeOf(f, at, at + q.length);
  // A footnote mark or a page break in the middle: its first or last stretch still shows the place.
  for (const part of [q.slice(0, 40), q.slice(0, 24), q.slice(-40)]) {
    if (part.length < 16) continue;
    const i = f.text.indexOf(part);
    if (i >= 0) return rangeOf(f, i, i + part.length);
  }
  return null;
}

/** Text with spaces between the pieces the PDF sets apart, and a way back to the DOM. */
function spaced(root: Element): Flat {
  const out: Flat = { text: '', nodes: [], at: [] };
  const w = walk(root);
  let lastRun: Element | null = null;
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    const v = n.nodeValue ?? '';
    if (!v) continue;
    const run = n.parentElement!.closest('.textLayer > span, .markedContent > span, p, h2, h3, h4, h5, pre, figure') ?? n.parentElement;
    if (out.text && run !== lastRun && !/\s$/.test(out.text)) { out.text += ' '; out.nodes.push(n); out.at.push(0); }
    lastRun = run;
    for (let i = 0; i < v.length; i++) for (const ch of v[i].normalize('NFKC')) { out.text += ch; out.nodes.push(n); out.at.push(i); }
  }
  return out;
}

/** Every place a term shows on the page. */
export function findTerm(root: Element, term: string, max = 400): Range[] {
  const f = spaced(root), out: Range[] = [];
  for (const m of f.text.matchAll(termPattern(term))) { out.push(rangeOf(f, m.index, m.index + m[0].length)); if (out.length >= max) break; }
  return out;
}

/** The page's text around an element in it: the whole text, and where the element starts. */
export function textAround(root: Element, el: Element): { text: string; at: number } | null {
  const f = spaced(root);
  const i = f.nodes.findIndex((n) => el.contains(n));
  return i < 0 ? null : { text: f.text, at: i };
}
/** The same for a DOM position. */
export function textAtNode(root: Element, node: Node, offset: number): { text: string; at: number } | null {
  const f = spaced(root);
  let i = f.nodes.findIndex((n, k) => n === node && f.at[k] >= offset);
  if (i < 0) i = f.nodes.lastIndexOf(node as Text);
  return i < 0 ? null : { text: f.text, at: i };
}

/** The text node and offset under a point, in every browser. */
export function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
  const p = d.caretPositionFromPoint?.(x, y);
  if (p) return { node: p.offsetNode, offset: p.offset };
  const r = d.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

/** The word under a point (letters, digits and symbols up to a space or punctuation), if the point is really on it. */
export function wordAt(x: number, y: number): string {
  const c = caretAt(x, y);
  if (c?.node.nodeType !== Node.TEXT_NODE) return '';
  const v = c.node.nodeValue ?? '';
  const part = (i: number) => i >= 0 && i < v.length && (/[\p{L}\p{N}_]/u.test(v[i]) || isUnnamed(v[i]));
  let a = Math.min(c.offset, v.length);
  if (!part(a) && part(a - 1)) a--;
  if (!part(a)) return '';
  let b = a;
  while (part(a - 1)) a--;
  while (part(b + 1)) b++;
  const r = document.createRange();
  r.setStart(c.node, a);
  r.setEnd(c.node, b + 1);
  const hit = [...r.getClientRects()].some((q) => x >= q.left - 2 && x <= q.right + 2 && y >= q.top - 2 && y <= q.bottom + 2);
  return hit ? v.slice(a, b + 1) : '';
}

// ── marking ranges ──

type MarkName = 'grove-trace' | 'grove-voice' | 'grove-passage';
/** Marks ranges in the page's colours (see MARK_CSS); an empty list clears them. Older browsers show no marks. */
export function markRanges(name: MarkName, ranges: Range[]) {
  if (typeof CSS === 'undefined' || !('highlights' in CSS)) return;
  if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
}
export const MARK_CSS = `
::highlight(grove-trace) { background-color: rgba(214, 158, 46, 0.42); }
::highlight(grove-voice) { background-color: rgba(62, 124, 139, 0.32); }
::highlight(grove-passage) { background-color: rgba(94, 140, 90, 0.36); }
`;
