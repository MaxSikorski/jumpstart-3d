// jumpstart-3d: Send to Class Quest (src/beamsend.js, the JumpStart original 3.0.8.4). Beamcode sends the file name in the clear in
// every 10th code, even with a password, and designs are named "Last, First, Item". With a password the stream now names the file
// "design.<ext>"; the student's and design's names still reach Class Quest inside the encrypted details. Checked with Beamcode's own
// engine (src/beamcode.js prepare / Encoder / Decoder, what Class Quest's receiver runs), so the receiver's contract still holds.
import { test } from "node:test";
import assert from "node:assert/strict";
await import("./bridgenode.mjs"); // module hooks and browser stand-ins, so src/beamsend.js loads in Node
const { sentName, neutralNameOnPassword } = await import("../src/beamsend.js");
const { default: Beamcode } = await import("../src/beamcode.js");
const { prepare, Encoder, Decoder } = Beamcode.engine;

const REAL = "Lopez, Ava, Keychain.json";
const body = new TextEncoder().encode(JSON.stringify({ app: "jumpstart-3d", doc: { name: "Lopez, Ava, Keychain", bodies: [], sketches: [] } }));
const details = { student: "Ava Lopez", first: "Ava", last: "Lopez", assignment: "Keychain", design: "Lopez, Ava, Keychain", format: "json", grade: "5" };

// a stand-in <beam-send>: its load does what Beamcode's Sender.load does with the name and password (BC.prepare), and its password
// box is $("pw"), as in src/beamcode.js
function element(pw) {
  const box = { value: pw };
  const el = {
    preps: [], $: (id) => (id === "pw" ? box : null),
    async load(input, opts = {}) {
      const name = opts.name || input.name || "file", password = opts.password != null ? opts.password : box.value;
      const prep = await prepare(new Uint8Array(await input.arrayBuffer()), name, password, opts.details);
      this.preps.push(prep);
      return prep;
    },
  };
  return { el: neutralNameOnPassword(el), box };
}
// what a camera in the room reads in the clear (the metadata code), and what Class Quest gets after the password
async function receive(prep, password) {
  const enc = new Encoder(prep, 184), dec = new Decoder();
  const meta = enc.meta;
  dec.push(meta);
  for (let i = 0; i < 4 * enc.k + 20 && !dec.done; i++) dec.push(enc.symbol());
  assert.ok(dec.done, "the stream decodes");
  return { clear: new TextDecoder("latin1").decode(meta), got: await dec.finish(password) };
}

test("sentName: a neutral name only when there is a password", () => {
  assert.equal(sentName(REAL, ""), REAL);
  assert.equal(sentName(REAL, undefined), REAL);
  assert.equal(sentName(REAL, "tiger"), "design.json");
  assert.equal(sentName("Lopez, Ava, Rocket.STL", "tiger"), "design.stl");
  assert.equal(sentName("Lopez, Ava, Rocket.3mf", "tiger"), "design.3mf");
  assert.equal(sentName("no extension", "tiger"), "design");
});

test("with a password the student's name is not in the clear, and Class Quest still gets every detail", async () => {
  const { el } = element("tiger");
  await el.load(new File([body], REAL), { details });
  const { clear, got } = await receive(el.preps[0], "tiger");
  for (const s of ["Lopez", "Ava", "Keychain"]) assert.equal(clear.includes(s), false, `"${s}" is not readable without the password`);
  assert.equal(got.name, "design.json");
  assert.equal(got.ok, true, "checksum and size match");
  assert.deepEqual(got.bytes, body);
  assert.deepEqual(got.details, details, "student, first, last, grade, assignment and design arrive encrypted");
});

test("the password typed after the file was loaded: Beamcode's own reload (load(file), no name) is neutral too", async () => {
  const { el, box } = element("");
  const file = new File([body], REAL);
  await el.load(file, { details });
  assert.equal(el.preps[0].name, REAL, "no password: the name is as before (Class Quest reads it as it always did)");
  box.value = "tiger";
  await el.load(file); // what <beam-send> does 450 ms after the password box changes
  assert.equal(el.preps[1].name, "design.json");
  box.value = "";
  await el.load(file);
  assert.equal(el.preps[2].name, REAL, "password removed: the real name again");
  await el.load(file, { password: "lion" });
  assert.equal(el.preps[3].name, "design.json", "a password passed in opts counts too");
});
