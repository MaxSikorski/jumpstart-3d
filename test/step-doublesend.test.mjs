import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./bridgenode.mjs";
import { loadKernel } from "./stepspeed-kernel.mjs";
import { KernelClient } from "../src/kernelClient.js";
import { contentId, toB64 } from "../src/meshimport.js";
import { assetPayload } from "../src/meshstore.js";

const { SceneSync } = await import("../src/scene.js");

test("one cold STEP import builds and delivers its mesh once as the asset hash settles", async (t) => {
  const engine = await loadKernel();
  // Hold the digest until the scene has seen the new body, as on a ready worker.
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  let finishHash;
  t.mock.method(crypto.subtle, "digest", (...args) => new Promise((resolve, reject) => {
    finishHash = () => digest(...args).then(resolve, reject);
  }));
  const requests = [], stages = [];
  let builds = 0, sends = 0, uploads = 0;
  const kernel = new KernelClient({
    onBuildProgress: ({ stage }) => stages.push(stage),
    onResults: (results) => { sends += results.length; },
  });
  kernel.worker = { postMessage: (message) => requests.push(message) };
  kernel.handle({ type: "ready" });
  const scene = Object.assign(Object.create(SceneSync.prototype), {
    kernel, views: new Map(), errors: new Map(), refresh() {}, syncSketches() {}, syncPlanes() {},
  });
  const bytes = readFileSync(new URL("./fixtures/judge/cube.step", import.meta.url));
  const id = contentId(bytes);
  const asset = { kind: "step", name: "Cube", data: toB64(bytes) };
  const body = { id: "cube", node: { t: "step", asset: id, mods: [] } };
  const doc = { bodies: [body], assets: { [id]: asset } };
  scene.sync(doc);
  const hashed = assetPayload(asset).pending;
  await finishHash();
  await hashed;
  await new Promise((resolve) => setImmediate(resolve));

  while (requests.length) {
    const message = requests.shift();
    if (message.type === "asset") {
      uploads++;
      engine.setAsset(message.id, message.kind, new Uint8Array(message.bytes));
      continue;
    }
    assert.equal(message.type, "build");
    builds += message.bodies.length;
    const results = engine.buildBodies(message.bodies, message.quality, {
      onProgress: (event) => kernel.handle({ ...event, type: "progress", req: message.req }),
    });
    kernel.handle({ type: "built", req: message.req, results });
    for (const result of results) assert(result.ok, result.error);
  }
  assert.deepEqual({ uploads, builds, sends, stages }, {
    uploads: 1, builds: 1, sends: 1, stages: ["reading", "building", "meshing", "sending"],
  });
  assert(kernel.get(body._key)?.ok);
});
