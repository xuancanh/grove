/**
 * Collections: the curated shelves Discover shows (catalog papers, open books, Gutenberg classics), alongside the
 * collections each reader makes (stored on the device, see src/lib/papers/store.ts).
 */
import { papers, type Collection } from './papers/catalog';

export interface BuiltIn {
  id: string;
  title: string;
  blurb: string;
  /** `catalog`: documents from the bundled catalog (read in the PDF reader); `gutenberg`: the server's book index. */
  kind: 'catalog' | 'gutenberg';
  collection?: Collection;
  count: string;
  source?: { label: string; url: string };
  accent: string;
}

const count = (c: Collection) => papers.filter((p) => p.collections.includes(c)).length;

export const BUILT_IN: BuiltIn[] = [
  {
    id: 'systems-papers', kind: 'catalog', collection: 'library', accent: '#3E7C8B',
    title: 'Systems papers',
    blurb: 'The papers behind GFS, Dynamo, Spanner, Kafka, vLLM and hundreds more, with a reading guide pinned to the text of each.',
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
    id: 'classics', kind: 'gutenberg', accent: '#C9764A',
    title: 'Public-domain classics',
    blurb: 'Every book in Project Gutenberg, searchable here: read it in Grove with highlights and cards, or download the EPUB.',
    count: '78,000+ books',
    source: { label: 'Project Gutenberg', url: 'https://www.gutenberg.org' },
  },
];

export const builtInById = (id: string) => BUILT_IN.find((c) => c.id === id);
export const builtInFor = (c: Collection) => BUILT_IN.find((b) => b.collection === c);
