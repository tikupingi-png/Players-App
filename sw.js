// Football Life service worker. build.sh writes the build stamp below (a hash of index.html), so every push changes these bytes
// and the browser installs the new worker. HTML: network first (a returning online player always gets the new build), cache as the
// offline fallback. Same-origin files (icons, posters, crests): cache first, cached when first used. Range requests (video) and
// anything cross-origin or non-GET go straight to the network untouched.
const STAMP = "c67143f3ec90", CACHE = "fl-" + STAMP;
const PRECACHE = ["./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-512-maskable.png", "./icons/apple-touch-icon.png"];
const INDEX = new URL("./index.html", self.registration.scope).href;
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("fl-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "fl-version" && e.source) e.source.postMessage({ type: "fl-version", cache: CACHE }); });
function isPage(req) { return req.mode === "navigate" || (req.destination === "document"); }
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.headers.has("range")) return; // video seeking/streaming: never answered from the cache
  if (url.pathname.endsWith("/sw.js")) return;
  if (isPage(req)) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req, { cache: "no-cache" }); // revalidate past the 10-minute HTTP cache
        if (res && res.ok && res.type === "basic" && url.pathname.replace(/index\.html$/, "") === new URL(self.registration.scope).pathname) {
          const copy = res.clone(); caches.open(CACHE).then(c => c.put(INDEX, copy)).catch(() => {});
        }
        return res;
      } catch (err) {
        const hit = (await caches.match(req, { ignoreSearch: true })) || (await caches.match(INDEX));
        if (hit) return hit;
        throw err;
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res && res.status === 200 && res.type === "basic" && !/\.mp4$/i.test(url.pathname)) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
    return res;
  })());
});
