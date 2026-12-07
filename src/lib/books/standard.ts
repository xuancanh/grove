/**
 * Standard Ebooks through Grove's server: search its index (D1), read a book in Grove's reader (chapters come from
 * the book's CC0 source repository on GitHub, kept in R2), and download from standardebooks.org itself.
 */
import { api } from '../data';
import { seCover } from './covers';

export interface SeBook { slug: string; title: string; authors: string | null; words: number | null; subjects: string | null }

export const SE_SUBJECTS = ['', 'Fiction', 'Nonfiction', 'Philosophy', 'Poetry', 'Drama', 'Science Fiction', 'Mystery', 'Adventure', 'Fantasy', 'Horror', 'Satire', 'Memoir', 'Travel', 'Childrens', 'Shorts', 'Spirituality'];
export const seSubjectLabel = (s: string) => (s === '' ? 'All' : s === 'Childrens' ? "Children's" : s);

export async function searchSe({ q = '', subject = '', page = 0 }: { q?: string; subject?: string; page?: number }) {
  const r = await fetch(`/api/se/search?${new URLSearchParams({ q, subject: subject === 'Childrens' ? 'Children' : subject, page: String(page) })}`);
  if (!r.ok) throw new Error('Search failed. Try again.');
  return r.json() as Promise<{ books: SeBook[]; more: boolean }>;
}

export const seGroveId = (slug: string) => `se-${slug.replace(/\//g, '_')}`;
export const sePage = (slug: string) => `https://standardebooks.org/ebooks/${slug}`;
export const seByline = (b: SeBook) => (b.authors ?? '').split('; ').join(' and ') || 'Unknown author';
export const readingTime = (words: number | null) => (words ? `${Math.max(1, Math.round(words / 230 / 60))} h` : '');

/** One chapter's XHTML → "# Heading" plus blank-line paragraphs, the format Grove's text import reads. */
function chapterText(xhtml: string, fallback: string) {
  const doc = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
  const body = doc.querySelector('body') ?? doc.documentElement;
  const heading = body.querySelector('h1, h2, h3, h4, header');
  const title = (heading?.textContent ?? '').replace(/\s+/g, ' ').trim() || doc.querySelector('title')?.textContent?.trim() || fallback;
  const parts: string[] = [];
  body.querySelectorAll('p, blockquote > p, [epub\\:type~="z3998:verse"] span').forEach((el) => {
    if (el.closest('header')) return;
    const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (t) parts.push(t);
  });
  return `# ${title.slice(0, 90)}\n\n${parts.join('\n\n')}`;
}

/** Imports the book into this device's library (once) and returns Grove's book id. */
export async function openSeInGrove(b: SeBook): Promise<string> {
  const id = seGroveId(b.slug);
  try {
    await api.fetchBook(id);
  } catch {
    const r = await fetch(`/api/se/text?slug=${encodeURIComponent(b.slug)}`);
    if (!r.ok) throw new Error('Could not fetch this book. Try again, or read it on standardebooks.org.');
    const { chapters } = (await r.json()) as { chapters: { file: string; xhtml: string }[] };
    const text = chapters.map((c, i) => chapterText(c.xhtml, `Part ${i + 1}`)).join('\n\n');
    await api.importBook({
      id, title: b.title, author: (b.authors ?? '').split('; ')[0] || 'Unknown', genre: (b.subjects ?? '').split('; ')[0] || 'Classic', text,
      summary: 'Standard Ebooks edition (public domain; the production is dedicated to the public domain under CC0).', coverUrl: seCover(b.slug), language: 'en',
    });
  }
  try { await api.addToLibrary(id); } catch { /* already in the library */ }
  return id;
}
