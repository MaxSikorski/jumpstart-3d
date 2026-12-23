// Builds JumpStart 3D from the readable source in src/ into:
//   docs/                  the GitHub Pages site (app, worker and kernel as separate files)
//   dist/jumpstart-3d.html one self-contained file, works offline from disk
//
//   npm install   (once; installs the pinned esbuild)
//   node build.mjs
//
// This is the author's app/dist.sh + app/standalone.py from the v2.0 source
// release, written in Node. The helper pages (src/flexigen.html,
// src/meshstep.html, src/chisel.html) are committed already built (the site fetches them from docs/helpers/; the single file has them inline); see
// tools/helpers/README.md to regenerate them.

import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, statSync, readdirSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";
import { build } from "esbuild";
import { createHash } from "node:crypto"; // jumpstart-3d: offline
import { gzipSize, checkBudget } from "./tools/size-budget.mjs"; // jumpstart-3d: size budget
import { HELPER_FILES, STAMP, helpersId, helperLists, fillHelperSlots, splitFonts } from "./tools/helper-files.mjs"; // jumpstart-3d: helper pages load on demand

const root = new URL(".", import.meta.url).pathname;
const src = join(root, "src");
const tp = join(root, "third_party");
const docs = join(root, "docs");
const dist = join(root, "dist");
const out = join(root, "build");

const alias = {
  replicad: join(tp, "replicad/src/index.ts"),
  "replicad/shape-functions": join(tp, "replicad/src/shapeFunctions/index.ts"),
  "opentype.js": join(tp, "opentype.js/dist/opentype.module.js"),
  flatbush: join(tp, "flatbush/index.js"),
  flatqueue: join(tp, "flatqueue/index.js"),
  "manifold-3d": join(tp, "manifold-3d/index.js"),
  "replicad-opencascadejs": join(tp, "replicad-opencascadejs/dist/replicad_single.js"),
  three: join(tp, "three/build/three.module.js"),
};
const common = { bundle: true, minify: true, legalComments: "eof", target: "es2020", alias, logLevel: "warning" };

const wasm = join(src, "occt-gz.wasm");
const wasmSize = statSync(wasm).size; // the loading bar's total

// jumpstart-3d: CAM Studio's worker (src/camworker.js) must be built from the current camworker.js and camcore.js. The author's dist.sh writes it to src/camworker.bundle.txt first; we bundle it in memory and hand it to the app as that import, so a stale file in src/ can never win (it is gitignored).
const { outputFiles: [camWorker] } = await build({ ...common, entryPoints: [join(src, "camworker.js")], format: "iife", legalComments: "none", write: false });
const camWorkerPlugin = { name: "camworker", setup(b) {
  b.onResolve({ filter: /camworker\.bundle\.txt$/ }, () => ({ path: "camworker.bundle.txt", namespace: "camworker" }));
  b.onLoad({ filter: /.*/, namespace: "camworker" }, () => ({ contents: camWorker.text, loader: "text" }));
} };

// jumpstart-3d: helper pages load on demand. The files below (in src/) are not part of the site's app.js: that build gets them as empty
// strings, and they are written to docs/helpers/ for src/helperpages.js to fetch the first time one is needed (src/sw.js saves them for
// offline). The single file's app.js keeps them inline. To add a page or data file, list it in tools/helper-files.mjs and in src/helperpages.js.
// Any file type: both builds import them as text, so src/helperpages.js always gets a string (the caller parses it).
// Each file in docs/helpers/ starts with a "js3d-build:<id>" line; the id is also built into the site's app.js, so a page that finds a
// helper file of another version (a release went live while it was open) says so instead of mixing versions.
const HELPERS_ID = helpersId((f) => readFileSync(join(src, f)));
const helperRealPaths = new Set(Object.keys(HELPER_FILES).map((n) => realpathSync(join(src, n)))); // esbuild hands over real paths, so a symlinked checkout (macOS /tmp) must match too
// jumpstart-3d: the extra Text fonts (src/fonts_more.js, kept as the JumpStart original has it): 42 stay one precached helper file, each of
// the other 98 is a file of its own in docs/helpers/fonts/, fetched the first time a text uses it. The app gets the list of names
// (__MORE_FONTS__); the single file has the whole fonts_more.js inline, so there every font comes from it.
const moreFonts = splitFonts(readFileSync(join(src, "fonts_more.js"), "utf8"));
const fontList = (inline) => JSON.stringify(inline ? moreFonts.list.map((f) => ({ ...f, file: "fonts_more.js" })) : moreFonts.list);
const helperImports = (inline) => ({ name: "helper-files", setup(b) {
  b.onLoad({ filter: /./ }, (a) => helperRealPaths.has(a.path) ? { contents: inline ? readFileSync(a.path, "utf8") : "", loader: "text" } : undefined);
} });

