/**
 * References: a paper's bibliography, the citations in its text, and which cited works are in Grove's catalogue.
 *
 * Pure functions, no DOM and no pdf.js: the reader hands in the lines of the last pages (from pdf.js text content,
 * see `linesFromTextContent`) and runs of text, and gets back parsed entries and citation spans.
 *
 * - `extractBibliography(lines)` finds the References or Bibliography heading and splits the list into entries
 *   (`[12]`, `[Lam78]`, `12.` or unnumbered author-year entries), each with its title, authors, year, venue and links
 *   where the common styles (ACM, IEEE, USENIX, Springer LNCS, arXiv, APA and other author-year styles) let them be
 *   read.
 * - `findCitations(text, style)` finds the citations in a run of text: `[12]`, `[3, 7]`, `[12–15]`, `[Lam78]`,
 *   `(Smith et al., 2019; Lee, 2020a)` and `Smith and Jones (2019)`. Things that only look like citations (array
 *   indices, intervals such as [0, 1], years in prose) are left out, and the caller keeps only spans that resolve.
 * - `resolveCitation(refs, bib)` turns a span's references into bibliography entries.
 * - `matchCatalog(entry, index)` finds the cited work in the catalogue by DOI, arXiv id or title. It is strict on
 *   purpose: a wrong "Open in Grove" is worse than none.
 */

/** One line of text on a page. Positions are page fractions from the top left, when known. */
export interface RefLine { page: number; text: string; x?: number; y?: number }

export type RefStyle = 'numeric' | 'alpha' | 'author-year';

export interface RefEntry {
  /** "12", "Lam78" or "Smith2019". */
  key: string;
  /** The entry's whole text, joined across lines. */
  raw: string;
  title?: string;
  /** The author list as printed. */
  authors?: string;
  /** Each author's surname, folded (lower case, no accents), first author first. */
  surnames?: string[];
  year?: number;
  /** The letter after the year that tells apart one author's papers of the same year (2019a). */
  yearSuffix?: string;
  venue?: string;
  doi?: string;
  url?: string;
  arxiv?: string;
  /** Where the entry starts: its page, and its first line's position on that page when known. */
  page: number;
  x?: number;
  y?: number;
}

export interface Bibliography {
  style: RefStyle;
  entries: RefEntry[];
  byKey: Map<string, RefEntry>;
  /** The heading's page (the list may run onto later pages). */
  page: number;
  /** The highest entry number, for numeric lists. */
  max?: number;
}

/** A reference inside a citation: an entry key ("12", "Lam78"), or the names and year of an author-year citation. */
export type CiteRef = { kind: 'key'; key: string } | { kind: 'ay'; names: string[]; year: string };

/** One citation found in a run of text: [start, end) and what it refers to. */
export interface CiteSpan { start: number; end: number; refs: CiteRef[] }

// ── text helpers ──

