/**
 * Checks a version 2 reading guide the way the catalogue's guide checker does, in the browser: required fields and
 * counts, word ranges, note kinds, banned words and dashes, and every note's quote found on its page. Also the
 * small repairs that need no model (moving a note to the one other page its quote is on, plain-word replacements
 * for the banned words, dashes to commas) and the patches a repair pass sends back.
 *
 * Pure functions with no browser or database imports, so the unit tests run them directly.
 */
import type { Guide, GuideKind, GuideNote } from './guide';

export const GUIDE_KIND_IDS: GuideKind[] = ['key', 'method', 'result', 'definition', 'limitation', 'context', 'critique', 'hindsight'];

/** Letters and digits only, lower case: spacing, hyphenation and ligatures differ between extractions. */
export const fold = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
export const wordCount = (t: string | undefined | null) => (t ?? '').trim().split(/\s+/).filter(Boolean).length;

/** The page texts from a `[Page N]` marked extraction (the form `documentText` produces). */
export function splitPages(text: string): string[] {
  const out: string[] = [];
  const re = /\[Page (\d+)\]\n?/g;
  const marks = [...text.matchAll(re)];
  marks.forEach((m, i) => {
    const n = +m[1];
    const end = i + 1 < marks.length ? marks[i + 1].index : text.length;
    out[n - 1] = text.slice(m.index + m[0].length, end).trim();
  });
  for (let i = 0; i < out.length; i++) out[i] ??= '';
  return out;
}

/** Word ranges for the long fields, as the brief sets them: below the floor is an error, far above is a warning. */
export const SPANS: [keyof Guide, number, number][] = [['context', 250, 600], ['evaluation', 150, 450], ['hindsight', 200, 550], ['future', 120, 350]];

const TELLS: RegExp[] = [/—/, /–/, /\bdelve/i, /\btapestry/i, /\bin summary\b/i, /\bit'?s worth noting/i, /\bfurthermore\b/i, /\bmoreover\b/i,
  /\bgame[- ]changer/i, /\blandscape\b/i, /\bcrucial\b/i, /\bseamless/i, /\bleverag/i, /\brobust\b/i, /\bshowcas/i, /\bunderscore/i, /\bpivotal/i];

export interface GuideIssue {
  /** Where: a field (`context`), a list (`questions`), a section (`sections.2`) or a note (`sections.2.notes.1`). */
  path: string;
  message: string;
  /** `anchor`: a note's quote is not where it says (the repair pass gets a new quote or the note is dropped). */
  type: 'anchor' | 'field' | 'count' | 'style';
}

export interface CheckResult {
  errors: GuideIssue[];
  warnings: string[];
  notes: number;
  words: number;
  /** Notes moved to the one other page their quote is on. */
  moved: number;
}

/** Every piece of prose in the guide (not the quotes, which are the paper's own words). */
function proseOf(g: Partial<Guide>): [string, string][] {
  const out: [string, string][] = [];
  const add = (path: string, t: unknown) => { if (typeof t === 'string' && t) out.push([path, t]); };
  add('tldr', g.tldr); add('why', g.why); add('context', g.context); add('evaluation', g.evaluation); add('hindsight', g.hindsight); add('future', g.future);
  (g.contributions ?? []).forEach((c, i) => add(`contributions.${i}`, c));
  (g.strengths ?? []).forEach((x, i) => { add(`strengths.${i}.point`, x?.point); add(`strengths.${i}.detail`, x?.detail); });
  (g.weaknesses ?? []).forEach((x, i) => { add(`weaknesses.${i}.point`, x?.point); add(`weaknesses.${i}.detail`, x?.detail); });
  (g.questions ?? []).forEach((x, i) => { if (typeof x === 'string') add(`questions.${i}`, x); else { add(`questions.${i}.q`, x?.q); add(`questions.${i}.a`, x?.a); } });
  (g.terms ?? []).forEach((t, i) => add(`terms.${i}.meaning`, t?.meaning));
  (g.related ?? []).forEach((r, i) => add(`related.${i}.why`, r?.why));
  (g.sections ?? []).forEach((s, si) => {
    add(`sections.${si}.summary`, s?.summary);
    (s?.notes ?? []).forEach((n, ni) => add(`sections.${si}.notes.${ni}.note`, n?.note));
  });
  return out;
}

