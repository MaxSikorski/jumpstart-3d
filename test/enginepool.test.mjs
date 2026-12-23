// Several geometry engines at once (the JumpStart original 3.0.8.89), on top of our kernel client: how many, when an extra one starts and
// closes, and that a body is never lost with one. A fake Worker stands in for the engine: it only records what it is sent, and each test
// answers for it, so the order of things is exact. (The real engines are driven by the browser tests.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { KernelClient, planEngines, engineMemBudget, deviceInfo } from "../src/kernelClient.js";

const made = [];
class FakeWorker {
  constructor() { this.sent = []; this.dead = false; made.push(this); }
  postMessage(m) { assert(!this.dead, "nothing is sent to a stopped engine"); this.sent.push(m); }
  terminate() { this.dead = true; }
  say(data) { this.onmessage({ data }); } // even after terminate: a message can already be on its way
  of(type) { return this.sent.filter((m) => m.type === type); }
  get build() { return this.of("build").at(-1); }
  answer(patch = {}, m = this.build) { this.say({ type: "built", req: m.req, results: m.bodies.map((b) => ({ id: b.id, rev: b.rev, ok: true, ms: 5, mesh: { from: this }, ...patch })) }); }
}
const names = (w) => w.of("build").map((m) => m.bodies.map((b) => b.id).join("+"));
const shell = (id, extra = {}) => ({ id, key: "k:" + id, node: { t: "prim", kind: "box", id, mods: [{ t: "shell" }] }, ...extra }); // heavy: goes alone
const box = (id) => ({ id, key: "k:" + id, node: { t: "prim", kind: "box", id, mods: [] } });
const meshBody = (id, asset) => ({ id, key: "k:" + id, node: { t: "mesh", asset, mods: [{ t: "shell" }] } });

function rig(t, dev = {}, opts = {}) {
  const real = globalThis.Worker;
  globalThis.Worker = FakeWorker;
  made.length = 0;
  const results = [];
  const k = new KernelClient({ parts: [], workerUrl: "engine.js", onResults: (r) => results.push(...r), onFail: (m) => assert.fail(m), ...opts });
  k.dev = { cores: 8, mem: 8, ios: false, android: false, chromeos: false, ...dev };
  k.growAfter = 0;
  t.after(() => {
    clearTimeout(k.watchdog); clearTimeout(k.noteTimer); clearTimeout(k.growTimer);
    for (const h of [...k.helpers]) k.closeHelper(h);
    globalThis.Worker = real;
  });
  k.start();
  made[0].say({ type: "ready" });
  return { k, results, main: made[0], got: (id) => k.get("k:" + id) };
}
// a builds in the main engine, b (and what follows) in an extra one
function two(t, items = [shell("a"), shell("b")], dev, opts) {
  const r = rig(t, dev, opts);
  r.k.request(items);
  r.extra = made[1];
  r.extra.say({ type: "ready" });
  return r;
}

test("how many engines: Auto stays small, one on iPhone, iPad and 4 GB, Maximum as the JumpStart original", () => {
  const plan = (o) => planEngines({ cores: 16, mem: 8, ...o });
  assert.equal(plan(), 4);
  assert.equal(plan({ mem: 0 }), 4, "Safari and Firefox do not say how much memory there is");
  assert.equal(plan({ chromeos: true }), 4);
  assert.equal(plan({ android: true }), 2);
  assert.equal(plan({ cores: 4 }), 3);
  assert.equal(plan({ cores: 2 }), 1);
  assert.equal(plan({ battery: true }), 2);
  for (const mem of [0.5, 2, 4]) assert.equal(plan({ mem }), 1, mem + " GB");
  assert.equal(plan({ speed: "save" }), 1);
  assert.equal(plan({ speed: "max" }), 12);
  assert.equal(plan({ speed: "max", battery: true }), 12);
  assert.equal(plan({ speed: "max", mem: 4 }), 3);
  assert.equal(plan({ speed: "max", mem: 2 }), 1);
  assert.equal(plan({ speed: "max", learned: 2 }), 2);
  for (const speed of ["auto", "max", "save"]) assert.equal(plan({ ios: true, speed }), 1, "iPad, " + speed);
  assert.equal(planEngines(), 1);
  assert(engineMemBudget(8, false) > engineMemBudget(4, false));
  assert.equal(typeof deviceInfo().cores, "number");
});