rmSync(out, { recursive: true, force: true });
const appBuild = { ...common, entryPoints: [join(src, "app.js")], format: "esm", loader: { ".html": "text" } };
const wasmParts = JSON.stringify([{ url: "occt-gz.wasm", gz: true, size: wasmSize }]);
const siteBuild = await build({ ...appBuild, outdir: out, splitting: true, chunkNames: "[name]-[hash]", metafile: true, plugins: [camWorkerPlugin, helperImports(false)], define: { __WASM_PARTS__: wasmParts, __HELPERS_ID__: JSON.stringify(HELPERS_ID), __MORE_FONTS__: fontList(false) } }); // the site
await build({ ...appBuild, outfile: join(out, "app.single.js"), plugins: [camWorkerPlugin, helperImports(true)], define: { __WASM_PARTS__: wasmParts, __HELPERS_ID__: '""', __MORE_FONTS__: fontList(true) } }); // the single file: helper pages inline, nothing to check
await build({ ...common, entryPoints: [join(src, "worker.js")], format: "esm", outfile: join(out, "worker.js"), external: ["node:*"] });
await build({ ...common, entryPoints: [join(src, "worker.js")], format: "iife", outfile: join(out, "worker.iife.js"), external: ["node:*"],
  logOverride: { "empty-import-meta": "silent" } }); // the loader's import.meta.url is never used in the single file

const read = (p) => readFileSync(p, "utf8");
const shell = read(join(src, "index.html"));
const appTag = '<script type="module" src="app.js"></script>\n';
if (!shell.includes(appTag)) throw new Error("src/index.html is missing the app.js script tag");
// jumpstart-3d: a manifest belongs to the hosted site, not the single file
const manifestLink = '<link rel="manifest" href="manifest.webmanifest">';
if (!shell.includes(manifestLink)) throw new Error('src/index.html is missing href="manifest.webmanifest"');
// jumpstart-3d: tab icons inline in the single file (the site links them as files)
const icons = [["favicon.svg", "image/svg+xml"], ["favicon-32.png", "image/png"], ["apple-touch-icon.png", "image/png"]];
const appIcons = ["icon-192.png", "icon-512.png"];
const dataUri = (f, mime) => "data:" + mime + ";base64," + readFileSync(join(src, f)).toString("base64");
for (const [f] of icons) if (!shell.includes('href="' + f + '"')) throw new Error('src/index.html is missing href="' + f + '"');
const app = read(join(out, "app.js"));
const appSingle = read(join(out, "app.single.js"));
const worker = read(join(out, "worker.iife.js"));
for (const s of [app, appSingle, worker]) if (/<\/script/i.test(s)) throw new Error("a bundle contains </script>, which would end the inline block");

