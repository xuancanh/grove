/*
 * Part of the service worker (workbox.importScripts in vite.config.ts). A new version normally waits until the reader
 * accepts it. If the copy of the app stored by the version in charge is broken (its page asks for files that were not
 * stored, or were stored as a web page), nobody can accept anything: take over at once and reload the open pages.
 */
(() => {
  let healing = false;

  async function storedAppIsBroken() {
    for (const name of await caches.keys()) {
      if (!name.startsWith('workbox-precache')) continue;
      const cache = await caches.open(name);
      const keys = await cache.keys(); // taken before this version stores its own files
      const page = keys.find((k) => new URL(k.url).pathname === '/index.html');
      const html = page && await (await cache.match(page))?.text();
      if (!html) continue;
      for (const [, path] of html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)) {
        const key = keys.find((k) => new URL(k.url).pathname === path);
        const type = key && (await cache.match(key))?.headers.get('content-type');
        if (!type || type.includes('text/html')) return true;
      }
    }
    return false;
  }

  self.addEventListener('install', (e) => {
    if (!self.registration.active) return;
    e.waitUntil(storedAppIsBroken().then((broken) => { if (broken) { healing = true; return self.skipWaiting(); } }).catch(() => undefined));
  });
  self.addEventListener('activate', (e) => {
    if (!healing) return;
    e.waitUntil(self.clients.claim()
      .then(() => self.clients.matchAll({ type: 'window' }))
      // Not awaited: a page cannot finish loading until this worker has activated.
      .then((pages) => { pages.forEach((p) => p.navigate(p.url).catch(() => undefined)); }));
  });
})();
