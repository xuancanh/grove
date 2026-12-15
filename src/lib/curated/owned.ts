import type { MinePaper } from '../papers/store';
import type { ArchiveBook } from '../books/archives';
import type { Book, LibraryBook } from '../types';
import { ebookFor } from './ebooks';

const fold = (text: string) => text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const key = (title: string, author: string) => fold(title) + '|' + fold(author);

/** Resolve a store listing against the reader's files without putting personal IDs into a shared list.
 * Require the full title and byline so a study guide, sequel or namesake cannot hide the store link.
 */
export function ownedEditions(
  books: Pick<LibraryBook, 'id' | 'title' | 'author' | 'ownerId' | 'currentChapter' | 'status'>[],
  papers: Pick<MinePaper, 'id' | 'title' | 'authors'>[],
  catalog: Pick<Book, 'id' | 'title' | 'author' | 'ownerId'>[] = [],
) {
  const files = new Map<string, { path: string; label: string; add?: string }>();
  // A fresh upload belongs to the reader before they start reading it or add it to their library.
  for (const book of catalog) {
    if (book.ownerId) files.set(key(book.title, book.author), {
      path: '/read/' + encodeURIComponent(book.id) + '/1', label: 'Read my copy', add: book.id,
    });
  }
  for (const paper of papers) {
    files.set(key(paper.title, paper.authors), { path: '/paper/' + encodeURIComponent(paper.id), label: 'Read my PDF' });
  }
  for (const book of books) {
    if (!book.ownerId) continue; // Starter excerpts do not stand in for entire books.
    files.set(key(book.title, book.author), {
      path: '/read/' + encodeURIComponent(book.id) + '/' + (book.currentChapter || 1),
      label: book.status === 'reading' ? 'Continue' : 'Read my copy',
    });
  }
  return (ref: string, archive?: ArchiveBook) => {
    if (archive) {
      const own = files.get(key(archive.title, archive.author));
      if (own) return own;
      for (const alias of archive.aliases) {
        const alternate = files.get(key(archive.title, alias));
        if (alternate) return alternate;
      }
      return;
    }
    const edition = ebookFor(ref);
    return edition && files.get(key(edition.title, edition.by));
  };
}
