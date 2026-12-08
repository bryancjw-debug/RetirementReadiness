const CACHE = "retirementreadiness-shell-b76411684963";
const PREFIX = "retirementreadiness-shell-";
const SHELL = ["./assets/charts-EJ_F0YH-.js","./assets/excelExport-DlDNbwHQ.js","./assets/index-4xucrUzZ.js","./assets/index-DToe92H2.css","./assets/singapore-retirement-lifestyle-hero-DeLDF0JQ.jpg","./assets/singapore-retirement-night-wiX2RRtY.webp","./assets/singapore-waterfront-maltipoos-04O35OrO.webp","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/maskable-512.png","./index.html","./manifest.webmanifest","./pwa.css","./pwa.js"];
const allowed = new Set(SHELL.map(path => new URL(path, self.registration.scope).href));
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(new URL(path, self.registration.scope).href, { cache: "reload" }))))));
self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener("message", event => { if (event.data?.type === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  const canonical = new URL(url.pathname, url.origin).href;
  if (event.request.mode !== "navigate" && !allowed.has(canonical)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = event.request.mode === "navigate" ? new URL("index.html", self.registration.scope).href : canonical;
    // Keep HTML and scripts from the same release until the user accepts an update.
    const cached = await cache.match(key);
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      if (response.ok && response.type === "basic") await cache.put(key, response.clone());
      return response;
    } catch {
      return (await cache.match(key)) || Response.error();
    }
  })());
});
