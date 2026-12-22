/**
 * Reading guides: a pre-written walk through each paper, section by section, with notes pinned to passages.
 *
 * Guides are static files at /guides/<id>.json. Each note names its page and a short quote from that page; the
 * reader finds the quote in the page's text layer at run time and highlights it, so no geometry is stored.
 */
import { getOwnGuide, toPageRects, type Rect } from './store';
import { fold } from './guideCheck';
import { closeUp } from './space';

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

export const GUIDE_KINDS: Record<GuideKind, { label: string; color: string; wash: string }> = {
  key: { label: 'Key idea', color: '#C98A00', wash: 'rgba(240, 180, 20, 0.22)' },
  method: { label: 'How it works', color: '#2F6FCC', wash: 'rgba(60, 130, 230, 0.16)' },
  result: { label: 'Result', color: '#23925A', wash: 'rgba(40, 170, 100, 0.17)' },
  definition: { label: 'Definition', color: '#7D4FC9', wash: 'rgba(140, 90, 220, 0.15)' },
  limitation: { label: 'Limitation', color: '#C9392F', wash: 'rgba(220, 70, 60, 0.14)' },
  context: { label: 'Context', color: '#66737F', wash: 'rgba(110, 125, 140, 0.15)' },
  critique: { label: 'Critique', color: '#B4466E', wash: 'rgba(200, 70, 120, 0.14)' },
  hindsight: { label: 'Hindsight', color: '#1E8A8A', wash: 'rgba(30, 150, 150, 0.15)' },
};

export type GuidePartKey = 'short' | 'context' | 'why' | 'contributions' | 'terms' | 'chapters' | 'evaluation' | 'strengths' | 'weaknesses' | 'hindsight' | 'today' | 'questions' | 'next';

/** The parts a guide has, in reading order: what the paper is, a walk through it, then the verdict and what to do next. */
export function guideParts(g: Guide, hasLinks = false): { key: GuidePartKey; title: string }[] {
  const all: [GuidePartKey, string, unknown][] = [
    ['short', 'In short', g.tldr],
    ['context', 'Context', g.context],
    ['why', 'Why it matters', g.why],
    ['contributions', 'Contributions', g.contributions.length],
    ['terms', 'Key terms', g.terms.length],
    ['chapters', 'Chapter by chapter', g.sections.length],
    ['evaluation', 'Evaluation', g.evaluation],
    ['strengths', 'Strengths', g.strengths?.length],
    ['weaknesses', 'Weaknesses', g.weaknesses?.length],
    ['hindsight', 'In hindsight', g.hindsight],
    ['today', 'If it were designed today', g.future],
    ['questions', 'Test yourself', g.questions.length],
    ['next', 'Read next', g.related.length || hasLinks],
  ];
  return all.filter(([, , on]) => on).map(([key, title]) => ({ key, title }));
}

/** Minutes to read the guide at 230 words a minute, with or without the notes on each chapter. */
export function guideMinutes(g: Guide, notes: boolean): number {
  const text = [g.tldr, g.context, g.why, ...g.contributions, g.evaluation, g.hindsight, g.future,
    ...[...(g.strengths ?? []), ...(g.weaknesses ?? [])].flatMap((x) => [x.point, x.detail]),
    ...g.sections.flatMap((s) => [s.summary, ...(notes ? s.notes.flatMap((n) => [n.quote, n.note]) : [])])];
  return Math.max(1, Math.round(text.join(' ').split(/\s+/).length / 230));
}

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
  for (const m of marks) {
    const q = fold(m.quote);
    const at = q.length >= 8 ? flat.indexOf(q) : -1;
    if (at < 0) continue;
    const end = at + q.length - 1;
    const range = document.createRange();
    range.setStart(nodes[at], offsets[at]);
    range.setEnd(nodes[end], offsets[end] + 1);
    const flatRects = closeUp(page, [...range.getClientRects()]);
    const rects = toPageRects(flatRects.rects, flatRects.box);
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
