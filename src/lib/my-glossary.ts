/**
 * The reader's glossary: it starts empty and follows what they add. A term is in it while one of the papers that
 * defines it is on the reading list or in a collection, and it leaves with the paper. Nothing is copied or stored.
 */
import { loadGlossary, termKey, type GlossaryTerm } from './lookup';
import { allLists, allOwnGuides, allStates, type OwnGuide, type ReadingList } from './papers/store';

/** The papers and open books in a collection (books without a reading guide define no terms). */
const paperIds = (list: ReadingList) => list.items.filter((i) => i.ref.startsWith('paper:')).map((i) => i.ref.slice(6));

/** The shipped terms of these papers, with a guide Claude wrote for the reader replacing the shipped one. */
export function followGlossary(all: GlossaryTerm[], ids: Set<string>, own: Pick<OwnGuide, 'paperId' | 'guide'>[]): GlossaryTerm[] {
  const mine = own.filter((g) => ids.has(g.paperId));
  const replaced = new Set(mine.map((g) => g.paperId));
  const out = new Map<string, GlossaryTerm>();
  for (const t of all) {
    const uses = t.uses.filter((u) => ids.has(u.id) && !replaced.has(u.id));
    if (uses.length) out.set(t.key, { ...t, uses });
  }
  for (const { paperId, guide } of mine) {
    for (const { term, meaning } of guide.terms ?? []) {
      const key = termKey(term);
      if (!key || !meaning) continue;
      const row = out.get(key) ?? { term, key, uses: [] };
      out.set(key, { ...row, uses: [...row.uses, { id: paperId, meaning }] });
    }
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export interface MyGlossary {
  terms: GlossaryTerm[];
  /** How many papers are followed, with or without a guide. */
  papers: number;
  /** Collections that contribute papers, to narrow the glossary to one. */
  lists: { id: string; name: string; papers: Set<string> }[];
}

export async function loadMyGlossary(): Promise<MyGlossary> {
  const [states, saved, own] = await Promise.all([allStates(), allLists(), allOwnGuides()]);
  const lists = saved.map((l) => ({ id: l.id, name: l.name, papers: new Set(paperIds(l)) })).filter((l) => l.papers.size);
  const ids = new Set([
    ...states.map((s) => s.paperId),
    ...lists.flatMap((l) => [...l.papers]),
    // An uploaded paper was added by hand, so its guide counts without being on a list.
    ...own.map((g) => g.paperId).filter((id) => id.startsWith('mine-')),
  ]);
  // The full glossary is 1.6 MB: fetch it only once something is followed.
  return { terms: ids.size ? followGlossary(await loadGlossary(), ids, own) : [], papers: ids.size, lists };
}
