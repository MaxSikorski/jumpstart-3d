import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as THREE from "../third_party/three/build/three.module.js";
import { loadKernel } from "./stepspeed-kernel.mjs";

const plane = { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] };
const circle = (r) => [{ t: "circle", c: [0, 0], r }];
const read = (name) => readFileSync(new URL("../src/" + name, import.meta.url), "utf8");

test("Cut finds a body reached only by the leaned end of the extrusion", () => {
  const doc = { bodies: [{ id: "target" }] };
  const target = new THREE.Box3(new THREE.Vector3(15, -2, 15), new THREE.Vector3(19, 2, 19));
  const sketch = { plane };
  const poly = Array.from({ length: 32 }, (_, i) => {
    const a = i * Math.PI / 16;
    return [2 * Math.cos(a), 2 * Math.sin(a)];
  });
  const advanced = read("advanced.js"), sceneSource = read("scene.js");
  const planeMatrix = sceneSource.slice(sceneSource.indexOf("export function planeMatrix"), sceneSource.indexOf("// a node's trailing Scale feature")).replace("export ", "");
  const search = advanced.slice(advanced.indexOf("  let pendingSketch = null;"), advanced.indexOf("  // is world point p inside body"));
  const participants = runInNewContext(planeMatrix + search + "\nparticipants", {
    THREE, store: { doc }, scene: { bodyTightBox: () => target },
    findSketch: () => sketch, regionsFor: () => [{ poly }],
  });
  const st = { kind: "extrude", op: "cut", sketchId: "sketch", profiles: new Map([[0, { index: 0 }]]), mode: "one", dist: 20, tiltDir: 0 };
  assert.equal(participants(doc, st).length, 0);
  assert.equal(participants(doc, { ...st, tilt: 45 }).join(","), "target");
});

test("Tilt preserves the taper of a ring's bore", async () => {
  const { evalNode, __R: R } = await loadKernel();
  const ring = { t: "extrude", plane, regions: [{ outer: circle(10), holes: [circle(4)] }], dist: 10, taper: 8 };
  const straight = R.measureVolume(evalNode(ring));
  const tilted = R.measureVolume(evalNode({ ...ring, tilt: 20 }));
  assert.ok(Math.abs(straight - 2021) < 1, `expected the drafted ring, got ${straight} mm³`);
  assert.ok(Math.abs(straight - tilted) < 1, `adding tilt changed the volume from ${straight} to ${tilted} mm³`);
});
