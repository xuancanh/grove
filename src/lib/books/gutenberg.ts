/**
 * Project Gutenberg through Grove's own server: search its index (D1), read a book in Grove's reader (the text is
 * fetched once, kept in R2 on the server, then imported into this device's library), or download the EPUB/text.
 */
import { api } from '../data';
import { pgCover } from './covers';
import { langCode } from '../dictionaries';

export interface PgBook {
  id: number;
  title: string;
  authors: string | null;
  language: string | null;
  subjects: string | null;
  shelves: string | null;
  issued: string | null;
  rank: number | null;
}

export const LANGUAGES: [string, string][] = [['en', 'English'], ['any', 'Any language'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch'], ['fi', 'Finnish'], ['zh', 'Chinese'], ['la', 'Latin'], ['el', 'Greek']];

/** Shelves are matched against Gutenberg's bookshelves and subjects. */
export const SHELVES: [string, string][] = [
  ['', 'Most read'], ['Novels', 'Novels'], ['Science Fiction', 'Science fiction'], ['Philosophy', 'Philosophy'],
  ['Poetry', 'Poetry'], ['History', 'History'], ['Science', 'Science'], ['Mathematics', 'Mathematics'],
  ['Economics', 'Economics'], ['Plays', 'Plays'], ['Short Stories', 'Short stories'], ['Biograph', 'Biography'],
  ['Travel', 'Travel'], ['Children', "Children's"], ['Mystery', 'Mystery'], ['Adventure', 'Adventure'],
];

export async function searchBooks({ q = '', lang = 'en', shelf = '', page = 0 }: { q?: string; lang?: string; shelf?: string; page?: number }) {
  const params = new URLSearchParams({ q, lang, shelf, page: String(page) });
  const r = await fetch(`/api/books/search?${params}`);
  if (!r.ok) throw new Error(r.status === 503 ? 'The book index is not available on this server.' : 'Search failed. Try again.');
  return r.json() as Promise<{ books: PgBook[]; more: boolean }>;
}

export const groveId = (pg: number) => `pg-${pg}`;
export const epubUrl = (pg: number) => `/api/books/${pg}/epub`;
export const textUrl = (pg: number) => `/api/books/${pg}/text`;
export const gutenbergPage = (pg: number) => `https://www.gutenberg.org/ebooks/${pg}`;
export const firstAuthor = (b: PgBook) => (b.authors ?? '').split('; ')[0] || 'Unknown';
export const byline = (b: PgBook) => {
  const all = (b.authors ?? '').split('; ').filter(Boolean);
  return all.length > 2 ? `${all.slice(0, 2).join(', ')} and others` : all.join(' and ') || 'Unknown author';
};

/** Gutenberg wraps every text in its licence; the reader shows only the book between the markers. */
export function stripGutenberg(raw: string) {
  const text = raw.replace(/\r\n/g, '\n');
  const start = text.search(/^\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG.*$/im);
  const end = text.search(/^\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG.*$/im);
  const body = text.slice(start >= 0 ? text.indexOf('\n', start) + 1 : 0, end > start ? end : undefined);
  return body
    // Illustration placeholders ("[Illustration: ...]", possibly over several lines) mean nothing without the images.
    .replace(/^\s*\[Illustration[^\]]*\]\s*$/gim, '')
    // Underscores mark italics in Gutenberg's plain text.
    .replace(/_([^_]{1,1500})_/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * The book's text for Grove's reader: from Gutenberg's small EPUB (no images) when possible, because its structure
 * gives real chapters, poems and clean headings; from the plain text file otherwise.
 */
async function bookText(pg: number): Promise<string> {
  try {
    const r = await fetch(`/api/books/${pg}/epub-lite`);
    if (r.ok) {
      const { textFromEpubForImport } = await import('./epub');
      const text = await textFromEpubForImport(await r.arrayBuffer());
      if (text.length > 2000) return text;
    }
  } catch { /* fall back to the plain text */ }
  const r = await fetch(textUrl(pg));
  if (!r.ok) throw new Error('Project Gutenberg did not return this book. Try the EPUB, or again later.');
  return stripGutenberg(await r.text());
}

/** Imports the book into this device's library (once) and returns Grove's book id. */
export async function openInGrove(b: PgBook): Promise<string> {
  const id = groveId(b.id);
  try {
    await api.fetchBook(id);
  } catch {
    const text = await bookText(b.id);
    const shelf = (b.shelves ?? '').split('; ').find((s) => !/^(Best Books|Harvard|Browsing:)/.test(s));
    await api.importBook({
      id, title: b.title.replace(/\s*;\s*or,?\s*/i, ': '), author: firstAuthor(b), genre: shelf || 'Classic', text,
      summary: `Public domain text from gutenberg.org (ebook #${b.id}).`, coverUrl: pgCover(b.id), language: langCode(b.language),
    });
  }
  try { await api.addToLibrary(id); } catch { /* already in the library */ }
  return id;
}
