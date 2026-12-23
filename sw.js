/* DropNote – keeps the app itself on the tablet, so that it opens without internet. Only used when DropNote comes from a web address.
   Your songs and PDFs are not here: the browser keeps those separately, and nothing in this file touches them.
   tools/tablet-copy.mjs puts a new version in the line below each time the app has changed. The tablet then fetches everything again. */
const VERSION = "3f99e2388090";
const FILES = ["./", "manifest.webmanifest", "DropNote.svg", "Icons/icon-192.png", "Icons/icon-512.png", "Icons/icon-full.png", "fonts/Figtree.woff2",
  "setup.js", "music.js", "symbols.js", "sound.js", "options.js", "songfile.js", "readsheet.js", "shiftsheet.js", "pdfpage.js", "pdfreader.js", "cutsheet.js", "fullpage.js", "app.js", "offline.js"];
const store = "dropnote-app " + VERSION;

self.addEventListener("install", e => e.waitUntil(caches.open(store).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))));      // all of it, or the old version stays
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n.startsWith("dropnote-app ") && n !== store).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "use the new version") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(store).then(c => c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true })).then(found => found || fetch(e.request)));
});
