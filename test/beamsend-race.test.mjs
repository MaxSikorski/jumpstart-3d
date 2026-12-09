// jumpstart-3d: Send to Class Quest (src/beamcode.js's Sender, the JumpStart original 3.0.8.4). Review of the 3.0.8.62 port: two loads
// can overlap (the password box reloads the file 450 ms after each key; a new format loads a new file), and the older one could finish
// last: a slow unencrypted preparation then replaced a newer password-protected stream. Now only the newest load is shown, the old code
// is cleared the moment the inputs change (Start does nothing until the new one is ready), and the wire format is the same.
// Run: node --test test/beamsend-race.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
const { default: Beamcode } = await import("../src/beamcode.js");
const { Sender, engine } = Beamcode;

const canvas = () => ({ width: 240, height: 240, getContext: () => ({ fillStyle: "", fillRect() {} }) });
const bytes = new TextEncoder().encode(JSON.stringify({ app: "jumpstart-3d", doc: { name: "Lopez, Ava, Keychain", bodies: [], sketches: [] } }));
const until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(f(), "timed out"); };

// prepare() with the unencrypted preparation held back until release(): the older load finishes last
function slowPlain() {
  const real = engine.prepare, held = [];
  engine.prepare = async (b, name, pw, details) => { const r = await real(b, name, pw, details); if (!pw) await new Promise((res) => held.push(res)); return r; };
  return { held, release: () => held.splice(0).forEach((f) => f()), restore: () => { engine.prepare = real; } };
}

test("a slow unencrypted load that finishes last does not replace a newer password-protected stream", async () => {
  const slow = slowPlain();
  try {
    const s = new Sender(canvas()), infos = [];
    s.on("info", (i) => infos.push(i));
    const older = s.load(bytes, { name: "Lopez, Ava, Keychain.json" }); // no password yet
    const newer = s.load(bytes, { name: "design.json", password: "owl" }); // the student typed one
    const i2 = await newer;
    assert.equal(i2.encrypted, true);
    await until(() => slow.held.length === 1);
    slow.release();
    const late = await older;
    assert.equal(s.info().encrypted, true, "the stream on screen is still the password-protected one");
    assert.equal(late, null, "the superseded load gives nothing back");
    assert.equal(s.prep.name, "design.json", "and its name stays neutral");
    assert.equal(s.prep.flags & 2, 2);
    assert.deepEqual(infos.map((i) => i.encrypted), [true], "only the newest load is announced");
  } finally { slow.restore(); }
});

test("a change of inputs clears the code at once: Start does nothing until the new load is ready", async () => {
  const s = new Sender(canvas());
  await s.load(bytes, { name: "a.json" });
  assert.ok(s.enc);
  s.clear(); // what <beam-send> does the moment the password, name or format changes
  assert.equal(s.enc, null); assert.equal(s.info(), null);
  s.start();
  assert.equal(s.running, false, "nothing to send while the new file is prepared");
  // a load already running when the inputs changed is dropped too (its inputs are out of date)
  const slow = slowPlain();
  try {
    const p = s.load(bytes, { name: "b.json" });
    await until(() => slow.held.length === 1);
    s.clear();
    slow.release();
    assert.equal(await p, null);
    assert.equal(s.enc, null, "the out-of-date result is not shown");
  } finally { slow.restore(); }
  const i = await s.load(bytes, { name: "c.json", password: "owl" });
  assert.equal(i.encrypted, true);
  s.start(); assert.equal(s.running, true); s.pause();
});

test("errors from a superseded load are dropped; the newest load's own error still reaches the caller", async () => {
  const s = new Sender(canvas(), { maxBytes: 10 });
  const older = s.load(new Uint8Array(50), { name: "big.bin" }); // too big, but superseded before it reports
  const newer = s.load(new Uint8Array(50), { name: "big2.bin" });
  assert.equal(await older, null);
  await assert.rejects(newer, (e) => e.code === "TOO_BIG");
});

