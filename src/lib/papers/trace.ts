/**
 * "Where used": every place a symbol, term or abbreviation appears in the paper, and the sentence that most likely
 * introduces it. Worked out from the paper's text by the wording around each use; nothing is sent anywhere.
 */
import { joinLines, sentenceSpans } from './sentences';

export interface Use {
  page: number;
  /** The sentence, and where the term sits in it. */
  text: string;
  from: number;
  to: number;
  /** How much the wording looks like a definition (0: a plain use). */
  score: number;
}
export interface Trace { term: string; uses: Use[]; definition: Use | null }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GREEK = /[\u0370-\u03ff\u{1d6a8}-\u{1d7cb}]/u;

/**
 * A glyph the PDF gives no Unicode name (common for Greek letters in older TeX papers): it comes out as a control or
 * private code, the same one wherever that font is used, so its uses can be found though the letter is unknown.
 */
export const isUnnamed = (ch: string) => { const c = ch.codePointAt(0) ?? 0; return (c < 32 && c !== 9 && c !== 10 && c !== 13) || (c >= 0x7f && c <= 0x9f) || (c >= 0xe000 && c <= 0xf8ff); };
/** Text for showing: unnamed glyphs as a box. */
export const showable = (s: string) => [...s].map((c) => (isUnnamed(c) ? '▯' : c)).join('');

/** Symbols and abbreviations are matched as written; ordinary words in any case, with a plural s. */
export function termPattern(term: string): RegExp {
  const t = term.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const exact = t.length <= 2 || GREEK.test(t) || /[A-Z].*[A-Z]/.test(t) || /\d/.test(t);
  // Spaces around dots and brackets come and go in a PDF's text: "TT.now()" may read "TT. now ()".
  const body = (t.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? []).map((k) => (/^\s/.test(k) ? '[\\s-]+' : /[\p{L}\p{N}_]/u.test(k) ? k : `\\s*${esc(k)}\\s*`)).join('').replace(/^\\s\*|\\s\*$/g, '');
  return new RegExp(`(?<![\\p{L}\\p{N}_])${body}${exact ? '' : '(?:s|es)?'}(?![\\p{L}\\p{N}_])`, exact ? 'gu' : 'giu');
}

/** A word worth tapping: a Greek letter, or a letter standing alone as a variable (not the words "a" and "I"). */
export function isSymbol(token: string): boolean {
  const t = token.normalize('NFKC');
  if (t.length === 1 && isUnnamed(t)) return true;
  if (GREEK.test(t)) return [...t].length <= 3;
  return /^[b-zB-HJ-Z]$/.test(t) || /^[A-Za-z][0-9]$/.test(t);
}

