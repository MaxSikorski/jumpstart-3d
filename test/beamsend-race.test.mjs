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