/** Lower case without accents, for comparing names and titles. Keeps letters, digits and spaces. */
export const fold = (s: string) => s
  .replace(/[´`¨˘ˇ˜ˆ¸˙˚]\s?/g, '')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/[ø]/g, 'o').replace(/[æ]/g, 'ae').replace(/[ł]/g, 'l')
  .toLowerCase();

/** Letters and digits only: titles compare equal whatever their case, spacing, punctuation or hyphenation. */
export const compact = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');

const YEAR_MAX = new Date().getFullYear() + 1;

/** Words that keep their hyphen when a line breaks after it ("high-\nperformance" stays "high-performance"). */
const HYPHEN_WORDS = new Set(('high low large small fault wait lock real end multi non self cross fine coarse general special single user data time energy '
  + 'cost power memory cache write read key log peer third first second well open closed state loosely tightly globally highly fully semi anti '
  + 'sub super inter intra geo web cloud top long short zero one two three many few hand byte bit block page file object event task work load '
  + 'run compile just ahead copy auto hard soft server client machine human domain content cluster disk flash network hardware software '
  + 'application app model language query graph tree hash range row column type type-safe ultra mixed half full double').split(' '));

/** Joins one line onto the text before it: end-of-line hyphens, addresses broken across lines, plain spaces. */
function joinLine(prev: string, next: string): string {
  if (!prev) return next;
  const lastTok = prev.slice(prev.lastIndexOf(' ') + 1);
  // An address or DOI broken at a slash, dot or hyphen continues without a space.
  if (/(:\/\/|^www\.|^doi\.org|^10\.\d{4,})/i.test(lastTok) && /[/._\-=?&#%]$/.test(lastTok) && /^[\w%~./-]/.test(next)) return prev + next;
  const hy = /([\p{L}]+)-$/u.exec(prev);
  if (hy && /^\p{Ll}/u.test(next)) {
    // A capitalised word before the hyphen is a name or a compound ("Python-embedded"): keep the hyphen.
    return HYPHEN_WORDS.has(hy[1].toLowerCase()) || /^\p{Lu}/u.test(hy[1]) ? prev + next : prev.slice(0, -1) + next;
  }
  // Names in capitals broken across lines ("KAN-\nTHAK") lose the hyphen; "Addison-\nWesley" keeps it.
  if (hy && /^\p{Lu}/u.test(next)) return /^\p{Lu}{2,}$/u.test(hy[1]) && /^\p{Lu}{2,}/u.test(next) ? prev.slice(0, -1) + next : prev + next;
  return `${prev} ${next}`;
}

/** Tidies text pdf.js split around italics and accents ("VLDB . 2009", "Proc ,"). */
const tidy = (s: string) => s.replace(/\b(\p{Lu}) (\p{Lu}{2,})(?=,)/gu, '$1$2').replace(/(\p{L})\s?[´`¨˘ˇ˜ˆ¸˙˚]\s?(\p{L})/gu, '$1$2').replace(/\s+/g, ' ').replace(/\s+([,.;:)\]])/g, '$1').replace(/,(?:\s*,)+/g, ',').replace(/(\p{Ll}) - (\p{Ll})/gu, '$1$2').replace(/([([“‘])\s+/g, '$1').trim();

// ── finding the bibliography ──

const HEADING = /^(?:(?:\d{1,2}|[IVXL]{1,5}|[A-Z])\.?)?(references|bibliography|referencesandnotes|referencesandfurtherreading|literaturecited|workscited|citedreferences|bibliographicreferences|literatur|r[ée]f[ée]rences)$/i;
const APPENDIX = /^(?:[A-Z](?:\.\d+)*\.?\s+)?(?:appendix|appendices|supplementary materials?|supplemental materials?|online appendix)\b/i;

/** Lines repeated on several pages (running heads and footers, with their page numbers) and bare page numbers. */
function dropRunning(lines: RefLine[]): RefLine[] {
  const key = (t: string) => compact(t.replace(/\d+/g, ''));
  const pagesOf = new Map<string, Set<number>>();
  for (const l of lines) {
    const k = key(l.text);
    if (k.length < 12) continue;
    if (!pagesOf.has(k)) pagesOf.set(k, new Set());
    pagesOf.get(k)!.add(l.page);
  }
  // Without positions, only the first and last two lines of a page can be a running head or footer.
  const order = new Map<RefLine, boolean>();
  const outer = new Map<RefLine, boolean>();
  const l0 = (l: RefLine) => l.y != null;
  for (let i = 0; i < lines.length; i++) {
    const p = lines[i].page;
    let before = 0, after = 0;
    for (let k = i - 1; k >= 0 && lines[k].page === p && before < 2; k--) before++;
    for (let k = i + 1; k < lines.length && lines[k].page === p && after < 2; k++) after++;
    order.set(lines[i], before < 2 || after < 2);
    outer.set(lines[i], l0(lines[i]) ? lines[i].y! < 0.07 || lines[i].y! > 0.94 : before === 0 || after === 0);
  }
  return lines.filter((l) => {
    const t = l.text.trim();
    if (!t) return false;
    if (/^\d{1,4}$/.test(t)) return false;
    const edge = l.y == null ? order.get(l)! : l.y < 0.09 || l.y > 0.92;
    if (!edge || /^\[|^\d{1,3}\.\s/.test(t)) return true;
    const k = key(t);
    const many = k.length >= 12 && (pagesOf.get(k)?.size ?? 0) >= 2;
    // A running head carries a page number, or sits alone at the very top or bottom of the page.
    const repeated = many && (/^\d|\d$/.test(t.replace(/[\s.,;:]+$/, '')) || outer.get(l)!);
    return !repeated;
  });
}

const isHeading = (t: string) => t.length < 48 && !/[a-z]\.\s*$/i.test(t.trim()) && HEADING.test(t.replace(/[\s.:]/g, ''));

type LineStyle = 'bracket' | 'alpha' | 'plain' | 'unnumbered';
const BRACKET_NUM = /^\[(\d{1,4})\]\s*/;
const BRACKET_ALPHA = /^\[([A-Za-z][^\]\s]{0,14}|[A-Z][^\]]{1,40}?\d{2,4}[a-z]?)\]\s*/;
const PLAIN_NUM = /^(\d{1,3})(?:\.\s*|\s+(?=\S))(?=\D|$)/;

function lineStyle(lines: RefLine[]): LineStyle {
  const head = lines.slice(0, 10).map((l) => l.text.trim());
  if (head.slice(0, 4).some((t) => BRACKET_NUM.test(t))) return 'bracket';
  if (head.slice(0, 4).some((t) => BRACKET_ALPHA.test(t))) return 'alpha';
  const nums = head.map((t) => PLAIN_NUM.exec(t)?.[1]).filter(Boolean).map(Number);
  if (nums[0] === 1 && (nums.includes(2) || head.length < 4)) return 'plain';
  return 'unnumbered';
}

/** Where the list starts when there is no heading: the last "[1]" followed shortly by "[2]". */
function startWithoutHeading(lines: RefLine[]): number {
  for (let i = lines.length - 1; i >= Math.floor(lines.length * 0.3); i--) {
    if (!/^\[1\]\s*\S/.test(lines[i].text.trim())) continue;
    for (let j = i + 1; j < Math.min(lines.length, i + 40); j++) if (/^\[2\]\s*\S/.test(lines[j].text.trim())) return i;
  }
  return -1;
}

// An author-year entry starts with a name: "Agrawal, A.", "Lamport L", "Martín Abadi,", "J. Dean", "xAI." and so on.
const NAME_WORD = String.raw`[\p{Lu}][\p{L}'’´\-]*[\p{L}]`;
const AY_START = new RegExp([
  String.raw`^(?:(?:van|von|de|der|den|di|da|del|du|le|la)\s+)*${NAME_WORD}(?:\s${NAME_WORD})?\s?,\s*[\p{Lu}]`,
  String.raw`^${NAME_WORD}\s+[\p{Lu}]{1,3}(?:[\s,(]|$)`,
  String.raw`^${NAME_WORD}(?:\s+(?:[\p{Lu}]\.?|${NAME_WORD})){0,2}\s+(?:(?:van|von|de|der|di|da|del|le|la)\s+)*${NAME_WORD}\s*(?:,|\.|\s+and\s|\s+et\s+al)`,
  String.raw`^[\p{Lu}]\.\s?(?:-?[\p{Lu}]\.\s?)*${NAME_WORD}`,
  String.raw`^[\p{L}][\p{L}\-]{1,30}\.\s+(?:(?:1[89]|20)\d\d|[\p{Lu}])`,
].join('|'), 'u');

type NameForm = 'surname' | 'initials' | 'full';
/** Publishers and places that start a continuation line and look like names ("Academic Press, New York"). */
const PUBLISHER = /\b(Press|Publishers?|Publishing|University|Universit\w+|Institute|Inc|Ltd|Society|Association|Verlag|Springer|Elsevier|Wiley|Addison|Prentice|McGraw|Kluwer|Holland|Morgan|Kaufmann|Academic|Curran|Associates|Department|Laboratory|Workshop|Conference|Symposium|Journal|Proceedings|Transactions|Volume|Chapter|Edition|Series|Lecture|Notes|New York|Boston|Cambridge|Oxford|London|Berlin|Amsterdam)\b/;
const nameForm = (t: string): NameForm => (new RegExp(String.raw`^(?:(?:van|von|de|der|den|di|da|del|du|le|la|VAN|VON|DE|DER|DI|DA|LE|LA)\s+)*${NAME_WORD}(?:\s${NAME_WORD})?\s?,\s*(?:[\p{Lu}]\.|[\p{Lu}]{1,3}\b)|^${NAME_WORD}\s+[\p{Lu}]{1,3}(?:[\s,(]|$)`, 'u').test(t)
  ? 'surname' : /^[\p{Lu}]\.\s?/u.test(t) ? 'initials' : 'full');

const HAS_YEAR = /(?:^|[^\d])(?:1[89]|20)\d\d[a-z]?(?:[^\d]|$)/;

/**
 * The bibliography of a document from the lines of its last pages, or null when none is found. Lines should be in
 * reading order; running heads and page numbers are dropped here.
 */
export function extractBibliography(input: RefLine[]): Bibliography | null {
  const lines = dropRunning(input);
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!isHeading(lines[i].text)) continue;
    // "Additional references" and the like: keep looking for the main list just before it.
    at = i;
    if (!/additional|further/i.test(lines[i].text)) break;
  }
  if (at >= 0) {
    // A heading near the very end with almost nothing after it is a running head or a stray word: look earlier.
    const after = lines.length - at - 1;
    if (after < 2) {
      for (let i = at - 1; i >= 0; i--) if (isHeading(lines[i].text) && lines.length - i > 4) { at = i; break; }
    }
  }
  const start = at >= 0 ? at + 1 : startWithoutHeading(lines);
  if (start < 0) return null;
  let body = lines.slice(start).filter((l) => !isHeading(l.text));
  const ls = lineStyle(body);
  // A list extracted as one long line per page ("[1] ... [2] ..."): one line per entry.
  if (ls === 'bracket') {
    body = body.flatMap((l) => (l.text.length > 150
      ? l.text.split(/\s(?=\[\d{1,4}\]\s)/).map((text, i) => ({ ...l, text, y: i ? undefined : l.y, x: i ? undefined : l.x }))
      : [l]));
  }
  const raws: { key: string; lines: RefLine[] }[] = [];
  let expected = 1;
  // Hanging indents (continuation lines set in from the first line) mark entries when positions are known.
  const hanging = ls === 'unnumbered' ? hangingIndents(body) : null;
  // Unnumbered entries all start the same way (surname first, initials first or full names): a line that starts
  // another way ("Academic Press, New York") continues the entry before it.
  let startForm: NameForm | undefined;
  for (let i = 0; i < body.length; i++) {
    const l = body[i];
    const t = l.text.trim();
    if (APPENDIX.test(t) && raws.length > 1) break;
    const cur = raws[raws.length - 1];
    if (ls === 'bracket') {
      const m = BRACKET_NUM.exec(t);
      const n = m ? +m[1] : NaN;
      if (m && n >= expected && n <= expected + 50 && (n <= expected + 3 || /^\[\d+\]\s*\p{Lu}/u.test(t))) {
        raws.push({ key: String(n), lines: [{ ...l, text: t.slice(m[0].length) }] });
        expected = n + 1;
        continue;
      }
    } else if (ls === 'alpha') {
      const m = BRACKET_ALPHA.exec(t);
      if (m) { raws.push({ key: m[1].trim(), lines: [{ ...l, text: t.slice(m[0].length) }] }); continue; }
    } else if (ls === 'plain') {
      const m = PLAIN_NUM.exec(t);
      if (m && +m[1] === expected) {
        raws.push({ key: m[1], lines: [{ ...l, text: t.slice(m[0].length) }] });
        expected++;
        continue;
      }
    } else {
      const text = cur ? tidy(cur.lines.map((x) => x.text).join(' ')) : '';
      startForm ??= nameForm(t);
      const startsHere = !cur || (hanging
        ? hanging(l) === 'start'
        : AY_START.test(t) && (!startForm || nameForm(t) === startForm || (nameForm(t) !== 'surname' && !PUBLISHER.test(t.slice(0, 48)))) && HAS_YEAR.test(text) && /[.)\d]$|\.”$|\.\s*$/.test(text.trim()) && !/\b(?:In|in|and|of|the|pp\.|vol\.)$/.test(text.trim()));
      if (startsHere) { raws.push({ key: '', lines: [l] }); continue; }
    }
    if (cur) cur.lines.push(l);
  }
  const entries: RefEntry[] = [];
  for (const r of raws) {
    let raw = '';
    for (const l of r.lines) raw = joinLine(raw, l.text.trim());
    raw = tidy(raw);
    if (raw.length > 2500) raw = raw.slice(0, 2500);
    if (raw.length < 8) continue;
    const parsed = parseEntry(raw);
    const first = r.lines[0];
    entries.push({ key: r.key, raw, ...parsed, page: first.page, x: first.x, y: first.y });
  }
  if (entries.length < 2) return null;
  const style: RefStyle = ls === 'alpha' ? 'alpha' : ls === 'unnumbered' ? 'author-year' : 'numeric';
  if (style === 'author-year') {
    // The list ends where entries stop looking like references (an appendix after it: every flush-left line of
    // prose would otherwise start an "entry"). Cut at the first run of three without a year or authors.
    const ok = (e: RefEntry) => !!e.year && !!e.surnames?.length;
    for (let i = 0; i + 2 < entries.length; i++) {
      if (!ok(entries[i]) && !ok(entries[i + 1]) && !ok(entries[i + 2])) { entries.length = i; break; }
    }
    if (entries.length < 2) return null;
    // Unnumbered lists must look like references: most entries have a year and an author list.
    const good = entries.filter((e) => e.year && e.surnames?.length).length;
    if (good < Math.max(2, entries.length * 0.5)) return null;
    const seen = new Map<string, number>();
    for (const e of entries) {
      const base = `${e.surnames?.[0] ? display(e.surnames[0]) : 'Anon'}${e.year ?? ''}${e.yearSuffix ?? ''}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      e.key = n === 1 ? base : `${base}#${n}`;
    }
  }
  const byKey = new Map<string, RefEntry>();
  for (const e of entries) if (!byKey.has(e.key)) byKey.set(e.key, e);
  const max = style === 'numeric' ? Math.max(...entries.map((e) => +e.key || 0)) : undefined;
  return { style, entries, byKey, page: lines[Math.max(0, start - 1)]?.page ?? entries[0].page, max };
}