/** Pages (1-based) whose folded text contains the folded quote. */
export function pagesWithQuote(foldedPages: string[], quote: string): number[] {
  const q = fold(quote);
  if (q.length < 12) return [];
  return foldedPages.map((p, i) => (p.includes(q) ? i + 1 : 0)).filter(Boolean);
}

/**
 * Checks a guide against the paper's page texts. With `fix`, notes whose quote is on exactly one other page move
 * there (the guide is changed in place). `known` holds the catalogue ids links may use; `garbled` (a scan) skips the
 * quote checks, as the catalogue checker does, because a scan has no text layer to find them in.
 */
export function checkGuide(g: Guide, pageTexts: string[], opts: { known: Set<string>; garbled?: boolean; fix?: boolean; selfId?: string }): CheckResult {
  const errors: GuideIssue[] = [], warnings: string[] = [];
  const err = (path: string, message: string, type: GuideIssue['type'] = 'field') => errors.push({ path, message, type });
  const pages = pageTexts.map(fold);
  const garbled = !!opts.garbled;
  let moved = 0;
  for (const k of ['tldr', 'why'] as const) if (typeof g[k] !== 'string' || g[k].length < 40) err(k, `${k} is missing or too short`);
  if (!Array.isArray(g.contributions) || g.contributions.length < 2) err('contributions', 'need 2 or more contributions', 'count');
  if (!Array.isArray(g.sections) || g.sections.length < 3) err('sections', 'need 3 or more sections', 'count');
  if (!Array.isArray(g.terms)) err('terms', 'terms are missing', 'count');
  for (const [k, lo, hi] of SPANS) {
    const v = g[k], n = wordCount(v as string);
    if (typeof v !== 'string' || n < lo) err(k, `${n} words, needs ${lo} to ${hi}`);
    else if (n > hi * 1.3) warnings.push(`${k}: ${n} words, aim for at most ${hi}`);
  }
  const list = <T,>(k: 'strengths' | 'weaknesses' | 'questions', lo: number, f: (x: T) => string) => {
    const arr = g[k] as T[] | undefined;
    if (!Array.isArray(arr) || arr.length < lo) err(k, `need ${lo} or more ${k} (got ${Array.isArray(arr) ? arr.length : 0})`, 'count');
    else arr.forEach((x, i) => { const e = f(x); if (e) err(`${k}.${i}`, e); });
  };
  list<{ point?: string; detail?: string }>('strengths', 3, (x) => (!x?.point || wordCount(x.detail) < 20 ? 'a point and a 2 to 4 sentence detail are required' : ''));
  list<{ point?: string; detail?: string }>('weaknesses', 4, (x) => (!x?.point || wordCount(x.detail) < 20 ? 'a point and a 2 to 4 sentence detail are required' : ''));
  list<string | { q?: string; a?: string }>('questions', 6, (x) => (typeof x === 'string' || !x?.q || wordCount(x.a) < 35 ? 'a question and a 3 to 6 sentence answer are required' : ''));
  const linkOk = (id: string) => opts.known.has(id) && id !== opts.selfId;
  for (const r of g.refs ?? []) if (!linkOk(r)) warnings.push(`refs: unknown id ${r}`);
  for (const r of g.related ?? []) if (!linkOk(r?.id)) warnings.push(`related: unknown id ${r?.id}`);
  if (!Array.isArray(g.related)) err('related', 'related is missing', 'count');

  let notes = 0;
  (g.sections ?? []).forEach((s, si) => {
    if (!s?.title || !s?.summary) err(`sections.${si}`, 'a title and a summary are required');
    if (!(s?.page >= 1 && s.page <= Math.max(1, pages.length))) err(`sections.${si}`, `page ${s?.page} is outside 1 to ${pages.length}`);
    (s?.notes ?? []).forEach((n, ni) => {
      notes++;
      const at = `sections.${si}.notes.${ni}`;
      if (!GUIDE_KIND_IDS.includes(n?.kind)) err(at, `kind "${n?.kind}" is not one of ${GUIDE_KIND_IDS.join(', ')}`);
      if (wordCount(n?.note) < 35) err(at, `the note has ${wordCount(n?.note)} words; a note needs 3 to 6 sentences that add something`);
      const words = (n?.quote ?? '').trim().split(/\s+/).filter(Boolean).length;
      if (!n?.quote || words < 3 || words > 30) { err(at, `the quote must be 3 to 30 words (got ${words})`, 'anchor'); return; }
      if (fold(n.quote).length < 12) { err(at, `the quote is too short to anchor: "${n.quote}"`, 'anchor'); return; }
      if (garbled || (pages[n.page - 1] ?? '').length < 200) {
        if (!(n.page >= 1 && n.page <= pages.length) && !garbled) err(at, `page ${n.page} is out of range`, 'anchor');
        return;
      }
      const on = pagesWithQuote(pages, n.quote);
      if (on.includes(n.page)) return;
      if (on.length === 1 && opts.fix) { n.page = on[0]; moved++; warnings.push(`${at}: moved to page ${on[0]}`); }
      else if (on.length) err(at, `the quote is not on page ${n.page} but on pages ${on.join(', ')}: "${n.quote}"`, 'anchor');
      else err(at, `the quote is not in the paper's text on any page (copy it exactly): "${n.quote}"`, 'anchor');
    });
  });
  if (notes < 8) err('sections', `only ${notes} notes (need 8 or more)`, 'count');
  if (notes > 30) warnings.push(`${notes} notes: keep only the ones that earn their place`);
  const kinds = (g.sections ?? []).flatMap((s) => (s?.notes ?? []).map((n) => n?.kind));
  if (kinds.filter((k) => k === 'critique').length < 2) warnings.push('fewer than 2 critique notes');
  if (!kinds.includes('hindsight')) warnings.push('no hindsight notes');
  const prose = proseOf(g);
  for (const [path, t] of prose) for (const re of TELLS) if (re.test(t)) { err(path, `style: ${re.source.replace(/\\b/g, '')} in "${t.slice(0, 70)}…"`, 'style'); break; }
  const words = prose.reduce((a, [, t]) => a + wordCount(t), 0);
  return { errors, warnings, notes, words, moved };
}

