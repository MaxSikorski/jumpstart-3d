// The JumpStart original 3.0.8.90 port, the page's side (Node, no browser): the chat that comes in a design file, a finger that slides a
// little, JS3D.ready and the Import card with several engines, and the fonts the Neon Sign Builder loads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { bridge } from "./bridgenode.mjs";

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
