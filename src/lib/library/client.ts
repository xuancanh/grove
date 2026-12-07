/**
 * The interview library from the browser: Grove's own /api/library routes (worker/library.ts), never the interview
 * site directly. The catalogue is public and cached; status and articles are per reader and never cached.
 */
import { interviewUrl, type CatalogArticle, type CatalogGroup, type CatalogShelf, type LibraryArticle, type LibraryCatalog, type LibraryStatus } from './contract';

export class LibraryError extends Error {
  /** The HTTP status, or 0 when the request never got an answer (offline, network). */
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    throw new LibraryError(0, 'No connection');
  }
  if (!r.ok) {
    let message = `The library answered ${r.status}`;
    try { message = ((await r.json()) as { error?: string }).error ?? message; } catch { /* not JSON */ }
    throw new LibraryError(r.status, message);
  }
  try { return (await r.json()) as T; } catch { throw new LibraryError(502, 'The library sent something unreadable'); }
}

let catalogLoad: Promise<LibraryCatalog> | null = null;
/** The catalogue, loaded once per visit (the service worker and the edge keep it fresh). */
export function loadCatalog(retry = false): Promise<LibraryCatalog> {
  if (retry || !catalogLoad) {
    catalogLoad = getJson<LibraryCatalog>('/api/library/catalog');
    catalogLoad.catch(() => { catalogLoad = null; });
  }
  return catalogLoad;
}

export const loadStatus = () => getJson<LibraryStatus>('/api/library/status', { cache: 'no-store' });
export const loadArticle = (path: string) => getJson<LibraryArticle>(`/api/library/article?path=${encodeURIComponent(path)}`, { cache: 'no-store' });

/**
 * A moved article comes back under its current path; the reader switches its address to that path and picks the
 * article up here instead of asking again. Memory only, for that one hand-over.
 */
export const movedArticles = new Map<string, LibraryArticle>();

/** The plan line for a connected account: nothing while everything is open, else the plan's name. */
export const planLabel = (plan?: string) => (!plan || plan === 'open' ? '' : plan === 'free' ? 'free plan' : `${plan} plan`);

/** Starts connecting an interview account; the reader comes back to `returnTo` (a Grove article or the collection). */
export const connectHref = (returnTo?: string) => `/api/library/connect/start${returnTo ? `?${new URLSearchParams({ return: returnTo })}` : ''}`;
export const DISCONNECT_HREF = '/api/library/disconnect';

export const articleUrl = (a: Pick<CatalogArticle, 'path' | 'url'>) => a.url ?? interviewUrl(a.path);
export const lectureUrl = (path: string) => `https://interview.xuancanh.dev/lecture/${path.replace(/\.md$/, '')}`;
export const lessonUrl = (path: string) => `https://interview.xuancanh.dev/learn/${path.replace(/\.md$/, '')}`;

export interface Located { article: CatalogArticle; group: CatalogGroup; shelf?: CatalogShelf }
const indexes = new WeakMap<LibraryCatalog, Map<string, Located>>();
/** Every article by path (the first group that lists it), for collections and the reader's header. Built once. */
export function indexCatalog(c: LibraryCatalog): Map<string, Located> {
  const known = indexes.get(c);
  if (known) return known;
  const shelves = new Map(c.shelves.map((s) => [s.id, s]));
  const out = new Map<string, Located>();
  for (const group of c.groups) for (const article of group.articles) if (!out.has(article.path)) out.set(article.path, { article, group, shelf: shelves.get(group.shelf) });
  indexes.set(c, out);
  return out;
}

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Articles whose title or summary holds every word of the query, titles first. */
export function searchCatalog(c: LibraryCatalog, query: string, shelf?: string): Located[] {
  const words = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return [];
  const shelves = new Map(c.shelves.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const scored: { hit: Located; score: number }[] = [];
  for (const group of c.groups) {
    if (shelf && group.shelf !== shelf) continue;
    for (const article of group.articles) {
      if (seen.has(article.path)) continue;
      const title = fold(article.title);
      const hay = `${title} ${fold(article.summary ?? '')} ${fold(group.title)}`;
      if (!words.every((w) => hay.includes(w))) continue;
      seen.add(article.path);
      const inTitle = words.filter((w) => title.includes(w)).length;
      scored.push({ hit: { article, group, shelf: shelves.get(group.shelf) }, score: inTitle * 10 + (title.startsWith(words[0]) ? 5 : 0) - (article.parent ? 2 : 0) });
    }
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.hit);
}
