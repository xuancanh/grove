/**
 * Side by side: which passage of a cited paper a citing sentence is most likely about. Sentences are compared by the
 * words they share, rare words counting for more. It is a guess from wording, and says how sure it is.
 */
import { joinLines, sentenceSpans } from './sentences';

export interface Passage { page: number; text: string; score: number; shared: string[];
  /** How many of the shared words are not in the paper's own title. */
  telling: number }

const STOP = new Set(`a about above after again all also although an and any are as at be because been before being below between both but by can could did do does doing done down during each either et al etc few for from further had has have having here how however i if in into is it its itself just less like many may might more most much must near no nor not now of off often on once one only or other our out over own paper per provide provides rather same section see several should show shows shown since so some such than that the their them then there these they this those through thus to too two under until up upon us use used uses using very via was we well were what when where whether which while who whose why will with within without would you your approach based describe described work system systems propose proposed present presents first second new different figure table result results e.g i.e`.split(/\s+/));

/** A light stem, enough to match "replicated" with "replication". */
const stem = (w: string) => { const s = w.replace(/(?:ations?|ating|ated|ates|ate|ings?|edly|ed|ies|es|s|ly|al|ion|ions)$/, ''); return s.length >= 3 ? s : w; };
export const terms = (t: string) => (t.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]*[\p{L}\p{N}]/gu) ?? [])
  .flatMap((w) => (w.includes('-') ? w.split('-') : [w])).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map((w) => ({ word: w, stem: stem(w) }));

export function rankPassages(query: string, pages: string[], opts: { title?: string; until?: number; limit?: number } = {}): Passage[] {
  const windows: { page: number; text: string; stems: Map<string, string> }[] = [];
  const seen = new Map<string, number>();
  let total = 0;
  pages.forEach((raw, i) => {
    if (opts.until && i + 1 > opts.until) return;
    const text = joinLines(raw);
    const spans = sentenceSpans(text).filter(([a, b]) => b - a > 25);
    for (const [a, b] of spans) { total++; for (const s of new Set(terms(text.slice(a, b)).map((t) => t.stem))) seen.set(s, (seen.get(s) ?? 0) + 1); }
    for (let k = 0; k < spans.length; k += 1) {
      const [a] = spans[k], b = spans[Math.min(k + 1, spans.length - 1)][1];
      const t = text.slice(a, b);
      if (t.length > 1200) continue;
      windows.push({ page: i + 1, text: t, stems: new Map(terms(t).map((x) => [x.stem, x.word])) });
    }
  });
  if (!windows.length) return [];
  const title = new Set(terms(opts.title ?? '').map((t) => t.stem));
  const want = new Map<string, number>();
  for (const { stem: s } of terms(query)) {
    // The paper's own name appears all over it and says nothing about where to look.
    if (seen.has(s)) want.set(s, Math.log(1 + total / seen.get(s)!) * (title.has(s) ? 0.35 : 1));
  }
  const all = [...want.values()].reduce((n, v) => n + v, 0);
  if (!all) return [];
  const ranked = windows.map((w) => {
    let got = 0;
    const shared: [string, number][] = [];
    let telling = 0;
    for (const [s, v] of want) if (w.stems.has(s)) { got += v; shared.push([w.stems.get(s)!, v]); if (!title.has(s)) telling++; }
    // Long windows share words by chance.
    return { page: w.page, text: w.text, score: (got / all) * (1 / (1 + Math.max(0, w.stems.size - 30) / 60)), shared: shared.sort((a, b) => b[1] - a[1]).map(([x]) => x), telling };
  }).filter((p) => p.shared.length).sort((a, b) => b.score - a.score || a.page - b.page);
  // Overlapping windows say the same thing: keep the best of each.
  const out: Passage[] = [];
  for (const p of ranked) {
    if (out.some((o) => o.page === p.page && (o.text.includes(p.text.slice(0, 40)) || p.text.includes(o.text.slice(0, 40)) || o.text.includes(p.text.slice(-40))))) continue;
    out.push(p);
    if (out.length >= (opts.limit ?? 5)) break;
  }
  return out;
}

/** A fair share of the sentence in at least three telling words, or most of it in two: worth calling a match. */
export const goodMatch = (p: Passage | undefined) => !!p && ((p.telling >= 3 && p.score >= 0.22) || (p.telling >= 2 && p.score >= 0.5));