test("two bodies build in two engines, and both arrive", (t) => {
  const r = two(t);
  assert.deepEqual([names(r.main), names(r.extra)], [["a"], ["b"]]);
  assert(r.k.building() && r.k.isPending("k:a") && r.k.isPending("k:b"));
  r.extra.answer(); // the extra one first
  assert.equal(r.got("b").mesh.from, r.extra);
  assert(r.k.building(), "the main engine still builds");
  r.main.answer();
  assert.equal(r.got("a").mesh.from, r.main);
  assert.equal(r.k.building(), false);
  assert.equal(made.length, 2);
});

test("an extra engine starts from the engine already compiled", (t) => {
  const r = rig(t), module = { compiled: true };
  assert.equal(r.main.of("init")[0].share, true);
  r.main.say({ type: "module", module });
  r.k.request([shell("a"), shell("b")]);
  assert.equal(made[1].of("init")[0].module, module);
});

test("no extra engine for one body, for an edit of it, or before work has waited", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1e12 });
  const r = rig(t);
  r.k.request([shell("a")]);
  r.k.request([{ ...shell("a"), key: "k:a2" }]); // the same body, edited while it builds
  assert.equal(made.length, 1);
  r.main.answer(); r.main.answer();
  r.k.growAfter = 400;
  r.k.request([shell("b"), shell("c")]);
  t.mock.timers.tick(399);
  assert.equal(made.length, 1);
  t.mock.timers.tick(1);
  assert.equal(made.length, 2);
  r.main.answer(); r.main.answer();
});

test("iPhone, iPad, 4 GB and Save memory use one engine", (t) => {
  for (const [dev, speed] of [[{ ios: true }, "max"], [{ mem: 4 }, "auto"], [{}, "save"]]) {
    const r = rig(t, dev);
    r.k.speed = speed;
    r.k.request(["a", "b", "c", "d"].map((id) => shell(id)));
    for (let i = 0; i < 4; i++) r.main.answer();
    assert.equal(made.length, 1);
    assert.deepEqual(names(r.main), ["a", "b", "c", "d"]);
  }
});

test("Auto never runs more than four engines, and memory in use counts", (t) => {
  const many = Array.from({ length: 12 }, (_, i) => shell("n" + i));
  const r = rig(t);
  r.k.request(many);
  for (let i = 1; i < made.length; i++) made[i].say({ type: "ready" }); // each one ready lets the next start
  assert.equal(made.length, 4);
  const s = rig(t);
  s.k.mem.set("main", 5800); // of 6000
  s.k.request(many);
  assert.equal(made.length, 1);
});

for (const [how, crash] of [
  ["stops", (w) => w.onerror({})],
  ["runs out of memory", (w) => w.say({ type: "error", req: w.build.req, error: "Cannot enlarge memory arrays" })],
  ["breaks (a trap in the error text)", (w) => w.answer({ ok: false, mesh: undefined, error: "memory access out of bounds" })],
  ["breaks (kernel.js says so)", (w) => w.answer({ ok: false, mesh: undefined, error: "The geometry kernel couldn't build this shape", broken: true })],
]) test(`an extra engine that ${how}: its body builds once more, in the main engine, and is not lost`, (t) => {
  const r = two(t);
  crash(r.extra);
  assert(r.extra.dead);
  assert.equal(r.results.length, 0, "no error is shown for it");
  assert(r.k.isPending("k:b"));
  r.main.answer();
  assert.deepEqual(names(r.main), ["a", "b"]);
  r.main.answer();
  assert.equal(r.got("b").ok, true);
  assert.equal(r.k.healed.size, 0);
  assert.equal(r.k.learned, how === "runs out of memory" ? 1 : 0, "only a memory shortage lowers the number of engines");
});

test("a body that breaks both engines ends as an error, in a fresh main engine, and the others still build", (t) => {
  const r = two(t);
  const trap = { ok: false, mesh: undefined, error: "null function or function signature mismatch" };
  r.extra.answer(trap);
  r.main.answer();
  r.main.answer(trap);
  assert(r.main.dead, "a broken engine builds nothing more");
  assert.match(r.got("b").error, /stopped while building this shape/);
  assert.equal(r.got("a").ok, true);
  const fresh = made.at(-1);
  fresh.say({ type: "ready" });
  r.k.request([shell("c")]);
  assert.deepEqual(names(fresh), ["c"], "b is not tried a third time");
  fresh.answer();
});

