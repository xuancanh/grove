import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The Grove API is served by the Knowledge Loom enterprise backend
// (knowledge-loom-ee) under /api/grove. Point GROVE_API at it in dev.
const apiTarget = process.env.GROVE_API || 'http://localhost:8787';

// Dev stand-in for worker/index.ts: GET /api/papers/:id/pdf fetches that paper's catalog source.
function papersPdf(): Plugin {
  return {
    name: 'grove-papers-pdf',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/papers\/([a-z0-9-]{1,80})\/pdf$/.exec(req.url ?? '');
        if (!m) return next();
        const catalog = JSON.parse(readFileSync(new URL('./src/assets/papers.json', import.meta.url), 'utf8'));
        const paper = catalog.papers.find((p: { id: string }) => p.id === m[1]);
        const list: string[] = paper?.pdfSource ? [paper.pdfSource, ...(paper.pdfAlternates ?? [])] : [];
        if (!list.length) { res.statusCode = 404; return res.end('No PDF for this paper'); }
        for (const source of list) {
          try {
            const upstream = await fetch(source, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GroveReader/1.0; paper reader)' } });
            const body = Buffer.from(await upstream.arrayBuffer());
            if (!upstream.ok || !body.subarray(0, 1024).toString('latin1').includes('%PDF-')) continue;
            res.setHeader('Content-Type', 'application/pdf');
            return res.end(body);
          } catch { /* try the next copy */ }
        }
        res.statusCode = 502;
        res.end('No copy of this PDF answered');
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), papersPdf()],
  server: {
    port: 5175,
    proxy: {
      // The book index lives in the deployed worker (D1 + R2); dev reads it from there.
      '/api/books': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api/se': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api/open': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api/define': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api': apiTarget,
    },
  },
});
