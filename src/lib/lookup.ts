/**
 * Looking up a word or term: the reading guides' own definitions (this paper, then every paper that defines it),
 * and the dictionaries the reader has turned on (lib/dictionaries.ts): Open English WordNet on Grove's server
 * (CC BY 4.0), Wiktionary editions and Wikipedias in several languages (CC BY-SA), fetched from the browser.
 */
import type { DictSource } from './dictionaries';
import { candidateTitles, fromDefinitionJson, fromParsedPage, preferLanguage, type WkBlock } from './wiktionary';

export interface GlossaryTerm { term: string; key: string; uses: { id: string; meaning: string }[] }
export interface Sense { def: string; ex: string[]; syn: string[] }
export interface DictEntry { found: boolean; word?: string; groups?: { pos: string; ipa?: string; senses: Sense[] }[] }
export interface WikiSummary { title: string; extract: string; url: string; thumb?: string }

export const termKey = (t: string) => t.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Every term of every shipped guide, for looking a word up. The Glossary page shows only the reader's own (my-glossary.ts). */
let glossary: Promise<GlossaryTerm[]> | null = null;
export const loadGlossary = (): Promise<GlossaryTerm[]> => (glossary ??= fetch('/glossary.json')
  .then((r) => (r.ok ? (r.json() as Promise<GlossaryTerm[]>) : []))
  .catch(() => { glossary = null; return [] as GlossaryTerm[]; }));

/** Exact term first, then a plural/singular variant, then terms that start with the query. */
export async function findInGlossary(term: string): Promise<GlossaryTerm[]> {
  const key = termKey(term);
  if (!key) return [];
  const all = await loadGlossary();
  const variants = new Set([key, key.replace(/s$/, ''), `${key}s`]);
  const exact = all.filter((t) => variants.has(t.key));
  if (exact.length) return exact;
  return key.length >= 4 ? all.filter((t) => t.key.startsWith(key)).slice(0, 3) : [];
}

const dictCache = new Map<string, Promise<DictEntry>>();
export function define(word: string): Promise<DictEntry> {
  const k = word.toLowerCase().trim();
  if (!dictCache.has(k)) {
    dictCache.set(k, fetch(`/api/define?word=${encodeURIComponent(k)}`).then((r) => (r.ok ? r.json() : { found: false })).catch(() => { dictCache.delete(k); return { found: false }; }));
  }
  return dictCache.get(k)!;
}

/** Wikimedia asks API clients to say who they are; browsers may not set User-Agent, so this header carries it. */
const WM_HEADERS = { 'Api-User-Agent': 'Grove reader (https://papers.xuancanh.dev)' };
/** At most three Wikimedia requests in flight at once, however many sources are turned on. */
let inFlight = 0;
const waiting: (() => void)[] = [];
async function wm(url: string): Promise<Response> {
  if (inFlight >= 3) await new Promise<void>((go) => waiting.push(go));
  inFlight++;
  try {
    return await fetch(url, { headers: WM_HEADERS });
  } finally {
    inFlight--;
    waiting.shift()?.();
  }
}
const wmJson = async (url: string) => {
  const r = await wm(url);
  if (!r.ok) throw new Error(`Wikimedia ${r.status}`);
  return r.json();
};

/** Kept for the session: one promise per source and word, dropped again if it fails so a later look-up retries. */
function cached<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    p = load();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Lower-case, accents folded, punctuation to spaces: for matching a Wikipedia title in any script. */
const looseKey = (t: string) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const wikiCache = new Map<string, Promise<WikiSummary | null>>();
/**
 * Wikipedia's summary of the best-matching article in one language. `hint` steers ambiguous words ("epoch" in a
 * systems paper means the computing sense) on English Wikipedia, and the matched title is shown so a wrong match is
 * obvious.
 */
export function wikipedia(term: string, hint = '', lang = 'en'): Promise<WikiSummary | null> {
  const useHint = lang === 'en' ? hint : '';
  return cached(wikiCache, `${lang}|${term}|${useHint}`, async () => {
    const host = `https://${lang}.wikipedia.org`;
    const all = looseKey(term).split(' ').filter(Boolean);
    const words = all.filter((w) => w.length > 2).length ? all.filter((w) => w.length > 2) : all;
    const fits = (title: string) => { const t = looseKey(title); return words.length > 0 && words.every((w) => t.includes(lang === 'en' ? w.replace(/s$/, '') : w)); };
    // With the hint first ("epoch" in a systems paper), then plain; only an article named after the term counts.
    for (const query of [...new Set([`${term} ${useHint}`.trim(), term])]) {
      const search = await wmJson(`${host}/w/api.php?${new URLSearchParams({ action: 'query', list: 'search', srsearch: query, srlimit: '5', format: 'json', origin: '*' })}`);
      const title = (search?.query?.search ?? []).map((x: { title: string }) => x.title).find(fits);
      if (!title) continue;
      const s = await wmJson(`${host}/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`).catch(() => null);
      if (!s?.extract || s.type === 'disambiguation') continue;
      return { title: s.title, extract: s.extract, url: s.content_urls?.desktop?.page ?? `${host}/wiki/${encodeURIComponent(title)}`, thumb: s.thumbnail?.source };
    }
    return null;
  });
}