// ── repairs that need no model ───────────────────────────────────────────────

/** Plain words for the banned ones, keeping the first letter's case. */
const PLAIN: [RegExp, string][] = [
  [/\bdelv(e|es|ed|ing) into\b/gi, 'dig into'], [/\bdelv(e|es|ed|ing)\b/gi, 'dig'],
  [/\bcrucially\b/gi, 'importantly'], [/\bcrucial\b/gi, 'key'], [/\brobustly\b/gi, 'reliably'], [/\brobust\b/gi, 'resilient'],
  [/\bseamlessly\b/gi, 'smoothly'], [/\bseamless\b/gi, 'smooth'],
  [/\bleveraging\b/gi, 'using'], [/\bleveraged\b/gi, 'used'], [/\bleverages\b/gi, 'uses'], [/\bleverage\b/gi, 'use'],
  [/\bshowcasing\b/gi, 'showing'], [/\bshowcased\b/gi, 'showed'], [/\bshowcases\b/gi, 'shows'], [/\bshowcase\b/gi, 'show'],
  [/\bunderscoring\b/gi, 'stressing'], [/\bunderscored\b/gi, 'stressed'], [/\bunderscores\b/gi, 'stresses'], [/\bunderscore\b/gi, 'stress'],
  [/\bpivotal\b/gi, 'central'], [/\blandscape\b/gi, 'field'], [/\btapestry\b/gi, 'mix'],
  [/\bfurthermore,?\s*/gi, 'also, '], [/\bmoreover,?\s*/gi, 'also, '], [/\bin summary,?\s*/gi, 'in short, '],
  [/\bit'?s worth noting that\s*/gi, ''], [/\bit'?s worth noting\b,?\s*/gi, ''], [/\bgame[- ]changers?\b/gi, 'turning point'],
];
const keepCase = (from: string, to: string) => (to && /^[A-Z]/.test(from) ? to[0].toUpperCase() + to.slice(1) : to);

