/* Wakes when knocked, asks our own site what it was about, and shows that. It keeps no pages
   and catches no requests: old money on a screen is worse than none. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function news() {
  try {
    const res = await fetch("/api/push?news", {
      credentials: "same-origin", cache: "no-store", headers: { "X-Pennywise": "news" },
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    return res.ok ? (await res.json()).news : [];
  } catch {
    return [];
  }
}

// a browser wants something shown for every knock, even with nothing to say
async function show() {
  const items = await news();
  const said = items.length ? items : [{ title: "Pocketpenny", body: "Something happened in your account.", to: "/app" }];
  await Promise.all(said.map((n) => self.registration.showNotification(n.title, {
    body: n.body, icon: "/icon.png", badge: "/icon.png", tag: n.at ? String(n.at) : "pennywise", data: { to: n.to },
  })));
}
self.addEventListener("push", (e) => e.waitUntil(show()));

async function go(to) {
  let url = new URL(to || "/app", self.location.origin);
  if (url.origin !== self.location.origin) url = new URL("/app", self.location.origin);
  const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (open) {
    try {
      const front = await open.focus();
      if (front.url === url.href || (await front.navigate(url.href))) return;
    } catch {
      // not a window we may steer, so a new one
    }
  }
  await self.clients.openWindow(url.href);
}
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(go(e.notification.data && e.notification.data.to));
});