const display = (folded: string) => folded.charAt(0).toUpperCase() + folded.slice(1);

/**
 * With line positions: whether each line starts an entry (set flush left in its column) or continues one (set in).
 * Returns null when the list has no hanging indents.
 */
function hangingIndents(lines: RefLine[]): ((l: RefLine) => 'start' | 'cont') | null {
  if (lines.some((l) => l.x == null)) return null;
  // Column left edges per page: lines more than a quarter page apart are in different columns.
  const lefts = new Map<number, number[]>();
  for (const l of lines) {
    const cols = lefts.get(l.page) ?? [];
    const near = cols.findIndex((c) => Math.abs(c - l.x!) < 0.2);
    if (near < 0) cols.push(l.x!); else cols[near] = Math.min(cols[near], l.x!);
    lefts.set(l.page, cols);
  }
  const indent = (l: RefLine) => {
    const cols = lefts.get(l.page)!;
    const left = cols.reduce((best, c) => (Math.abs(c - l.x!) < Math.abs(best - l.x!) ? c : best), cols[0]);
    return l.x! - left;
  };
  const set = lines.filter((l) => indent(l) > 0.012 && indent(l) < 0.08).length;
  if (set < lines.length * 0.2 || set > lines.length * 0.85) return null;
  return (l) => (indent(l) > 0.012 ? 'cont' : 'start');
}

