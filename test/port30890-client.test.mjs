// The JumpStart original 3.0.8.90 port, the page's side (Node, no browser): the chat that comes in a design file, a finger that slides a
// little, JS3D.ready and the Import card with several engines, and the fonts the Neon Sign Builder loads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { bridge } from "./bridgenode.mjs";

const gone = new Set(); // files whose first address fails, as after a lost connection (lazyload.js)
registerHooks({
  load: (url, ctx, next) => { if ([...gone].some((f) => url.endsWith(f))) throw new Error("Failed to fetch dynamically imported module: " + url); return next(url, ctx); },
});
registerHooks({ // the helper pages are text that esbuild builds in; here they are not needed
  load: (url, ctx, next) => (/\.(html|txt)$|\/fonts_more\.js$/.test(url) ? { format: "module", source: 'export default "";', shortCircuit: true } : next(url, ctx)),
});

const { savedChat } = await import("../src/chatbuilder.js");
const { Viewport } = await import("../src/viewport.js");
const { initStepProgress } = await import("../src/stepprogress.js");

test("a chat from a design file: who said what, at a sane length, and no buttons", () => {
  const msgs = [{ r: "u", t: "a mug" }, { r: "b", t: "Done", c: ["delete everything"] }, { r: "<img>", t: "x".repeat(5000), more: 1 }, null, 5, { r: "b" }, { t: {} }, { r: "b", t: "", c: 5 }];
  assert.deepEqual(savedChat({ v: 1, msgs }), [{ r: "u", t: "a mug" }, { r: "b", t: "Done" }, { r: "b", t: "x".repeat(2000) }, { r: "b", t: "" }]);
  assert.equal(savedChat({ msgs: Array(5000).fill({ r: "u", t: "a" }) }).length, 400);
  for (const c of [undefined, null, 5, "a", {}, { msgs: "abc" }, { msgs: { length: 3 } }]) assert.deepEqual(savedChat(c), []);
});

// the real pointer code of the viewport on a stand-in canvas: one finger goes down, slides and lifts
function finger(handler) {
  const on = {}, taps = [];
  const vp = Object.assign(Object.create(Viewport.prototype), {
    canvas: { addEventListener: (type, f) => { (on[type] ||= []).push(f); }, focus() {}, setPointerCapture() {} },
    view: { az: 1, el: 0.5, dist: 100, roll: 0, target: { clone: () => ({}), copy() {} } },
    handler: { down: (e) => { taps.push(e.clientX); }, up() {}, ...handler },
    moving() {}, request() {}, updateCamera() {},
  });
  vp.bindInput();
  const send = (type, x) => { for (const f of on[type]) f({ type, pointerType: "touch", pointerId: 1, button: 0, clientX: x, clientY: 100, preventDefault() {} }); };
  return (px) => {
    const az = vp.view.az, before = taps.length;
    send("pointerdown", 100); send("pointermove", 100 + px / 2); send("pointermove", 100 + px); send("pointerup", 100 + px);
    return { tapped: taps.length > before, turned: vp.view.az !== az };
  };
}
const TAP = { tapped: true, turned: false }, SLIDE = { tapped: false, turned: true };
test("a quick finger slide is a tap only where a tap just picks; with a tool in hand it stays a slide", () => {
  const picking = finger({ tapPicks: () => true });
  assert.deepEqual([5, 12, 24, 40].map(picking), [TAP, TAP, TAP, SLIDE]);
  for (const h of [{}, { tapPicks: () => false }]) assert.deepEqual([5, 12, 24, 40].map(finger(h)), [TAP, SLIDE, SLIDE, SLIDE]);
});

test("JS3D.ready waits while only an extra engine is building", async () => {
  let busy = true;
  const { api } = bridge({ kernel: { ready: true, inflight: null, queue: new Map(), building: () => busy } });
  await assert.rejects(api.ready(-1), /timed out/);
  busy = false;
  await api.ready(-1);
});

test("JS3D.export('step') says which body could not be built instead of giving a file without it", async () => {
  let failed = [];
  const projects = { stepBytes: async () => Object.assign(new Uint8Array(3), { failed }) };
  const { api } = bridge({ kernel: { ready: true, inflight: null, queue: new Map() }, projects });
  const id = api.add("box"), scene = api.internals.app.scene;
  scene.views.set(id, { data: {} });
  assert.equal((await api.export("step")).length, 3);
  failed = [id];
  await assert.rejects(api.export("step"), /"[^"]+" could not be built for the STEP file.*opts\.ids/);
});

