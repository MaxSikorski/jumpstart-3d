// jumpstart-3d: convert mode (src/convertmode.js, the JumpStart original 3.0.8.4), Class Quest's hidden frame that turns students'
// project files into STL / 3MF. Hardened in the 3.0.8.62 port: the frame reads none of the person's stored data (a file:// copy shares
// storage with the teacher's own app), only the page it sits in may ask, answers go to the asking origin ("*" only for a file://
// parent, whose origin is "null"), formats are filtered, the queue is capped, and one timer waits for the engine.
// Runs the module in Node with a stand-in window: this file's globals are a convert frame on file:// inside a parent page.
import { test } from "node:test";
import assert from "node:assert/strict";

const sent = [], listeners = [];
const parent = { postMessage(m, to, transfer) { sent.push({ m, to, transfer }); } };
// the teacher's own data in the shared storage: the frame must not see it, nor change it
const real = new Map([["jumpstart3d.lastDesign", "d-teacher"], ["jumpstart3d.agent", "on"]]);
const realStore = { getItem: (k) => real.get(k) ?? null, setItem: (k, v) => real.set(k, String(v)), removeItem: (k) => real.delete(k), clear: () => real.clear(), key: (i) => [...real.keys()][i] ?? null, get length() { return real.size; } };
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: realStore });
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: realStore });
let dbOpened = 0;
globalThis.indexedDB = { open() { dbOpened++; return {}; } };
globalThis.window = globalThis;
globalThis.parent = parent;
globalThis.location = { hash: "#js3d-convert", protocol: "file:", search: "" };
globalThis.addEventListener = (type, f) => { if (type === "message") listeners.push(f); };

const { CONVERT, startConvertService } = await import("../src/convertmode.js");
const { VERSION } = await import("../src/version.js");
const deliver = (data, { source = parent, origin = "null" } = {}) => { for (const f of listeners) f({ data, source, origin }); };
const until = async (ok, ms = 3000) => { const t0 = Date.now(); while (!ok()) { if (Date.now() - t0 > ms) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 20)); } };
const results = () => sent.filter((s) => s.m.js3d === "result");

test("the frame says hello with the version only", () => {
  assert.equal(CONVERT, true);
  assert.deepEqual(sent[0], { m: { js3d: "hello", version: VERSION }, to: "*", transfer: undefined });
});

test("the frame reads nothing stored and writes nowhere", () => {
  assert.equal(window.localStorage.getItem("jumpstart3d.lastDesign"), null, "the teacher's last design is not visible");
  assert.equal(window.localStorage.getItem("jumpstart3d.agent"), null, "nor the remembered AI-agent setting");
  assert.equal(window.sessionStorage.length, 0);
  window.localStorage.setItem("jumpstart3d.lastDesign", "d-frame");
  window.localStorage.removeItem("jumpstart3d.agent");
  assert.equal(real.get("jumpstart3d.lastDesign"), "d-teacher");
  assert.equal(real.get("jumpstart3d.agent"), "on");
  assert.equal(window.indexedDB, undefined, "no IndexedDB, so no mesh cache, autosave or recovery records");
  assert.equal(dbOpened, 0);
});

test("only the parent may ask; answers go to the asking origin; formats are filtered; one engine timer; a capped queue", async () => {
  const calls = [];
  const app = {
    kernel: { ready: false },
    async convertProject(text, formats, quality) {
      calls.push({ text, formats, quality });
      return { files: [{ fmt: "stl", name: "a.stl", bytes: new Uint8Array([1, 2, 3]) }], bodies: 1, errors: [] };
    },
  };
  let timers = 0;
  const setI = globalThis.setInterval;
  globalThis.setInterval = (...a) => { timers++; return setI(...a); };
  try {
    startConvertService(app);
    // before the engine is up: a sibling frame, the frame itself, then the parent from a website and from a file:// page
    deliver({ js3d: "convert", id: "sib", text: "{}" }, { source: {}, origin: "https://ads.example" });
    deliver({ js3d: "convert", id: "self", text: "{}" }, { source: globalThis, origin: "null" });
    deliver({ js3d: "convert", id: 1, text: "A", formats: ["stl", "stl", "x", "3mf"], quality: "fine" }, { origin: "https://classquest.example" });
    deliver({ js3d: "convert", id: 2, text: "B", formats: Array(50).fill("stl"), quality: "huge" });
    deliver({ js3d: "convert", id: { evil: 1 }, text: "C" });
    for (let i = 0; i < 20; i++) deliver({ js3d: "convert", id: "q" + i, text: "Q" });
    assert.equal(timers, 1, "one shared wait for the engine, not one timer per request");
    const full = results().filter((s) => s.m.ok === false && /Too many/.test(s.m.error));
    assert.equal(full.length, 6, "16 designs wait at most; the rest are told to send again");
    app.kernel.ready = true;
    await until(() => results().filter((s) => s.m.ok).length === 16);
  } finally { globalThis.setInterval = setI; app.kernel.ready = true; } // ready in any case, so no engine timer outlives a failed check
  assert.equal(calls.some((c) => c.text === "{}"), false, "the sibling and the frame itself were never converted");
  assert.equal(sent.some((s) => s.m.id === "sib" || s.m.id === "self"), false, "and got no answer");
  assert.equal(calls.some((c) => c.text === "C"), false, "an id that is not a number or short text is ignored");
  assert.deepEqual(calls[0], { text: "A", formats: ["stl", "3mf"], quality: "fine" });
  assert.deepEqual(calls[1], { text: "B", formats: ["stl"], quality: undefined });
  const a = results().find((s) => s.m.id === 1), b = results().find((s) => s.m.id === 2);
  assert.equal(a.to, "https://classquest.example", "the answer goes to the origin that asked");
  assert.equal(b.to, "*", "a file:// parent (origin \"null\") can only be answered with *");
  assert.deepEqual(a.m.files[0].bytes, new Uint8Array([1, 2, 3]));
  assert.equal(sent.filter((s) => s.m.js3d === "ready").length, 1);
  assert.deepEqual(sent.find((s) => s.m.js3d === "ready").m, { js3d: "ready", version: VERSION });
});