// ── one entry: authors, title, venue, year, links ──

const ABBR = new Set(('al et proc procs conf int intl natl nat vol vols no nos pp pg eds ed vs dr st jr sr univ tech rep trans symp comput syst sci eng dept inc co corp ltd '
  + 'jan feb mar apr jun jul aug sep sept oct nov dec oper rev assoc mach lett res dev inf inform theor appl math phys commun softw lang prog program distrib '
  + 'technol annu am soc j int’l intl’ e.g i.e cf etc fig sec ch chap mgmt manag comp bull sigops sigplan acm ieee ser stud mem rec lect notes mag found '
  + 'adv biol chem electr electron engin geosci intell ital ann anal arch amer statist assn pers psychol rept repr transl vldb endow').split(' '));

/** Where the next sentence ends in `s` from `from`: a full stop (not after an initial or abbreviation), ? or !. */
function sentenceEnd(s: string, from = 0): number {
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '?' || c === '!') { if (i + 1 >= s.length || /\s/.test(s[i + 1])) return i + 1; continue; }
    if (c !== '.') continue;
    if (i + 1 < s.length && !/\s/.test(s[i + 1])) continue;
    const word = /([\p{L}’']+)$/u.exec(s.slice(Math.max(0, i - 12), i))?.[1] ?? '';
    if (word.length === 1 && /\p{Lu}/u.test(word)) continue;
    if (ABBR.has(word.toLowerCase())) continue;
    return i;
  }
  return -1;
}

const PARTICLES = String.raw`(?:van|von|der|den|de|del|della|di|da|du|le|la|dos|das|ten|ter|Van|Von|Der|Den|De|Del|Della|Di|Da|Du|Le|La|Dos|Mac|Mc|VAN|VON|DER|DEN|DE|DEL|DI|DA|DU|LE|LA)`;
const WORD = String.raw`[\p{Lu}][\p{L}'’´\-]*[\p{L}]`;
const SUR = new RegExp(String.raw`(?:${PARTICLES}\s+)*${WORD}`, 'uy');
const INITS = new RegExp(String.raw`(?:[\p{Lu}]\.(?:\s?-?\s?[\p{Lu}]\.)*|[\p{Lu}]{1,3}(?=[\s,.:;(]|$))`, 'uy');
const JR = /,?\s*(?:Jr\.?|Sr\.?|II|III|IV)(?=[\s,.]|$)/uy;
const SEP = /\s*(?:,\s*(?:and|AND|&)\s+|,\s*|\s+(?:and|AND|&)\s+)/uy;
const ETAL = /\s*,?\s*(?:et\.?\s*al\.?|and others|et\.?\s*al\b)/uy;
const FIRST_WORD = new RegExp(String.raw`[\p{Lu}][\p{L}'’´\-]*(?:\.(?=\s))?`, 'uy');
const MID = new RegExp(String.raw`\s+(?:[\p{Lu}]\.(?:\s?-?\s?[\p{Lu}]\.)*|[\p{Lu}](?=\s)|${PARTICLES}(?=\s)|${WORD})`, 'uy');

const sticky = (re: RegExp, s: string, at: number) => { re.lastIndex = at; const m = re.exec(s); return m ? m[0] : null; };

interface Authors { end: number; names: string[]; surnames: string[] }

/**
 * Reads the author list at the start of an entry, in whichever form it takes: surname first ("Lamport, L.",
 * "Lamport L"), initials first ("L. Lamport") or full names ("Leslie Lamport"), joined by commas, "and" or "&", maybe
 * ending in "et al.". Returns where the list ends, or null when the entry does not start with names.
 */