test("the Import card counts a body that an extra engine builds", (t) => {
  const head = document.head;
  document.head = { append() {} };
  t.after(() => { document.head = head; });
  t.mock.method(document, "getElementById", () => ({ append() {} }));
  const p = initStepProgress({ kernel: { inflight: null, buildingNames: () => [{ id: "b" }] }, scene: { views: new Map() } });
  assert.equal(p.represented(), false);
  p.sessions.set("1", { ids: ["b"] });
  assert.equal(p.represented(), true);
});

test("the Neon Sign Builder loads its own fonts and no others", async () => {
  const { initNeon } = await import("../src/neon.js");
  const asked = [];
  initNeon({ projects: {}, scene: { views: new Map() }, moreFonts: { load: async (keys) => { asked.push(keys); } } });
  await window.__JS3D_NEON_READY__();
  assert.equal(asked.length, 1);
  assert.equal(asked[0]?.length, 12);
  assert(asked[0].includes("pacifico"));
});

// ---- review round 1
const { store, newDoc, bodyKey } = await import("../src/store.js");
const { assetPayload } = await import("../src/meshstore.js");
const { looseKey } = await import("../src/meshcache.js");
const { SceneSync } = await import("../src/scene.js");
const { KernelClient } = await import("../src/kernelClient.js");
const THREE = await import("three");
const b64 = (...bytes) => Buffer.from(bytes).toString("base64");
const TEXT = { t: "prim", kind: "text", p: { text: "Hi", size: 10, h: 2, font: "user-abc12" }, mods: [] };
const withFont = (...bytes) => ({ "font:user-abc12": { kind: "font", name: "Mine", data: b64(...bytes) } });

test("the mesh key of a text says whether its own font is there, and which file it is", async () => {
  const key = async (assets, node = TEXT) => { for (const a of Object.values(assets || {})) await assetPayload(a).pending; return bodyKey(node, { assets }); };
  const without = await key({}), one = await key(withFont(1, 2)), other = await key(withFont(1, 3));
  assert.equal(new Set([without, one, other]).size, 3);
  assert.equal(await key(undefined), without);
  assert.equal(await key(withFont(1, 2)), one, "the same file, the same key on the next visit");
  assert.equal(new Set([without, one, other].map(looseKey)).size, 3, "also in the browser's saved meshes and project files");
  const box = { t: "prim", kind: "box", p: {}, mods: [{ t: "emboss", str: "A", font: "sans" }] };
  assert.equal(await key(withFont(1, 2), box), await key({}, box), "other bodies do not care");
  assert.equal(await key({ "font:user-abc12": { kind: "step", data: b64(1) } }), without, "only what the engine gets as a font");
});

test("a design with its own font, then one that names the same font without it: neither shows the other's text", async (t) => {
  const posted = [], k = new KernelClient({});
  Object.assign(k, { ready: true, disk: false, canAddHelper: () => false, worker: { postMessage: (m) => posted.push(m) } });
  t.after(() => { clearTimeout(k.watchdog); clearTimeout(k.noteTimer); });
  const scene = new SceneSync({ world: new THREE.Group(), request() {} }, k);
  const design = (id, assets) => ({ id, name: id, mode: "beginner", bodies: [{ id: "b", name: "Text", color: "#3366cc", m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], node: structuredClone(TEXT) }], sketches: [], params: [], assets });
  const builds = () => posted.filter((m) => m.type === "build").length;
  const show = async (doc) => { scene.sync(doc); await scene.assetHashes; await new Promise((ok) => setImmediate(ok)); };
  const built = (doc) => { k.meshes.set(doc.bodies[0]._key, { ok: false, error: "a stand-in: has() is true for it" }); k.inflight = null; };
  const a = design("a", withFont(1, 2)), b = design("b", {});
  await show(a);
  assert.equal(builds(), 1, "one build, once the font's content is known");
  built(a);
  await show(b);
  assert.equal(posted.filter((m) => m.type === "dropasset").length, 1);
  assert.equal(builds(), 2, "built for itself");
  built(b);
  await show(a);
  assert.notEqual(a.bodies[0]._key, b.bodies[0]._key);
  assert.deepEqual(posted.filter((m) => m.type === "asset").length, 2, "the font goes to the engine again");
});

