// PWA stage 2. Does ONE thing: shows /offline.html when a page cannot be reached.
// Nothing else is ever stored on the phone: no pages, no API answers, no files (personal data).
// To retire it, ship a version whose "activate" deletes the caches and calls registration.unregister().
const CACHE = "taskflow-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return; // uploads, live streams and API calls go straight to the network
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(OFFLINE)) ?? Response.error()));
});
