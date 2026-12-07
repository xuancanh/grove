/**
 * The interview library bridge: the types both Workers agree on, in one place.
 *
 * Grove reads the interview library through a service binding (`LIBRARY`) to the interview Worker's `GroveBridge`
 * RPC entrypoint. The entrypoint is not reachable from the internet; Grove's Worker is the only caller. Grove's
 * browser code only ever talks to Grove's own `/api/library/*` routes (worker/library.ts).
 *
 * Paths are article paths without a leading slash and with ".md", exactly as the interview registry stores them
 * (`guides/system_design/caching.md`). If the interview side changes a shape, change it here.
 */

export type Access = 'free' | 'paid';

export interface CatalogArticle {
  path: string;
  title: string;
  summary?: string;
  minutes?: number;
  access: Access;
  /** A deep dive names the walkthrough it belongs to (that article's path). */
  parent?: string;
  hasLecture?: boolean;
  hasLesson?: boolean;
  /** The article on the interview site, when it differs from the address built from `path`. */
  url?: string;
}
export interface CatalogGroup { id: string; title: string; blurb?: string; shelf: string; articles: CatalogArticle[] }
export interface CatalogShelf { id: string; title: string; blurb?: string }
export interface LibraryCatalog { version: string; shelves: CatalogShelf[]; groups: CatalogGroup[] }

export type ArticleResult =
  | { ok: true; path: string; title: string; markdown: string; access: Access; group?: string; url: string }
  | { ok: false; status: 401 | 402 | 404 | 429; reason: string };

export interface Redeemed { token: string; name: string; expiresAt: number }
export interface GrantStatus { name: string; plan: string; expiresAt: number }

/** The RPC methods of `GroveBridge` (a WorkerEntrypoint in the interview Worker), as the binding exposes them. */
export interface LibraryBridge {
  catalog(): Promise<LibraryCatalog>;
  freeArticle(path: string): Promise<ArticleResult>;
  redeem(code: string, verifier: string): Promise<Redeemed | null>;
  article(token: string, path: string): Promise<ArticleResult>;
  status(token: string): Promise<GrantStatus | null>;
  revoke(token: string): Promise<void>;
}

/** What Grove's `/api/library/status` answers. */
export interface LibraryStatus { connected: boolean; name?: string; plan?: string; expiresAt?: number }

/** What Grove's `/api/library/article` answers on success (errors are `{ error, status }` with that HTTP status). */
export interface LibraryArticle { path: string; title: string; markdown: string; access: Access; group?: string; url: string }

/** The interview site. Article pages live at `/library/<path without .md>` there. */
export const INTERVIEW_ORIGIN = 'https://interview.xuancanh.dev';
/** Grove's own origin: the consent page sends the reader back to a fixed callback here. */
export const GROVE_ORIGIN = 'https://papers.xuancanh.dev';

/** Article path grammar: lower-case letters, digits, `_`, `-` and `/`, ending in ".md"; no empty or dot segments. */
export function isArticlePath(path: unknown): path is string {
  return typeof path === 'string' && path.length <= 300 && /^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.md$/.test(path) && !path.includes('..');
}

/** `guides/x.md` → `https://interview.xuancanh.dev/library/guides/x` (the interview app's articleRoute). */
export const interviewUrl = (path: string) => `${INTERVIEW_ORIGIN}/library/${path.replace(/\.md$/, '')}`;