export interface WkEntry { found: boolean; title?: string; url?: string; blocks: WkBlock[] }
const wktCache = new Map<string, Promise<WkEntry>>();

/** One Wiktionary page as blocks, or null when the page does not exist. */
async function wktPage(edition: string, title: string): Promise<{ title: string; blocks: WkBlock[] } | null> {
  const dp = new DOMParser();
  if (edition === 'en') {
    // English Wiktionary's definition endpoint: small, grouped by language, CORS-enabled.
    const r = await wm(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Wiktionary ${r.status}`);
    return { title, blocks: fromDefinitionJson(await r.json(), dp) };
  }
  const j = await wmJson(`https://${edition}.wiktionary.org/w/api.php?${new URLSearchParams({ action: 'parse', page: title, prop: 'text', format: 'json', formatversion: '2', redirects: '1', disableeditsection: '1', disabletoc: '1', disablelimitreport: '1', origin: '*' })}`);
  if (j.error || !j.parse?.text) return null;
  return { title: j.parse.title ?? title, blocks: fromParsedPage(j.parse.text, j.parse.title ?? title, dp) };
}

/** The first of `titles` that has a page in this edition (one request for all of them). */
async function firstExisting(edition: string, titles: string[]): Promise<string | null> {
  if (!titles.length) return null;
  const j = await wmJson(`https://${edition}.wiktionary.org/w/api.php?${new URLSearchParams({ action: 'query', titles: titles.join('|'), redirects: '1', format: 'json', formatversion: '2', origin: '*' })}`);
  const pages: { title: string; missing?: boolean }[] = j?.query?.pages ?? [];
  const norm = new Map<string, string>();
  for (const n of [...(j?.query?.normalized ?? []), ...(j?.query?.redirects ?? [])] as { from: string; to: string }[]) norm.set(n.from, n.to);
  const exists = new Set(pages.filter((p) => !p.missing).map((p) => p.title));
  const resolve = (t: string) => { let x = t; for (let i = 0; i < 3 && norm.has(x); i++) x = norm.get(x)!; return x; };
  return titles.find((t) => exists.has(resolve(t))) ?? null;
}

/**
 * A word in one Wiktionary edition. Tries the word as given, then (when that page is missing) its lower-case,
 * capitalised and simple base forms; when the entry only says "plural of house", the base word's entry follows it.
 * `want` (the reading language) puts that language's sections first.
 */
export function wiktionary(edition: string, word: string, want?: string): Promise<WkEntry> {
  const w = word.trim();
  return cached(wktCache, `${edition}|${w}|${want ?? ''}`, async () => {
    let page = await wktPage(edition, w);
    if (!page || !page.blocks.length) {
      const alt = await firstExisting(edition, candidateTitles(w));
      if (alt) page = await wktPage(edition, alt);
    }
    if (!page || !page.blocks.length) return { found: false, blocks: [] };
    let blocks = preferLanguage(page.blocks, want, edition);
    // "plural of house": add the base word's entry in the same language.
    const lead = blocks[0];
    const leadLang = blocks.filter((b) => b.lang === lead.lang);
    const base = leadLang.every((b) => b.formOf) ? lead.formOf : undefined;
    if (base && base.toLowerCase() !== page.title.toLowerCase()) {
      const more = await wktPage(edition, base).catch(() => null);
      const same = (more?.blocks ?? []).filter((b) => b.lang === lead.lang).map((b) => ({ ...b, word: base }));
      blocks = [...leadLang, ...same, ...blocks.filter((b) => b.lang !== lead.lang)];
    }
    const url = `https://${edition}.wiktionary.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
    return { found: true, title: page.title, url, blocks };
  });
}

export type SourceResult =
  | { kind: 'wordnet'; data: DictEntry }
  | { kind: 'wiktionary'; data: WkEntry }
  | { kind: 'wikipedia'; data: WikiSummary | null };

/** Look a term up in one source. `lang` is the reading language when known; `hint` steers English Wikipedia. */
export async function lookupIn(source: DictSource, term: string, opts: { hint?: string; lang?: string } = {}): Promise<SourceResult> {
  if (source.kind === 'wordnet') return { kind: 'wordnet', data: await define(term) };
  if (source.kind === 'wiktionary') return { kind: 'wiktionary', data: await wiktionary(source.lang, term, opts.lang) };
  return { kind: 'wikipedia', data: await wikipedia(term, opts.hint, source.lang) };
}
