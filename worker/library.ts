/**
 * The interview library inside Grove (GET only, like the rest of the Worker):
 *
 *   GET /api/library/connect/start?return=/lib/…   make `state` and a PKCE verifier, keep them in a 10-minute HttpOnly
 *                                                  cookie, and send the reader to the interview site's consent page.
 *   GET /api/library/connect/callback?code=&state= (or ?error=denied&state=) check `state` against that cookie, redeem
 *                                                  the one-use code through the service binding, keep the grant in an
 *                                                  HttpOnly cookie scoped to /api/library, and return to Grove.
 *   GET /api/library/status                         { connected, name?, plan?, expiresAt? }
 *   GET /api/library/disconnect                     revoke the grant, clear the cookie (same-origin navigations only).
 *   GET /api/library/catalog                        shelves, groups and articles (public data), edge-cached for an hour.
 *   GET /api/library/article?path=                  one article's markdown: through the grant when there is one, else
 *                                                  only if the article is free. Never cached, logged or stored here.
 *
 * The interview Worker is reached only through the `LIBRARY` service binding (its `GroveBridge` RPC entrypoint), so
 * no request from a browser ever reaches it from here, and nothing here fetches an address a visitor supplies.
 * Grove keeps no state of its own: the grant lives in the reader's cookie and is checked by the interview side on
 * every read. Types: src/lib/library/contract.ts.
 */
import {
  INTERVIEW_ORIGIN, interviewUrl, isArticlePath,
  type Access, type ArticleResult, type CatalogArticle, type CatalogGroup, type CatalogShelf, type LibraryArticle,
  type LibraryBridge, type LibraryCatalog, type LibraryStatus,
} from '../src/lib/library/contract';

export interface LibraryEnv { LIBRARY?: LibraryBridge }
interface Ctx { waitUntil(promise: Promise<unknown>): void }

export const CONNECT_COOKIE = 'library_connect';
export const GRANT_COOKIE = 'library_grant';
const CONNECT_PATH = '/api/library/connect';
const GRANT_PATH = '/api/library';
const HOME = '/c/interview';
const CONNECT_SECONDS = 600;
const MAX_MARKDOWN = 3 * 1024 * 1024;

// ── input grammar ──

/** The state the consent page echoes back: 16-128 URL-safe characters (the interview side checks the same). */
export const isState = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(s);
/** A one-use code: base64url only. */
export const isCode = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{16,256}$/.test(s);
/** A PKCE verifier as Grove makes it (32 random bytes, base64url: 43 characters). */
export const isVerifier = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{43,128}$/.test(s);
/** A grant token (random bytes, base64url). */
export const isToken = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{20,256}$/.test(s);

/** Where Grove may send the reader after connecting: an article page in Grove, the library collection or one of its books. */
export function safeReturn(value: string | null | undefined): string | null {
  if (!value || value.length > 300) return null;
  if (value === HOME) return HOME;
  if (/^\/c\/interview\/[a-z0-9_-]{1,120}$/.test(value)) return value;
  return /^\/lib\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(value) ? value : null;
}

// ── cookies ──

export function parseCookies(header: string | null): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    const name = part.slice(0, at).trim();
    if (!out.has(name)) out.set(name, part.slice(at + 1).trim());
  }
  return out;
}

/** HttpOnly, Secure, SameSite=Lax, host-only (no Domain), with the given path and lifetime. */
export const setCookie = (name: string, value: string, path: string, maxAge: number) =>
  `${name}=${value}; Path=${path}; Max-Age=${Math.max(0, Math.floor(maxAge))}; HttpOnly; Secure; SameSite=Lax`;

export const b64url = (bytes: Uint8Array) => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};
export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