// src/sw.js in a stand-in service worker. net: what the server and the browser's HTTP cache would answer
function serviceWorker(net) {
  const on = {}, saved = new Map(), asked = [];
  const cache = { put: async (key, res) => { saved.set(key, await res.text()); }, addAll: async () => {} };
  const caches = { open: async () => cache, keys: async () => [], match: async (key) => (saved.has(key) ? new Response(saved.get(key)) : undefined) };
  const code = readFileSync(new URL("../src/sw.js", import.meta.url), "utf8").replace("const ON_USE = [];", 'const ON_USE = ["helpers/big.txt", "trophy-ABC.js"];');
  vm.runInNewContext(code, { URL, Request, Response, Promise, caches, self: { addEventListener: (type, f) => { on[type] = f; }, registration: { scope: "https://cad.test/" }, skipWaiting() {} },
    fetch: async (req, init) => { const mode = init?.cache ?? req.cache; asked.push([req.url, mode]); return net(mode); } });
  const get = async (file, cache = "default") => {
    let answer; const later = [];
    on.fetch({ request: new Request("https://cad.test/" + file, { cache }), respondWith: (p) => { answer = p; }, waitUntil: (p) => later.push(p) });
    const text = await (await answer).text();
    await Promise.all(later);
    return text;
  };
  return { get, asked, saved };
}
test("offline copies: an old build's file in the browser's cache is never saved as this build's, and a wrong one is replaced when the page asks again", async () => {
  let server = "new";
  const sw = serviceWorker((mode) => { if (!server) throw new TypeError("offline"); return new Response(mode === "no-cache" ? server : "old"); });
  assert.equal(await sw.get("helpers/big.txt"), "new");
  assert.equal(await sw.get("helpers/big.txt"), "new");
  assert.equal(sw.asked.length, 1, "the second time from the saved copy");
  server = "newer";
  assert.equal(await sw.get("helpers/big.txt"), "new");
  assert.equal(await sw.get("helpers/big.txt", "no-cache"), "newer");
  assert.equal(await sw.get("helpers/big.txt"), "newer", "and it is kept");
  server = null;
  assert.equal(await sw.get("helpers/big.txt", "no-cache"), "newer", "no connection: the saved one");
  await assert.rejects(sw.get("trophy-ABC.js"), /offline/);
  server = "code";
  assert.equal(await sw.get("trophy-ABC.js?r=1"), "code", "a second try under a new address (lazyload.js)");
  assert.equal(await sw.get("trophy-ABC.js"), "code", "is the same file");
});

const { lazyModule } = await import("../src/lazyload.js");
test("a first load that fails can be tried again without a reload: under a new address, one import for all callers", async (t) => {
  let status = 0;
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url, o) => { asked.push([url, o.method]); if (!status) throw new TypeError("offline"); return { status }; });
  const load = lazyModule(() => import("./sketchshapes.js"));
  gone.add("/sketchshapes.js");
  t.after(() => gone.clear());
  await assert.rejects(load(), /^Error: it needs a connection the first time\. Check the connection and try again$/);
  assert.match(asked[0][0], /\/src\/sketchshapes\.js$/);
  assert.equal(asked[0][1], "HEAD");
  gone.add("/sketchshapes.js?r=1"); status = 404;
  await assert.rejects(load(), /newer version is out\. Save your design, then reload the page$/);
  gone.clear(); gone.add("/sketchshapes.js"); // the browser remembers the first address as failed; the connection is back
  const [a, b] = await Promise.all([load(), load()]);
  assert.equal(a, b);
  assert(a.SKETCH_SHAPES.length > 0);
  assert.equal(await load(), a);
  assert.equal(asked.length, 2);
});

test("a short break in the connection is not even seen; a file that is there but will not load asks for a reload", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({ status: 200 }));
  t.after(() => gone.clear());
  gone.add("/trophy.js");
  assert.equal(typeof (await lazyModule(() => import("./trophy.js"))()).initTrophy, "function");
  for (const r of ["", "?r=1", "?r=2"]) gone.add("/lampsim.js" + r);
  await assert.rejects(lazyModule(() => import("./lampsim.js"))(), /did not load\. Save your design, then reload the page$/);
  await assert.rejects(lazyModule(() => Promise.reject(new Error("as it is")))(), /as it is/); // the single file: no address to change
});

test("a maker whose first load fails opens on the next click; Edit on a part whose main body is gone says so", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("offline"); });
  t.mock.method(console, "error", () => {});
  t.after(() => gone.clear());
  const { initMakers } = await import("../src/makersload.js");
  const toasts = [], app = { mode: "advanced", sketcher: {}, toast: (m) => toasts.push(m) };
  store.load(newDoc());
  const makers = initMakers(app, { closeCmd() {} });
  gone.add("/gameboardcmd.js");
  assert.equal(await makers.open("gameboard"), false);
  assert.deepEqual(toasts, ["Could not open Gameboard Maker: it needs a connection the first time. Check the connection and try again."]);
  assert.equal(typeof await makers.load("gameboard"), "function");
  assert.equal(await makers.open("lamp", "nobody"), false);
  assert.match(toasts[1], /^Lamp Maker can't open: the main part of this set was deleted/);
});
