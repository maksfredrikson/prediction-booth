// Offline cache for the whole site (talking.systems and the booth under prediction/), since 7 Dec 2026.
// Network first, so a new version shows at once when online; the cached copy answers when the
// network is off or slow. Registered by prediction/js/chrome.js from every page.
const CACHE = "talking-systems-v105";
const B = "prediction/";
const ASSETS = [
  "./", "index.html", "connect/", "connect/connections.html",
  ...["survey.html", "wall.html", "scenarios.html", "about.html", "talk/config.js", "css/site.css", "css/wall.css",
    // the site's look since 7 Dec (every linked page): its stylesheet, its tokens, its drawing, its two typefaces;
    // css/site.css, js/rows.js and js/piles.js stay for the survey (not linked for now) and the projector
    "css/site-next.css", "css/tokens.css", "js/hist.js", "fonts/geist-latin-wght.woff2", "fonts/geist-mono-latin-wght.woff2",
    "js/content.js", "js/compose.js", "js/dots.js", "js/piles.js", "js/rows.js", "js/cards.js", "js/scale.js", "js/store.js",
    "js/chrome.js", "js/survey.js", "js/wallsite.js", "js/wall.js", "js/scenarios.js", "js/connect.js", "js/cardcheck.js", "js/connections.js", "js/qr.js", "js/places.js", "js/rooms.js", "js/reading.js", "js/held.js",
    "cards/places.json", "cards/rotterdam.json", "cards/thingscon.json"
  ].map(f => B + f)
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // the live data and the card page's calls (netlify/functions/talk.mjs) and Maks's review page are never cached here
  if (/^\/talk\//.test(url.pathname) || url.pathname.endsWith("/review.html")) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await Promise.race([
        fetch(e.request, { cache: "no-cache" }),   // always ask the server first, so edits show at once
        new Promise((_, no) => setTimeout(() => no(new Error("slow")), 3000))
      ]);
      if (fresh && fresh.ok) cache.put(e.request, fresh.clone());
      return fresh;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
