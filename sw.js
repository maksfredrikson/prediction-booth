// The offline cache used to live here, for the whole site. Since 6 Dec 2026 the Prediction Booth
// is under prediction/ with its own (prediction/sw.js). This one only removes itself from browsers
// that still have it; it caches nothing.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => { e.waitUntil(self.registration.unregister()); });
