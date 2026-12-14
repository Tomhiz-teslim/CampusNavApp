// public/sw.js — CampusNav background worker: shows message notifications
// and the red number on the home-screen icon. It does not cache anything.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) {}
  const title = d.title || "CampusNav";
  const options = {
    body: d.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: d.tag || "campusnav",
    renotify: true,
    data: { url: d.url || "/home" },
  };
  event.waitUntil((async () => {
    if (typeof d.badge === "number" && self.navigator && self.navigator.setAppBadge) {
      try {
        if (d.badge > 0) await self.navigator.setAppBadge(d.badge);
        else await self.navigator.clearAppBadge();
      } catch (e) {}
    }
    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/home", self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if ("focus" in w) { await w.focus(); return; }
    }
    await self.clients.openWindow(url);
  })());
});