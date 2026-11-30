import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readMeshFile, holesText, importsAtOnce } from "../src/meshimport.js";

function importFixture(name) {
  return readMeshFile(readFileSync(new URL("./fixtures/" + name, import.meta.url)), name);
}

test("closing the open box measures its missing top and asks before import", async () => {
  const info = await importFixture("open-box-missing-top.stl");
  const { mesh, report } = info;
  assert.equal(report.filled, 1);
  assert.equal(report.holes.length, 1);
  const { w, h, area } = report.holes[0];
  assert.ok(Math.abs(w - 30) <= 0.5, `width was ${w}`);
  assert.ok(Math.abs(h - 30) <= 0.5, `height was ${h}`);
  assert.ok(Math.abs(area - 900) <= 0.5, `area was ${area}`);
  assert.equal(mesh.I.length / 3, 12);
  // A closed result still needs confirmation when the importer added a surface.
  assert.equal(report.open, 0);
  assert.equal(report.nonManifold, 0);
  assert.equal(importsAtOnce(mesh, info), false);
  const text = holesText(report);
  assert.match(text, /30 × 30 mm/);
  assert.match(text, /900 mm²/);
  assert.doesNotMatch(text, /small/i);
});

test("the closed 40 × 30 × 20 mm box imports at once", async () => {
  const info = await importFixture("box-40x30x20mm.stl");
  assert.equal(info.report.filled, 0);
  assert.equal(importsAtOnce(info.mesh, info), true);
});
