// jumpstart-3d: review findings C1 and C2 on the port of the JumpStart original 3.0.8.62, convert mode (src/convertmode.js):
// - C2: when the geometry engine fails to start (or never starts), every convert request waiting for it gets an error answer
//   instead of waiting forever; a later request is tried again, and converts once the engine is up;
// - C1: a design converted with a body that failed to build, or that was still building when the wait ended, is answered
//   ok:false with the bodies named, so Class Quest never keeps a print with parts missing as a good submission.
// Runs the module in Node with a stand-in window (a convert frame on file:// inside a parent page), like convertmode.test.mjs;
// a separate file because the module reads its globals once.
import { test } from "node:test";
import assert from "node:assert/strict";

const sent = [], listeners = [];
const parent = { postMessage(m, to, transfer) { sent.push({ m, to, transfer }); } };
const mem = new Map();
const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear(), key: () => null, get length() { return mem.size; } };
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: store });
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: store });
globalThis.indexedDB = { open() { return {}; } };
globalThis.window = globalThis;
globalThis.parent = parent;
globalThis.location = { hash: "#js3d-convert", protocol: "file:", search: "" };
globalThis.addEventListener = (type, f) => { if (type === "message") listeners.push(f); };
// the clock the engine wait reads: moved on by hand to pass its time limit without waiting for it
const realNow = Date.now;
let skew = 0;
Date.now = () => realNow() + skew;

const { startConvertService } = await import("../src/convertmode.js");
const deliver = (data) => { for (const f of listeners) f({ data, source: parent, origin: "https://classquest.example" }); };
const until = async (ok, ms = 3000) => { const t0 = realNow(); while (!ok()) { if (realNow() - t0 > ms) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 20)); } };
const result = (id) => sent.find((s) => s.m.js3d === "result" && s.m.id === id)?.m;

const stl = () => ({ fmt: "stl", name: "a.stl", bytes: new Uint8Array([1, 2, 3]) });
const answers = new Map(); // text -> what convertProject gives back
const app = {
  kernel: { ready: false, failed: null },
  async convertProject(text) { return answers.get(text) || { files: [stl()], bodies: 1, errors: [] }; },
};
startConvertService(app);

test("an engine that never starts: the waiting requests get an error, not silence", async () => {
  deliver({ js3d: "convert", id: "t1", text: "A" });
  deliver({ js3d: "convert", id: "t2", text: "B" });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(result("t1"), undefined, "still waiting while the engine has time to start");
  skew += 10 * 60000; // ten minutes later
  await until(() => result("t1") && result("t2"));
  for (const id of ["t1", "t2"]) {
    const m = result(id);
    assert.equal(m.ok, false);
    assert.deepEqual(m.files, []);
    assert.match(m.error, /geometry engine/i);
  }
});

test("an engine that fails to start: every waiting request is told why", async () => {
  deliver({ js3d: "convert", id: "f1", text: "A" });
  deliver({ js3d: "convert", id: "f2", text: "B" });
  app.kernel.failed = "WebAssembly could not load";
  await until(() => result("f1") && result("f2"));
  for (const id of ["f1", "f2"]) {
    assert.equal(result(id).ok, false);
    assert.match(result(id).error, /WebAssembly could not load/);
  }
  assert.equal(sent.some((s) => s.m.js3d === "ready"), false, "no ready while the engine is down");
});

test("once the engine is up, a request sent again converts", async () => {
  app.kernel.failed = null; app.kernel.ready = true;
  deliver({ js3d: "convert", id: "r1", text: "A" });
  await until(() => result("r1"));
  assert.equal(result("r1").ok, true);
  assert.equal(sent.filter((s) => s.m.js3d === "ready").length, 1, "ready is said once, when the engine is up");
});

test("a body that failed or never finished makes the answer ok:false, with the bodies named", async () => {
  answers.set("err", { files: [stl()], bodies: 3, errors: ["Lid"] });
  answers.set("slow", { files: [stl()], bodies: 3, errors: [], pending: ["Twisted vase"] });
  answers.set("both", { files: [], bodies: 3, errors: ["Lid"], pending: ["Twisted vase"] });
  answers.set("none", { files: [], bodies: 0, errors: [] });
  for (const id of ["err", "slow", "both", "none"]) deliver({ js3d: "convert", id, text: id });
  await until(() => ["err", "slow", "both", "none"].every((id) => result(id)));
  const err = result("err"), slow = result("slow"), both = result("both");
  assert.equal(err.ok, false, "a print missing the Lid is not a good submission");
  assert.deepEqual(err.files, [], "and no file is sent that could be saved as one");
  assert.deepEqual(err.errors, ["Lid"]);
  assert.match(err.error, /Lid/);
  assert.equal(err.bodies, 3);
  assert.equal(slow.ok, false, "a body still building is missing from the print too");
  assert.deepEqual(slow.files, []);
  assert.match(slow.error, /Twisted vase/);
  assert.match(slow.error, /finish/);
  assert.ok(slow.errors.some((e) => /Twisted vase/.test(e)), "the body is in the errors list Class Quest shows");
  assert.equal(both.ok, false);
  assert.ok(both.errors.length === 2 && /Lid/.test(both.error) && /Twisted vase/.test(both.error));
  assert.equal(result("none").ok, false);
  assert.match(result("none").error, /nothing to print/);
  // the shape of every answer stays the same
  for (const m of [err, slow, both, result("none"), result("r1")]) assert.deepEqual(Object.keys(m).sort(), ["bodies", "error", "errors", "files", "id", "js3d", "ok"]);
});
