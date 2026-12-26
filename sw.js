// Macht die Seite offline nutzbar und schaltet mehrere Rechenkerne für die Texterkennung frei (COOP/COEP).
importScripts("./version.js"); // Versionsnummer dort erhöhen, sonst behalten Geräte die alten Dateien
const VERSION = `v${self.APP_VERSION.number}`, BIG = "modelle-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== VERSION && name !== BIG) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(/\/(models|vendor)\//.test(url.pathname) ? BIG : VERSION);
    const cached = await cache.match(url.pathname);
    if (cached) return cached;
    const response = await fetch(e.request, { cache: "no-cache" });
    if (response.status !== 200) return response;
    const headers = new Headers(response.headers);
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    const isolated = new Response(response.body, { status: 200, headers });
    e.waitUntil(cache.put(url.pathname, isolated.clone()).catch(() => {})); // voller Speicher darf das Laden nicht verhindern
    return isolated;
  })());
});