export function parseAuthors(s: string): Authors | null {
  const out: Authors = { end: 0, names: [], surnames: [] };
  // "Lamport, L." / "Lamport L," / "Lamport LB (2001)": surname first. "Derek G. Murray" is a full name.
  const sf = new RegExp(String.raw`^(?:${PARTICLES}\s+)*${WORD}(?:\s?,\s*(?:[\p{Lu}]\.|[\p{Lu}]{1,3}(?=[\s,(.:;]|$))|\s+(?:[\p{Lu}]\.\s?)*[\p{Lu}]{0,3}\.?(?=\s*[,(:;]|\s*$))`, 'u').test(s);
  const initialsFirst = /^[\p{Lu}]\.\s?(?:-?\s?[\p{Lu}]\.\s?)*[\p{Lu}]/u.test(s);
  let at = 0;
  for (let guard = 0; guard < 80; guard++) {
    const start = at;
    let surname: string;
    if (sf) {
      const sur = sticky(SUR, s, at);
      if (!sur) break;
      let p = at + sur.length;
      const comma = /\s?,?\s*/y; comma.lastIndex = p; p += comma.exec(s)![0].length;
      const ini = sticky(INITS, s, p);
      if (!ini) break;
      p += ini.length;
      const jr = sticky(JR, s, p); if (jr) p += jr.length;
      surname = sur; at = p;
    } else if (initialsFirst) {
      const ini = sticky(INITS, s, at);
      if (!ini || !/\./.test(ini)) break;
      let p = at + ini.length;
      const sp = /\s*/y; sp.lastIndex = p; p += sp.exec(s)![0].length;
      const sur = sticky(SUR, s, p);
      if (!sur) break;
      p += sur.length;
      const jr = sticky(JR, s, p); if (jr) p += jr.length;
      surname = sur.split(/\s+/).pop()!; at = p;
    } else {
      const first = sticky(FIRST_WORD, s, at);
      if (!first) break;
      let p = at + first.length;
      const words = [first];
      // "Amazon. Amazon DynamoDB": a word with a full stop ends the name.
      for (let k = 0; k < 4 && !(first.length > 2 && first.endsWith('.')); k++) {
        const mid = sticky(MID, s, p);
        if (!mid) break;
        words.push(mid.trim()); p += mid.length;
      }
      const jr = sticky(JR, s, p); if (jr) p += jr.length;
      const last = words.filter((w) => !/^[\p{Lu}]\.?$/u.test(w) && !new RegExp(`^${PARTICLES}$`).test(w)).pop() ?? words[words.length - 1];
      // One word is a name only as the whole list ("Amazon.", "xAI,"); a full name needs a first name and a surname.
      if (words.length === 1 && !(out.names.length === 0 && /^[.,]/.test(s.slice(p)))) break;
      if (/\.$/.test(first) && words.length === 1) break;
      surname = last.replace(/\.$/, ''); at = p;
    }
    out.names.push(s.slice(start, at).trim());
    out.surnames.push(fold(surname).replace(/[^a-z\s-]/g, '').trim());
    out.end = at;
    const etal = sticky(ETAL, s, at);
    if (etal) { out.end = at + etal.length; break; }
    const sep = sticky(SEP, s, at);
    if (!sep) break;
    at += sep.length;
  }
  if (!out.names.length) {
    // A corporate or one-word author: "Amazon. Amazon DynamoDB. 2012." / "xAI. Grok-1. 2024."
    const m = /^([\p{L}][\p{L}-]{1,30})\.\s+/u.exec(s);
    if (m && /\p{Lu}/u.test(m[1])) return { end: m[1].length, names: [m[1]], surnames: [fold(m[1])] };
    return null;
  }
  return out;
}

const YEAR_RE = /(?<![\w\-–/.:])((?:1[89]|20)\d\d)([a-z])?(?![\w\-–/])/g;

