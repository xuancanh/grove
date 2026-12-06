/** Open textbooks and open-access academic books, from Grove's server index (D1); PDFs are kept in R2. */
import type { Paper } from '../papers/catalog';

export interface OpenHit {
  id: string; kind: 'textbook' | 'academic'; title: string; authors: string | null; publisher: string | null;
  year: number | null; subjects: string | null; licence: string | null; abstract: string | null;
  /** 1 when Grove's server can fetch the PDF (read in the app); otherwise link out to `pdf_url` or `read_url`. */
  pdf: number; pdf_url: string | null; read_url: string | null;
}
export interface OpenRow extends Omit<OpenHit, 'pdf'> { language: string | null; doi: string | null; in_app: number }

export const OPEN_KINDS: [string, string][] = [['', 'All'], ['textbook', 'Textbooks'], ['academic', 'Academic books']];
export const OPEN_TOPICS = ['Computer science', 'Mathematics', 'Statistics', 'Engineering', 'Physics', 'Economics', 'Philosophy', 'History', 'Psychology', 'Biology', 'Linguistics', 'Law'];
export const isOpenId = (id: string) => /^(otl|doab)-/.test(id);

export async function searchOpen({ q = '', kind = '', lang = 'en', page = 0 }: { q?: string; kind?: string; lang?: string; page?: number }) {
  const r = await fetch(`/api/open/search?${new URLSearchParams({ q, kind, lang, page: String(page) })}`);
  if (!r.ok) throw new Error('Search failed. Try again.');
  return r.json() as Promise<{ books: OpenHit[]; more: boolean }>;
}

export const openPdfUrl = (id: string, download = false) => `/api/open/${id}/pdf${download ? '?download=1' : ''}`;

/** Shapes an index row like a catalog document, so the PDF reader, notes and Ask AI work the same way. */
export const openRowToPaper = (row: OpenRow): Paper => ({
  id: row.id, short: row.title, title: row.title, authors: row.authors ?? '',
  venue: row.publisher ?? (row.kind === 'textbook' ? 'Open textbook' : 'Open-access book'), year: row.year, topicId: '',
  collections: [], kind: 'book', abstract: row.abstract ?? undefined, licence: row.licence ?? undefined, redistributable: true,
  pdfSource: row.in_app && row.pdf_url ? row.pdf_url : undefined, pdfUrl: row.in_app && row.pdf_url ? openPdfUrl(row.id) : undefined,
  landing: row.read_url ?? (row.doi ? `https://doi.org/${row.doi}` : undefined), readUrl: row.in_app ? undefined : row.pdf_url ?? row.read_url ?? undefined,
  doi: row.doi ?? undefined,
});
