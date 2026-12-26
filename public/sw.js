// Shows /offline.html when a page cannot be reached, and the push messages (below).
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

// Push (stage 3): the server sends a title, a link inside this site and the unread count; no personal text.
const inSite = (link) => (typeof link === "string" && /^\/(?![/\\])/.test(link) ? link : "/notifications");
self.addEventListener("push", (event) => {
  let m = {};
  try { m = event.data.json(); } catch { /* still show something: a silent push can cost the permission */ }
  const link = inSite(m.link);
  event.waitUntil(Promise.all([
    self.registration.showNotification(typeof m.title === "string" && m.title ? m.title : "Шинэ мэдэгдэл", {
      icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", lang: "mn", data: { link },
      tag: link, renotify: true, // a newer message about the same page replaces the older one
    }),
    typeof m.unread === "number" && self.navigator.setAppBadge ? self.navigator.setAppBadge(m.unread).catch(() => {}) : null,
  ]));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = inSite(event.notification.data?.link);
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window" }); // only pages this worker controls
    if (open) {
      try { await open.focus(); await open.navigate(link); return; } catch { /* a page being closed */ }
    }
    await self.clients.openWindow(link);
  })());
});