/** PKCE S256: base64url(SHA-256(verifier)). */
export async function pkceChallenge(verifier: string) {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/** The pending connection, kept in one cookie: `<state>.<verifier>.<base64url(return path)>`. */
export const connectCookieValue = (state: string, verifier: string, ret: string) => `${state}.${verifier}.${b64url(new TextEncoder().encode(ret))}`;
export function parseConnectCookie(value: string | undefined): { state: string; verifier: string; ret: string } | null {
  const [state, verifier, ret, extra] = (value ?? '').split('.');
  if (extra !== undefined || !isState(state) || !isVerifier(verifier) || !/^[A-Za-z0-9_-]{1,420}$/.test(ret ?? '')) return null;
  let path: string | null;
  try { path = safeReturn(fromB64url(ret)); } catch { return null; }
  return path ? { state, verifier, ret: path } : null;
}

/** Compares two strings without stopping at the first difference. */
export function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Seconds from now until `expiresAt` (milliseconds since the epoch; a value in seconds is accepted too). */
export function grantMaxAge(expiresAt: unknown, now = Date.now()) {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return 0;
  const ms = expiresAt < 1e12 ? expiresAt * 1000 : expiresAt;
  return Math.min(Math.floor((ms - now) / 1000), 31 * 86_400);
}

export const consentUrl = (state: string, challenge: string) =>
  `${INTERVIEW_ORIGIN}/connect/grove?${new URLSearchParams({ state, code_challenge: challenge, code_challenge_method: 'S256' })}`;

/**
 * Disconnecting changes state, so only Grove itself may start it: a same-origin navigation, or the reader typing the
 * address (`none`). Browsers without Fetch Metadata must send a same-origin Referer instead.
 */
export function fromGrove(request: Request, origin: string) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site) return site === 'same-origin' || site === 'none';
  const referer = request.headers.get('Referer');
  try { return !!referer && new URL(referer).origin === origin; } catch { return false; }
}

// ── the catalog: an allow-list of public fields, whatever the other side sends ──

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const ID = /^[A-Za-z0-9_.:-]{1,120}$/;

export function cleanCatalog(raw: unknown): LibraryCatalog | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Record<keyof LibraryCatalog, unknown>>;
  if (!Array.isArray(r.shelves) || !Array.isArray(r.groups)) return null;
  const shelves: CatalogShelf[] = [];
  for (const s of r.shelves.slice(0, 200) as Record<string, unknown>[]) {
    const id = typeof s?.id === 'string' && ID.test(s.id) ? s.id : undefined;
    const title = str(s?.title, 200);
    if (id && title) shelves.push({ id, title, ...(str(s.blurb, 600) ? { blurb: str(s.blurb, 600) } : {}) });
  }
  const groups: CatalogGroup[] = [];
  for (const g of r.groups.slice(0, 2000) as Record<string, unknown>[]) {
    const id = typeof g?.id === 'string' && ID.test(g.id) ? g.id : undefined;
    const title = str(g?.title, 200);
    const shelf = typeof g?.shelf === 'string' && ID.test(g.shelf) ? g.shelf : undefined;
    if (!id || !title || !shelf || !Array.isArray(g.articles)) continue;
    const articles: CatalogArticle[] = [];
    for (const a of (g.articles as Record<string, unknown>[]).slice(0, 5000)) {
      if (!isArticlePath(a?.path)) continue;
      const atitle = str(a.title, 300);
      if (!atitle) continue;
      // Anything not marked free is treated as paid.
      const access: Access = a.access === 'free' ? 'free' : 'paid';
      const item: CatalogArticle = { path: a.path, title: atitle, access };
      const summary = str(a.summary, 600);
      if (summary) item.summary = summary;
      if (typeof a.minutes === 'number' && a.minutes > 0 && a.minutes < 1000) item.minutes = Math.round(a.minutes);
      if (isArticlePath(a.parent)) item.parent = a.parent;
      if (a.hasLecture === true) item.hasLecture = true;
      if (a.hasLesson === true) item.hasLesson = true;
      if (typeof a.url === 'string' && a.url.startsWith(`${INTERVIEW_ORIGIN}/`) && a.url.length < 500) item.url = a.url;
      articles.push(item);
    }
    groups.push({ id, title, shelf, articles, ...(str(g.blurb, 600) ? { blurb: str(g.blurb, 600) } : {}) });
  }
  const version = typeof (r as { version?: unknown }).version === 'string' || typeof (r as { version?: unknown }).version === 'number'
    ? String((r as { version: string | number }).version).slice(0, 60) : '1';
  return { version, shelves, groups };
}

