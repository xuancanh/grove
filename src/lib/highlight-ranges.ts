/**
 * Highlights inside a sentence. A book highlight belongs to one sentence; without `start`/`end` it covers the
 * whole sentence (every highlight made before exact selection), with them it covers that stretch of the
 * sentence's text. Offsets count characters of the stored sentence string, the one the reader renders, where
 * each verse line break (LINE_BREAK) is one character drawn as a <br>.
 *
 * Highlights in one sentence never overlap: a new one that overlaps others absorbs them (see planApply).
 */
import type { Highlight } from './types';

export interface TextRange { start: number; end: number }

type Ranged = Pick<Highlight, 'start' | 'end'>;

/** True when the highlight covers only part of its sentence. */
export const isPartial = (h: Ranged) => h.start != null && h.end != null;

/** The stretch of a sentence (of length `len`) a highlight covers. */
export function hlRange(h: Ranged, len: number): TextRange {
  if (!isPartial(h)) return { start: 0, end: len };
  const start = Math.max(0, Math.min(len, h.start!));
  return { start, end: Math.max(start, Math.min(len, h.end!)) };
}

const SPACE = /\s/; // \s includes U+2028, the verse line break
const WORD = /[\p{L}\p{N}'’]/u;

/**
 * Trims space off both ends of a range and widens it to whole words, so a drag that starts or stops inside a
 * word keeps that word. Returns null when nothing but space is left.
 */
export function snapToWords(text: string, start: number, end: number): TextRange | null {
  let s = Math.max(0, Math.min(text.length, start));
  let e = Math.max(s, Math.min(text.length, end));
  while (s < e && SPACE.test(text[s])) s++;
  while (e > s && SPACE.test(text[e - 1])) e--;
  if (s >= e) return null;
  while (s > 0 && WORD.test(text[s - 1]) && WORD.test(text[s])) s--;
  while (e < text.length && WORD.test(text[e]) && WORD.test(text[e - 1])) e++;
  return { start: s, end: e };
}

/** True when a range covers all of the sentence's words (leading or trailing space and breaks aside). */
export function coversSentence(text: string, r: TextRange): boolean {
  const lead = text.length - text.trimStart().length;
  const trail = text.length - text.trimEnd().length;
  return r.start <= lead && r.end >= text.length - trail;
}

/** The words of a stretch of a sentence as plain text, verse breaks shown as " / ". */
export function rangeText(text: string, r: TextRange): string {
  return text.slice(r.start, r.end).replace(/^[\s\u2028]+|[\s\u2028]+$/g, '').replace(/ ?\u2028 ?/g, ' / ').trim();
}

const overlaps = (a: TextRange, b: TextRange) => a.start < b.end && b.start < a.end;

/** The sentence's highlights that overlap a range. */
export function overlapping<H extends Ranged>(text: string, inSentence: H[], r: TextRange): H[] {
  return inSentence.filter((h) => overlaps(hlRange(h, text.length), r));
}

/** The sentence's highlight that contains the whole range, if one does. */
export function covering<H extends Ranged>(text: string, inSentence: H[], r: TextRange): H | undefined {
  return inSentence.find((h) => {
    const x = hlRange(h, text.length);
    return x.start <= r.start && x.end >= r.end;
  });
}

export type ApplyPlan<H> =
  | { kind: 'retag'; target: H }
  | { kind: 'create'; range: TextRange | null; remove: H[]; note: string };

/**
 * What tagging a range of a sentence does. Inside one existing highlight: retag that highlight. Otherwise a new
 * highlight covering the range and every highlight it overlaps (they merge into it, notes kept); `range` is null
 * when the result covers the whole sentence, which is stored the old way, without offsets.
 */
export function planApply<H extends Ranged & { note?: string }>(text: string, inSentence: H[], r: TextRange): ApplyPlan<H> {
  const hit = overlapping(text, inSentence, r);
  const container = covering(text, hit, r);
  if (container && hit.length === 1) return { kind: 'retag', target: container };
  let start = r.start;
  let end = r.end;
  for (const h of hit) {
    const x = hlRange(h, text.length);
    start = Math.min(start, x.start);
    end = Math.max(end, x.end);
  }
  const range = coversSentence(text, { start, end }) ? null : { start, end };
  const note = hit.map((h) => h.note ?? '').filter(Boolean).join('\n\n');
  return { kind: 'create', range, remove: hit, note };
}

export interface Piece<H> extends TextRange { hl?: H; pending?: boolean }

/**
 * Cuts a sentence into runs for drawing: runs under a partial highlight, runs under the pending selection wash
 * (only where no highlight is), and plain runs. Whole-sentence highlights are drawn on the sentence itself.
 */
export function pieces<H extends Ranged>(text: string, partials: H[], pending: TextRange | null): Piece<H>[] {
  const len = text.length;
  const ranged = partials.map((h) => ({ h, r: hlRange(h, len) })).filter((x) => x.r.end > x.r.start);
  const cuts = new Set([0, len]);
  for (const { r } of ranged) { cuts.add(r.start); cuts.add(r.end); }
  if (pending) { cuts.add(Math.max(0, Math.min(len, pending.start))); cuts.add(Math.max(0, Math.min(len, pending.end))); }
  const points = [...cuts].sort((a, b) => a - b);
  const out: Piece<H>[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const start = points[i];
    const end = points[i + 1];
    const hl = ranged.find((x) => x.r.start <= start && x.r.end >= end)?.h;
    const isPending = !hl && !!pending && pending.start <= start && pending.end >= end;
    const last = out[out.length - 1];
    if (last && last.hl === hl && !!last.pending === isPending) last.end = end;
    else out.push({ start, end, ...(hl ? { hl } : {}), ...(isPending ? { pending: true } : {}) });
  }
  return out;
}
