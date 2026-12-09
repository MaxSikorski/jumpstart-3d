// jumpstart-3d: offline. The hosted site's service worker: keeps the page, the app, the worker, the geometry engine and the helper pages on this computer, so the next visit opens at once and works without a connection.
// Never remove sw.js from the site: a 404 on the update check keeps the old worker serving its cache forever; to retire it, publish a sw.js that calls self.registration.unregister().
const VERSION = "a78f215727"; // build.mjs replaces this line with a hash of the files below, the fonts and the helper pages
const CACHE = "jumpstart-3d-" + VERSION;
const FILES = ["./", "app.js", "worker.js", "occt-gz.wasm"];
const FONTS = ["fonts/barlow-condensed-500.woff2","fonts/barlow-condensed-600.woff2","fonts/barlow-condensed-700.woff2","fonts/chakra-petch-500.woff2","fonts/chakra-petch-600.woff2","fonts/chakra-petch-700.woff2","fonts/ibm-plex-mono-400.woff2","fonts/ibm-plex-mono-500.woff2","fonts/ibm-plex-sans-400.woff2","fonts/ibm-plex-sans-500.woff2","fonts/ibm-plex-sans-600.woff2","fonts/ibm-plex-sans-condensed-500.woff2","fonts/ibm-plex-sans-condensed-600.woff2"]; // build.mjs puts the font files (fonts/*.woff2) here: offline, the page keeps its own lettering
const HELPERS = ["helpers/chisel.html","helpers/flexigen.html","helpers/meshstep.html","helpers/helper-three.html","helpers/fonts_more.js","store-VJH6KWPX.js","academy-IGS7BA54.js","chunk-N6CCDMOY.js","beamcode-WATG2TL3.js","laser-KSRIYRCA.js","chunk-237QQXKG.js","chunk-TAMU3FKS.js","chunk-QA7GDCJT.js","chunk-WVBZMNDN.js","chunk-WSCCLFQI.js","chunk-UFSZJ7JO.js","chunk-Z4TPQCNV.js","chunk-2JV3QE23.js"]; // build.mjs puts the helper files saved at install (helpers/*, mode "precache") here: the app fetches them on first use, so they must be here for offline use
const ON_USE = ["helpers/floorplan.html","helpers/layerscape.html","helpers/pose_model.txt","helpers/tfjs_esm.txt","helpers/gameplayer.bundle.txt","helpers/neon.html","kitthumbs-GBOLA2PV.js","marble-IYGSIHHQ.js","scanstudio-JZQETROB.js"]; // build.mjs puts the helper files saved on first use (mode "on-use") here: not part of the install, kept the first time the app fetches them
const urls = () => FILES.concat(FONTS, HELPERS).map((f) => new URL(f, self.registration.scope).href);
const onUse = () => ON_USE.map((f) => new URL(f, self.registration.scope).href);
self.addEventListener("install", (e) => {
  self.skipWaiting();
  // "no-cache": revalidate against the browser's HTTP cache (Pages answers 304 with no body for files just downloaded)
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(urls().map((u) => new Request(u, { cache: "no-cache" })))));
});
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((keys) =>
  Promise.all(keys.filter((k) => k.startsWith("jumpstart-3d-") && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url), scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin) return; // chat model APIs: untouched (the agent WebSocket never reaches a service worker)
  let key = url.origin + url.pathname; // a query string (link previews) does not matter
  if (req.mode === "navigate" && key === scope.href + "index.html") key = scope.href;
  if (onUse().includes(key)) { // saved into this version's cache the first time it arrives whole
    e.respondWith(caches.match(key, { cacheName: CACHE }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.status === 200) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))); }
      return res;
    })));
    return;
  }
  if (!urls().includes(key)) return; // og-image.png, sw.js itself: the network as usual
  e.respondWith(caches.match(key, { cacheName: CACHE }).then((hit) => hit || fetch(req)));
});