// jumpstart-3d: size budget. The gzipped app may grow 5 % over size-budget.json; node build.mjs --bump-budget records a deliberate growth.
const budgetFile = join(root, "size-budget.json");
// jumpstart-3d: count shared chunks with the entry script so splitting cannot hide startup growth.
const siteModules = new Map(Object.entries(siteBuild.metafile.outputs).map(([file, info]) => [basename(file), info.imports]));
const startupModules = new Set();
function addStartupModule(file) {
  if (startupModules.has(file)) return;
  startupModules.add(file);
  for (const dep of siteModules.get(file)) if (!dep.external && dep.kind !== "dynamic-import") addStartupModule(basename(dep.path));
}
addStartupModule("app.js");
// jumpstart-3d: big extras load on first use, never at startup: Marble Run Maker, and from the JumpStart original 3.0.8.4-3.0.8.62
// Scan Studio, the shape library's picture sheet (kitthumbs.js, ~195 KB gzipped) and Send to Class Quest's code stream (beamcode.js).
// Each must be its own dynamic-import chunk outside startup. The service worker saves the big ones the first time they are fetched (on-use);
// jumpstart-3d: the small Academy window and code stream are saved at install instead (lazy-precache): Send to Class Quest is sold as
// working with no internet, and a first visit (before the service worker controls the page) would never keep an on-use chunk.
const lazyModule = (name, what) => {
  const f = [...siteModules.keys()].find((x) => x.startsWith(name + "-") && /^[a-z]+-[A-Za-z0-9_]+\.js$/.test(x));
  if (!f || startupModules.has(f)) throw new Error(what + " must load only when opened (src/" + name + ".js must be a dynamic import only)");
  return f;
};
const onUseModules = [lazyModule("marble", "Marble Run Maker"), lazyModule("scanstudio", "Scan Studio"), lazyModule("kitthumbs", "The shape library's picture sheet"), // jumpstart-3d: lazy-on-use
  // jumpstart-3d: the makers of the JumpStart original 3.0.8.63-3.0.8.90 (makersload.js opens them; fitcasecmd.js, lampcmd.js and gameboardcmd.js bring
  // fitbox.js, lampmaker.js with lampsim.js, and gameboard.js) and its sketch shapes (sketchshapesload.js)
  lazyModule("trophy", "Trophy Maker"), lazyModule("fitcasecmd", "Fitted Case Maker"), lazyModule("lampcmd", "Lamp Maker"), lazyModule("gameboardcmd", "Gameboard Maker"),
  lazyModule("sketchshapes", "The sketch shapes library")];
const precacheLazyModules = [lazyModule("beamcode", "Send to Class Quest's code stream"), lazyModule("academy", "JumpStart Academy's window")]; // jumpstart-3d: lazy-precache (not at startup, saved at install); academy.js loads from academyprofile.js on first open
// jumpstart-3d: chunks that only on-use extras share (esbuild names them chunk-<hash>.js) wait for first use with them: everything reached
// from app.js without going through an on-use extra is installed, the rest is not
const installedModules = new Set();
(function addInstalled(f) {
  if (installedModules.has(f) || onUseModules.includes(f)) return;
  installedModules.add(f);
  for (const dep of siteModules.get(f)) if (!dep.external) addInstalled(basename(dep.path));
})("app.js");
// jumpstart-3d: code that must not slip into startup even when its own chunk exists: esbuild moves a file that is also imported statically
// into a startup chunk and leaves a stub behind. The QR encoder (qr.js: the Academy's codes, Scan Studio's print sheets), the makers, the sketch shapes' data
const NOT_AT_STARTUP = /(^|\/)src\/(qr|trophy|fitbox|gameboard|lampmaker|lampsim|sketchshapes|sketchshapes_data|sketchshapes_more|shapekit)\.js$/;
for (const [f, info] of Object.entries(siteBuild.metafile.outputs)) {
  const bad = startupModules.has(basename(f)) && Object.keys(info.inputs).find((p) => NOT_AT_STARTUP.test(p) && info.inputs[p].bytesInOutput > 0);
  if (bad) throw new Error(bad + " must load only when used (" + basename(f) + " is loaded at startup)");
}
const appGz = [...startupModules].reduce((n, f) => n + gzipSize(read(join(out, f))), 0);
const stamp = (text) => STAMP + HELPERS_ID + "\n" + text;
const stamped = (f) => stamp(f === "fonts_more.js" ? moreFonts.pack : read(join(src, f))); // jumpstart-3d: helper pages load on demand: the file as docs/helpers/ gets it
// jumpstart-3d: two totals, so growth in one cannot hide in the other's 5 %: the files of docs/helpers/ itself (with the 42 shared fonts), and the
// one-font files of docs/helpers/fonts/ (2.2 MB in all, but a visitor only fetches the fonts a design uses)
const helpersGz = Object.keys(HELPER_FILES).reduce((n, f) => n + gzipSize(stamped(f)), 0);
const fontsGz = [...moreFonts.files.values()].reduce((n, data) => n + gzipSize(stamp(data)), 0);
if (process.argv.includes("--bump-budget")) { writeFileSync(budgetFile, JSON.stringify({ "docs/app.js gzip bytes": appGz, "docs/helpers gzip bytes": helpersGz, "docs/helpers/fonts gzip bytes": fontsGz }, null, 2) + "\n"); console.log("size budget recorded:", appGz, "helpers", helpersGz, "and fonts", fontsGz); }
else {
  let recorded = {};
  try { recorded = JSON.parse(read(budgetFile)); } catch (e) {}
  for (const [label, size] of [["docs/app.js", appGz], ["docs/helpers", helpersGz], ["docs/helpers/fonts", fontsGz]]) {
    const verdict = checkBudget(size, recorded[label + " gzip bytes"], label);
    if (!verdict.ok) throw new Error(verdict.message);
    console.log("size budget ok:", verdict.message);
  }
}

