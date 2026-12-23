// jumpstart-3d: offline. The hosted site's service worker: keeps the page, the app, the worker, the geometry engine and the helper pages on this computer, so the next visit opens at once and works without a connection.
// Never remove sw.js from the site: a 404 on the update check keeps the old worker serving its cache forever; to retire it, publish a sw.js that calls self.registration.unregister().
const VERSION = "b128fb6d09"; // build.mjs replaces this line with a hash of the files below, the fonts and the helper pages
const CACHE = "jumpstart-3d-" + VERSION;
const FILES = ["./", "app.js", "worker.js", "occt-gz.wasm"];
const FONTS = ["fonts/barlow-condensed-500.woff2","fonts/barlow-condensed-600.woff2","fonts/barlow-condensed-700.woff2","fonts/chakra-petch-500.woff2","fonts/chakra-petch-600.woff2","fonts/chakra-petch-700.woff2","fonts/ibm-plex-mono-400.woff2","fonts/ibm-plex-mono-500.woff2","fonts/ibm-plex-sans-400.woff2","fonts/ibm-plex-sans-500.woff2","fonts/ibm-plex-sans-600.woff2","fonts/ibm-plex-sans-condensed-500.woff2","fonts/ibm-plex-sans-condensed-600.woff2"]; // build.mjs puts the font files (fonts/*.woff2) here: offline, the page keeps its own lettering
const HELPERS = ["helpers/chisel.html","helpers/flexigen.html","helpers/meshstep.html","helpers/helper-three.html","helpers/fonts_more.js","laser-J37XIJVZ.js","chunk-NX4KKWH4.js","chunk-SXD2WSLT.js","store-SGNXOT45.js","academy-Y7CHR3D6.js","chunk-Y36DGGWD.js","chunk-BVNYTUUV.js","beamcode-MTVTHJ6S.js","chunk-5GNVVDXU.js","chunk-AC7JCQ76.js","chunk-H2TMZF7R.js","chunk-YRIBHFJB.js","chunk-SEPMSKHG.js","chunk-FTHQEW5O.js","chunk-73JVUH2N.js","chunk-DPEXYVG7.js","chunk-BTNPSXHL.js","chunk-CCCORPJV.js"]; // build.mjs puts the helper files saved at install (helpers/*, mode "precache") here: the app fetches them on first use, so they must be here for offline use
const ON_USE = ["helpers/floorplan.html","helpers/dowelforge.html","helpers/layerscape.html","helpers/pose_model.txt","helpers/tfjs_esm.txt","helpers/gameplayer.bundle.txt","helpers/neon.html","helpers/fonts/poppins.txt","helpers/fonts/roboto.txt","helpers/fonts/opensans.txt","helpers/fonts/raleway.txt","helpers/fonts/worksans.txt","helpers/fonts/rubik.txt","helpers/fonts/exo2.txt","helpers/fonts/kanit.txt","helpers/fonts/barlow.txt","helpers/fonts/inter.txt","helpers/fonts/firasans.txt","helpers/fonts/josefinsans.txt","helpers/fonts/passionone.txt","helpers/fonts/paytoneone.txt","helpers/fonts/bowlbyone.txt","helpers/fonts/teko.txt","helpers/fonts/rajdhani.txt","helpers/fonts/saira.txt","helpers/fonts/chakrapetch.txt","helpers/fonts/racingsans.txt","helpers/fonts/fugaz.txt","helpers/fonts/changa.txt","helpers/fonts/quicksand.txt","helpers/fonts/comfortaa.txt","helpers/fonts/mplusround.txt","helpers/fonts/sniglet.txt","helpers/fonts/dynapuff.txt","helpers/fonts/grandstander.txt","helpers/fonts/gluten.txt","helpers/fonts/coiny.txt","helpers/fonts/mochiy.txt","helpers/fonts/concert.txt","helpers/fonts/gorditas.txt","helpers/fonts/bubblegum.txt","helpers/fonts/satisfy.txt","helpers/fonts/greatvibes.txt","helpers/fonts/kaushan.txt","helpers/fonts/yellowtail.txt","helpers/fonts/cookie.txt","helpers/fonts/courgette.txt","helpers/fonts/indieflower.txt","helpers/fonts/gochihand.txt","helpers/fonts/patrickhand.txt","helpers/fonts/comicneue.txt","helpers/fonts/gloria.txt","helpers/fonts/amatic.txt","helpers/fonts/architect.txt","helpers/fonts/schoolbell.txt","helpers/fonts/justhand.txt","helpers/fonts/rocksalt.txt","helpers/fonts/chicle.txt","helpers/fonts/freckle.txt","helpers/fonts/merriweather.txt","helpers/fonts/playfair.txt","helpers/fonts/lora.txt","helpers/fonts/bitter.txt","helpers/fonts/zillaslab.txt","helpers/fonts/arvo.txt","helpers/fonts/garamond.txt","helpers/fonts/oldstandard.txt","helpers/fonts/bevan.txt","helpers/fonts/yeseva.txt","helpers/fonts/diplomata.txt","helpers/fonts/holtwood.txt","helpers/fonts/patua.txt","helpers/fonts/spacemono.txt","helpers/fonts/robotomono.txt","helpers/fonts/sharetech.txt","helpers/fonts/vt323.txt","helpers/fonts/silkscreen.txt","helpers/fonts/majormono.txt","helpers/fonts/wallpoet.txt","helpers/fonts/iceland.txt","helpers/fonts/gugi.txt","helpers/fonts/shrikhand.txt","helpers/fonts/righteous.txt","helpers/fonts/fascinate.txt","helpers/fonts/faster.txt","helpers/fonts/knewave.txt","helpers/fonts/sigmar.txt","helpers/fonts/bagelfat.txt","helpers/fonts/rubikbubbles.txt","helpers/fonts/rubikmono.txt","helpers/fonts/nosifer.txt","helpers/fonts/eater.txt","helpers/fonts/butcherman.txt","helpers/fonts/bigshot.txt","helpers/fonts/lemon.txt","helpers/fonts/boogaloo.txt","helpers/fonts/londrina.txt","helpers/fonts/mysteryquest.txt","helpers/fonts/jollylodger.txt","helpers/fonts/swanky.txt","helpers/fonts/sancreek.txt","helpers/fonts/ewert.txt","helpers/fonts/smokum.txt","helpers/fonts/protestguer.txt","helpers/fonts/grenze.txt","lampcmd-RGFZUBHB.js","gameboardcmd-SXBIKW44.js","marble-J4GFAYHZ.js","scanstudio-OXOXRPAF.js","sketchshapes-IK3R2PZX.js","kitthumbs-VYSBRJ73.js","trophy-4VVU3YZW.js","fitcasecmd-RXFSPRHA.js"]; // build.mjs puts the helper files saved on first use (mode "on-use") here: not part of the install, kept the first time the app fetches them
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
    // "no-cache" as at install: an older build's copy in the browser's HTTP cache must not become this version's. And when the page itself asks for
    // a fresh one (helperpages.js, after a file of another build), the server answers and that is kept; without a connection the saved one stands.
    const fresh = req.cache === "no-cache" || req.cache === "reload";
    e.respondWith(caches.match(key, { cacheName: CACHE }).then((hit) => (hit && !fresh ? hit : fetch(req, { cache: "no-cache" }).then((res) => {
      if (res.ok && res.status === 200) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))); }
      return res;
    }, (err) => { if (hit) return hit; throw err; }))));
    return;
  }
  if (!urls().includes(key)) return; // og-image.png, sw.js itself: the network as usual
  e.respondWith(caches.match(key, { cacheName: CACHE }).then((hit) => hit || fetch(req)));
});
