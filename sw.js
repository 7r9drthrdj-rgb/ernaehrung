// Offline-Fähigkeit: App-Dateien werden beim ersten Öffnen gespeichert.
// Strategie: sofort aus dem Speicher antworten, im Hintergrund aktualisieren
// Gelöscht werden nur eigene alte Speicher, die Seite habits/ hat ihren eigenen.
// → funktioniert ohne Netz, Updates erscheinen beim übernächsten Öffnen.
const CACHE = "ernaehrung-v2";
const ASSETS = ["./", "index.html", "app.js", "core.js", "food.js", "gymview.js", "calc.js", "logic.js", "gym.js", "store.js", "habitstore.js", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("ernaehrung-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      return cached || (await network) || new Response("Offline und nicht im Speicher", { status: 503 });
    })
  );
});