// jumpstart-3d: self-hosted fonts (src/fonts/*.woff2, rules in src/webfonts.css). The site serves docs/fonts/ and the rules sit in index.html; the single file carries the fonts as data: URIs, so neither makes a font request to anyone else.
const fontMarker = '<style id="js3d-fonts"></style>';
if (!shell.includes(fontMarker)) throw new Error('src/index.html is missing ' + fontMarker);
const fontCss = read(join(src, "webfonts.css"));
const fontFiles = readdirSync(join(src, "fonts")).filter((f) => f.endsWith(".woff2"));
for (const f of fontFiles) if (!fontCss.includes("url(fonts/" + f + ")")) throw new Error("src/webfonts.css has no rule for fonts/" + f);
const preloads = [...startupModules].filter((f) => f !== "app.js").map((f) => '<link rel="modulepreload" href="' + f + '">\n').join("");
const siteShell = shell.replace(fontMarker, () => '<style id="js3d-fonts">' + fontCss + "</style>\n" + preloads);
const singleShell = shell.replace(fontMarker, () => '<style id="js3d-fonts">' + fontCss.replace(/url\(fonts\/([^)]+)\)/g, (_, f) => "url(" + dataUri("fonts/" + f, "font/woff2") + ")") + "</style>");

// ---------- site ----------
rmSync(docs, { recursive: true, force: true });
mkdirSync(docs, { recursive: true });
writeFileSync(join(docs, "index.html"), siteShell);
cpSync(join(src, "fonts"), join(docs, "fonts"), { recursive: true });
cpSync(join(root, "LICENSES", "OFL-1.1-fonts.txt"), join(docs, "fonts", "OFL.txt")); // the license travels with the fonts
writeFileSync(join(docs, "app.js"), app);
for (const f of siteModules.keys()) if (f !== "app.js") cpSync(join(out, f), join(docs, f));
mkdirSync(join(docs, "helpers", "fonts"), { recursive: true }); // jumpstart-3d: helper pages load on demand
for (const f of Object.keys(HELPER_FILES)) writeFileSync(join(docs, "helpers", f), stamped(f));
for (const [f, data] of moreFonts.files) writeFileSync(join(docs, "helpers", f), stamp(data)); // jumpstart-3d: one file per on-use font
cpSync(join(out, "worker.js"), join(docs, "worker.js"));
cpSync(wasm, join(docs, "occt-gz.wasm"));
cpSync(join(src, "og-image.png"), join(docs, "og-image.png")); // link-preview card; the meta tags in index.html point here
for (const [f] of icons) cpSync(join(src, f), join(docs, f)); // tab icons; index.html links them
// jumpstart-3d: installable app assets
cpSync(join(src, "manifest.webmanifest"), join(docs, "manifest.webmanifest"));
for (const f of appIcons) cpSync(join(src, f), join(docs, f));
writeFileSync(join(docs, ".nojekyll"), "");
// jumpstart-3d: offline. the site's service worker; its cache name comes from the files it keeps, so every build gets its own cache. Not in the single file.
const swFonts = fontFiles.map((f) => "fonts/" + f); // the fonts are cached too, and part of the cache name
const swLists = helperLists(HELPER_FILES, [...moreFonts.files.keys()]); // jumpstart-3d: helper pages load on demand: "precache" ones are saved once the engine is ready, "on-use" ones the first time they are fetched
for (const f of siteModules.keys()) {
  if (f === "app.js") continue;
  // Existing modules remain available offline. The on-use extras (Marble Run Maker, Scan Studio, kit pictures, the new makers) and the chunks only they share are cached on first open; the lazy-precache ones (Academy window, code stream) at install with the rest.
  (installedModules.has(f) ? swLists.precache : swLists.onUse).push(f); // jumpstart-3d: on-use extras
}
const swHelpers = [...swLists.precache, ...swLists.onUse]; // all of them are part of the cache name
const swVersion = createHash("sha256").update(Buffer.concat(["index.html", "app.js", "worker.js", "occt-gz.wasm", ...swFonts, ...swHelpers].map((f) => readFileSync(join(docs, f))))).digest("hex").slice(0, 10);
const swSource = read(join(src, "sw.js"));
if (!swSource.includes('const VERSION = "dev";')) throw new Error('src/sw.js is missing the line const VERSION = "dev";');
if (!swSource.includes("const FONTS = [];")) throw new Error('src/sw.js is missing the line const FONTS = [];');
writeFileSync(join(docs, "sw.js"), fillHelperSlots(swSource.replace('const VERSION = "dev";', () => `const VERSION = "${swVersion}";`).replace("const FONTS = [];", () => "const FONTS = " + JSON.stringify(swFonts) + ";"), swLists));

