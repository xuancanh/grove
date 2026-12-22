/*
 * Repairs an install whose stored files do not belong together (opened while a deploy was still spreading): the page
 * asks for a script that no longer exists, so the app never starts, and the service worker serves the same page again
 * on every visit. When one of the app's own files fails before the app has started, this drops the stored app files and
 * reloads. Books, papers, notes and settings (IndexedDB, localStorage, the other caches) are left alone.
 */
(function () {
  var KEY = 'grove:recover', busy = false;
  function started() { var root = document.getElementById('root'); return !!root && root.childElementCount > 0; }
  window.addEventListener('error', function (e) {
    var el = e.target, url = el && (el.src || el.href);
    if (busy || !url || typeof url !== 'string' || url.indexOf(location.origin + '/assets/') !== 0 || started()) return;
    var tries = 0;
    try { tries = Number(sessionStorage.getItem(KEY)) || 0; } catch (_) { return; }
    if (tries >= 8) return;
    busy = true;
    // At once the first time, then every 10 seconds: a deploy takes about a minute to reach everywhere.
    setTimeout(function () {
      if (started()) return;
      // Offline, the stored files are all there is: only drop them when the site answers.
      fetch('/?recover=' + Date.now(), { cache: 'no-store' }).then(function (res) {
        if (!res.ok) throw new Error('unavailable');
        sessionStorage.setItem(KEY, String(tries + 1));
        var sw = navigator.serviceWorker;
        return sw ? sw.getRegistrations().then(function (all) { return Promise.all(all.map(function (r) { return r.unregister(); })); }) : null;
      }).then(function () {
        return window.caches ? caches.keys().then(function (names) {
          return Promise.all(names.filter(function (n) { return n.indexOf('workbox-precache') === 0; }).map(function (n) { return caches.delete(n); }));
        }) : null;
      }).then(function () { location.reload(); }).catch(function () { busy = false; });
    }, tries ? 10000 : 0);
  }, true);
})();