/** Dashes become commas (or "to" between numbers); banned words become plain ones. Quotes are left alone. */
export function polishText(t: string): string {
  let s = t.replace(/(\d)\s*[–—]\s*(\d)/g, '$1 to $2').replace(/\s*[—–]\s*/g, ', ').replace(/,\s*,/g, ',');
  for (const [re, to] of PLAIN) s = s.replace(re, (m) => keepCase(m, to));
  // A sentence that started with a removed phrase starts with a capital again.
  return s.replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
}

/** Polishes every prose field of a guide in place. */
export function polishGuide(g: Guide): Guide {
  const p = (t: string | undefined) => (typeof t === 'string' ? polishText(t) : t);
  g.tldr = p(g.tldr)!; g.why = p(g.why)!;
  g.context = p(g.context); g.evaluation = p(g.evaluation); g.hindsight = p(g.hindsight); g.future = p(g.future);
  g.contributions = (g.contributions ?? []).map((c) => p(c)!);
  for (const x of [...(g.strengths ?? []), ...(g.weaknesses ?? [])]) { x.point = p(x.point)!; x.detail = p(x.detail)!; }
  g.questions = (g.questions ?? []).map((x) => (typeof x === 'string' ? p(x)! : { q: p(x.q)!, a: p(x.a)! }));
  for (const t of g.terms ?? []) t.meaning = p(t.meaning)!;
  for (const r of g.related ?? []) r.why = p(r.why)!;
  for (const s of g.sections ?? []) { s.summary = p(s.summary)!; for (const n of s.notes ?? []) n.note = p(n.note)!; }
  return g;
}

/** Drops links to papers outside the catalogue (or to the paper itself). */
export function pruneLinks(g: Guide, known: Set<string>, selfId?: string): Guide {
  const ok = (id: string) => known.has(id) && id !== selfId;
  g.refs = (g.refs ?? []).filter(ok);
  g.related = (g.related ?? []).filter((r) => r && ok(r.id) && r.why);
  for (const s of g.sections ?? []) for (const n of s.notes ?? []) { if (n.refs) n.refs = n.refs.filter(ok); if (!n.refs?.length) delete n.refs; }
  return g;
}

/**
 * Removes notes whose quote cannot be anchored on their page (after any page fix), so the reader never shows a
 * broken anchor. Returns how many were dropped.
 */
export function dropUnanchored(g: Guide, pageTexts: string[], garbled = false): number {
  if (garbled) return 0;
  const pages = pageTexts.map(fold);
  let dropped = 0;
  for (const s of g.sections ?? []) {
    const keep: GuideNote[] = [];
    for (const n of s.notes ?? []) {
      const words = (n?.quote ?? '').trim().split(/\s+/).filter(Boolean).length;
      const page = pages[n.page - 1] ?? '';
      const q = fold(n?.quote ?? '');
      const scanPage = page.length < 200 && n.page >= 1 && n.page <= pages.length;
      if (words >= 3 && words <= 30 && q.length >= 12 && (scanPage || page.includes(q))) keep.push(n);
      else {
        const on = pagesWithQuote(pages, n?.quote ?? '');
        if (words >= 3 && words <= 30 && on.length === 1) keep.push({ ...n, page: on[0] });
        else dropped++;
      }
    }
    s.notes = keep;
  }
  return dropped;
}

// ── patches from the repair pass ─────────────────────────────────────────────

