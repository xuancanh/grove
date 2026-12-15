/**
 * Collections: the curated shelves Discover shows (catalog papers, open books, Gutenberg classics), alongside the
 * collections each reader makes (stored on the device, see src/lib/papers/store.ts).
 */
import { papers, type Collection } from './papers/catalog';
import { archives, type Archive } from './books/archives';

export interface BuiltIn {
  id: string;
  title: string;
  blurb: string;
  /**
   * `catalog`: documents from the bundled catalog (read in the PDF reader); `gutenberg`: the server's book index;
   * `library`: the interview library's articles (read in the article reader, src/pages/LibraryReader.tsx).
   */
  kind: 'catalog' | 'gutenberg' | 'standard' | 'open' | 'library' | Archive;
  collection?: Collection;
  count: string;
  source?: { label: string; url: string };
  samples?: string[];
  accent: string;
}

const count = (c: Collection) => papers.filter((p) => p.collections.includes(c)).length;

export const BUILT_IN: BuiltIn[] = [
  {
    id: 'systems-papers', kind: 'catalog', collection: 'library', accent: '#3E7C8B',
    title: 'Systems papers',
    blurb: 'The papers behind GFS, Dynamo, Spanner, Kafka, vLLM and hundreds more, each with a reading guide.',
    count: `${count('library')} papers`,
  },
  {
    id: 'software-papers', kind: 'catalog', collection: 'swp', accent: '#8A6CB0',
    title: 'Papers every developer should read',
    blurb: 'Classics from Dijkstra, Knuth, Lamport, Parnas and more: the ideas software is still built on.',
    count: `${count('swp')} papers`,
    source: { label: 'List by Facundo Olano', url: 'https://github.com/facundoolano/software-papers' },
  },
  ...(count('open') ? [{
    id: 'open-books', kind: 'catalog' as const, collection: 'open' as Collection, accent: '#5E8C5A',
    title: 'Free and open books',
    blurb: 'Textbooks and engineering books their authors give away: operating systems, networks, algorithms, SRE and more.',
    count: `${count('open')} books`,
  }] : []),
  {
    id: 'open-library', kind: 'open', accent: '#2F6FCC',
    title: 'Open textbooks and academic books',
    blurb: 'University textbooks and peer-reviewed open-access books, from computer science to history.',
    count: '75,000+ books',
    source: { label: 'Open Textbook Library and DOAB', url: 'https://www.doabooks.org' },
  },
  {
    id: 'standard-ebooks', kind: 'standard', accent: '#7D4FC9',
    title: 'Standard Ebooks',
    blurb: 'Public-domain books proofread and typeset by Standard Ebooks.',
    count: '1,500+ books',
    source: { label: 'Standard Ebooks', url: 'https://standardebooks.org' },
  },
  {
    id: 'classics', kind: 'gutenberg', accent: '#C9764A',
    title: 'Project Gutenberg (US)',
    blurb: 'Public-domain classics in the original Project Gutenberg library.',
    count: '78,000+ books',
    source: { label: 'Project Gutenberg', url: 'https://www.gutenberg.org' },
  },
  ...(Object.keys(archives) as Archive[]).map((id) => {
    const { title, blurb, count, accent, samples, source } = archives[id];
    return { id, kind: id, title, blurb, accent, samples, source, count: count.toLocaleString('en-US') + ' books' };
  }),
];

/** The interview library: its shelves, groups and articles come from the interview site at run time. */
export const INTERVIEW_LIBRARY: BuiltIn = {
  id: 'interview', kind: 'library', accent: '#2F6E8B',
  title: 'Interview prep library',
  blurb: 'Guides for engineering interviews: system design, algorithms, ML systems, CS fundamentals and more.',
  count: '3,600+ articles',
  source: { label: 'interview.xuancanh.dev', url: 'https://interview.xuancanh.dev/library' },
};
/** Collections that are not listed anywhere in Grove: they open only from a shared link (/c/<id>). */
const UNLISTED: BuiltIn[] = [INTERVIEW_LIBRARY];

export const builtInById = (id: string) => BUILT_IN.find((c) => c.id === id) ?? UNLISTED.find((c) => c.id === id);
export const builtInFor = (c: Collection) => BUILT_IN.find((b) => b.collection === c);