test("the main engine breaks on a batch: each body is tried again alone, an export waiting there is told", async (t) => {
  const r = rig(t, { cores: 1 });
  r.k.request([box("a"), box("b")]);
  r.k.request([box("c"), box("d")]); // a batch of three once the first is through
  r.main.answer();
  const waiting = r.k.exportMesh([], "fine");
  assert.deepEqual(names(r.main), ["a+b", "c+d"]);
  r.main.answer({ ok: false, mesh: undefined, error: "table index is out of bounds" });
  await assert.rejects(waiting, /restarted/);
  const fresh = made[1];
  r.main.answer({}, r.main.of("build")[1]); // a late answer of the stopped engine
  assert.equal(r.got("c"), undefined);
  fresh.say({ type: "ready" });
  fresh.answer(); fresh.answer();
  assert.deepEqual(names(fresh), ["c", "d"]);
  assert(r.got("c").ok && r.got("d").ok);
});

test("a late broken answer does not stop a newer batch", (t) => {
  const r = rig(t);
  r.k.request([shell("a")]);
  r.main.say({ type: "built", req: r.main.build.req - 1, results: [{ id: "x", rev: "k:x", ok: false, error: "unreachable" }] });
  assert.equal(r.main.dead, false);
  assert(r.k.inflight);
});

test("extra engines that never get ready are not started again and again", (t) => {
  const r = rig(t);
  r.k.request(["a", "b", "c"].map((id) => shell(id)));
  for (let i = 1; i < 6; i++) made[i]?.say({ type: "error", error: "Couldn't load the geometry engine (503)" });
  assert.equal(made.length, 3);
  for (let i = 0; i < 3; i++) r.main.answer();
  assert.deepEqual(names(r.main), ["a", "b", "c"]);
});

test("an extra engine that says nothing for two minutes is closed", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1e12 });
  const r = rig(t);
  r.k.request([shell("a"), shell("b")]);
  r.main.answer(); r.main.answer();
  t.mock.timers.tick(115000);
  assert.equal(made[1].dead, false);
  t.mock.timers.tick(10000);
  assert(made[1].dead);
  assert.equal(r.k.helperFails, 1);
});

test("a body that takes too long in an extra engine: a batch is retried one by one, a lone body is final", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1e12 });
  const r = two(t, [shell("a"), shell("b")]);
  r.extra.answer();
  r.k.request(["c", "d", "e", "f"].map(box)); // the main engine is busy with a: these go to the extra one
  assert.equal(names(r.extra)[1], "c+d");
  r.k.prune(new Set(["k:a", "k:b", "k:c", "k:d", "k:e", "k:f"]));
  const h = r.k.helpers[0];
  r.k.stalled(h.inflight, h);
  assert(r.extra.dead);
  assert.equal(r.main.dead, false);
  assert.equal(r.got("c"), undefined);
  r.main.answer();
  assert.deepEqual(names(r.main).slice(0, 2), ["a", "c"], "alone");

  const s = two(t);
  t.mock.timers.tick(120000); // both have a two-minute limit
  assert.match(s.got("b").error, /stalled/);
  assert.equal(s.got("b").limitMs, 120000);
  assert(s.k.bad.has("k:b"));
});

test("a replaced asset reaches every engine, and a shape made from the old one is dropped", (t) => {
  const r = rig(t);
  r.k.addAsset("part", "mesh", Uint8Array.of(1));
  r.k.addAsset("other", "mesh", Uint8Array.of(9));
  r.k.addAsset("font:a", "font", Uint8Array.of(5));
  r.k.prune(new Set(["k:a", "k:b"])); // as scene.js does before each request
  r.k.request([meshBody("a", "part"), meshBody("b", "part")]);
  const extra = made[1];
  extra.say({ type: "ready" });
  const bytes = (w, id) => w.of("asset").filter((m) => m.id === id).map((m) => new Uint8Array(m.bytes)[0]);
  for (const w of [r.main, extra]) {
    assert.deepEqual(bytes(w, "part"), [1]);
    assert.deepEqual(bytes(w, "other"), [], "only what its bodies use");
    assert(w.sent.findIndex((m) => m.type === "asset" && m.id === "part") < w.sent.findIndex((m) => m.type === "build"));
  }
  assert.deepEqual([bytes(r.main, "font:a"), bytes(extra, "font:a")], [[5], [5]]);
  r.k.addAsset("font:b", "font", Uint8Array.of(6));
  assert.deepEqual([bytes(r.main, "font:b"), bytes(extra, "font:b")], [[6], [6]]);

  // what scene.js does for a same-id asset with other bytes
  r.k.dropAsset("part");
  r.k.addAsset("part", "mesh", Uint8Array.of(2));
  r.k.clearAssetCaches(new Set(["part"]));
  for (const w of [r.main, extra]) assert.deepEqual([w.of("dropasset").length, w.of("clear").length], [1, 1]);
  extra.answer(); r.main.answer(); // built from the old bytes
  assert.deepEqual([r.got("a"), r.got("b")], [undefined, undefined]);
  for (const w of [r.main, extra]) assert.deepEqual(bytes(w, "part"), [1, 2]);
  r.main.answer(); extra.answer();
  assert(r.got("a").ok && r.got("b").ok);
});

