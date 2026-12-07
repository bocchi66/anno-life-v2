// Offline-safe service worker: enables installability without ever serving
// stale application code. Everything is network-first with no caching layer.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Intentionally empty: let the browser use the network directly.
});