/** "a" and "I" are words far more often than symbols: keep them only next to something mathematical. */
const wordy = (s: string, from: number, to: number) => {
  const w = s.slice(from, to);
  if (w !== 'a' && w !== 'A' && w !== 'I') return false;
  return /^\s+\p{L}{2,}/u.test(s.slice(to)) && !/[=<>≤≥+∈(,]\s*$/.test(s.slice(0, from));
};

const SMALL = new Set(['of', 'the', 'and', 'for', 'in', 'on', 'to', 'a', 'an', 'with', 'by']);
/** Whether words spell an abbreviation by their first letters ("log-structured merge" → LSM), small words optional. */
export function spells(words: string, short: string): boolean {
  const parts = words.toLowerCase().split(/[\s-]+/).filter(Boolean), want = short.replace(/(?<=[A-Z]{2})s$/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const fits = (i: number, k: number): boolean => {
    if (k === want.length) return parts.slice(i).every((p) => SMALL.has(p));
    if (i === parts.length) return false;
    for (let n = 1; n <= Math.min(3, parts[i].length); n++) if (want.startsWith(parts[i].slice(0, n), k) && fits(i + 1, k + n)) return true;
    return SMALL.has(parts[i]) && fits(i + 1, k);
  };
  return want.length > 1 && fits(0, 0);
}

export function definitionScore(s: string, from: number, to: number): number {
  const before = s.slice(0, from), after = s.slice(to), term = s.slice(from, to);
  // "Log-Structured Merge (LSM)": the long form just before the short one in brackets, or the other way round.
  if (/^[A-Z][A-Za-z0-9-]*$/.test(term) && term.length > 1) {
    const words = /((?:[\p{L}\p{N}-]+\s+){1,7})\($/u.exec(before)?.[1]?.trim().split(/\s+/);
    if (words && /^\s*[),;]/.test(after)) for (let i = 0; i < words.length; i++) if (spells(words.slice(i).join(' '), term)) return 10;
    const long = /^\s*\(([^)]{4,80})\)/.exec(after)?.[1];
    if (long && spells(long, term)) return 9;
  }
  let score = 0;
  if (/\b(?:let|denote|define|defined?\s+as|definition\s+of)\s+(?:by\s+)?(?:the\s+|an?\s+)?$/i.test(before)) score = 8;
  if (/^\s*(?:be|denotes?|represents?|stands?\s+for|refers?\s+to|(?:is|are)\s+(?:defined|called|the\s+(?:number|set|size|time|probability|total|maximum|minimum|average|length|fraction|cost|rate|ratio|vector|matrix|function|sum)))\b/i.test(after)) score = Math.max(score, 8);
  if (/\b(?:define|denote|represent|write)s?\b[^.;]{0,90}\b(?:as|by)\s+$/i.test(before) && /^\s*(?:[,.;(]|$|and\b|where\b)/.test(after)) score = Math.max(score, 8);
  if (/^\s*(?::=|≜|≡|≝)/.test(after)) score = Math.max(score, 8);
  if (/\b(?:called|termed|named|known\s+as|refer(?:red)?\s+to\s+(?:\w+\s+){0,3}as|we\s+(?:call|term)\s+(?:\w+\s+){0,5})\s*(?:the\s+|an?\s+)?["“'‘]?$/i.test(before)
    // "refer to as Paxos writes" names Paxos writes, not Paxos.
    && /^["”'’]?\s*(?:[^\s\p{L}]|$|(?:and|or|which|that|is|are|to|in|for|when|if)\b)/u.test(after)) score = Math.max(score, 7);
  if (/\bwhere\s+(?:[^.]{0,60}\band\s+)?$/i.test(before) && /^\s*(?:is|are|=|∈)/.test(after)) score = Math.max(score, 7);
  if (/^\s*(?:is|are)\s+(?:an?|the|any|our|that)\b/i.test(after)) score = Math.max(score, /(?:^|[.,;:]\s*|\bthe\s+|\ban?\s+)$/i.test(before) ? 5 : 3);
  if (/^\s*=/.test(after)) score = Math.max(score, 3);
  if (/^["”'’]?\s*,\s+(?:an?|the|which\s+is)\b/i.test(after)) score = Math.max(score, 2);
  return score;
}

export function traceTerm(pages: string[], term: string, opts: { until?: number } = {}): Trace {
  const clean = term.normalize('NFKC').replace(/\s+/g, ' ').replace(/^[\s"'“‘(]+|[\s"'”’,.;:]+$/g, '').replace(/^([^(]*)\)+$/, '$1').trim();
  const uses: Use[] = [];
  if (!clean) return { term: clean, uses, definition: null };
  const re = termPattern(clean);
  pages.forEach((raw, i) => {
    const text = joinLines(raw.normalize('NFKC'));
    for (const [a, b] of sentenceSpans(text)) {
      const s = text.slice(a, b);
      let best: Use | null = null;
      for (const m of s.matchAll(re)) {
        const from = m.index, to = from + m[0].length;
        if (wordy(s, from, to)) continue;
        // In the reference list nothing is being defined.
        const score = opts.until && i + 1 >= opts.until ? 0 : definitionScore(s, from, to);
        if (!best || score > best.score) best = { page: i + 1, text: s, from, to, score };
      }
      if (best) uses.push(best);
    }
  });
  // The strongest wording wins, the earliest among equals; weak wording counts only near the first use.
  let definition: Use | null = null;
  uses.forEach((u, i) => {
    const s = u.score >= 5 ? u.score : u.score >= 2 && i < 2 ? 1 : 0;
    const d = definition ? (definition.score >= 5 ? definition.score : 1) : 0;
    if (s > d) definition = u;
  });
  return { term: clean, uses, definition };
}
