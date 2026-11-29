// Web Worker hosting the OpenCascade kernel.
import opencascade from "replicad-opencascadejs";
import { gunzip } from "./inflate.js";
import { initKernel, buildBodies, exportMeshes, contactPairs, exportStep, clearCache, setAsset, errorText, fontsReady, puzzleInfo } from "./kernel.js";
import { runCodeCad } from "./codecad-worker.js"; // jumpstart-3d: Code CAD
import { startManifold, manifoldReady } from "./meshbool.js"; // jumpstart-3d: Manifold mesh booleans
import { drawingViews } from "./kernel.js"; // jumpstart-3d: body drawing

let ready = null;

async function fetchBytes(parts, onProgress) {
  // parts: [{url, gz}] fetched in order and concatenated
  const chunks = [];
  let total = 0;
  for (const part of parts) {
    if (part.bytes) {
      // standalone file: the engine was embedded in the page and handed over directly
      let buf = new Uint8Array(part.bytes);
      if (buf[0] === 0x1f && buf[1] === 0x8b) buf = await gunzip(buf);
      chunks.push(buf); total += buf.length;
      continue;
    }
    const res = await fetch(part.url);
    if (!res.ok) throw new Error(`Couldn't load the geometry engine (${res.status})`);
    let stream = res.body;
    const size = +res.headers.get("content-length") || part.size || 0;
    let got = 0;
    const counter = new TransformStream({
      transform(chunk, ctl) { got += chunk.length; onProgress(got, size, part); ctl.enqueue(chunk); },
    });
    stream = stream.pipeThrough(counter);
    let buf = new Uint8Array(await new Response(stream).arrayBuffer());
    // gzip magic: decompress here (the host may or may not have done it already)
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      buf = await gunzip(buf);
    }
    chunks.push(buf);
    total += buf.length;
  }
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// errors in words: the geometry engine's own exceptions have no message of their own
function errText(e) {
  const m = e && e.message;
  if (m && !/^\[object /.test(m)) return m;
  const s = String(e);
  if (/WebAssembly\.Exception|^\[object /.test(s) || (typeof WebAssembly !== "undefined" && WebAssembly.Exception && e instanceof WebAssembly.Exception))
    return "The geometry engine couldn't build this. Try a slightly different size or position (faces that line up exactly, or a part that only just touches, are the usual cause).";
  return s;
}
self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === "init") {
      ready = (async () => {
        const bytes = await fetchBytes(msg.parts, (got, size, part) =>
          self.postMessage({ type: "progress", got, size, part: part.url }));
        self.postMessage({ type: "progress", phase: "compile" });
        await initKernel(opencascade, bytes);
      })();
      await ready;
      self.postMessage({ type: "ready" });
    } else if (msg.type === "build") {
      await ready;
      await manifoldReady(); // jumpstart-3d: Manifold starts with the first imported mesh; a build waits for it (nothing when no mesh was imported)
      await fontsReady();
      // jumpstart-3d: scoped stage messages are independent of engine loading.
      const res = buildBodies(msg.bodies, msg.quality || 1, { perf: msg.perf, onProgress: (event) => self.postMessage({ type: "progress", req: msg.req, ...event }) }); // jumpstart-3d: perf panel
      const transfer = [];
      for (const r of res) if (r.ok) {
        const m = r.mesh;
        transfer.push(m.vertices.buffer, m.normals.buffer, m.triangles.buffer, m.lines.buffer);
      }
      self.postMessage({ type: "built", req: msg.req, results: res }, transfer);
    // jumpstart-3d: body drawing
    } else if (msg.type === "drawing") {
      await ready; await manifoldReady(); await fontsReady();
      const data = drawingViews(msg.bodies, msg.views, (view, i, n) => self.postMessage({ type: "drawingView", req: msg.req, view, i, n }));
      self.postMessage({ type: "drawing", req: msg.req, data });
    // jumpstart-3d: body drawing
    } else if (msg.type === "step") {
      await ready;
      await manifoldReady(); // jumpstart-3d: Manifold
      const buf = exportStep(msg.bodies).buffer; // jumpstart-3d: the engine's file bytes (a fresh buffer of exactly the file), not a Blob, which Safari cannot read here in the single file
      self.postMessage({ type: "step", req: msg.req, data: buf }, [buf]);
    } else if (msg.type === "code") { // jumpstart-3d: Code CAD. only the temporary worker that codecadclient.js starts is sent this
      await ready;
      await manifoldReady(); // jumpstart-3d: Manifold
      const r = await runCodeCad(msg);
      self.postMessage({ type: "coded", req: msg.req, bytes: r.bytes }, [r.bytes]);
    } else if (msg.type === "dropasset") { // jumpstart-3d: Code CAD. frees the bytes of a file the design no longer has
      setAsset(msg.id, "step", new Uint8Array(0));
    } else if (msg.type === "exportMesh") {
      // STL / 3MF: every body meshed again from its exact shape, finer than the view
      await ready;
      await fontsReady();
      await manifoldReady(); // jumpstart-3d: Manifold
      const res = exportMeshes(msg.bodies, msg.level);
      const transfer = [];
      for (const r of res) if (r.ok) transfer.push(r.mesh.vertices.buffer, r.mesh.normals.buffer, r.mesh.triangles.buffer);
      self.postMessage({ type: "exportMesh", req: msg.req, results: res }, transfer);
    } else if (msg.type === "contacts") {
      // Clearance: bodies that touch or overlap
      await ready;
      await fontsReady();
      await manifoldReady(); // jumpstart-3d: Manifold
      self.postMessage({ type: "contacts", req: msg.req, results: contactPairs(msg.bodies, msg.gap) });
    } else if (msg.type === "puzzleInfo") {
      // Puzzlefier: cut the shape into pieces (kept for the piece bodies) and say how many
      await ready;
      await fontsReady();
      await manifoldReady(); // jumpstart-3d: Manifold, as the other geometry requests
      self.postMessage({ type: "puzzleInfo", req: msg.req, results: puzzleInfo(msg.node) });
    } else if (msg.type === "asset") {
      setAsset(msg.id, msg.kind, new Uint8Array(msg.bytes));
      if (msg.kind === "mesh") startManifold(); // jumpstart-3d: Manifold, fire and forget (a failed start leaves OpenCascade doing the booleans)
    } else if (msg.type === "clear") {
      clearCache();
    }
  } catch (e) {
    const detail = errorText(e); // jumpstart-3d: errorText reads engine exceptions
    self.postMessage({ type: "error", req: msg.req, error: detail === "Standard_Failure" || /^\[object /.test(detail) ? errText(e) : detail });
  }
};