/** One fix: set the value at `path` (JSON; `null` removes a note), or replace `find` with `replace` in the text there. */
export interface GuidePatch { path: string; find: string; replace: string; value_json: string }

const TOP = new Set(['tldr', 'why', 'context', 'evaluation', 'hindsight', 'future', 'contributions', 'strengths', 'weaknesses', 'questions', 'terms', 'related', 'refs', 'sections']);
const kindOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/**
 * Applies the repair pass's patches to a copy of the guide. Paths name the original positions (`sections.2.notes.1`);
 * `sections.2.notes.new` appends a note. A patch whose path is unknown or whose value has the wrong shape is
 * skipped. Returns the patched guide and how many patches applied.
 */
export function applyPatches(guide: Guide, patches: GuidePatch[]): { guide: Guide; applied: number; skipped: string[] } {
  const g = structuredClone(guide) as Guide;
  const removed = new Set<GuideNote>();
  const appended: [number, GuideNote][] = [];
  const skipped: string[] = [];
  let applied = 0;
  for (const p of patches) {
    const parts = (p.path ?? '').split('.').filter(Boolean);
    if (!parts.length || !TOP.has(parts[0])) { skipped.push(p.path); continue; }
    let value: unknown = undefined;
    if (!p.find) {
      try { value = JSON.parse(p.value_json); } catch { skipped.push(p.path); continue; }
    }
    // Appending a note to a section.
    if (parts.length === 4 && parts[0] === 'sections' && parts[2] === 'notes' && parts[3] === 'new') {
      const si = +parts[1];
      if (!g.sections?.[si] || !isNote(value)) { skipped.push(p.path); continue; }
      appended.push([si, value]); applied++; continue;
    }
    let parent: Record<string, unknown> | unknown[] = g as unknown as Record<string, unknown>;
    let ok = true;
    for (const key of parts.slice(0, -1)) {
      const next = (parent as Record<string, unknown>)[key];
      if (next === null || typeof next !== 'object') { ok = false; break; }
      parent = next as Record<string, unknown>;
    }
    const leaf = parts[parts.length - 1];
    const current = ok ? (parent as Record<string, unknown>)[leaf] : undefined;
    if (!ok) { skipped.push(p.path); continue; }
    if (p.find) {
      if (typeof current !== 'string' || !current.includes(p.find)) { skipped.push(p.path); continue; }
      (parent as Record<string, unknown>)[leaf] = current.split(p.find).join(p.replace ?? '');
      applied++; continue;
    }
    // A note set to null is removed; anything else must keep the shape of what it replaces.
    const isNotePath = parts.length === 4 && parts[0] === 'sections' && parts[2] === 'notes';
    if (isNotePath && value === null && isNote(current)) { removed.add(current); applied++; continue; }
    if (isNotePath && !isNote(value)) { skipped.push(p.path); continue; }
    if (current !== undefined && kindOf(current) !== kindOf(value)) { skipped.push(p.path); continue; }
    if (current === undefined && !(parts.length === 1)) { skipped.push(p.path); continue; }
    (parent as Record<string, unknown>)[leaf] = value;
    applied++;
  }
  for (const s of g.sections ?? []) s.notes = (s.notes ?? []).filter((n) => !removed.has(n));
  for (const [si, n] of appended) g.sections[si].notes.push(n);
  return { guide: g, applied, skipped };
}

function isNote(v: unknown): v is GuideNote {
  const n = v as GuideNote;
  return !!n && typeof n === 'object' && typeof n.quote === 'string' && typeof n.note === 'string' && typeof n.page === 'number' && GUIDE_KIND_IDS.includes(n.kind);
}

