// Macht die Seite offline nutzbar und schaltet mehrere Rechenkerne für die Texterkennung frei (COOP/COEP).
importScripts("./version.js"); // Versionsnummer dort erhöhen, sonst behalten Geräte die alten Dateien
const VERSION = `v${self.APP_VERSION.number}`, BIG = "modelle-v1", PICTURES = "kartenbilder-v1";

/** Lädt zuerst alles, was die bisherige Version benutzt hat, und was die neuen Dateien einbinden. Bricht das ab, bleibt die alte Version vollständig und startet weiter, auch ohne Netz. */
async function prepare() {
  const used = new Set(); for (const name of await caches.keys()) if (/^v[\d.]+$/.test(name) && name !== VERSION) for (const r of await (await caches.open(name)).keys()) used.add(new URL(r.url).pathname);
  if (!used.size) return; // erster Besuch: Die Seite lädt gerade selbst
  const cache = await caches.open(VERSION), open = [...used], work = async () => {
    for (let path; path = open.pop();) {
      const response = await fetch(path, { cache: "no-cache" }); if (response.status === 404) continue; if (response.status !== 200) throw new Error(`${path}: ${response.status}`);
      if (path.endsWith(".js")) for (const [, next] of (await response.clone().text()).matchAll(/^import\s[^"']*["'](\.[^"']+)["']/gm)) { const at = new URL(next, location.origin + path).pathname; if (!used.has(at) && !/\/(models|vendor)\//.test(at)) { used.add(at); open.push(at); } }
      await cache.put(path, shielded(response));
    }
  };
  await Promise.all([1, 2, 3, 4].map(work));
}
function shielded(response) {
  const headers = new Headers(response.headers); headers.set("Cross-Origin-Opener-Policy", "same-origin"); headers.set("Cross-Origin-Embedder-Policy", "require-corp"); headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(response.body, { status: 200, headers });
}
self.addEventListener("install", e => e.waitUntil(prepare().then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== VERSION && name !== BIG && name !== PICTURES) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && ["assets.tcgdex.net", "images.scrydex.com"].includes(url.hostname) && e.request.mode === "cors") {
    e.respondWith((async () => { // Kartenbilder der Sammlung auch offline
      const cache = await caches.open(PICTURES), cached = await cache.match(url.href);
      if (cached) return cached;
      const response = await fetch(e.request);
      if (response.status === 200) e.waitUntil(cache.put(url.href, response.clone()).catch(() => {}));
      return response;
    })());
    return;
  }
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(/\/(models|vendor)\//.test(url.pathname) ? BIG : VERSION);
    const cached = await cache.match(url.pathname);
    if (cached) return cached;
    const response = await fetch(e.request, { cache: "no-cache" });
    if (response.status !== 200) return response;
    const isolated = shielded(response);
    e.waitUntil(cache.put(url.pathname, isolated.clone()).catch(() => {})); // voller Speicher darf das Laden nicht verhindern
    return isolated;
  })());
});