/**
 * An article from the binding, checked: a valid path (a moved article comes back under its current path, which the
 * reader then uses), strings where strings belong, a size limit.
 */
export function cleanArticle(r: ArticleResult, requested: string): LibraryArticle | null {
  if (!r || r.ok !== true || typeof r.markdown !== 'string' || r.markdown.length > MAX_MARKDOWN) return null;
  const path = isArticlePath(r.path) ? r.path : r.path === undefined ? requested : null;
  if (!path) return null;
  const title = str(r.title, 300) ?? path.split('/').pop()!.replace(/\.md$/, '').replace(/[_-]+/g, ' ');
  const url = typeof r.url === 'string' && r.url.startsWith(`${INTERVIEW_ORIGIN}/`) && r.url.length < 500 ? r.url : interviewUrl(path);
  const group = str(r.group, 200);
  return { path, title, markdown: r.markdown, access: r.access === 'free' ? 'free' : 'paid', url, ...(group ? { group } : {}) };
}

// ── responses ──

const BASE_HEADERS = { 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' };
/** Per-reader answers (status, article bodies): never stored by the browser, a proxy or the edge. */
const PRIVATE_HEADERS = {
  ...BASE_HEADERS, 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Type': 'application/json; charset=utf-8',
};

function privateJson(value: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers(PRIVATE_HEADERS);
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(value), { status, headers });
}
const failure = (status: number, error: string, cookies: string[] = []) => privateJson({ error, status }, status, cookies);
export const unavailable = () => failure(503, 'Library not available');
/** The interview side threw (storage or accounts trouble): no details, the reader can try again. */
const fault = (cookies: string[] = []) => failure(503, 'The library is temporarily unavailable', cookies);

