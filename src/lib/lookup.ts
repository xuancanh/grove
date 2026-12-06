/**
 * Looking up a word or term: the reading guides' own definitions (this paper, then every paper that defines it),
 * a dictionary on Grove's server (Open English WordNet, CC BY 4.0), and Wikipedia's summary of the topic.
 */
export interface GlossaryTerm { term: string; key: string; uses: { id: string; meaning: string }[] }
export interface Sense { def: string; ex: string[]; syn: string[] }
export interface DictEntry { found: boolean; word?: string; groups?: { pos: string; ipa?: string; senses: Sense[] }[] }
export interface WikiSummary { title: string; extract: string; url: string; thumb?: string }

export const termKey = (t: string) => t.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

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

/**
 * Wikipedia's summary of the best-matching article. `hint` steers ambiguous words ("epoch" in a systems paper means
 * the computing sense), and the matched title is shown so a wrong match is obvious.
 */
export async function wikipedia(term: string, hint = ''): Promise<WikiSummary | null> {
  const words = termKey(term).split(' ').filter((w) => w.length > 2);
  const fits = (title: string) => { const t = termKey(title); return words.length > 0 && words.every((w) => t.includes(w.replace(/s$/, ''))); };
  try {
    // With the hint first ("epoch" in a systems paper), then plain; only an article named after the term counts.
    for (const query of [...new Set([`${term} ${hint}`.trim(), term])]) {
      const search = await fetch(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', list: 'search', srsearch: query, srlimit: '5', format: 'json', origin: '*' })}`).then((r) => r.json());
      const title = (search?.query?.search ?? []).map((x: { title: string }) => x.title).find(fits);
      if (!title) continue;
      const s = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`).then((r) => (r.ok ? r.json() : null));
      if (!s?.extract || s.type === 'disambiguation') continue;
      return { title: s.title, extract: s.extract, url: s.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`, thumb: s.thumbnail?.source };
    }
    return null;
  } catch {
    return null;
  }
}
