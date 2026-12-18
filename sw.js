// Service worker: cache da shell da app (HTML/CSS/JS/dados locais) para
// abrir rapido e funcionar offline a partir da segunda visita.
// Streams de audio e tiles de mapa NAO sao cacheados (cross-origin/rede).
const CACHE = "arw-v1";
const CORE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "logo-pin.svg",
  "css/styles.css",
  "data/countries.geo.json",
  "js/main.js",
  "js/i18n.js",
  "js/globe.js",
  "js/countryMap.js",
  "js/radioApi.js",
  "js/player.js",
  "js/storage.js",
  "js/ui.js",
  "js/fallbackStations.js",
  "js/countryCentroids.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting())
      .catch(() => {})
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(e.request).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone)).catch(() => {});
        }
        return res;
      }).catch(() => (e.request.mode === "navigate" ? caches.match("index.html") : undefined));
    })
  );
});
