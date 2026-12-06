/**
 * Grove on Cloudflare Workers: serves the built app (static assets, SPA fallback) and one API route,
 *
 *   GET /api/papers/:id/pdf  → the paper's PDF, fetched from its catalog source and cached at the edge.
 *
 * It only ever fetches addresses listed in the bundled catalog (src/assets/papers.json), so it is not an open proxy.
 * Same origin as the app, so pdf.js can read the bytes without CORS. Reading state and notes stay in the browser.
 */
import catalog from '../src/assets/papers.json';

interface Env { ASSETS: { fetch(request: Request): Promise<Response> } }
interface Ctx { waitUntil(promise: Promise<unknown>): void }

const sources = new Map<string, string[]>(
  (catalog.papers as { id: string; pdfSource?: string; pdfAlternates?: string[] }[])
    .filter((p) => p.pdfSource)
    .map((p) => [p.id, [p.pdfSource!, ...(p.pdfAlternates ?? [])]]),
);
const MAX_BYTES = 80 * 1024 * 1024;
const DAY = 86_400;

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    const m = /^\/api\/papers\/([a-z0-9-]{1,80})\/pdf$/.exec(url.pathname);
    if (m) return paperPdf(m[1], request, ctx);
    if (url.pathname.startsWith('/api/')) return text(404, 'Not found');
    return env.ASSETS.fetch(request);
  },
};

async function paperPdf(id: string, request: Request, ctx: Ctx): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Method not allowed');
  const list = sources.get(id);
  if (!list) return text(404, 'No PDF for this paper');

  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`https://grove-cache.internal/papers/${id}.pdf?src=${encodeURIComponent(list.join(' '))}`);
  const hit = await cache.match(key);
  if (hit) return hit;

  // Try each copy in turn; some hosts refuse fetches from Cloudflare (526/530) or rate-limit them.
  let body: ArrayBuffer | null = null;
  let problem = 'No copy answered';
  for (const source of list) {
    const got = await fetchPdf(source);
    if (got instanceof ArrayBuffer) { body = got; break; }
    problem = got;
  }
  if (!body) return text(502, problem);

  const response = new Response(body, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${id}.pdf"`,
      'Cache-Control': `public, max-age=${30 * DAY}`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
  ctx.waitUntil(cache.put(key, response.clone()));
  return response;
}

async function fetchPdf(source: string): Promise<ArrayBuffer | string> {
  let upstream: Response;
  try {
    upstream = await fetch(source, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GroveReader/1.0; paper reader)', Accept: 'application/pdf,*/*;q=0.8' },
    });
  } catch {
    return 'The paper host did not answer';
  }
  if (!upstream.ok) return `The paper host answered ${upstream.status}`;
  if (Number(upstream.headers.get('content-length') ?? 0) > MAX_BYTES) return 'The PDF is too large';
  const body = await upstream.arrayBuffer();
  const head = new TextDecoder().decode(new Uint8Array(body, 0, Math.min(1024, body.byteLength)));
  if (!head.includes('%PDF-')) return 'The paper host did not return a PDF';
  if (body.byteLength > MAX_BYTES) return 'The PDF is too large';
  return body;
}

const text = (status: number, message: string) =>
  new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