/** The parts of one entry's text: title, authors, year, venue and links. */
export function parseEntry(raw: string): Omit<RefEntry, 'key' | 'raw' | 'page' | 'x' | 'y'> {
  const out: Omit<RefEntry, 'key' | 'raw' | 'page' | 'x' | 'y'> = {};
  // Links first, then read the rest without them.
  const doi = /\b(10\.\d{4,9}\/[^\s"<>]+)/i.exec(raw)?.[1];
  if (doi) out.doi = doi.replace(/[.,;)\]]+$/, '');
  const arxiv = /arXiv(?:\s*preprint)?(?:\s*arXiv)?\s*:\s*(\d{4}\.\d{4,5})(v\d+)?|arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i.exec(raw);
  if (arxiv) out.arxiv = arxiv[1] ?? arxiv[3];
  const url = [...raw.matchAll(/\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+\.[a-z]{2,}[^\s<>"]*/gi)].map((m) => m[0].replace(/[.,;)\]]+$/, ''))
    .find((u) => !/doi\.org\//i.test(u));
  if (url) out.url = /^www\./i.test(url) ? `https://${url}` : url;
  if (!out.doi) { const d = /doi\.org\/(10\.\d{4,9}\/[^\s"<>]+)/i.exec(raw)?.[1]; if (d) out.doi = d.replace(/[.,;)\]]+$/, ''); }
  const text = raw.replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ').replace(/\b(?:doi:?\s*)?10\.\d{4,9}\/\S+/gi, ' ').replace(/\s+/g, ' ').trim();

  const authors = parseAuthors(text);
  let rest = text;
  let yearAfter: RegExpExecArray | null = null;
  if (authors) {
    out.authors = text.slice(0, authors.end).replace(/[\s,.:;]+$/, '').trim() || undefined;
    out.surnames = authors.surnames.filter(Boolean);
    rest = text.slice(authors.end);
    rest = rest.replace(/^\s*[.,:;]?\s*/, '');
    rest = rest.replace(/^\(?(?:editors?|eds?|Eds?)\b\.?\)?\s*[.,:]?\s*/, '');
    yearAfter = /^\(?\s*((?:1[89]|20)\d\d)([a-z])?\s*\)?\s*[.,:;]?\s*/.exec(rest);
    if (yearAfter) rest = rest.slice(yearAfter[0].length);
  }
  // The title: quoted, or the next sentence.
  let title: string | undefined;
  let afterTitle = rest;
  const q = /^[“"‘`']{1,2}(.{4,400}?)[”"’']{1,2}(?=[\s.,:;]|$)/.exec(rest);
  if (q) { title = q[1]; afterTitle = rest.slice(q[0].length); }
  else if (!authors) {
    const anyQ = /[“"]([^”"]{8,400})[”"]/.exec(text);
    if (anyQ && anyQ.index < text.length * 0.5) { title = anyQ[1]; afterTitle = text.slice(anyQ.index + anyQ[0].length); }
  }
  if (!title) {
    let end = sentenceEnd(rest);
    const inSplit = /,\s+(?:in|In)\s+(?=[A-Z0-9])|\s+In:\s+|,\s+(?:Proc|Proceedings)\b/.exec(rest);
    if (inSplit && (end < 0 || inSplit.index < end)) end = inSplit.index;
    if (end < 0) end = rest.length;
    const cand = rest.slice(0, rest[end] === '?' || rest[end - 1] === '?' ? end : end).trim();
    if (cand.length >= 4 && cand.length <= 320) { title = cand; afterTitle = rest.slice(end); }
  }
  if (title) {
    title = title.replace(/[\s,.;:]+$/, '').replace(/^[\s,.;:]+/, '').trim();
    // Comma-separated styles ("Pugh, W., Concurrent Maintenance of Skip Lists, Tech Report ...") run on: cut at the
    // first report or proceedings marker.
    title = title.replace(/,\s+(?:Tech(?:nical)?\.?\s+Rep(?:ort)?|Proceedings|Proc\.|Communications|Journal|ACM|IEEE|PhD|Ph\.D|MIT\/|Dept\.).*$/, '');
    if (title.length >= 4 && /\p{L}{2}/u.test(title)) out.title = title;
  }
  // The venue: what follows the title, up to its year, pages or the next sentence.
  const v = afterTitle.replace(/^[\s.,”"’;:]+/, '').replace(/^(?:In:?|in)\s+/, '');
  if (v) {
    let end = sentenceEnd(v);
    const stop = /\s\(?(?:[A-Z][a-z]{2,8}\.?\s+)?(?:1[89]|20)\d\d\)?|,\s*(?:pp?\.|vol\.|volume\b|\d)|\s\d+\s*\(\d+\)|\s\d+:\d+/.exec(v);
    if (stop && (end < 0 || stop.index < end)) end = stop.index;
    const venue = v.slice(0, end < 0 ? v.length : end).replace(/[\s,.;:(]+$/, '').trim();
    // Leftovers of an address broken across lines are not a venue.
    if (venue.length >= 2 && /\p{L}/u.test(venue) && !/\S*\/\S*\/|^[a-z0-9-]+\//.test(venue)) out.venue = venue.length > 110 ? `${venue.slice(0, 108).replace(/\s+\S*$/, '')}…` : venue;
  }
  // The year: right after the authors (ACM, APA, Springer), else the first year after the title, else any year.
  const pick = (s: string) => {
    YEAR_RE.lastIndex = 0;
    for (const m of s.matchAll(YEAR_RE)) if (+m[1] <= YEAR_MAX) return m;
    return null;
  };
  const y = yearAfter ?? pick(afterTitle) ?? pick(text);
  if (y) { out.year = +y[1]; if (y[2]) out.yearSuffix = y[2]; }
  if (!out.surnames?.length) delete out.surnames;
  return out;
}

// ── citations in running text ──

const NUM_ITEM = /(\d{1,4})(?:\s*[–—-]\s*(\d{1,4}))?/g;
const NUM_CITE = /\[\s*(\d{1,4}(?:\s*[–—-]\s*\d{1,4})?(?:\s*[,;]\s*\d{1,4}(?:\s*[–—-]\s*\d{1,4})?)*)\s*(?:,\s*(?:p|pp|ch|chap|sec|section|§|thm|theorem|lemma|def|fig|figure|table|appendix|app|eq)\.?\s*[\w.–-]+)?\s*\]/gi;
const ALPHA_KEY = String.raw`[A-Z][A-Za-z+\-]{0,10}\+?\d{2}(?:\d{2})?[a-z]?`;
const ALPHA_CITE = new RegExp(String.raw`\[\s*(${ALPHA_KEY}(?:\s*[,;]\s*${ALPHA_KEY})*)\s*(?:,\s*(?:p|pp|ch|chap|sec|section|thm|theorem|lemma)\.?\s*[\w.–-]+)?\s*\]`, 'g');
const AY_NAME = String.raw`(?:${PARTICLES}\s+)*(?:[\p{Lu}][\p{L}'’\-]*[\p{L}]|[\p{Ll}][\p{Ll}]*[\p{Lu}][\p{L}]*)`;
const AY_AUTH = String.raw`${AY_NAME}(?:\s+${AY_NAME})?`;
const AY_NAMES = String.raw`${AY_AUTH}(?:\s+et\.?\s*al\.?|(?:\s*,\s*${AY_AUTH})*\s*,?\s+(?:and|&)\s+${AY_AUTH})?`;
const AY_YEAR = String.raw`(?:1[89]|20)\d\d[a-z]?`;
const AY_PART = new RegExp(String.raw`^\s*(?:(?:see(?:\s+also)?|e\.g\.|i\.e\.|cf\.|for example|for instance|as in|following|like|and|also|but see|reviewed in)\s*,?\s*)*(${AY_NAMES})\s*,?\s+(${AY_YEAR}(?:\s*,\s*${AY_YEAR})*)(?:\s*,\s*(?:p|pp|ch|chap|sec|section|chapter)\.?\s*[\w–-]+)?\s*$`, 'u');
const AY_NARRATIVE = new RegExp(String.raw`(?<![\p{L}\-])((?:${PARTICLES}\s+)*[\p{Lu}][\p{L}'’\-]*[\p{L}](?:\s+et\.?\s*al\.?|\s+(?:and|&)\s+(?:${PARTICLES}\s+)*[\p{Lu}][\p{L}'’\-]*[\p{L}])?)(?:'s|’s)?\s*[([]\s*(${AY_YEAR}(?:\s*[,;]\s*${AY_YEAR})*)\s*[)\]]`, 'gu');

/** Surnames as written in a citation ("Smith et al.", "Smith and Jones", "Smith, Jones, and Lee"), folded. */
function citeNames(names: string): string[] {
  return names.replace(/\s+et\.?\s*al\.?$/, '').split(/\s*,\s*|\s+(?:and|&)\s+/)
    .map((n) => fold(n.replace(/['’]s$/, '')).replace(/[^a-z\s-]/g, '').trim()).filter(Boolean);
}

/**
 * The citations in a run of text, for a bibliography of the given style. Each item of a list gets its own span
 * ("[3, 7]" gives "[3" and "7]", a range "12–15" stays one span that refers to every entry in it).
 */
export function findCitations(text: string, style: RefStyle, max?: number): CiteSpan[] {
  const out: CiteSpan[] = [];
  if (style === 'numeric') {
    for (const m of text.matchAll(NUM_CITE)) {
      const at = m.index!;
      const before = text.slice(Math.max(0, at - 3), at);
      // Array indices (a[1], x][2]), intervals and assignments ([0, 1], = [1, 2]), and bracketed numbers in maths.
      if (/[\w\])]$/.test(before) || /[=∈∉⊂⊆×≤≥<>^_]\s*$/.test(before) || /^\s*[(^_=]/.test(text.slice(at + m[0].length))) continue;
      const inner = m[1];
      const innerAt = at + m[0].indexOf(inner);
      const items: { s: number; e: number; keys: string[] }[] = [];
      let bad = false;
      NUM_ITEM.lastIndex = 0;
      for (const it of inner.matchAll(NUM_ITEM)) {
        const a = +it[1], b = it[2] ? +it[2] : a;
        if (a < 1 || b < a || b - a > 40 || (max ? b > max : b > 999)) { bad = true; break; }
        const keys: string[] = [];
        for (let k = a; k <= b; k++) keys.push(String(k));
        items.push({ s: innerAt + it.index!, e: innerAt + it.index! + it[0].length, keys });
      }
      if (bad || !items.length) continue;
      // The first item takes the opening bracket and the last the closing one, so "[12]" is one target.
      items[0].s = at;
      items[items.length - 1].e = at + m[0].length;
      for (const it of items) out.push({ start: it.s, end: it.e, refs: it.keys.map((key) => ({ kind: 'key', key })) });
    }
    return out;
  }
  if (style === 'alpha') {
    for (const m of text.matchAll(ALPHA_CITE)) {
      const at = m.index!;
      if (/[\w\])]$/.test(text.slice(Math.max(0, at - 1), at))) continue;
      const inner = m[1];
      const innerAt = at + m[0].indexOf(inner);
      const items = [...inner.matchAll(new RegExp(ALPHA_KEY, 'g'))].map((k) => ({ s: innerAt + k.index!, e: innerAt + k.index! + k[0].length, key: k[0] }));
      if (!items.length) continue;
      items[0].s = at;
      items[items.length - 1].e = at + m[0].length;
      for (const it of items) out.push({ start: it.s, end: it.e, refs: [{ kind: 'key', key: it.key }] });
    }
    return out;
  }
  // Author-year: parenthetical groups split at ";", then narrative "Smith et al. (2019)".
  const taken: [number, number][] = [];
  for (const m of text.matchAll(/[([]([^()[\]]{4,400})[)\]]/g)) {
    const inner = m[1];
    const innerAt = m.index! + 1;
    let off = 0;
    for (const part of inner.split(';')) {
      const pm = AY_PART.exec(part);
      if (pm) {
        const names = citeNames(pm[1]);
        const years = pm[2].split(/\s*,\s*/);
        const nameAt = part.indexOf(pm[1]);
        const s = innerAt + off + nameAt;
        const e = innerAt + off + part.replace(/\s+$/, '').length;
        if (names.length) {
          out.push({ start: s, end: e, refs: years.map((year) => ({ kind: 'ay', names, year })) });
          taken.push([s, e]);
        }
      }
      off += part.length + 1;
    }
  }
  for (const m of text.matchAll(AY_NARRATIVE)) {
    const s = m.index!, e = s + m[0].length;
    if (taken.some(([a, b]) => s < b && e > a)) continue;
    const names = citeNames(m[1]);
    const years = m[2].split(/\s*[,;]\s*/);
    if (!names.length || /^(?:in|the|see|and|of|for|by|from|with|as|at|on|to|figure|fig|table|section|chapter|eq|equation|appendix|version|release|v|january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter)$/i.test(names[0])) continue;
    out.push({ start: s, end: e, refs: years.map((year) => ({ kind: 'ay', names, year })) });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The bibliography entries a citation's references point to (each entry once). */
export function resolveCitation(refs: CiteRef[], bib: Bibliography): RefEntry[] {
  const out: RefEntry[] = [];
  const add = (e: RefEntry | undefined) => { if (e && !out.includes(e)) out.push(e); };
  for (const r of refs) {
    if (r.kind === 'key') { add(bib.byKey.get(r.key)); continue; }
    const m = /^(\d{4})([a-z])?$/.exec(r.year);
    if (!m) continue;
    const year = +m[1], suffix = m[2];
    const first = r.names[0];
    const firstWord = first.split(/\s+/).pop()!;
    let cands = bib.entries.filter((e) => e.year === year && (!suffix || !e.yearSuffix || e.yearSuffix === suffix)
      && !!e.surnames?.length && (e.surnames[0] === first || e.surnames[0] === firstWord || e.surnames[0].split(/\s+/).pop() === firstWord
        || compact(e.authors ?? '').startsWith(compact(first))));
    if (cands.length > 1 && suffix) { const exact = cands.filter((e) => e.yearSuffix === suffix); if (exact.length) cands = exact; }
    if (cands.length > 1 && r.names[1]) {
      const second = r.names[1].split(/\s+/).pop()!;
      const narrowed = cands.filter((e) => e.surnames!.some((s, i) => i > 0 && (s === r.names[1] || s.split(/\s+/).pop() === second)));
      if (narrowed.length) cands = narrowed;
    }
    // "Smith 2019" with three Smith 2019 entries and no letters to tell them apart: show them all, up to three.
    for (const e of cands.slice(0, 3)) add(e);
  }
  return out;
}

/**
 * Citations in a run of text that resolve to at least one entry, with those entries. The text view and the page
 * view use this to decide what to make clickable. A reference list's own labels ("[12] Lamport, L. ...") are left
 * out when `entryStart` says the text is an entry.
 */
export function resolvedCitations(text: string, bib: Bibliography, entryStart = false): (CiteSpan & { entries: RefEntry[] })[] {
  const out: (CiteSpan & { entries: RefEntry[] })[] = [];
  for (const span of findCitations(text, bib.style, bib.max)) {
    if (entryStart && span.start === 0) continue;
    const entries = resolveCitation(span.refs, bib);
    if (entries.length) out.push({ ...span, entries });
  }
  return out;
}

// ── the catalogue ──

export interface CatalogPaperLike { id: string; title: string; year?: number | null; doi?: string; arxiv?: string; kind?: string }
export interface CatalogIndex<P extends CatalogPaperLike = CatalogPaperLike> {
  byTitle: Map<string, P[]>;
  byDoi: Map<string, P>;
  byArxiv: Map<string, P>;
  /** Titles grouped by their first six letters and by their last six, for the near-miss comparison. */
  byEdge: Map<string, { key: string; paper: P }[]>;
}

/** A catalogue paper's year: its own, or the one at the end of its id ("raft-2014"). */
const catYear = (p: CatalogPaperLike) => p.year ?? (/-(\d{4})$/.exec(p.id) ? +/-(\d{4})$/.exec(p.id)![1] : null);

/** The ways a catalogue title may be cited: whole, and without a "Name: " prefix the catalogue added. */
function titleKeys(title: string): string[] {
  const keys = new Set([compact(title)]);
  const colon = title.indexOf(': ');
  if (colon > 0) keys.add(compact(title.slice(colon + 2)));
  return [...keys].filter((k) => k.length >= 10);
}

export function buildCatalogIndex<P extends CatalogPaperLike>(papers: P[]): CatalogIndex<P> {
  const idx: CatalogIndex<P> = { byTitle: new Map(), byDoi: new Map(), byArxiv: new Map(), byEdge: new Map() };
  for (const p of papers) {
    if (p.doi) idx.byDoi.set(p.doi.toLowerCase(), p);
    if (p.arxiv) idx.byArxiv.set(p.arxiv.replace(/v\d+$/, ''), p);
    for (const k of titleKeys(p.title)) {
      idx.byTitle.set(k, [...(idx.byTitle.get(k) ?? []), p]);
      if (k.length >= 24) for (const edge of [`<${k.slice(0, 6)}`, `>${k.slice(-6)}`]) idx.byEdge.set(edge, [...(idx.byEdge.get(edge) ?? []), { key: k, paper: p }]);
    }
  }
  return idx;
}

/** Edit distance, stopping early once it passes `limit`. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The catalogue paper an entry cites, or null. DOI and arXiv ids match outright; titles must match letter for letter
 * (ignoring case, spacing and punctuation), or nearly so for long titles, and the years must agree when both are known.
 * Short titles need the year to agree exactly.
 */
export function matchCatalog<P extends CatalogPaperLike>(entry: Pick<RefEntry, 'title' | 'year' | 'doi' | 'arxiv' | 'raw'>, idx: CatalogIndex<P>, opts: { exclude?: string } = {}): P | null {
  const ok = (p: P | undefined | null): P | null => (p && p.id !== opts.exclude ? p : null);
  const yearFits = (p: P, slack: number) => { const y = catYear(p); return !entry.year || !y || Math.abs(entry.year - y) <= slack; };
  // An id in the entry is the strongest sign, as long as the years agree (an entry that ran into the next one
  // carries the next one's id).
  if (entry.doi) { const p = ok(idx.byDoi.get(entry.doi.toLowerCase())); if (p && yearFits(p, 1)) return p; }
  if (entry.arxiv) { const p = ok(idx.byArxiv.get(entry.arxiv)); if (p && yearFits(p, 1)) return p; }
  const title = entry.title ? compact(entry.title) : '';
  if (title.length >= 10) {
    const exact = (idx.byTitle.get(title) ?? []).filter((p) => p.id !== opts.exclude);
    const fits = exact.filter((p) => (title.length < 18 ? (!!entry.year && catYear(p) === entry.year) || (!entry.year && !!catYear(p) === false) : yearFits(p, 2)));
    if (fits.length === 1) return fits[0];
    if (fits.length > 1) return fits.find((p) => catYear(p) === entry.year) ?? null;
    // Near misses on long titles: a broken word, a dropped article, British spelling.
    if (title.length >= 28) {
      const limit = Math.max(2, Math.floor(title.length * 0.06));
      let best: { p: P; d: number } | null = null;
      const seen = new Set<string>();
      for (const edge of [`<${title.slice(0, 6)}`, `>${title.slice(-6)}`]) {
        for (const { key, paper } of idx.byEdge.get(edge) ?? []) {
          if (seen.has(key + paper.id) || paper.id === opts.exclude || !yearFits(paper, 1)) continue;
          seen.add(key + paper.id);
          const d = editDistance(title, key, limit);
          if (d <= limit && (!best || d < best.d)) best = { p: paper, d };
        }
      }
      if (best) return best.p;
    }
    return null;
  }
  // No title read from the entry: a long catalogue title found whole in it still counts.
  const raw = compact(entry.raw);
  for (const [key, list] of idx.byTitle) {
    if (key.length < 30 || !raw.includes(key)) continue;
    const p = list.find((q) => q.id !== opts.exclude && yearFits(q, 1));
    if (p) return p;
  }
  return null;
}

// ── links ──

/** Where the reader can find a cited work: its DOI, arXiv page or address, or a Google Scholar search for its title. */
export function referenceLink(entry: Pick<RefEntry, 'doi' | 'url' | 'arxiv' | 'title' | 'raw' | 'year'>): { href: string; label: string } {
  if (entry.doi) return { href: `https://doi.org/${entry.doi}`, label: 'DOI' };
  if (entry.arxiv) return { href: `https://arxiv.org/abs/${entry.arxiv}`, label: 'arXiv' };
  if (entry.url && /^https?:\/\//i.test(entry.url)) return { href: entry.url, label: hostOf(entry.url) };
  const q = entry.title ? `"${entry.title}"` : entry.raw.slice(0, 160);
  return { href: `https://scholar.google.com/scholar?q=${encodeURIComponent(q)}`, label: 'Google Scholar' };
}

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'Link'; } };

// ── pdf.js text content → lines ──

interface TextItemLike { str?: string; transform?: number[]; width?: number; height?: number; hasEOL?: boolean }

/**
 * A page's pdf.js text content as lines with their positions (page fractions). Items join with a space only where
 * the page leaves a gap, so words split into several items stay whole.
 */
export function linesFromTextContent(items: unknown[], page: number, size: { width: number; height: number }): RefLine[] {
  const out: RefLine[] = [];
  let text = '';
  let x: number | undefined, y: number | undefined;
  let lastEnd: number | null = null, lastY: number | null = null;
  const flush = () => { if (text.trim()) out.push({ page, text: text.replace(/\s+/g, ' ').trim(), x, y }); text = ''; x = y = undefined; lastEnd = lastY = null; };
  for (const raw of items as TextItemLike[]) {
    if (typeof raw.str !== 'string') continue;
    const t = raw.transform ?? [1, 0, 0, 1, 0, 0];
    const h = raw.height || Math.abs(t[3]) || 10;
    const ix = t[4], iy = t[5];
    // A jump in height means a new line even without an end-of-line mark.
    if (lastY != null && Math.abs(iy - lastY) > h * 0.6) flush();
    if (raw.str) {
      if (!text) { x = ix / size.width; y = Math.max(0, 1 - (iy + h) / size.height); }
      const gap = lastEnd == null ? 0 : ix - lastEnd;
      if (text && !/\s$/.test(text) && !/^\s/.test(raw.str) && gap > h * 0.12) text += ' ';
      text += raw.str;
      lastEnd = ix + (raw.width ?? 0);
      lastY = iy;
    }
    if (raw.hasEOL) flush();
  }
  flush();
  return out;
}
