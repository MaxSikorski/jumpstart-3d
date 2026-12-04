import test from "node:test";
import assert from "node:assert/strict";
import { cleanMarbleRun, RUN_LIMITS } from "../src/marbleguard.js";
import { defaultRun } from "../src/marbleconfig.js";

const defaults = {
  marble: 16, lanes: 2, printer: "a1", trackColor: "#112233", poleColor: "#445566",
  marbles: [{ color: "#e53935" }],
};
const pieces = { straight: { p: { len: 2, drop: 1 } }, loop: { one: true, p: { size: 1 } } };
const clean = (data) => cleanMarbleRun({ v: 1, ...data }, defaults, pieces, { a1: {} }, [12.7, 16, 25]);

test("saved runs keep bounded geometry and drop addresses and unknown settings", () => {
  const run = clean({
    pieces: [
      { id: "m1", type: "straight", p: { len: 8, drop: 2, src: "https://example.invalid/track" } },
      { id: "m2", type: "loop", parent: "m1", p: { size: 1e30 }, z: Infinity },
      { id: "m3", type: "constructor" },
    ],
    printer: "constructor", trackColor: "url(https://example.invalid/track)", lanes: 6,
    signs: [{ id: "s1", piece: "m1", text: "<svg onload=alert(1)>", font: "constructor",
      pic: { src: "https://example.invalid/sign", rings: [[[0, 0], [1, 0], [0, 1]]] } }],
  });
  assert.deepEqual(run.pieces.map((pc) => pc.p), [{ len: 8, drop: 2 }, { size: 2 }]);
  assert.equal(run.pieces[1].z, 0);
  assert.equal(run.pieces[1].parent, "m1");
  assert.equal(run.lanes, 1);
  assert.equal(run.printer, "a1");
  assert.equal(run.trackColor, defaults.trackColor);
  assert.equal(run.signs[0].font, "sans");
  assert.equal(run.signs[0].text, "<svg onload=alert(1)>");
  assert.deepEqual(run.signs[0].pic, { rings: [[[0, 0], [1, 0], [0, 1]]] });
});

test("saved runs reject oversized lists and discard invalid traced points", () => {
  assert.equal(clean({ pieces: { length: 1 } }), null);
  assert.equal(clean({ pieces: new Array(RUN_LIMITS.pieces + 1) }), null);
  const run = clean({
    pieces: [{ id: "m1", type: "straight" }],
    signs: [
      { id: "s1", piece: "m1", pic: { rings: [[[0, 0], [1, 0], [0, 1e30]]] } },
      { id: "s2", piece: "m1", pic: { rings: [Array(2501).fill([0, 0])] } },
    ],
  });
  assert.ok(run.signs.every((sign) => !Object.hasOwn(sign, "pic")));
});

test("saved runs reject excessive lane length before laying out sections", () => {
  const pieces = Array.from({ length: 48 }, (_, i) => ({
    id: `long-${i}`, type: "straight", p: { len: 8, drop: i % 2 ? 7 : 4 },
  }));
  const run = { pieces, lanes: 6, marble: 25, printer: "a1mini", maxLen: 40 };
  const saved = { v: 1, ...run };
  assert.equal(cleanMarbleRun({ ...saved, pieces: pieces.slice(0, 3) })?.printer, "a1mini");
  assert.ok(cleanMarbleRun({ ...saved, lanes: 1, maxLen: 0 }));
  assert.equal(cleanMarbleRun(defaultRun())?.pieces.length, 7);
  assert.ok(cleanMarbleRun(saved) === null, "the dense run exceeds the work budget");
});
