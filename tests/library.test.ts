/**
 * The interview library bridge: input grammar, cookies and PKCE, the Worker routes against a fake binding, and the
 * article renderer's sanitising. All markdown here is made up for the tests.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';
import { isArticlePath, interviewUrl, type ArticleResult, type CatalogGroup, type LibraryBridge, type LibraryCatalog } from '../src/lib/library/contract';
import { bookCover, bookProgress, bookRoute, buildBook, chapterLabel, chapterOf, chapterState, firstReadable, formatMinutes, isGroupId } from '../src/lib/library/books';
import { startedBooks } from '../src/lib/library/useBooks';
import type { ArticleProgress } from '../src/lib/library/store';
import {
  CONNECT_COOKIE, GRANT_COOKIE, cleanCatalog, connectCookieValue, consentUrl, fromGrove, grantMaxAge, isCode, isState,
  isToken, library, parseConnectCookie, parseCookies, pkceChallenge, safeReturn, sameText, setCookie,
} from '../worker/library';
import { libRoute, renderArticle, resolveLink, routePath, sanitizeSvg } from '../src/lib/library/markdown';

const { window } = new JSDOM('<!doctype html><html><body></body></html>');
const purify = createDOMPurify(window as unknown as Parameters<typeof createDOMPurify>[0]);
const render = (md: string, path = 'guides/demo/topic.md') => renderArticle(md, { path, url: interviewUrl(path), purify });
const dom = (html: string) => { const d = window.document.createElement('div'); d.innerHTML = html; return d; };

// ── grammar ──

test('article paths: lower-case segments ending in .md, nothing else', () => {
  for (const ok of ['guides/system_design/caching.md', 'a.md', 'domain/papers/x-y_z.md', 'leetcode/0001-two-sum.md']) assert.ok(isArticlePath(ok), ok);
  for (const bad of ['', '/guides/x.md', 'guides/x', 'guides/../x.md', '../x.md', 'guides//x.md', 'guides/x.md/', 'Guides/X.md', 'guides/x.md?y=1',
    'guides/x .md', 'guides/%2e%2e/x.md', 'guides/x.MD', 'guides/x.md#a', `${'a/'.repeat(160)}x.md`, 'guides\\x.md', 'guides/./x.md'] as string[]) {
    assert.equal(isArticlePath(bad), false, bad);
  }
  assert.equal(isArticlePath(42), false);
});

test('state, code and token grammar', () => {
  assert.ok(isState('a'.repeat(16)) && isState('A_b-9'.repeat(25)));
  assert.equal(isState('a'.repeat(15)), false);
  assert.equal(isState('a'.repeat(129)), false);
  assert.equal(isState('abc.def/ghi+jklmnop'), false);
  assert.equal(isState('abcdefghijklmnop<'), false);
  assert.ok(isCode('Zm9vYmFyYmF6cXV4cXV1eA'));
  for (const bad of ['short', 'has space in it ok', 'abc%20defghijklmnop', 'abcdefghijklmnop"', 'x'.repeat(257)]) assert.equal(isCode(bad), false, bad);
  assert.ok(isToken('t'.repeat(43)));
  assert.equal(isToken('t;Path=/'), false);
});

test('return paths: only Grove article pages or the library collection', () => {
  assert.equal(safeReturn('/lib/guides/system_design/caching'), '/lib/guides/system_design/caching');
  assert.equal(safeReturn('/c/interview'), '/c/interview');
  assert.equal(safeReturn('/c/interview/algorithms-start-here'), '/c/interview/algorithms-start-here');
  for (const bad of ['/c/interview/', '/c/interview/a/b', '/c/interview/A', '/c/interview/a?x=1', '/c/interview/..', `/c/interview/${'a'.repeat(121)}`]) {
    assert.equal(safeReturn(bad), null, bad);
  }
  for (const bad of ['https://evil.example/', '//evil.example', '/lib/../settings', '/lib/x.md', '/c/other', '/lib/', '/lib/x?y', null, undefined, '']) {
    assert.equal(safeReturn(bad as string), null, String(bad));
  }
});

test('routes: /lib addresses and article paths', () => {
  assert.equal(libRoute('guides/a/b.md'), '/lib/guides/a/b');
  assert.equal(routePath('/lib/guides/a/b'), 'guides/a/b.md');
  assert.equal(routePath('/lib/guides/a/b/'), 'guides/a/b.md');
  assert.equal(routePath('/lib/guides/%2e%2e/b'), null);
  assert.equal(routePath('/library/guides/a'), null);
});

// ── cookies and PKCE ──

test('cookies: parsing, attributes and the pending-connection value', () => {
  const jar = parseCookies(`a=1; ${GRANT_COOKIE}=tok_en-1; ${CONNECT_COOKIE}=x.y.z; a=2`);
  assert.equal(jar.get('a'), '1');
  assert.equal(jar.get(GRANT_COOKIE), 'tok_en-1');
  const c = setCookie(GRANT_COOKIE, 'abc', '/api/library', 3600.7);
  assert.equal(c, `${GRANT_COOKIE}=abc; Path=/api/library; Max-Age=3600; HttpOnly; Secure; SameSite=Lax`);
  assert.ok(!/Domain=/i.test(c), 'host-only');
  const state = 's'.repeat(43), verifier = 'v'.repeat(43);
  const value = connectCookieValue(state, verifier, '/lib/guides/a');
  assert.deepEqual(parseConnectCookie(value), { state, verifier, ret: '/lib/guides/a' });
  assert.equal(parseConnectCookie(`${value}.extra`), null);
  assert.equal(parseConnectCookie(connectCookieValue(state, verifier, 'https://evil.example')), null);
  assert.equal(parseConnectCookie(`${state}.short.${'L2MvaW50ZXJ2aWV3'}`), null);
  assert.equal(parseConnectCookie(undefined), null);
});

test('PKCE S256 matches RFC 7636 appendix B, and the consent address is fixed', async () => {
  assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const u = new URL(consentUrl('state-state-state-1', 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWW2wVQx6KkCQ'));
  assert.equal(u.origin + u.pathname, 'https://interview.xuancanh.dev/connect/grove');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(sameText('abc', 'abc') && !sameText('abc', 'abd') && !sameText('abc', 'abcd'));
});

test('grant lifetime: milliseconds or seconds, capped, never negative', () => {
  const now = 1_800_000_000_000;
  assert.equal(grantMaxAge(now + 3600_000, now), 3600);
  assert.equal(grantMaxAge(now / 1000 + 60, now), 60);
  assert.ok(grantMaxAge(now - 1000, now) <= 0);
  assert.equal(grantMaxAge(now + 400 * 86_400_000, now), 31 * 86_400);
  assert.equal(grantMaxAge('soon', now), 0);
});

test('disconnect only from Grove itself', () => {
  const req = (h: Record<string, string>) => new Request('https://papers.xuancanh.dev/api/library/disconnect', { headers: h });
  const o = 'https://papers.xuancanh.dev';
  assert.ok(fromGrove(req({ 'Sec-Fetch-Site': 'same-origin' }), o));
  assert.ok(fromGrove(req({ 'Sec-Fetch-Site': 'none' }), o));
  assert.equal(fromGrove(req({ 'Sec-Fetch-Site': 'cross-site' }), o), false);
  assert.equal(fromGrove(req({ 'Sec-Fetch-Site': 'same-site' }), o), false);
  assert.ok(fromGrove(req({ Referer: 'https://papers.xuancanh.dev/c/interview' }), o));
  assert.equal(fromGrove(req({ Referer: 'https://evil.example/' }), o), false);
  assert.equal(fromGrove(req({}), o), false);
});

// ── routes against a fake binding ──

const ARTICLE_MD = '# A made-up article\n\nSome text.';
function fakeBridge(over: Partial<LibraryBridge> = {}): LibraryBridge & { calls: string[] } {
  const calls: string[] = [];
  const art = (path: string, access: 'free' | 'paid'): ArticleResult => ({ ok: true, path, title: 'Made up', markdown: ARTICLE_MD, access, url: interviewUrl(path) });
  return {
    calls,
    async catalog() { calls.push('catalog'); return { version: '1', shelves: [{ id: 'design', title: 'Design' }], groups: [{ id: 'g1', title: 'Group', shelf: 'design', articles: [{ path: 'guides/a.md', title: 'A', access: 'free' }] }] }; },
    async freeArticle(path) { calls.push(`free:${path}`); return path === 'guides/free.md' ? art(path, 'free') : path === 'guides/missing.md' ? { ok: false, status: 404, reason: 'not_found' } : { ok: false, status: 402, reason: 'not_free' }; },
    async redeem(code, verifier) { calls.push(`redeem:${code}:${verifier.length}`); return code === 'good-code-123456' ? { token: 'T'.repeat(43), name: 'Ada', expiresAt: Date.now() + 86_400_000 } : null; },
    async article(token, path) { calls.push(`article:${path}`); return token === 'T'.repeat(43) ? art(path, 'paid') : { ok: false, status: 401, reason: 'grant_invalid' }; },
    async status(token) { return token === 'T'.repeat(43) ? { name: 'Ada', plan: 'pro', expiresAt: 1 } : null; },
    async revoke(token) { calls.push(`revoke:${token.length}`); },
    ...over,
  };
}
const ctx = { waitUntil() {} };
const call = (path: string, env: { LIBRARY?: LibraryBridge }, headers: Record<string, string> = {}, method = 'GET') => {
  const url = new URL(`https://papers.xuancanh.dev${path}`);
  return library(new Request(url, { method, headers }), url, env, ctx);
};
const cookiesOf = (r: Response) => r.headers.getSetCookie();

test('no binding (local builds): 503 "Library not available"', async () => {
  for (const p of ['/api/library/catalog', '/api/library/status', '/api/library/connect/start', '/api/library/connect/callback?code=x&state=y', '/api/library/article?path=guides/a.md']) {
    const r = await call(p, {});
    assert.equal(r.status, 503, p);
    assert.equal((await r.json()).error, 'Library not available');
  }
});

test('GET only', async () => {
  assert.equal((await call('/api/library/status', { LIBRARY: fakeBridge() }, {}, 'HEAD')).status, 405);
});

test('connect: start sets a 10-minute cookie on the connect path and sends the reader to the consent page', async () => {
  const r = await call('/api/library/connect/start?return=/lib/guides/a', { LIBRARY: fakeBridge() });
  assert.equal(r.status, 302);
  const to = new URL(r.headers.get('Location')!);
  assert.equal(to.origin, 'https://interview.xuancanh.dev');
  const [c] = cookiesOf(r);
  assert.match(c, /^library_connect=[^;]+; Path=\/api\/library\/connect; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/);
  const pending = parseConnectCookie(c.split(';')[0].split('=')[1]);
  assert.ok(pending);
  assert.equal(pending.state, to.searchParams.get('state'));
  assert.equal(await pkceChallenge(pending.verifier), to.searchParams.get('code_challenge'));
  assert.equal(pending.ret, '/lib/guides/a');
  // A return address outside Grove is ignored.
  const r2 = await call('/api/library/connect/start?return=https://evil.example', { LIBRARY: fakeBridge() });
  assert.equal(parseConnectCookie(cookiesOf(r2)[0].split(';')[0].split('=')[1])!.ret, '/c/interview');
});

test('connect: the callback checks state, redeems once and sets the grant cookie', async () => {
  const lib = fakeBridge();
  const state = 'S'.repeat(43), verifier = 'V'.repeat(43);
  const jar = { Cookie: `${CONNECT_COOKIE}=${connectCookieValue(state, verifier, '/lib/guides/a')}` };
  // Wrong state: login CSRF, nothing redeemed.
  let r = await call(`/api/library/connect/callback?code=good-code-123456&state=${'X'.repeat(43)}`, { LIBRARY: lib }, jar);
  assert.equal(r.headers.get('Location'), '/c/interview?connect_error=state');
  assert.equal(lib.calls.length, 0);
  // No pending cookie.
  r = await call(`/api/library/connect/callback?code=good-code-123456&state=${state}`, { LIBRARY: lib });
  assert.equal(r.headers.get('Location'), '/c/interview?connect_error=expired');
  // Declined on the consent page.
  r = await call(`/api/library/connect/callback?error=denied&state=${state}`, { LIBRARY: lib }, jar);
  assert.equal(r.headers.get('Location'), '/c/interview?connect_error=denied');
  // Bad characters in the code.
  r = await call(`/api/library/connect/callback?code=${encodeURIComponent('<script>alert(1)</script>')}&state=${state}`, { LIBRARY: lib }, jar);
  assert.equal(r.headers.get('Location'), '/c/interview?connect_error=failed');
  assert.equal(lib.calls.length, 0);
  // A code the other side refuses.
  r = await call(`/api/library/connect/callback?code=bad-code-12345678&state=${state}`, { LIBRARY: lib }, jar);
  assert.equal(r.headers.get('Location'), '/c/interview?connect_error=failed');
  // Success.
  r = await call(`/api/library/connect/callback?code=good-code-123456&state=${state}`, { LIBRARY: lib }, jar);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('Location'), '/lib/guides/a?connected=1');
  assert.equal(r.headers.get('Referrer-Policy'), 'no-referrer');
  const set = cookiesOf(r);
  assert.ok(set.some((c) => c.startsWith(`${CONNECT_COOKIE}=;`) && c.includes('Max-Age=0') && c.includes('Path=/api/library/connect')));
  const grant = set.find((c) => c.startsWith(`${GRANT_COOKIE}=T`))!;
  assert.match(grant, /; Path=\/api\/library; Max-Age=\d+; HttpOnly; Secure; SameSite=Lax$/);
  assert.ok(lib.calls.includes('redeem:good-code-123456:43'));
});

test('status and disconnect', async () => {
  const lib = fakeBridge();
  let r = await call('/api/library/status', { LIBRARY: lib });
  assert.deepEqual(await r.json(), { connected: false });
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(r.headers.get('Vary'), 'Cookie');
  r = await call('/api/library/status', { LIBRARY: lib }, { Cookie: `${GRANT_COOKIE}=${'T'.repeat(43)}` });
  assert.deepEqual(await r.json(), { connected: true, name: 'Ada', plan: 'pro', expiresAt: 1 });
  r = await call('/api/library/status', { LIBRARY: lib }, { Cookie: `${GRANT_COOKIE}=${'U'.repeat(43)}` });
  assert.deepEqual(await r.json(), { connected: false });
  assert.ok(cookiesOf(r).some((c) => c.startsWith(`${GRANT_COOKIE}=;`)), 'a dead grant is cleared');

  r = await call('/api/library/disconnect', { LIBRARY: lib }, { Cookie: `${GRANT_COOKIE}=${'T'.repeat(43)}`, 'Sec-Fetch-Site': 'cross-site' });
  assert.equal(r.status, 403);
  assert.ok(!lib.calls.some((c) => c.startsWith('revoke')));
  r = await call('/api/library/disconnect', { LIBRARY: lib }, { Cookie: `${GRANT_COOKIE}=${'T'.repeat(43)}`, 'Sec-Fetch-Site': 'same-origin' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('Location'), '/c/interview');
  assert.ok(lib.calls.includes('revoke:43'));
  assert.ok(cookiesOf(r).some((c) => c.startsWith(`${GRANT_COOKIE}=;`) && c.includes('Path=/api/library')));
});

test('article: validates the path, uses the grant or the free list, never caches', async () => {
  const lib = fakeBridge();
  assert.equal((await call('/api/library/article?path=../../etc/passwd', { LIBRARY: lib })).status, 400);
  assert.equal((await call('/api/library/article?path=guides/x', { LIBRARY: lib })).status, 400);
  assert.equal(lib.calls.length, 0);

  let r = await call('/api/library/article?path=guides/free.md', { LIBRARY: lib });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(r.headers.get('Vary'), 'Cookie');
  const body = await r.json();
  assert.equal(body.markdown, ARTICLE_MD);
  assert.equal(body.url, 'https://interview.xuancanh.dev/library/guides/free');

  // Paid without a grant: connect first (401), not "your plan" (402).
  r = await call('/api/library/article?path=guides/paid.md', { LIBRARY: lib });
  assert.equal(r.status, 401);
  r = await call('/api/library/article?path=guides/missing.md', { LIBRARY: lib });
  assert.equal(r.status, 404);
  // With a grant.
  r = await call('/api/library/article?path=guides/paid.md', { LIBRARY: lib }, { Cookie: `${GRANT_COOKIE}=${'T'.repeat(43)}` });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).access, 'paid');
  // An expired grant is cleared and the free list still answers.
  r = await call('/api/library/article?path=guides/free.md', { LIBRARY: lib }, { Cookie: `${GRANT_COOKIE}=${'U'.repeat(43)}` });
  assert.equal(r.status, 200);
  assert.ok(cookiesOf(r).some((c) => c.startsWith(`${GRANT_COOKIE}=;`)));
  // Plan and rate limits pass through with a grant.
  const limited = fakeBridge({ async article() { return { ok: false, status: 429, reason: 'slow down' }; } });
  assert.equal((await call('/api/library/article?path=guides/paid.md', { LIBRARY: limited }, { Cookie: `${GRANT_COOKIE}=${'T'.repeat(43)}` })).status, 429);
  const plan = fakeBridge({ async article() { return { ok: false, status: 402, reason: 'plan' }; } });
  assert.equal((await call('/api/library/article?path=guides/paid.md', { LIBRARY: plan }, { Cookie: `${GRANT_COOKIE}=${'T'.repeat(43)}` })).status, 402);
  // A moved article answers under its current path; a URL off the interview site is replaced.
  const moved = fakeBridge({ async freeArticle() { return { ok: true, path: 'guides/other.md', title: 'x', markdown: 'y', access: 'free', url: 'https://evil.example/' }; } });
  r = await call('/api/library/article?path=guides/free.md', { LIBRARY: moved });
  const m = await r.json();
  assert.equal(m.path, 'guides/other.md');
  assert.equal(m.url, 'https://interview.xuancanh.dev/library/guides/other');
  const bad = fakeBridge({ async freeArticle() { return { ok: true, path: '../x.md', title: 'x', markdown: 'y', access: 'free', url: '' }; } });
  assert.equal((await call('/api/library/article?path=guides/free.md', { LIBRARY: bad })).status, 502);
  // The interview side throws on faults: 503 without details.
  const broken = fakeBridge({ async freeArticle() { throw new Error('D1 exploded: secret detail'); }, async catalog() { throw new Error('x'); }, async status() { throw new Error('x'); } });
  r = await call('/api/library/article?path=guides/free.md', { LIBRARY: broken });
  assert.equal(r.status, 503);
  assert.ok(!(await r.text()).includes('secret'));
  assert.equal((await call('/api/library/catalog', { LIBRARY: broken })).status, 503);
  assert.equal((await call('/api/library/status', { LIBRARY: broken }, { Cookie: `${GRANT_COOKIE}=${'T'.repeat(43)}` })).status, 503);
  // A dead grant (grant_invalid) on a paid article: cookie cleared, and the reader is asked to connect.
  r = await call('/api/library/article?path=guides/paid.md', { LIBRARY: lib }, { Cookie: `${GRANT_COOKIE}=${'U'.repeat(43)}` });
  assert.equal(r.status, 401);
  assert.ok(cookiesOf(r).some((c) => c.startsWith(`${GRANT_COOKIE}=;`)));
});

test('catalog: public cache headers and an allow-list of fields', async () => {
  const r = await call('/api/library/catalog', { LIBRARY: fakeBridge() });
  assert.equal(r.headers.get('Cache-Control'), 'public, max-age=3600');
  assert.equal((await r.json()).groups[0].articles[0].path, 'guides/a.md');
  const clean = cleanCatalog({
    version: 3, extra: 'x',
    shelves: [{ id: 'ok', title: 'Shelf', secret: 'no' }, { id: 'bad id!', title: 'x' }],
    groups: [{ id: 'g', title: 'G', shelf: 'ok', articles: [
      { path: 'guides/a.md', title: 'A', access: 'free', markdown: 'NOT HERE', minutes: 7, parent: 'guides/p.md', url: 'https://evil.example/x' },
      { path: '../x.md', title: 'bad' },
      { path: 'guides/b.md', title: 'B', access: 'weird' },
    ] }],
  });
  assert.ok(clean);
  assert.deepEqual(clean.shelves, [{ id: 'ok', title: 'Shelf' }]);
  assert.deepEqual(clean.groups[0].articles, [
    { path: 'guides/a.md', title: 'A', access: 'free', minutes: 7, parent: 'guides/p.md' },
    { path: 'guides/b.md', title: 'B', access: 'paid' },
  ]);
  assert.equal(cleanCatalog('nope'), null);
});

// ── rendering and sanitising ──

test('renderer: script tags, on* attributes and javascript: links never survive', () => {
  const md = [
    '# Title', '',
    '<script>alert(1)</script>', '',
    '<img src=x onerror="alert(2)">', '',
    'Inline <b onclick="alert(3)">bold</b> and <iframe src="https://evil.example"></iframe>.', '',
    '[click](javascript:alert(4)) [tab](java\tscript:alert(5)) [data](data:text/html;base64,PHNjcmlwdD4=) [vb](vbscript:msgbox)', '',
    '[ok](https://example.com/page) [mail](mailto:someone@example.com)', '',
    '![tracker](https://attacker.example/pixel.png)', '',
    '| a | b |', '|---|---|', '| <script>x</script> | [x](javascript:y) |',
  ].join('\n');
  const { html } = render(md);
  const d = dom(html);
  assert.equal(d.querySelectorAll('script, iframe, img, object, embed, form, style').length, 0);
  for (const el of d.querySelectorAll('*')) {
    for (const a of el.attributes) {
      assert.ok(!/^on/i.test(a.name), `${el.tagName} ${a.name}`);
      assert.ok(!/^\s*(javascript|vbscript|data):/i.test(a.value), `${el.tagName} ${a.name}=${a.value}`);
    }
  }
  const hrefs = [...d.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  assert.deepEqual(hrefs, ['https://example.com/page', 'mailto:someone@example.com', 'https://attacker.example/pixel.png']);
  assert.ok(d.textContent!.includes('<script>alert(1)</script>'), 'raw HTML shows as text');
  assert.ok([...d.querySelectorAll('a[target="_blank"]')].every((a) => /noopener/.test(a.getAttribute('rel') ?? '')));
});

test('renderer: SVG diagrams keep their drawing and lose their script', () => {
  const md = [
    '```svg',
    '<svg viewBox="0 0 640 200" onload="alert(1)" xmlns="http://www.w3.org/2000/svg">',
    '<script>alert(2)</script><style>* { display: none }</style>',
    '<foreignObject><div onclick="x()">html</div></foreignObject>',
    '<image href="https://evil.example/a.png"/>',
    '<a href="javascript:alert(3)"><text class="t-b" x="10" y="20">Label</text></a>',
    '<rect class="box accent" x="1" y="1" width="50" height="20" onclick="alert(4)"/>',
    '<path class="ln anim-flow" d="M0 0L10 10" marker-end="url(#ah)"/>',
    '<set attributeName="onmouseover" to="alert(5)"/><animate attributeName="href" to="javascript:alert(6)"/>',
    '</svg>',
    '```',
  ].join('\n');
  const { html } = render(md);
  const d = dom(html);
  const fig = d.querySelector('figure.lib-svg');
  assert.ok(fig, 'figure kept');
  assert.equal(fig.getAttribute('style'), '--fig-w:640px');
  assert.ok(fig.classList.contains('animated'));
  assert.ok(d.querySelector('svg rect.box'));
  assert.ok(d.querySelector('svg text')?.textContent === 'Label');
  assert.equal(d.querySelectorAll('script, style, foreignObject, foreignobject, image, set, animate').length, 0);
  for (const el of d.querySelectorAll('*')) for (const a of el.attributes) {
    assert.ok(!/^on/i.test(a.name), `${el.tagName} ${a.name}`);
    assert.ok(!/javascript:/i.test(a.value), `${el.tagName} ${a.name}`);
  }
  assert.equal(sanitizeSvg('<svg><script>alert(1)</script></svg>', purify).includes('script'), false);
});

test('renderer: a forged diagram placeholder in the markdown stays text', () => {
  const { html } = render('<figure class="lib-svg" data-svg-slot="0"></figure>\n\n```svg\n<svg viewBox="0 0 10 10"><circle r="2"/></svg>\n```');
  const d = dom(html);
  assert.equal(d.querySelectorAll('figure').length, 1);
  assert.ok(d.textContent!.includes('data-svg-slot'));
});

test('renderer: headings, contents, links, code, tables and interactive pieces', () => {
  const md = [
    '# Made-up guide', '',
    '## First part', 'See [the next guide](./next.md#deep-section), [a problem](../../problems/12.md), [the top](#first-part),',
    'the [interview page](https://interview.xuancanh.dev/library/guides/other#Some%20Part) and `guides/demo/linked.md`.', '',
    '### Detail', '```python', 'def f(x):\n    return x + 1', '```', '',
    '```text', 'plain <b>text</b>', '```', '',
    '## First part', '| Col | Other |', '|-----|-------|', '| 1   | 2     |', '',
    '```code-example', '{"id":"demo","title":"Two pointers","files":{"go":"/code-examples/demo/a.go","rust":"/code-examples/demo/a.rs"}}', '```', '',
    '```viz', '{"title":"Sliding window","steps":[]}', '```',
  ].join('\n');
  const r = render(md);
  assert.equal(r.title, 'Made-up guide');
  assert.deepEqual(r.toc, [
    { id: 'sec-first-part', text: 'First part', depth: 2 },
    { id: 'sec-detail', text: 'Detail', depth: 3 },
    { id: 'sec-first-part-1', text: 'First part', depth: 2 },
  ]);
  assert.equal(r.interactive, 2);
  const d = dom(r.html);
  const links = [...d.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.hasAttribute('data-lib')]);
  assert.deepEqual(links.slice(0, 5), [
    ['/lib/guides/demo/next#sec-deep-section', true],
    ['https://interview.xuancanh.dev/practice/12', false],
    ['#sec-first-part', false],
    ['/lib/guides/other#sec-some-part', true],
    ['/lib/guides/demo/linked', true],
  ]);
  assert.ok(d.querySelector('pre.lib-code[data-lang="Python"] code.hljs span'), 'highlighted');
  assert.equal(d.querySelector('pre.lib-code:not([data-lang]) code')!.textContent, 'plain <b>text</b>');
  assert.ok(d.querySelector('div.lib-table > table'));
  const cards = [...d.querySelectorAll('aside.lib-interactive')];
  assert.equal(cards.length, 2);
  assert.ok(cards[0].textContent!.includes('Two pointers') && cards[0].textContent!.includes('Go, Rust'));
  assert.equal(cards[1].querySelector('a')!.getAttribute('href'), 'https://interview.xuancanh.dev/library/guides/demo/topic');
});

test('links: only safe destinations', () => {
  assert.equal(resolveLink('javascript:alert(1)', 'guides/a.md'), null);
  assert.equal(resolveLink(' JaVaScRiPt:alert(1)', 'guides/a.md'), null);
  // Climbing out of the library only reaches another library path (which the server then answers or not).
  assert.deepEqual(resolveLink('../../../../etc/passwd.md', 'guides/a.md'), { kind: 'lib', href: '/lib/etc/passwd' });
  assert.deepEqual(resolveLink('/practice/7', 'guides/a.md'), { kind: 'external', href: 'https://interview.xuancanh.dev/practice/7' });
  assert.equal(resolveLink('/practice/<x>', 'guides/a.md'), null);
});

// ── groups read as books ──

const bookGroup = {
  id: 'demo-book', title: 'Demo book', shelf: 'design', articles: [
    { path: 'g/a.md', title: 'A', access: 'free', minutes: 10 },
    { path: 'g/a/1.md', title: 'A one', access: 'free', minutes: 5, parent: 'g/a.md' },
    { path: 'g/a/2.md', title: 'A two', access: 'paid', parent: 'g/a.md' },
    { path: 'g/b.md', title: 'B', access: 'paid', minutes: 20 },
    { path: 'g/c.md', title: 'C', access: 'free', minutes: 15, parent: 'elsewhere/x.md' },
  ],
} satisfies CatalogGroup;
const row = (path: string, at: string, block: number, blocks: number, done?: boolean): ArticleProgress => ({ path, title: path, block, blocks, done, updatedAt: at });

test('books: walkthroughs are chapters, their deep dives sub-chapters, in reading order', () => {
  const b = buildBook(bookGroup, { id: 'design', title: 'Design' });
  assert.deepEqual(b.parts.map((p) => [p.chapter.label, p.dives.map((d) => d.label)]), [['1', ['1.1', '1.2']], ['2', []], ['3', []]]);
  assert.deepEqual(b.order.map((c) => c.article.path), ['g/a.md', 'g/a/1.md', 'g/a/2.md', 'g/b.md', 'g/c.md']);
  assert.equal(b.minutes, 50);
  assert.equal(chapterLabel(b, b.order[2]), 'Chapter 1.2 of 3');
  assert.equal(chapterLabel(b, b.order[4]), 'Chapter 3 of 3');
  assert.equal(chapterOf(b, 'g/b.md')?.order, 3);
  assert.equal(buildBook(bookGroup), b, 'built once per group');
  assert.equal(bookRoute('demo-book'), '/c/interview/demo-book');
  assert.ok(isGroupId('algorithms-start-here') && !isGroupId('../x') && !isGroupId('A'));
  assert.equal(formatMinutes(145), '2 h 25 min');
  assert.equal(formatMinutes(120), '2 h');
  assert.equal(formatMinutes(45), '45 min');
  const cover = bookCover(b);
  assert.equal(cover.title, 'Demo book');
  assert.equal(cover.author, 'Design');
  assert.match(cover.coverBg, /^#[0-9A-F]{6}$/);
});

test('books: a chapter is read once its end was seen; progress resumes where the reader left off', () => {
  const b = buildBook(bookGroup);
  assert.equal(chapterState(undefined), 'new');
  assert.equal(chapterState(row('x', '1', 3, 10)), 'started');
  assert.equal(chapterState(row('x', '1', 0, 10, true)), 'done');
  assert.equal(chapterState(row('x', '1', 9, 10)), 'done', 'older rows: the last block at the top of the screen');
  assert.deepEqual(bookProgress(b, new Map()), { read: 0, started: 0, total: 3, resume: undefined, updatedAt: undefined });
  // Read 1, then 1.1 and finished it: carry on at 1.2. Only chapters count towards read, not deep dives.
  let p = bookProgress(b, new Map([['g/a.md', row('g/a.md', '2026-01-01', 4, 10, true)], ['g/a/1.md', row('g/a/1.md', '2026-01-02', 2, 3, true)]]));
  assert.equal(p.read, 1);
  assert.equal(p.resume?.label, '1.2');
  assert.equal(p.updatedAt, '2026-01-02');
  // Half way through 2: resume there.
  p = bookProgress(b, new Map([['g/a.md', row('g/a.md', '2026-01-01', 4, 10, true)], ['g/b.md', row('g/b.md', '2026-01-03', 2, 10)]]));
  assert.deepEqual([p.read, p.started, p.resume?.label], [1, 1, '2']);
  // Finished the last chapter with an earlier one unread: go back to that one.
  p = bookProgress(b, new Map([['g/c.md', row('g/c.md', '2026-01-03', 0, 2, true)]]));
  assert.equal(p.resume?.label, '1');
  // Guests start at the first free chapter.
  assert.equal(firstReadable(b, false, 2)?.label, '3');
  assert.equal(firstReadable(b, true, 2)?.label, '1.2');
});

test('books: started books, newest first', () => {
  const catalog: LibraryCatalog = { version: '1', shelves: [{ id: 'design', title: 'Design' }], groups: [bookGroup, { id: 'other', title: 'Other', shelf: 'design', articles: [{ path: 'o/x.md', title: 'X', access: 'free' }] }] };
  assert.deepEqual(startedBooks(catalog, []), []);
  const s = startedBooks(catalog, [row('g/b.md', '2026-01-01', 1, 9), row('o/x.md', '2026-02-01', 0, 9, true)]);
  assert.deepEqual(s.map((b) => [b.book.group.id, b.progress.read, b.progress.total]), [['other', 1, 1], ['demo-book', 0, 3]]);
  assert.equal(s[1].book.shelf?.title, 'Design');
});
