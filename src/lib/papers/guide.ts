/**
 * Reading guides: a pre-written walk through each paper, section by section, with notes pinned to passages.
 *
 * Guides are static files at /guides/<id>.json. Each note names its page and a short quote from that page; the
 * reader finds the quote in the page's text layer at run time and highlights it, so no geometry is stored.
 */
import { getOwnGuide, toPageRects, type Rect } from './store';
import { fold } from './guideCheck';

export type GuideKind = 'key' | 'method' | 'result' | 'definition' | 'limitation' | 'context' | 'critique' | 'hindsight';

export interface GuideNote { page: number; quote: string; kind: GuideKind; note: string; refs?: string[] }
export interface GuideSection { title: string; page: number; summary: string; notes: GuideNote[] }
/** A question with a model answer (version 2), or a bare question (version 1 guides). */
export type GuideQuestion = string | { q: string; a: string };
export interface GuidePoint { point: string; detail: string }
export interface Guide {
  id: string;
  /** 2: the critical guides, with context, evaluation, strengths, weaknesses, hindsight and future. */
  version?: number;
  tldr: string;
  why: string;
  contributions: string[];
  sections: GuideSection[];
  terms: { term: string; meaning: string }[];
  questions: GuideQuestion[];
  related: { id: string; why: string }[];
  /** Markdown: the problem as it stood, prior work and the authors' bet. */
  context?: string;
  /** Markdown: the evaluation read critically. */
  evaluation?: string;
  strengths?: GuidePoint[];
  weaknesses?: GuidePoint[];
  /** Markdown: what aged well, what did not, adoption and successors. */
  hindsight?: string;
  /** Markdown: what a redesign today would change, and open problems. */
  future?: string;
  /** Catalog papers the long-form parts mention. */
  refs?: string[];
  /** The PDF is a scan: quotes were read from the page images and cannot be highlighted. */
  textLayer?: 'garbled';
}

export const questionText = (q: GuideQuestion) => (typeof q === 'string' ? q : q.q);
export const questionAnswer = (q: GuideQuestion) => (typeof q === 'string' ? '' : q.a);

/** A note with its position in the guide, used as a stable key. */
export interface GuideMark extends GuideNote { key: string; section: string }

/**
 * Guide note kinds. Every kind is drawn the same way (one colour, --guide, with a dotted underline) so the reading
 * guide's notes read as one layer, apart from your own highlights; the kind is said in words where the note opens.
 */
const GUIDE_STYLE = { color: 'var(--guide)', wash: 'var(--guide-wash)' };
export const GUIDE_KINDS: Record<GuideKind, { label: string; color: string; wash: string }> = {
  key: { label: 'Key idea', ...GUIDE_STYLE },
  method: { label: 'How it works', ...GUIDE_STYLE },
  result: { label: 'Result', ...GUIDE_STYLE },
  definition: { label: 'Definition', ...GUIDE_STYLE },
  limitation: { label: 'Limitation', ...GUIDE_STYLE },
  context: { label: 'Context', ...GUIDE_STYLE },
  critique: { label: 'Critique', ...GUIDE_STYLE },
  hindsight: { label: 'Hindsight', ...GUIDE_STYLE },
};

const cache = new Map<string, Promise<Guide | null>>();
export function loadGuide(id: string): Promise<Guide | null> {
  if (!cache.has(id)) {
    cache.set(id, fetch(`/guides/${id}.json`)
      .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() as Promise<Guide> : null))
      .catch(() => { cache.delete(id); return null; }));
  }
  return cache.get(id)!;
}

/** The guide a reader sees for a paper: one Claude wrote for them on this device, else the shipped one. */
export async function loadReaderGuide(id: string): Promise<Guide | null> {
  const own = await getOwnGuide(id).catch(() => undefined);
  return own?.guide ?? (id.startsWith('mine-') ? null : loadGuide(id));
}

export const guideMarks = (g: Guide): GuideMark[] =>
  g.sections.flatMap((s, si) => s.notes.map((n, ni) => ({ ...n, key: `${si}.${ni}`, section: s.title })));


/**
 * Finds each quote in a rendered text layer and returns its line rectangles as page fractions. The text is folded
 * the same way the guide checker folds it, with a map from each folded character back to its text node.
 */
export function anchorMarks(layer: HTMLElement, page: HTMLElement, marks: { key: string; quote: string }[]): Map<string, Rect[]> {
  const out = new Map<string, Rect[]>();
  if (!marks.length) return out;
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  let flat = '';
  const nodes: Text[] = [];
  const offsets: number[] = [];
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const v = n.nodeValue ?? '';
    for (let i = 0; i < v.length; i++) {
      for (const ch of fold(v[i])) { flat += ch; nodes.push(n); offsets.push(i); }
    }
  }
  const box = page.getBoundingClientRect();
  for (const m of marks) {
    const q = fold(m.quote);
    const at = q.length >= 8 ? flat.indexOf(q) : -1;
    if (at < 0) continue;
    const end = at + q.length - 1;
    const range = document.createRange();
    range.setStart(nodes[at], offsets[at]);
    range.setEnd(nodes[end], offsets[end] + 1);
    const rects = toPageRects([...range.getClientRects()], box);
    if (rects.length) out.set(m.key, rects);
  }
  return out;
}

/**
 * Where a quote sits in a string, ignoring spacing, punctuation and case: [start, end) in the original string, or
 * null. Used by the text view to mark guide notes and highlights inside reflowed paragraphs.
 */
export function locateQuote(text: string, quote: string): [number, number] | null {
  const q = fold(quote);
  if (q.length < 8) return null;
  let flat = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) for (const ch of fold(text[i])) { flat += ch; at.push(i); }
  const i = flat.indexOf(q);
  if (i < 0) return null;
  return [at[i], at[i + q.length - 1] + 1];
}