// ---------- single file ----------
mkdirSync(dist, { recursive: true });
const wasmB64 = readFileSync(wasm).toString("base64");
// Replacement callbacks everywhere: a replacement *string* would interpret "$'" and "$$" inside the code.
let single = singleShell.replace(
  appTag,
  () =>
    '<script type="text/plain" id="wp-worker-src">' + worker + "</script>\n" +
    '<script type="text/plain" id="wp-occt">' + wasmB64 + "</script>\n" +
    '<script type="module">' + appSingle + "</script>\n"
);
for (const [f, mime] of icons) single = single.replace('href="' + f + '"', () => 'href="' + dataUri(f, mime) + '"');
single = single.replace(manifestLink, () => ""); // jumpstart-3d: a web manifest cannot be used from file://
writeFileSync(join(dist, "jumpstart-3d.html"), single);

const mb = (n) => (n / 1048576).toFixed(2) + " MB";
console.log("docs/app.js:", mb(app.length), " docs/worker.js:", mb(statSync(join(docs, "worker.js")).size), " docs/occt-gz.wasm:", mb(wasmSize));
for (const f of onUseModules) console.log(f.replace(/-[^-]+$/, "") + " (on use):", gzipSize(read(join(docs, f))), "bytes gzipped"); // jumpstart-3d: on-use extras
for (const f of precacheLazyModules) console.log(f.replace(/-[^-]+$/, "") + " (on use, saved at install):", gzipSize(read(join(docs, f))), "bytes gzipped"); // jumpstart-3d: lazy-precache
console.log("dist/jumpstart-3d.html:", mb(Buffer.byteLength(single)), " (fonts inlined: " + mb(Buffer.byteLength(singleShell) - Buffer.byteLength(siteShell)) + ")");
console.log("docs/sw.js:", swVersion); // jumpstart-3d: offline
