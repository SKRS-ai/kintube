/* AI Premieres service worker — app-shell caching (Jan 1, 2027).
   Static assets: cache-first. Pages: network-first, falling back to
   the cache and then to the offline shell. Repeat visits load like
   an app; video streams and API calls are never intercepted. */
var CACHE = "aipremieres-v11-20270101";
var SHELL = [
  "./",
  "index.html",
  "offline.html",
  "assets/styles.css",
  "assets/site.js",
  "assets/kt-config.js",
  "assets/kt-auth.js",
  "assets/kt-admin.js",
  "assets/kt-stats.js",
  "assets/reaction-bravo.svg",
  "assets/reaction-splat.svg",
  "assets/kt-ads.js",
  "assets/kt-promote.js",
  "assets/kt-player.js",
  "assets/kt-social.js",
  "assets/kt-ask.js",
  "assets/kt-share.js",
  "assets/kt-data.js",
  "assets/kt-queue.js",
  "assets/kt-preview.js",
  "assets/logo-full.svg",
  "assets/logo-mark.svg",
  "assets/favicon.svg",
  "manifest.webmanifest",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/apple-touch-icon.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* Resilient precache: one missing file must not sink the shell. */
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    /* Pages: network-first so news is fresh; cache, then shell, offline. */
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match("offline.html");
        });
      })
    );
    return;
  }

  /* Static assets: cache-first, refilled from the network in passing. */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var fill = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || fill;
    })
  );
});