function redirect(location: string, cookies: string[] = []) {
  const headers = new Headers({ ...BASE_HEADERS, Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}
const withParam = (path: string, key: string, value: string) => `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
const clearGrant = () => setCookie(GRANT_COOKIE, '', GRANT_PATH, 0);
const clearConnect = () => setCookie(CONNECT_COOKIE, '', CONNECT_PATH, 0);
const grantOf = (request: Request) => {
  const t = parseCookies(request.headers.get('Cookie')).get(GRANT_COOKIE);
  return isToken(t) ? t : null;
};

// ── routes ──

export async function library(request: Request, url: URL, env: LibraryEnv, ctx: Ctx): Promise<Response> {
  if (request.method !== 'GET') return failure(405, 'Method not allowed');
  switch (url.pathname) {
    case '/api/library/connect/start': return connectStart(url, env);
    case '/api/library/connect/callback': return connectCallback(request, url, env);
    case '/api/library/status': return status(request, env);
    case '/api/library/disconnect': return disconnect(request, url, env);
    case '/api/library/catalog': return catalog(env, ctx);
    case '/api/library/article': return article(request, url, env);
    default: return failure(404, 'Not found');
  }
}

async function connectStart(url: URL, env: LibraryEnv) {
  if (!env.LIBRARY) return unavailable();
  const ret = safeReturn(url.searchParams.get('return')) ?? HOME;
  const state = randomToken();
  const verifier = randomToken();
  const challenge = await pkceChallenge(verifier);
  return redirect(consentUrl(state, challenge), [setCookie(CONNECT_COOKIE, connectCookieValue(state, verifier, ret), CONNECT_PATH, CONNECT_SECONDS)]);
}

async function connectCallback(request: Request, url: URL, env: LibraryEnv) {
  if (!env.LIBRARY) return unavailable();
  const fail = (why: 'expired' | 'state' | 'denied' | 'failed') => redirect(withParam(HOME, 'connect_error', why), [clearConnect()]);
  const pending = parseConnectCookie(parseCookies(request.headers.get('Cookie')).get(CONNECT_COOKIE));
  if (!pending) return fail('expired');
  // Login CSRF: the answer must belong to the connection this browser started.
  const state = url.searchParams.get('state');
  if (!isState(state) || !sameText(state, pending.state)) return fail('state');
  if (url.searchParams.has('error')) return fail(url.searchParams.get('error') === 'denied' ? 'denied' : 'failed');
  const code = url.searchParams.get('code');
  if (!isCode(code)) return fail('failed');
  let redeemed: Awaited<ReturnType<LibraryBridge['redeem']>>;
  try { redeemed = await env.LIBRARY.redeem(code, pending.verifier); } catch { redeemed = null; }
  const maxAge = redeemed ? grantMaxAge(redeemed.expiresAt) : 0;
  if (!redeemed || !isToken(redeemed.token) || maxAge <= 0) return fail('failed');
  return redirect(withParam(pending.ret, 'connected', '1'), [clearConnect(), setCookie(GRANT_COOKIE, redeemed.token, GRANT_PATH, maxAge)]);
}

async function status(request: Request, env: LibraryEnv) {
  if (!env.LIBRARY) return unavailable();
  const token = grantOf(request);
  if (!token) return privateJson({ connected: false } satisfies LibraryStatus);
  let s: Awaited<ReturnType<LibraryBridge['status']>>;
  try { s = await env.LIBRARY.status(token); } catch { return fault(); }
  if (!s) return privateJson({ connected: false } satisfies LibraryStatus, 200, [clearGrant()]);
  const out: LibraryStatus = { connected: true, name: str(s.name, 60) ?? 'your account' };
  const plan = str(s.plan, 40);
  if (plan) out.plan = plan;
  if (typeof s.expiresAt === 'number' && Number.isFinite(s.expiresAt)) out.expiresAt = s.expiresAt;
  return privateJson(out);
}

async function disconnect(request: Request, url: URL, env: LibraryEnv) {
  if (!fromGrove(request, url.origin)) return failure(403, 'Disconnect from Grove itself');
  const token = grantOf(request);
  // Without the binding (local builds) the cookie is still cleared.
  if (token && env.LIBRARY) { try { await env.LIBRARY.revoke(token); } catch { /* the cookie goes anyway */ } }
  return redirect(HOME, [clearGrant()]);
}

async function catalog(env: LibraryEnv, ctx: Ctx) {
  if (!env.LIBRARY) return unavailable();
  const cache = typeof caches !== 'undefined' ? (caches as unknown as { default: Cache }).default : null;
  const key = new Request('https://grove-cache.internal/library/catalog');
  const hit = await cache?.match(key);
  if (hit) return hit;
  let clean: LibraryCatalog | null;
  try { clean = cleanCatalog(await env.LIBRARY.catalog()); } catch { return fault(); }
  if (!clean) return failure(502, 'The library did not answer');
  const response = new Response(JSON.stringify(clean), {
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
  if (cache) ctx.waitUntil(cache.put(key, response.clone()));
  return response;
}

async function article(request: Request, url: URL, env: LibraryEnv) {
  const path = url.searchParams.get('path');
  if (!isArticlePath(path)) return failure(400, 'Bad article path');
  if (!env.LIBRARY) return unavailable();
  let token = grantOf(request);
  const cookies: string[] = [];
  let result: ArticleResult;
  try {
    result = token ? await env.LIBRARY.article(token, path) : await env.LIBRARY.freeArticle(path);
    // An expired or revoked grant: forget it, and still show the article if it is free.
    if (token && !result.ok && result.status === 401) {
      cookies.push(clearGrant());
      token = null;
      result = await env.LIBRARY.freeArticle(path);
    }
  } catch {
    return fault(cookies);
  }
  if (!result || typeof result !== 'object') return failure(502, 'The library did not answer', cookies);
  if (!result.ok) {
    // Without a grant the reader has to connect first, whatever the plan question would be.
    const code = !token && result.status === 402 ? 401 : [401, 402, 404, 429].includes(result.status) ? result.status : 502;
    return failure(code, str(result.reason, 200) ?? 'Not available', cookies);
  }
  const body = cleanArticle(result, path);
  return body ? privateJson(body, 200, cookies) : failure(502, 'The library did not answer', cookies);
}
