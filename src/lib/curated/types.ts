import type { ListItem } from '../papers/store';
import { paperById } from '../papers/catalog';
import { editions } from './editions';
import { ebooks } from './ebooks';
import { sets } from './sets';

export const topics = [
  'AI & machine learning', 'Art & music', 'Biography & memoir', 'Business & economics', 'Children & young adult',
  'Computers & technology', 'Food & health', 'History', 'Language & education', 'Literature & fiction',
  'Mystery, thriller & horror', 'Philosophy', 'Poetry & drama', 'Politics & society', 'Psychology',
  'Religion & mythology', 'Science & math', 'Science fiction & fantasy', 'Travel & adventure',
] as const;
export type Topic = typeof topics[number];
export type Edition = keyof typeof editions | keyof typeof ebooks | keyof typeof sets;
export type Work = Edition | `paper:${string}`;

export interface ReadingPick extends Omit<ListItem, 'addedAt'> {
  by: string;
  words?: number;
  /** The exact record on a public list, even when a different edition is available in Grove. */
  goodreadsId?: number;
  /** The source's numbering for extracts that don't start at one, or have gaps. */
  position?: number;
  /** E.g. lecture number or exhibition date. */
  label?: string;
  section?: string;
}

export interface Selection {
  id: string;
  title: string;
  topic: Topic;
  source: string;
  url: string;
  /** The original list, series, course, or section. */
  series: string;
  /** What is included and what determines the order. */
  scope: string;
  format?: 'Books' | 'Papers' | 'Short stories';
  ranked?: boolean;
  excerpt?: string;
  picks: ReadingPick[];
}

export function work(key: Work): ReadingPick {
  if (Object.hasOwn(sets, key)) {
    const { title, by } = sets[key as keyof typeof sets];
    return { ref: `set:${key}`, title, by };
  }
  if (Object.hasOwn(editions, key)) return editions[key as keyof typeof editions];
  if (Object.hasOwn(ebooks, key)) {
    const { title, by } = ebooks[key as keyof typeof ebooks];
    return { ref: `ebook:${key}`, title, by };
  }
  const paper = paperById(key.slice(6));
  if (!paper) throw new Error(`Unknown published reading: ${key}`);
  return { ref: key, title: paper.title, by: paper.authors };
}

/** Named works, or Project Gutenberg books given as [number, title, author]. */
export const books = (...entries: (Work | [id: number, title: string, by: string])[]): ReadingPick[] =>
  entries.map((e) => (typeof e === 'string' ? work(e) : { ref: `pg:${e[0]}`, title: e[1], by: e[2] }));

/** Keep a multi-volume publication in a single position on the source list. */
export function volumesFor(ref: string) {
  if (!ref.startsWith('set:')) return;
  const key = ref.slice(4);
  if (!Object.hasOwn(sets, key)) return;
  return sets[key as keyof typeof sets].volumes.map(work);
}

export function goodreadsBook(id: number, title: string, by: string, available: Work): ReadingPick {
  const item = work(available);
  return { ...item, title, by, goodreadsId: id };
}
