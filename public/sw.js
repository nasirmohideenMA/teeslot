// TeeSlot service worker. It caches nothing and does not touch page loads: every page goes straight to
// the network, so the installed app can never be held on its start screen by the service worker.
// (An earlier version routed page loads through here to show an offline notice; that was removed.)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