test("a stale key (a font that came in meanwhile) is dropped from an extra engine and built again", (t) => {
  const r = two(t);
  r.k.stale.add("k:b");
  r.extra.answer();
  assert.equal(r.got("b"), undefined);
  assert.deepEqual(names(r.extra), ["b", "b"]);
  r.extra.answer();
  assert.equal(r.got("b").ok, true);
});

test("a body waiting for its font does not start an extra engine", async (t) => {
  const r = rig(t);
  let loaded, ready = false;
  const font = new Promise((ok) => { loaded = ok; });
  r.k.waitFor = (it) => (it.id === "text" && !ready ? font : null);
  r.k.request([shell("a"), shell("text")]);
  assert.equal(made.length, 1);
  assert(r.k.isPending("k:text"));
  ready = true; loaded();
  await font; await new Promise((ok) => setImmediate(ok));
  assert.equal(made.length, 2);
  made[1].say({ type: "ready" });
  assert.deepEqual(names(made[1]), ["text"]);
});

test("pieces of one shape and one-off builds stay in the main engine", async (t) => {
  const r = rig(t);
  const piece = (id, mods = []) => ({ id, key: "k:" + id, node: { t: "puzzle", idx: id, mods } });
  const part = (id) => ({ id, key: "k:" + id, node: { t: "step", asset: "s", parts: true, mods: [{ t: "keeppiece" }] } });
  r.k.request([piece("p1"), piece("p2"), part("s1"), part("s2")]);
  assert.equal(made.length, 1);
  const probe = r.k.probe(shell("probe"));
  for (let i = 0; i < 5; i++) r.main.answer();
  assert.equal((await probe).ok, true);
  assert.equal(made.length, 1);
});

test("a body goes back to the engine that has its pieces", (t) => {
  const r = two(t);
  r.main.answer(); r.extra.answer();
  r.k.request([{ ...shell("b"), key: "k:b2" }]);
  assert.deepEqual([names(r.main), names(r.extra)], [["a"], ["b", "b"]]);
});

test("build stages of an extra engine are reported; its loading is not", (t) => {
  const stages = [], loading = [];
  const r = two(t, undefined, {}, { onBuildProgress: (m) => stages.push(m.id + ":" + m.stage), onProgress: (m) => loading.push(m) });
  r.extra.say({ type: "progress", phase: "compile" });
  r.extra.say({ type: "progress", req: r.extra.build.req, id: "b", rev: "k:b", stage: "meshing" });
  r.extra.say({ type: "progress", req: r.extra.build.req - 9, id: "b", rev: "k:b", stage: "late" });
  assert.deepEqual([stages, loading], [["b:meshing"], []]);
});

test("the perf panel hears of each engine under its own name", (t) => {
  const calls = [], perf = Object.fromEntries(["start", "done", "drop", "abort", "finish"].map((f) => [f, (...a) => f !== "finish" && calls.push([f, a.at(-1) ?? "main"])]));
  const r = rig(t);
  r.k.perf = perf;
  r.k.request([shell("a"), shell("b")]);
  made[1].say({ type: "ready" });
  assert.equal(made[1].build.perf, true);
  made[1].answer();
  assert.deepEqual(calls, [["start", "main"], ["start", "extra 1"], ["done", "extra 1"]]);
});

