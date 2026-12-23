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
    clearTimeout(k.watchdog); clearTimeout(k.noteTimer); clearTimeout(k.growTimer); clearTimeout(k.slow.watchdog);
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

test("a body that takes too long in an extra engine: a batch is retried one by one, a lone body once more in the main engine", (t) => {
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
  s.main.answer();
  t.mock.timers.tick(120000); // the two-minute limit
  assert(s.extra.dead);
  assert.equal(s.got("b"), undefined, "no error yet");
  assert.deepEqual(names(s.main), ["a", "b"]);
  t.mock.timers.tick(120000);
  assert(s.main.dead);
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

// ---- review round 1 of the port of the JumpStart original 3.0.8.90
const verySlow = (id) => ({ id, key: "k:" + id, node: { t: "prim", mods: Array.from({ length: 16 }, () => ({ t: "sweep" })) } });
const textIn = (font, id = "t") => ({ id, key: "k:" + id, node: { t: "prim", kind: "text", p: { text: "Hi", font }, mods: [] } });
const OWN = "font:user-abc12";
const settled = () => new Promise((ok) => setImmediate(ok));

test("a body that just fails in an extra engine builds once more in the main one, and only that answer counts", (t) => {
  for (const [last, ok] of [[{}, true], [{ ok: false, mesh: undefined, error: "too big a fillet" }, false]]) {
    const r = two(t);
    r.extra.answer({ ok: false, mesh: undefined, error: "The geometry kernel couldn't build this shape. Try a slightly different size." });
    assert.equal(r.got("b"), undefined);
    assert.equal(r.results.length, 0);
    r.main.answer();
    assert.deepEqual(names(r.main), ["a", "b"]);
    r.main.answer(last);
    assert.equal(r.got("b").ok, ok);
    assert.deepEqual(names(r.extra), ["b"]);
    assert.equal(r.k.learned, 0);
  }
});

test("a batch in an extra engine: what built is kept, only what failed goes to the main engine", (t) => {
  const r = two(t);
  r.extra.answer();
  r.k.request(["c", "d", "e", "f"].map(box));
  const m = r.extra.build;
  assert.equal(m.bodies.length, 2);
  r.extra.say({ type: "built", req: m.req, results: [{ id: "c", rev: "k:c", ok: true, mesh: {} }, { id: "d", rev: "k:d", ok: false, error: "no" }] });
  assert(r.got("c").ok);
  assert.equal(r.got("d"), undefined);
  r.main.answer();
  r.main.answer();
  assert(names(r.main).includes("d"), "alone");
});

test("a feature shown by itself (feat:) that fails in an extra engine is answered too, though no body of the design has its key", (t) => {
  const r = two(t, [shell("a"), { ...shell("x"), key: "feat:x" }]);
  r.k.prune(new Set(["k:a"]));
  r.extra.answer({ ok: false, mesh: undefined, error: "no" });
  r.main.answer();
  r.main.answer({ ok: false, mesh: undefined, error: "no" });
  assert.equal(r.k.get("feat:x").ok, false);
});

test("kernel.js says a body failed for want of memory (noMemory): the main engine builds it and the number of engines goes down", (t) => {
  const r = two(t);
  r.extra.answer({ ok: false, mesh: undefined, error: "The geometry kernel couldn't build this shape.", broken: true, noMemory: true });
  assert(r.extra.dead);
  assert.equal(r.k.learned, 1);
  r.main.answer(); r.main.answer();
  assert(r.got("b").ok);
});

test("a very slow body gets no engine of its own on iPhone, iPad, 4 GB, with Save memory or after a memory shortage", (t) => {
  for (const [dev, set] of [[{ ios: true }], [{ mem: 4 }], [{}, { speed: "save" }], [{}, { learned: 1 }]]) {
    const r = rig(t, dev);
    Object.assign(r.k, set);
    r.k.request([verySlow("s"), shell("a")]);
    for (let i = 0; i < 3; i++) r.main.answer();
    assert.equal(made.length, 1);
    assert.equal(names(r.main).at(-1), "s", "after everything else");
    assert(r.got("s").ok);
  }
  const two = rig(t, { cores: 2 }); // two cores are enough: it does not hold up the rest there
  two.k.battery = true;
  two.k.request([verySlow("s")]);
  assert.equal(made.length, 2);
});

test("the engine for very slow bodies waits for its place; without the memory for it the main engine does the work", (t) => {
  const r = two(t, undefined, { cores: 3 }); // two engines in all, both busy
  r.k.request([verySlow("s")]);
  assert.equal(made.length, 2);
  assert(r.k.isPending("k:s"));
  r.extra.answer();
  assert(r.extra.dead);
  assert.equal(made.length, 3);
  made[2].say({ type: "ready" });
  assert.deepEqual(names(made[2]), ["s"]);

  const s = rig(t);
  s.k.mem.set("main", 5800); // of 6000
  s.k.request([verySlow("s")]);
  assert.equal(made.length, 1);
  s.main.answer(); s.main.answer();
  assert(s.got("s").ok);
});

test("Save memory while the engine for very slow bodies works: it finishes, closes, and the next one goes to the main engine", (t) => {
  const r = rig(t, { cores: 3 });
  r.k.request([verySlow("s"), verySlow("s2")]);
  const slow = made[1];
  slow.say({ type: "ready" });
  r.k.setSpeed("save");
  assert.equal(slow.dead, false);
  assert.equal(r.k.slow.queue.size, 0);
  slow.answer();
  assert(slow.dead && r.got("s").ok);
  for (let i = 0; i < 3 && r.k.inflight; i++) r.main.answer();
  assert(r.got("s2").ok);
  assert.equal(made.length, 2);
});

test("a very slow body whose own engine runs out of memory builds in the main engine", (t) => {
  const r = rig(t);
  r.k.request([verySlow("s")]);
  made[1].say({ type: "ready" });
  made[1].answer({ ok: false, mesh: undefined, error: "couldn't build", broken: true, noMemory: true });
  assert(made[1].dead);
  assert.equal(r.got("s"), undefined);
  r.main.answer(); r.main.answer();
  assert(r.got("s").ok);
});

test("the main engine stops with only a STEP export waiting: the export is told, and a fresh engine takes the next one", async (t) => {
  const r = rig(t);
  const waiting = r.k.step([box("a")]);
  r.main.onerror({ message: "gone" });
  await assert.rejects(waiting, /restarted. Try the export again/);
  assert(r.main.dead);
  const again = r.k.step([box("a")]);
  made[1].say({ type: "ready" });
  made[1].say({ type: "step", req: made[1].of("step")[0].req, data: "file" });
  assert.equal((await again).data, "file");
});

test("an export that breaks the main engine is told so, and nothing more is built in that engine", async (t) => {
  const r = rig(t);
  const waiting = r.k.step([box("a")]);
  r.main.say({ type: "error", req: r.main.of("step")[0].req, error: "memory access out of bounds" });
  await assert.rejects(waiting, /out of bounds/);
  assert(r.main.dead);
  assert.equal(made.length, 2);
  const s = rig(t), plain = s.k.step([box("a")]); // an ordinary failure costs no engine
  s.main.say({ type: "error", req: s.main.of("step")[0].req, error: "Nothing to export" });
  await assert.rejects(plain, /Nothing/);
  assert.equal(s.main.dead, false);
});

test("the main engine stops while it builds: the body builds again in a fresh one; an engine that keeps stopping is given up", async (t) => {
  const r = rig(t);
  r.k.request([shell("a")]);
  r.main.onerror({});
  assert.equal(r.got("a"), undefined);
  made[1].say({ type: "ready" });
  made[1].answer();
  assert(r.got("a").ok);

  const fails = [], s = rig(t, {}, { onFail: (m) => fails.push(m) });
  let i = 0;
  for (; i < 10 && !fails.length; i++) { made[i].onerror({ message: "crash" }); if (!fails.length) made[i + 1].say({ type: "ready" }); }
  assert.deepEqual([i, fails, s.k.failed], [4, ["crash"], "crash"]);
  await assert.rejects(s.k.step([box("a")]), /crash/);
});

for (const [when, again] of [["still starting", false], ["starting again", true]]) test(`an export while the engine is ${when} gets the fonts first`, async (t) => {
  const r = rig(t);
  if (again) r.k.restart(); else { r.k.ready = false; r.main.sent.length = 0; }
  r.k.addAsset("font:anton", "font", new Uint8Array(4));
  const w = made.at(-1), asked = [r.k.exportMesh([textIn("anton")], "fine"), r.k.step([textIn("anton")])];
  await settled();
  assert.equal(w.of("exportMesh").length + w.of("step").length, 0);
  w.say({ type: "ready" });
  assert.deepEqual(w.sent.map((m) => m.type).filter((x) => x !== "init"), ["asset", "exportMesh", "step"]);
  w.say({ type: "exportMesh", req: w.of("exportMesh")[0].req, results: [] });
  w.say({ type: "step", req: w.of("step")[0].req, data: "" });
  await Promise.all(asked);
});

test("an export is told when the engine it waits for cannot start, and its time limit runs meanwhile", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const r = rig(t, {}, { onFail() {} });
  r.k.restart();
  const step = r.k.step([box("a")]), late = r.k.contacts([box("a")], 0.2, 1000);
  t.mock.timers.tick(1000);
  await assert.rejects(late, /in time/);
  made[1].say({ type: "error", error: "Couldn't load the geometry engine (503)" });
  await assert.rejects(step, /503/);
});

test("a font of your own that comes or goes: every engine is told, and text being built then is not kept", (t) => {
  const r = two(t, ["a", "b"].map((id) => { const it = textIn("user-abc12", id); it.node.mods = [{ t: "shell" }]; return it; }));
  r.k.prune(new Set(["k:a", "k:b"]));
  r.k.addAsset(OWN, "font", Uint8Array.of(1));
  for (const w of [r.main, r.extra]) assert.equal(w.sent.at(-1).type, "asset");
  r.main.answer(); r.extra.answer(); // these were made without it
  assert.deepEqual([r.got("a"), r.got("b")], [undefined, undefined]);
  r.k.dropAsset(OWN);
  for (const w of [r.main, r.extra]) assert.equal(w.of("dropasset").length, 1);
  r.main.answer(); r.extra.answer(); // may have been made with it
  assert.deepEqual([r.got("a"), r.got("b")], [undefined, undefined]);
  for (let i = 0; i < 2; i++) { if (r.k.inflight) r.main.answer(); if (r.k.helpers[0]?.inflight) r.extra.answer(); }
  assert(r.got("a").ok && r.got("b").ok);
});

test("a slow body goes into a project file, but not with letters in Rounded sans because its font was missing", (t) => {
  const r = rig(t);
  for (const k of ["k:a", "k:b"]) { r.k.meshes.set(k, { ok: true, mesh: {} }); r.k.buildMs.set(k, 20000); }
  r.k.fontless = (k) => k === "k:b";
  assert.deepEqual(r.k.slowMeshes(["k:a", "k:b"]).map((m) => m.key), ["k:a"]);
});
