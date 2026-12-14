/**
 * Grove serves local thumbnails when available. Its /api/cover/:kind/:id fallback fetches each cover once from the book's
 * source (Gutenberg, Standard Ebooks, Open Library by ISBN, or the catalog's own cover link) and keeps it in R2, so
 * the page never loads images from third-party hosts. A missing cover is a 404 and the UI falls back.
 */
import { editions } from '../curated/editions';

// Small, locally served Standard Ebooks thumbnails for the public shelves. Other titles use the cover service.
const localCovers = new Set(Object.values(editions).map((edition) => edition.ref));

export const pgCover = (pg: number) => `/api/cover/pg/${pg}`;
/** Standard Ebooks slugs contain slashes; Grove writes them as underscores, as in its book ids. */
export const seCover = (slug: string) => {
  const key = slug.replace(/\//g, '_');
  return localCovers.has(`se:${slug}`) ? `/covers/${key}.jpg` : `/api/cover/se/${key}`;
};
export const openCover = (id: string) => `/api/cover/open/${id}`;
/** Curated catalog books, only when the catalog names a cover (papers have none). */
export const docCover = (p: { id: string; cover?: string }) => (p.cover ? `/api/cover/doc/${p.id}` : undefined);

/** Cover for a collection item (`pg:<n>`, `se:<slug>`, `paper:<id>`); `paper` is the catalog entry, when there is one. */
export function refCover(ref: string, paper?: { id: string; cover?: string }): string | undefined {
  if (ref.startsWith('pg:')) return /^\d+$/.test(ref.slice(3)) ? pgCover(+ref.slice(3)) : undefined;
  if (ref.startsWith('se:')) return seCover(ref.slice(3));
  if (!ref.startsWith('paper:')) return undefined;
  const id = ref.slice(6);
  return /^(otl|doab)-/.test(id) ? openCover(id) : paper ? docCover(paper) : undefined;
}

/**
 * A library book's real cover: the address stored when it was imported, or one worked out from its Grove id, so
 * Gutenberg and Standard Ebooks books imported before covers existed get theirs too.
 */
export function bookCoverUrl(book: { id?: string; coverUrl?: string }): string | undefined {
  if (book.coverUrl) return book.coverUrl;
  const m = /^(pg|se)-(.+)$/.exec(book.id ?? '');
  if (!m) return undefined;
  return m[1] === 'pg' ? (/^\d+$/.test(m[2]) ? pgCover(+m[2]) : undefined) : `/api/cover/se/${m[2]}`;
}