test("the wire format is unchanged: a stream from the Sender still decodes with the password", async () => {
  const s = new Sender(canvas());
  await s.load(bytes, { name: "design.json", password: "owl", details: { student: "Ava Lopez" } });
  const dec = new engine.Decoder();
  dec.push(s.enc.meta);
  for (let i = 0; i < 4 * s.enc.k + 20 && !dec.done; i++) dec.push(s.enc.symbol());
  const got = await dec.finish("owl");
  assert.equal(got.ok, true);
  assert.deepEqual([...got.bytes], [...bytes]);
  assert.equal(got.details.student, "Ava Lopez");
});

// jumpstart-3d: second review of the port. <beam-send> (the element the app shows) reloads its file 450 ms after each key in the
// password box. With a project code on screen, the student picks STL (slow to make: the app clears the element and starts making it)
// and types a password while it is made: the debounce reloaded the OLD project file and turned Start on, so the project could be sent
// while STL was still being made. Now the app's clear() drops the element's file: until the app hands over the new one there is
// nothing to reload, and that load reads the password as it is then. Node has no DOM, so a small stand-in is enough for the element.
function fakeDom() {
  const stub = (init = {}) => new Proxy(function () {}, {
    get: (t, k) => (k in init ? init[k] : k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => 0 : k === "then" ? undefined : (init[k] = stub())),
    set: (t, k, v) => { init[k] = v; return true; },
    apply: () => stub(),
  });
  const node = (id) => stub(id === "qr" ? { width: 240, height: 240, getContext: () => stub(), style: stub() } : { value: "", textContent: "", disabled: false, hidden: false, checked: false });
  const defined = new Map();
  const g = {
    HTMLElement: class {
      constructor() { this._a = new Map(); }
      attachShadow() { const ids = new Map(); return (this.shadowRoot = { set innerHTML(v) {}, fullscreenElement: null, getElementById: (id) => ids.get(id) || ids.set(id, node(id)).get(id) }); }
      getAttribute(n) { return this._a.has(n) ? this._a.get(n) : null; } hasAttribute(n) { return this._a.has(n); } setAttribute(n, v) { this._a.set(n, String(v)); }
      dispatchEvent() { return true; } addEventListener() {}
    },
    customElements: { get: (n) => defined.get(n), define: (n, c) => defined.set(n, c) },
    ResizeObserver: class { observe() {} disconnect() {} },
    devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800,
  };
  const saved = Object.keys(g).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(g)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return { defined, restore: () => { for (const [k, d] of saved) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

test("<beam-send>: a password typed while the app makes a new format does not reload the old file", async () => {
  const dom = fakeDom();
  try {
    await import("../src/beamcode.js?element");
    const BeamSend = dom.defined.get("beam-send");
    const el = new BeamSend();
    el._size = el._small = () => {}; // layout only
    const $ = el.$;
    await el.load(bytes, { name: "Lopez, Ava, Keychain.json" }); // the project code is ready
    assert.equal($("go").disabled, false);
    el.clear(); // the student picks STL: the app clears the element while it makes the STL (src/beamsend.js load())
    assert.equal($("go").disabled, true);
    $("pw").value = "owl"; $("pw").oninput(); // and types a password meanwhile
    await new Promise((r) => setTimeout(r, 600)); // past the 450 ms debounce
    assert.equal(el.sender.enc, null, "the old project file was not loaded again");
    assert.equal($("go").disabled, true, "Start stays off until the STL is ready");
    const stl = new File([new Uint8Array(400).fill(7)], "design.stl"); // the app hands over a File
    const i = await el.load(stl, { name: "design.stl" }); // the STL arrives: it uses the password typed meanwhile
    assert.equal(i.encrypted, true); assert.equal(i.name, "design.stl");
    assert.equal($("go").disabled, false);
    // a password change now reloads the STL (the file on screen), not the project
    $("pw").value = "owl2"; $("pw").oninput();
    assert.equal($("go").disabled, true, "the old code goes at once");
    await until(() => el.sender.enc);
    assert.equal(el.sender.prep.name, "design.stl");
  } finally { dom.restore(); }
});
