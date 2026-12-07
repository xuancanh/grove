/**
 * The interview library read as books: each catalogue group is a book and each of its articles a chapter. A deep
 * dive (an article whose `parent` is a walkthrough in the same group) is a sub-chapter of that walkthrough, so a
 * book reads walkthrough, its deep dives, next walkthrough… in catalogue order.
 *
 * Progress stays per article (src/lib/library/store.ts); a book's progress is worked out from its chapters' rows.
 * No React and no Dexie here, so the tests can use it directly.
 */
import type { CatalogArticle, CatalogGroup, CatalogShelf, LibraryCatalog } from './contract';
import type { ArticleProgress } from './store';

export interface BookChapter {
  article: CatalogArticle;
  /** The walkthrough's number in the book, from 1. */
  no: number;
  /** A deep dive's number under its walkthrough, from 1; absent for a walkthrough. */
  sub?: number;
  /** "3" or "3.2". */
  label: string;
  /** Position in reading order. */
  order: number;
}
export interface BookPart { chapter: BookChapter; dives: BookChapter[] }
export interface LibBook {
  group: CatalogGroup;
  shelf?: CatalogShelf;
  parts: BookPart[];
  /** Every chapter and sub-chapter in reading order. */
  order: BookChapter[];
  minutes: number;
}

/** Grove's page for a book: `/c/interview/<group id>`. */
export const bookRoute = (groupId: string) => `/c/interview/${groupId}`;
/** Group ids are lower-case words joined by hyphens (`algorithms-start-here`). */
export const isGroupId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9_-]{1,120}$/.test(id);

const built = new WeakMap<CatalogGroup, LibBook>();
export function buildBook(group: CatalogGroup, shelf?: CatalogShelf): LibBook {
  const known = built.get(group);
  if (known) return known;
  const paths = new Set(group.articles.map((a) => a.path));
  const dives = new Map<string, CatalogArticle[]>();
  for (const a of group.articles) if (a.parent && a.parent !== a.path && paths.has(a.parent)) dives.set(a.parent, [...(dives.get(a.parent) ?? []), a]);
  const parts: BookPart[] = [];
  const order: BookChapter[] = [];
  for (const a of group.articles) {
    if (a.parent && a.parent !== a.path && paths.has(a.parent)) continue;
    const no = parts.length + 1;
    const chapter: BookChapter = { article: a, no, label: String(no), order: order.length };
    order.push(chapter);
    const subs = (dives.get(a.path) ?? []).map((d, i) => {
      const c: BookChapter = { article: d, no, sub: i + 1, label: `${no}.${i + 1}`, order: order.length };
      order.push(c);
      return c;
    });
    parts.push({ chapter, dives: subs });
  }
  const book: LibBook = { group, shelf, parts, order, minutes: group.articles.reduce((n, a) => n + (a.minutes ?? 0), 0) };
  built.set(group, book);
  return book;
}

export function findBook(catalog: LibraryCatalog, groupId: string): LibBook | null {
  const group = catalog.groups.find((g) => g.id === groupId);
  return group ? buildBook(group, catalog.shelves.find((s) => s.id === group.shelf)) : null;
}

/** The book an article is a chapter of, and which chapter. */
export function chapterOf(book: LibBook, path: string): BookChapter | undefined {
  return book.order.find((c) => c.article.path === path);
}

/** "Chapter 3 of 12", "Chapter 3.2 of 12". */
export const chapterLabel = (book: LibBook, c: BookChapter) => `Chapter ${c.label} of ${book.parts.length}`;

export type ChapterState = 'done' | 'started' | 'new';
/** Read once the reader has seen the end of the article (its last block); started once it has been opened. */
export function chapterState(p: ArticleProgress | undefined): ChapterState {
  if (!p) return 'new';
  return p.done || (p.blocks > 0 && p.block >= p.blocks - 1) ? 'done' : 'started';
}

export interface BookProgress {
  /** Chapters (walkthroughs) read and started, out of `total` chapters; deep dives keep their own state in the contents. */
  read: number;
  started: number;
  total: number;
  /** Where to carry on: the chapter read last, or the next unread one after it when that one is finished. */
  resume?: BookChapter;
  /** When any chapter was last read (ISO), for ordering books. */
  updatedAt?: string;
}
export function bookProgress(book: LibBook, progress: Map<string, ArticleProgress>): BookProgress {
  let read = 0, started = 0;
  let last: { c: BookChapter; at: string } | undefined;
  for (const c of book.order) {
    const p = progress.get(c.article.path);
    if (c.sub === undefined) {
      const s = chapterState(p);
      if (s === 'done') read++;
      else if (s === 'started') started++;
    }
    if (p && (!last || p.updatedAt > last.at)) last = { c, at: p.updatedAt };
  }
  let resume = last?.c;
  if (last && chapterState(progress.get(last.c.article.path)) === 'done') {
    const unread = (c: BookChapter) => chapterState(progress.get(c.article.path)) !== 'done';
    resume = book.order.slice(last.c.order + 1).find(unread) ?? book.order.find(unread) ?? last.c;
  }
  return { read, started, total: book.parts.length, resume, updatedAt: last?.at };
}

/** The first chapter from `from` on that this reader can open: any when connected, else the first free one. */
export function firstReadable(book: LibBook, connected: boolean, from = 0): BookChapter | undefined {
  return book.order.slice(from).find((c) => connected || c.article.access === 'free') ?? book.order[from];
}

/** 145 reads as "2 h 25 min". */
export function formatMinutes(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

// The bundled classics' cover colours (background, ink, accent), so a library book's made-up cover sits with them.
const COVERS: [string, string, string][] = [
  ['#2E3B30', '#E9E0CC', '#C9764A'], ['#3A3A44', '#E6E2D8', '#B98A4E'], ['#46402F', '#EFE7CF', '#C0A24E'],
  ['#1C3B4A', '#EDD9A3', '#E0B84C'], ['#2A2E2C', '#CFE0D8', '#7FA89A'], ['#5B4B6E', '#F0E8DE', '#D98AA8'],
  ['#3E2F2A', '#EAD9C6', '#C77B4E'], ['#23262B', '#D8C9A8', '#9A7B3E'], ['#3B4654', '#E8E2D4', '#C99A5E'],
  ['#2C3A3A', '#E6E4D6', '#C8A24E'], ['#2E4636', '#E4ECD8', '#8FB36A'], ['#6B4A57', '#F2E6DE', '#E0A8B8'],
  ['#2A2A30', '#DEDAD0', '#B57A4E'],
];
/** What the Cover component needs for a book: its title, shelf as the byline, and colours picked from its id. */
export function bookCover(book: LibBook) {
  let h = 0;
  for (const ch of book.group.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [coverBg, coverFg, coverAccent] = COVERS[h % COVERS.length];
  return { id: `lib-${book.group.id}`, title: book.group.title, author: book.shelf?.title ?? 'Interview library', coverBg, coverFg, coverAccent };
}
