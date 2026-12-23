// jumpstart-3d: src/showwhole.js: where a maker's new object is shown beside its dialog
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
const root = fileURLToPath(new URL("../", import.meta.url));
const out = await build({ stdin: { contents: 'export * from "./src/showwhole.js"; export * as THREE from "three";', resolveDir: root }, bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", alias: { three: root + "third_party/three/build/three.module.js", "opentype.js": root + "third_party/opentype.js/dist/opentype.module.js" } });
const { freeArea, ballView, THREE } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

test("the free area is the roomiest strip beside the dialog", () => {
  assert.deepEqual(freeArea(1040, 805, { left: 640, right: 920, top: 10, bottom: 795 }), { x: 0, y: 0, w: 640, h: 805 }); // a desktop: left of it
  assert.deepEqual(freeArea(375, 500, { left: 85, right: 365, top: 200, bottom: 446 }), { x: 0, y: 0, w: 375, h: 200 }); // a phone: above it
  assert.deepEqual(freeArea(800, 600, null), { x: 0, y: 0, w: 800, h: 600 });
  assert.deepEqual(freeArea(800, 600, { left: 900, right: 1200, top: 0, bottom: 600 }), { x: 0, y: 0, w: 800, h: 600 }); // the dialog is not over the view
});

test("a ball lands in the middle of the free area and fits in it", () => {
  const w = 1040, h = 805, fov = (35 * Math.PI) / 180, area = { x: 0, y: 0, w: 640, h: 805 }, center = new THREE.Vector3(10, 20, 150);
  const cam = new THREE.PerspectiveCamera(35, w / h, 1, 1e5); cam.up.set(0, 0, 1);
  const dir = new THREE.Vector3(0.5, -0.7, 0.4).normalize();
  cam.position.copy(center).addScaledVector(dir, 500); cam.lookAt(center); cam.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const v = ballView({ center, radius: 180 }, area, { w, h, fov, right, up });
  cam.position.copy(v.target).addScaledVector(dir, v.dist); cam.lookAt(v.target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const px = (p) => { const q = p.clone().project(cam); return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h]; };
  const [x, y] = px(center);
  assert.ok(Math.abs(x - 320) < 2 && Math.abs(y - 402.5) < 2, `middle at ${x}, ${y}`);
  for (const d of [right, up]) for (const k of [-180, 180]) { const [a, b] = px(center.clone().addScaledVector(d, k)); assert.ok(a > 0 && a < 640 && b > 0 && b < 805, `edge at ${a}, ${b}`); }
});
