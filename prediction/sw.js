// The booth's offline cache lived here until 7 Dec 2026. The whole site now has one, at the root
// (../sw.js). This one only removes itself from browsers that still have it; it caches nothing.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => { e.waitUntil(self.registration.unregister()); });
