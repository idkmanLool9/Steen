/* Service worker: zet de hele app (incl. alle plaatjes) op de iPad, zodat hij ook zonder internet werkt.
 * Verhoog VERSIE bij elke wijziging, dan haalt de iPad de nieuwe versie op. */
importScripts("js/data.js");

const VERSIE = "2026-12-03-4";
const CACHE = "grafmonument-" + VERSIE;
const KERN = [
  "./", "index.html", "css/app.css", "js/app.js", "js/data.js", "manifest.webmanifest",
  "js/vormen.js", "js/steenkleuren.js", "js/steentextuur.js", "js/symbolen.js", "js/voorbeeld3d.js", "vendor/three.min.js", "vendor/studio.hdr",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "img/logo.jpg",
];
const PLAATJES = [...self.CATALOGUS.modellen, ...self.CATALOGUS.onderbouw, ...self.CATALOGUS.voorbeelden].map((x) => x.img);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([...KERN, ...PLAATJES])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("grafmonument-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Plaatjes en three.js: eerst uit de cache. Pagina/code: eerst het netwerk (max. 3 s), anders de cache.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (/\/(img|vendor)\//.test(new URL(req.url).pathname)) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(
    new Promise((resolve) => {
      let klaar = false;
      const uitCache = () => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html"));
      const timer = setTimeout(() => uitCache().then((r) => { if (!klaar && r) { klaar = true; resolve(r); } }), 3000);
      fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const kopie = resp.clone();
            caches.open(CACHE).then((c) => c.put(req, kopie));
          }
          if (!klaar) { klaar = true; clearTimeout(timer); resolve(resp); }
        })
        .catch(() => uitCache().then((r) => { if (!klaar) { klaar = true; clearTimeout(timer); resolve(r || Response.error()); } }));
    })
  );
});
