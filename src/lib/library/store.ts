/**
 * What a reader keeps from library articles, on this device only (IndexedDB, its own database so the papers lists
 * never see these): highlights and their notes, one note per article, and where they stopped reading.
 *
 * Highlights use the papers' Annotation shape so the same popovers and Markdown export work: `paperId` is the
 * article path, `page` the index of the block (paragraph, heading, list, table…) the quote sits in, `rects` is
 * empty, and `text` is the quote that anchors it inside that block.
 */
import Dexie, { type Table } from 'dexie';
import type { Annotation, PaperNote, PaperTag } from '../papers/store';

/**
 * Where a reader is in an article: `block` is the first block on screen, `blocks` how many there are, and `done` is set
 * once the end (the last block) has been on screen. It stays set when they scroll back up.
 */
export interface ArticleProgress { path: string; title: string; block: number; blocks: number; done?: boolean; updatedAt: string }

class LibraryDb extends Dexie {
  marks!: Table<Annotation, string>;
  notes!: Table<PaperNote, string>;
  progress!: Table<ArticleProgress, string>;
  constructor() {
    super('grove-library');
    this.version(1).stores({ marks: 'id, paperId', notes: 'paperId', progress: 'path, updatedAt' });
  }
}

const db = new LibraryDb();
const now = () => new Date().toISOString();

const listeners = new Set<() => void>();
export const onLibraryChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const changed = () => listeners.forEach((fn) => fn());

export const marksFor = async (path: string) =>
  (await db.marks.where('paperId').equals(path).toArray()).sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt));

export async function addMark(path: string, block: number, text: string, tag: PaperTag) {
  const row: Annotation = { id: crypto.randomUUID(), paperId: path, page: block, rects: [], text: text.slice(0, 2000), tag, note: '', createdAt: now(), updatedAt: now() };
  await db.marks.put(row);
  changed();
  return row;
}
export async function updateMark(id: string, patch: Partial<Pick<Annotation, 'tag' | 'note'>>) {
  const cur = await db.marks.get(id);
  if (!cur) return;
  await db.marks.put({ ...cur, ...patch, updatedAt: now() });
  changed();
}
export async function deleteMark(id: string) {
  await db.marks.delete(id);
  changed();
}

export const getArticleNote = async (path: string) => (await db.notes.get(path))?.text ?? '';
export async function saveArticleNote(path: string, text: string) {
  if (text.trim()) await db.notes.put({ paperId: path, text, updatedAt: now() });
  else await db.notes.delete(path);
  changed();
}

export const getProgress = (path: string) => db.progress.get(path);
/** Saves the place; says so to listeners only when an article is first opened or first finished (not on every scroll). */
export async function saveProgress(p: Omit<ArticleProgress, 'updatedAt'>) {
  const cur = await db.progress.get(p.path);
  const done = !!(p.done || cur?.done);
  await db.progress.put({ ...p, done, updatedAt: now() });
  if (!cur || done !== !!cur.done) changed();
}
/** Progress rows for these paths (missing ones left out), by path. */
export async function progressFor(paths: string[]): Promise<Map<string, ArticleProgress>> {
  const rows = await db.progress.bulkGet(paths);
  return new Map(rows.filter((r): r is ArticleProgress => !!r).map((r) => [r.path, r]));
}
/** The articles read most recently, newest first. */
export const recentProgress = (limit = 500) => db.progress.orderBy('updatedAt').reverse().limit(limit).toArray();