test("idle extra engines close, big ones at once, and nothing ticks when there are none", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1e12 });
  const r = two(t);
  assert(r.k.idleTimer);
  t.mock.timers.tick(70000);
  assert.equal(r.k.helpers.length, 1, "a busy one stays");
  r.extra.answer(); r.main.answer();
  t.mock.timers.tick(55000);
  assert.equal(r.k.helpers.length, 1);
  t.mock.timers.tick(15000);
  assert.equal(r.k.helpers.length, 0);
  assert(r.extra.dead && !r.main.dead);
  assert.equal(r.k.idleTimer, null);

  const s = two(t);
  s.extra.say({ type: "built", req: s.extra.build.req, mem: 2000, results: [{ id: "b", rev: "k:b", ok: true, mesh: {} }] });
  t.mock.timers.tick(5000);
  assert(s.extra.dead);
  assert(s.got("b").ok);
});

test("Save memory closes extra engines: idle ones now, a busy one when its body is done", (t) => {
  const r = two(t);
  r.k.setSpeed("save");
  assert.equal(r.extra.dead, false);
  r.extra.answer();
  assert(r.extra.dead);
  assert(r.got("b").ok);
});

test("the engine for very slow bodies counts, takes an idle one's place, and gets assets and clears too", (t) => {
  const r = two(t, undefined, { cores: 3 }); // two engines in all
  r.extra.answer();
  r.k.request([{ id: "slow", key: "k:slow", node: { t: "prim", mods: Array.from({ length: 16 }, () => ({ t: "sweep" })) } }]);
  assert(r.extra.dead);
  const slow = made[2];
  slow.say({ type: "ready" });
  assert.deepEqual(names(slow), ["slow"]);
  assert.equal(r.k.enginesRunning(), 2);
  r.k.clearAssetCaches(new Set(["x"]));
  assert.equal(slow.of("clear").length, 1);
  r.k.stopSlow();
  assert(slow.dead);
});

// a question that needs the shapes (STL/3MF, STEP, Clearance, Puzzlefier, Storage) must not be answered with text in Rounded sans
for (const [name, call, key] of [
  ["exportMesh", (k, node) => k.exportMesh([{ id: "t", node }], "fine"), "bodies"],
  ["step", (k, node) => k.step([{ node }]), "bodies"],
  ["contacts", (k, node) => k.contacts([{ id: "t", node }], 0.2), "bodies"],
  ["puzzleInfo", (k, node) => k.puzzleInfo({ src: node, p: {} }), "node"],
  ["storageInfo", (k, node) => k.storageInfo({ src: node, p: {} }), "node"],
]) test(`${name} waits for the fonts its bodies use, and only then asks the engine`, async (t) => {
  const r = rig(t);
  let arrive, waiting = new Promise((ok) => { arrive = ok; });
  r.k.waitFor = (it) => (JSON.stringify(it.node).includes('"font":"bangers"') ? waiting : null);
  const answer = call(r.k, { t: "prim", kind: "text", p: { text: "Hi", font: "bangers" } });
  await null;
  assert.equal(r.main.of(name).length, 0, "not before the font");
  r.k.addAsset("font:bangers", "font", new Uint8Array(4)); waiting = null; arrive();
  await new Promise((ok) => setImmediate(ok));
  const [msg] = r.main.of(name);
  assert(msg && msg[key], "asked once the font is in");
  assert(r.main.sent.indexOf(msg) > r.main.sent.findIndex((m) => m.type === "asset"), "the font went first");
  r.main.say(name === "step" ? { type: name, req: msg.req, data: "file", failed: ["t"] } : { type: name, req: msg.req, results: "done" });
  assert.deepEqual(await answer, name === "step" ? { data: "file", failed: ["t"] } : "done", "a STEP answer also names the bodies left out");
  call(r.k, { t: "prim", kind: "box" }).catch(() => {});
  assert.equal(r.main.of(name).length, 2, "no font to wait for: asked at once");
});

test("a question with a time limit ends on time while its font is still loading, and is not asked afterwards", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const r = rig(t);
  let arrive, waiting = new Promise((ok) => { arrive = ok; });
  r.k.waitFor = () => waiting;
  const answer = r.k.contacts([{ id: "t", node: { t: "prim" } }], 0.2, 1000);
  t.mock.timers.tick(1000);
  await assert.rejects(answer, /did not answer in time/);
  waiting = null; arrive();
  await new Promise((ok) => setImmediate(ok));
  assert.equal(r.main.of("contacts").length, 0);
  assert.equal(r.k.stepWaiters.size, 0);
});
