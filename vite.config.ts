import { readFileSync } from 'node:fs';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { importLink } from './worker/import';

// The Grove API is served by the Knowledge Loom enterprise backend
// (knowledge-loom-ee) under /api/grove. Point GROVE_API at it in dev.
const apiTarget = process.env.GROVE_API || 'http://localhost:8787';

// Dev stand-in for worker/index.ts: GET /api/papers/:id/pdf fetches that paper's catalog source.
function papersPdf(): Plugin {
  return {
    name: 'grove-papers-pdf',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/papers\/([a-z0-9-]{1,80})\/pdf(?:\?.*)?$/.exec(req.url ?? '');
        if (!m) return next();
        const catalog = JSON.parse(readFileSync(new URL('./src/assets/papers.json', import.meta.url), 'utf8'));
        const id = catalog.aliases?.[m[1]] ?? m[1];
        const paper = catalog.papers.find((p: { id: string }) => p.id === id);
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

// Dev stand-in for POST /api/import: the Worker's own handler behind a Node request.
function linkImport(): Plugin {
  return {
    name: 'grove-link-import',
    configureServer(server) {
      server.middlewares.use('/api/import', async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const headers = new Headers();
        for (const key of ['origin', 'content-type']) { const v = req.headers[key]; if (typeof v === 'string') headers.set(key, v); }
        const request = new Request(`http://${req.headers.host}/api/import`, {
          method: req.method, headers, ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}),
        });
        const answer = await importLink(request);
        res.statusCode = answer.status;
        answer.headers.forEach((value, key) => res.setHeader(key, value));
        try {
          if (answer.body) for await (const chunk of answer.body) res.write(chunk);
          res.end();
        } catch { res.destroy(); }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), papersPdf(), linkImport(), VitePWA({
    // Installable, and readable offline: the app shell is precached; papers, books, guides and lookups are cached
    // as they are used. Updates wait for the reader to accept them (see src/components/UpdatePrompt.tsx).
    registerType: 'prompt',
    includeAssets: ['icons/favicon-32.png', 'icons/apple-touch-icon.png'],
    manifest: {
      name: 'Grove: papers and books',
      short_name: 'Grove',
      description: 'Read systems papers with reading guides, free books and the classics. Highlight, take notes, look up terms and ask Claude, online or offline.',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      background_color: '#F1EBDD',
      theme_color: '#B5552F',
      categories: ['books', 'education', 'productivity'],
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      shortcuts: [
        { name: 'Your reading', url: '/library', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        { name: 'Discover', url: '/discover', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        { name: 'Glossary', url: '/glossary', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      ],
    },
    workbox: {
      // The JS bundle carries the papers catalog and pdf.js; precache it whole.
      maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
      // Guides and the glossary are many files: cache them on use instead of on install.
      globIgnores: ['guides/**', 'glossary.json', 'sw-heal.js'],
      // Takes over at once from a service worker whose stored copy of the app is broken.
      importScripts: ['/sw-heal.js'],
      navigateFallback: '/index.html',
      navigateFallbackDenylist: [/^\/api\//],
      cleanupOutdatedCaches: true,
      runtimeCaching: [
        {
          // Cache small collection covers as they appear, without fetching the entire shelf on install.
          urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/covers/'),
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'grove-covers', expiration: { maxEntries: 200 }, cacheableResponse: { statuses: [200] } },
        },
        {
          // The interview library: articles (paid text included), the connection status and the connect and disconnect
          // steps always go to the network and are never cached on the device.
          urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/api\/library\/(article|status|connect|disconnect)(\/|$)/.test(url.pathname),
          handler: 'NetworkOnly',
        },
        {
          // The library's catalogue (public titles and summaries): shown at once, refreshed behind.
          urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === '/api/library/catalog',
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'grove-library-catalog', expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 14 }, cacheableResponse: { statuses: [200] } },
        },
        {
          // Papers and open books: a PDF opened once stays readable offline.
          urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/api\/(papers|open)\/[^/]+\/pdf$/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'grove-pdfs', expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 60 }, cacheableResponse: { statuses: [200] } },
        },
        {
          urlPattern: ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith('/guides/') || url.pathname === '/glossary.json'),
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'grove-guides', expiration: { maxEntries: 700 }, cacheableResponse: { statuses: [200] } },
        },
        {
          // Book files and covers rarely change.
          urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/api\/(books\/\d+\/(text|epub)|se\/text|cover\/)/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'grove-books', expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90 }, cacheableResponse: { statuses: [200] } },
        },
        {
          // Searches, book entries and dictionary lookups: fresh when online, the last answer when not.
          urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/api\/(books|se|open|define)/.test(url.pathname),
          handler: 'NetworkFirst',
          options: { cacheName: 'grove-api', networkTimeoutSeconds: 4, expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [200] } },
        },
        {
          urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
          handler: 'CacheFirst',
          options: { cacheName: 'grove-fonts', expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
        },
        {
          // Look-ups in Wikipedia, any language: fresh when online, the last answer when not.
          urlPattern: ({ url }) => url.hostname.endsWith('.wikipedia.org'),
          handler: 'NetworkFirst',
          options: { cacheName: 'grove-wikipedia', networkTimeoutSeconds: 4, expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 14 }, cacheableResponse: { statuses: [0, 200] } },
        },
        {
          // Wiktionary entries (whole parsed pages, some large): fewer kept.
          urlPattern: ({ url }) => url.hostname.endsWith('.wiktionary.org'),
          handler: 'NetworkFirst',
          options: { cacheName: 'grove-wiktionary', networkTimeoutSeconds: 4, expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 14 }, cacheableResponse: { statuses: [0, 200] } },
        },
        // api.anthropic.com is never cached: questions and answers go straight through.
      ],
    },
  })],
  server: {
    port: 5175,
    proxy: {
      // The book index lives in the deployed worker (D1 + R2); dev reads it from there.
      '/api/books': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api/se': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api/open': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api/define': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api/cover': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      // The interview library goes through the deployed Worker's service binding (503 until it is deployed).
      '/api/library': { target: process.env.GROVE_BOOKS_API ?? 'https://papers.xuancanh.dev', changeOrigin: true },
      '/api': apiTarget,
    },
  },
});
