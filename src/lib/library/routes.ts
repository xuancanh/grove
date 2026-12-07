/**
 * Grove's addresses for library articles. Kept apart from the renderer so list pages can link to articles without
 * loading the markdown, sanitiser and highlighter code.
 */
import { isArticlePath } from './contract';

/** `/lib/guides/x` for `guides/x.md`; Grove's own page for an article. */
export const libRoute = (path: string) => `/lib/${path.replace(/\.md$/, '')}`;
/** The article path a `/lib/…` address names, or null. */
export function routePath(pathname: string): string | null {
  const m = /^\/lib\/(.+?)\/*$/.exec(pathname);
  if (!m) return null;
  let p = m[1];
  try { p = decodeURIComponent(p); } catch { return null; }
  const path = `${p.replace(/\.md$/, '')}.md`;
  return isArticlePath(path) ? path : null;
}
