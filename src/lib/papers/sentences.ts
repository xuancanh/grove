/** Sentences of a paper, for reading aloud, tracing a symbol and matching a citation to the passage it is about. */

/** Dots that do not end a sentence. */
const ABBREV = /(?:\b(?:e\.g|i\.e|cf|vs|al|etc|resp|approx|Fig|Figs|Sec|Secs|Eq|Eqs|Eqn|Eqns|Ref|Refs|Tab|Thm|Def|Prop|Alg|Ch|No|Vol|pp|Dr|Mr|Mrs|Ms|Prof|Inc|Corp|Ltd|St|Jr|w\.r\.t|a\.k\.a|et)|\b[A-Z])\.$/;

/** Sentences with where each starts and ends in the text. */
export function sentenceSpans(text: string): [number, number][] {
  const out: [number, number][] = [];
  let from = 0;
  const re = /[.!?]["'”’)\]]*(?=\s+["'“‘([]?[\p{Lu}\d[(])|\n{2,}/gu;
  const push = (a: number, b: number) => {
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (b > a) out.push([a, b]);
  };
  for (const m of text.matchAll(re)) {
    const end = m.index + m[0].length;
    if (m[0][0] === '.') {
      if (ABBREV.test(text.slice(Math.max(from, m.index - 12), m.index + 1))) continue;
      // "3. Results": a number on its own is a label, not a sentence.
      if (/^\s*\d{1,3}$/.test(text.slice(from, m.index))) continue;
    }
    push(from, end);
    from = end;
  }
  push(from, text.length);
  return out;
}
export const sentences = (text: string) => sentenceSpans(text).map(([a, b]) => text.slice(a, b));

/** Extracted text as prose: lines joined, words broken over a line put back together. */
export const joinLines = (t: string) => t.replace(/(\p{L})-\n(?=\p{Ll})/gu, '$1').replace(/\s*\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim();

/** The sentence around a place in a text. */
export function sentenceAt(text: string, at: number): string {
  const s = sentenceSpans(text).find(([a, b]) => at >= a && at < b) ?? sentenceSpans(text).find(([a]) => a >= at);
  return s ? text.slice(...s) : '';
}

/**
 * How a sentence is said: citations left out, short forms in full, addresses not spelled out.
 */
export function spoken(s: string): string {
  return s
    .replace(/\s*\[(?:\d{1,3}(?:\s*[,;–-]\s*)?)+\]/g, '')
    .replace(/\s*\[[A-Z][A-Za-z+]{1,8}\d{2}[a-z]?(?:\s*[,;]\s*[A-Z][A-Za-z+]{1,8}\d{2}[a-z]?)*\]/g, '')
    .replace(/https?:\/\/\S+/g, 'link')
    .replace(/\be\.g\.,?/g, 'for example,').replace(/\bi\.e\.,?/g, 'that is,').replace(/\bet al\.?/g, 'and others').replace(/\bcf\./g, 'compare').replace(/\bw\.r\.t\./g, 'with respect to').replace(/\bvs\./g, 'versus')
    .replace(/\bFigs?\.\s*(?=\d)/g, 'Figure ').replace(/\bSecs?\.\s*(?=\d)/g, 'Section ').replace(/§\s*(?=\d)/g, 'Section ').replace(/\bEqs?n?\.\s*(?=[\d(])/g, 'Equation ').replace(/\bTab\.\s*(?=\d)/g, 'Table ')
    .replace(/[•▪■◦]/g, '').replace(/\s+([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

/** Long sentences in shorter breaths: some browsers' voices stop partway through a long one. */
export function breaths(s: string, max = 220): string[] {
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const at = Math.max(head.lastIndexOf('; '), head.lastIndexOf(': '), head.lastIndexOf(', '), head.lastIndexOf(' – '));
    const cut = at > max * 0.35 ? at + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}