/** What the repair pass is shown for each problem: the problem and the fragment it is about, kept short. */
export function repairBrief(g: Guide, issues: GuideIssue[]): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  const get = (path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), g);
  for (const e of issues) {
    const key = `${e.path}|${e.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let fragment = get(e.path);
    if (e.type === 'count' && e.path === 'sections') fragment = undefined; // too big; the counts say enough
    if (e.type === 'count' && Array.isArray(fragment)) fragment = `${fragment.length} items now`;
    const text = fragment === undefined ? '' : typeof fragment === 'string' ? fragment : JSON.stringify(fragment);
    lines.push(`- path: ${e.path}\n  problem: ${e.message}${text ? `\n  current: ${text.length > 1500 ? `${text.slice(0, 1500)}…` : text}` : ''}`);
  }
  return lines.join('\n');
}

// ── catalogue shortlist ──────────────────────────────────────────────────────

const STOP = new Set('about above after again against also among another because been before being below between both cannot could does doing down during each from further have having here into itself just more most much must only other over same should since some such than that their them then there these they this those through under until upon very were what when where which while will with within without would your using used uses paper papers based show shows shown work works system systems data time results result approach approaches method methods different number large small new first second each well many make made can may our its how per not are and the for all one two three'.split(' '));
const tokens = (s: string) => s.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g)?.filter((w) => !STOP.has(w)) ?? [];

export interface CatalogEntry { id: string; short: string; title: string; year: number | null; abstract?: string; kind?: string }

/**
 * The catalogue papers most related to a paper's text, for the guide's links. Strongest signal: the paper names the
 * entry (its short name, or its title in the reference list). Then shared distinctive words with the entry's title
 * and abstract, weighted by how rare each word is in the catalogue. Books and the paper itself are left out.
 */
export function shortlistCatalog(text: string, catalog: CatalogEntry[], opts: { limit?: number; selfTitle?: string } = {}): CatalogEntry[] {
  const limit = opts.limit ?? 40;
  const tf = new Map<string, number>();
  for (const w of tokens(text)) tf.set(w, (tf.get(w) ?? 0) + 1);
  const entries = catalog.filter((p) => p.kind !== 'book');
  // "PMS: Paxos Made Simple" is cited as "Paxos made simple": match titles without an acronym prefix.
  const bareTitle = (t: string) => t.replace(/^[A-Z][A-Za-z0-9-]{0,9}:\s+/, '');
  const titleTerms = entries.map((p) => new Set(tokens(`${p.short} ${bareTitle(p.title)}`)));
  const absTerms = entries.map((p) => new Set(tokens(p.abstract ?? '')));
  const df = new Map<string, number>();
  entries.forEach((_, i) => { for (const w of new Set([...titleTerms[i], ...absTerms[i]])) df.set(w, (df.get(w) ?? 0) + 1); });
  const n = entries.length || 1;
  const idf = (w: string) => Math.log(n / (df.get(w) ?? 1));
  const overlap = (terms: Set<string>) => {
    let s = 0;
    for (const w of terms) { const c = tf.get(w); if (c) s += Math.log(1 + c) * idf(w); }
    return terms.size ? s / Math.sqrt(terms.size) : 0;
  };
  const folded = fold(text);
  const self = opts.selfTitle ? fold(bareTitle(opts.selfTitle)) : '';
  const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const scored = entries.map((p, i) => {
    const title = fold(bareTitle(p.title));
    if (self && (title === self || fold(p.title) === self)) return { p, s: -1 };
    let s = overlap(titleTerms[i]) * 1.5 + overlap(absTerms[i]) * 0.6;
    // Named in the text: a one-word short name must match its case ("Snap", not "snap"); longer ones need not.
    const short = p.short.trim();
    if (short.length >= 3) {
      const re = new RegExp(`(^|[^A-Za-z0-9])${esc(short)}([^A-Za-z0-9]|$)`, /\s/.test(short) ? 'gi' : 'g');
      const hits = text.match(re)?.length ?? 0;
      if (hits) s += 4 + 2 * Math.log(hits);
    }
    const main = fold(bareTitle(p.title).split(/:\s/)[0]);
    if ((title.length >= 14 && folded.includes(title)) || (main.length >= 14 && folded.includes(main))) s += 8;
    return { p, s };
  });
  return scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.p);
}
