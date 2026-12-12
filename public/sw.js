// TeeSlot service worker: lets phones install the app. It caches nothing (member pages are private and live);
// when the phone is offline a page load shows a short notice instead of the browser's error page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(
    fetch(e.request).catch(
      () =>
        new Response(
          '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>' +
            '<body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center;color:#333">' +
            "<h1 style=\"font-size:1.25rem\">You are offline</h1><p>Check your connection, then try again.</p>" +
            '<button onclick="location.reload()" style="margin-top:1rem;padding:.75rem 1.5rem;border-radius:.75rem;border:0;background:#1f6f43;color:#fff;font-size:1rem">Try again</button>',
          { headers: { "content-type": "text/html; charset=utf-8" } },
        ),
    ),
  );
});
