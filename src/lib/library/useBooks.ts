/** React hooks over the reader's library progress (this device only), for the book pages and the Library. */
import { useEffect, useState } from 'react';
import { loadCatalog } from './client';
import { bookProgress, buildBook, type BookProgress, type LibBook } from './books';
import type { LibraryCatalog } from './contract';
import { onLibraryChange, progressFor, recentProgress, type ArticleProgress } from './store';

/** Progress rows for these articles, kept current as the reader opens and finishes them. */
export function useProgress(paths: string[] | null): Map<string, ArticleProgress> | null {
  const key = paths?.join('\n') ?? '';
  const [rows, setRows] = useState<{ key: string; map: Map<string, ArticleProgress> } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const list = key.split('\n');
    const read = () => progressFor(list).then((map) => { if (live) setRows({ key, map }); }).catch(() => undefined);
    read();
    const off = onLibraryChange(read);
    return () => { live = false; off(); };
  }, [key]);
  if (!paths) return null;
  if (!paths.length) return new Map();
  return rows?.key === key ? rows.map : null;
}

export interface StartedBook { book: LibBook; progress: BookProgress }
/** Every book with at least one chapter opened, most recently read first, from the given catalogue. */
export function startedBooks(catalog: LibraryCatalog, rows: ArticleProgress[]): StartedBook[] {
  if (!rows.length) return [];
  const map = new Map(rows.map((r) => [r.path, r]));
  const shelves = new Map(catalog.shelves.map((s) => [s.id, s]));
  const out: StartedBook[] = [];
  for (const g of catalog.groups) {
    if (!g.articles.some((a) => map.has(a.path))) continue;
    const book = buildBook(g, shelves.get(g.shelf));
    out.push({ book, progress: bookProgress(book, map) });
  }
  return out.sort((a, b) => (b.progress.updatedAt ?? '').localeCompare(a.progress.updatedAt ?? ''));
}

/**
 * The interview books this reader has started. Loads the (public, cached) catalogue only when something has been
 * read, so a reader who never opened the library costs nothing.
 */
export function useStartedBooks(): StartedBook[] {
  const [books, setBooks] = useState<StartedBook[]>([]);
  useEffect(() => {
    let live = true;
    const read = async () => {
      const rows = await recentProgress().catch(() => [] as ArticleProgress[]);
      if (!rows.length) { if (live) setBooks([]); return; }
      const catalog = await loadCatalog().catch(() => null);
      if (live && catalog) setBooks(startedBooks(catalog, rows));
    };
    read();
    const off = onLibraryChange(read);
    return () => { live = false; off(); };
  }, []);
  return books;
}
