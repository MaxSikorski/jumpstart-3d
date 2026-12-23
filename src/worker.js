// Web Worker hosting the OpenCascade kernel.
import opencascade from "replicad-opencascadejs";
import { gunzip } from "./inflate.js";
import { initKernel, engineMemMB, buildBodies, exportMeshes, contactPairs, exportStep, clearCache, setAsset, dropAsset, errorText, fontsReady, puzzleInfo, storageInfo } from "./kernel.js";
import { runCodeCad } from "./codecad-worker.js"; // jumpstart-3d: Code CAD
import { isDirectMeshNode } from "./fullmesh.js"; // jumpstart-3d: direct builds can finish independently of Manifold
import { startManifold, manifoldReady } from "./meshbool.js"; // jumpstart-3d: Manifold mesh booleans
import { drawingViews } from "./kernel.js"; // jumpstart-3d: body drawing

let ready = null;

// jumpstart-3d: buffers in a result batch are transferable exactly once.
function sendMeshes(type, req, results, extra = {}) { // extra: the engine's memory (mem) after a build
  const buffers = new Set();
  for (const { ok, mesh } of results) if (ok) {
    for (const key of ["vertices", "normals", "triangles", "lines"]) {
      if (mesh[key]) buffers.add(mesh[key].buffer);
    }
  }
  self.postMessage({ type, req, results, ...extra }, [...buffers]);
}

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
        // another engine compiled it already: start from that (quicker, less memory)
        if (msg.module) {
          try { await initKernel(opencascade, null, msg.module); return; } catch (e) { /* fall back to the bytes */ }
        }
        const bytes = await fetchBytes(msg.parts, (got, size, part) =>
          self.postMessage({ type: "progress", got, size, part: part.url }));
        self.postMessage({ type: "progress", phase: "compile" });
        let module = null;
        if (msg.share && typeof WebAssembly !== "undefined" && WebAssembly.compile) { try { module = await WebAssembly.compile(bytes); } catch (e) { module = null; } }
        if (module) {
          await initKernel(opencascade, null, module);
          try { self.postMessage({ type: "module", module }); } catch (e) { /* this browser can't pass it on */ }
        } else await initKernel(opencascade, bytes);
      })();
      await ready;
      self.postMessage({ type: "ready" });
    } else if (msg.type === "build") {
      await ready;
      if (msg.bodies.some(b => !isDirectMeshNode(b.node))) await manifoldReady(); // jumpstart-3d: direct meshes never wait for Manifold
      await fontsReady();
      // jumpstart-3d: scoped stage messages are independent of engine loading.
      const res = buildBodies(msg.bodies, msg.quality || 1, { perf: msg.perf, onProgress: (event) => self.postMessage({ type: "progress", req: msg.req, ...event }) }); // jumpstart-3d: perf panel
      sendMeshes("built", msg.req, res, { mem: engineMemMB() });
    // jumpstart-3d: body drawing
    } else if (msg.type === "drawing") {
      await ready; await manifoldReady(); await fontsReady();
      const data = drawingViews(msg.bodies, msg.views, (view, i, n) => self.postMessage({ type: "drawingView", req: msg.req, view, i, n }));
      self.postMessage({ type: "drawing", req: msg.req, data });
    // jumpstart-3d: body drawing
    } else if (msg.type === "step") {
      await ready;
      await manifoldReady(); // jumpstart-3d: Manifold
      await fontsReady(); // jumpstart-3d: text in a loaded font
      const failed = []; // jumpstart-3d: bodies that could not be built and so are not in the file
      const buf = exportStep(msg.bodies, failed).buffer; // jumpstart-3d: the engine's file bytes (a fresh buffer of exactly the file), not a Blob, which Safari cannot read here in the single file
      self.postMessage({ type: "step", req: msg.req, data: buf, failed }, [buf]);
    } else if (msg.type === "code") { // jumpstart-3d: Code CAD. only the temporary worker that codecadclient.js starts is sent this
      await ready;
      await manifoldReady(); // jumpstart-3d: Manifold
      const r = await runCodeCad(msg);
      self.postMessage({ type: "coded", req: msg.req, bytes: r.bytes }, [r.bytes]);
    } else if (msg.type === "dropasset") { // jumpstart-3d: Code CAD. frees the bytes of a file the design no longer has
      dropAsset(msg.id);
    } else if (msg.type === "exportMesh") {
      // STL / 3MF: CAD bodies are meshed at export quality. Indexed bodies keep their triangles.
      await ready;
      await fontsReady();
      if (msg.bodies.some(b => !isDirectMeshNode(b.node))) await manifoldReady(); // jumpstart-3d: direct meshes never wait for Manifold
      sendMeshes("exportMesh", msg.req, exportMeshes(msg.bodies, msg.level, msg.quality));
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
    } else if (msg.type === "storageInfo") {
      // Storage from a shape: make the pieces (kept for the piece bodies) and say what they are
      await ready;
      await fontsReady();
      await manifoldReady(); // jumpstart-3d: Manifold, as the other geometry requests
      let results;
      try { results = storageInfo(msg.node); } catch (e) { results = { error: (e && e.message) || errText(e) }; } // jumpstart-3d: errText, the engine's own exceptions have no message
      self.postMessage({ type: "storageInfo", req: msg.req, results });
    } else if (msg.type === "asset") {
      setAsset(msg.id, msg.kind, new Uint8Array(msg.bytes));
      if (msg.kind === "mesh") startManifold(); // jumpstart-3d: start asynchronously as the bytes arrive
    } else if (msg.type === "clear") {
      clearCache();
    }
  } catch (e) {
    const detail = errorText(e); // jumpstart-3d: errorText reads engine exceptions
    self.postMessage({ type: "error", req: msg.req, error: detail === "Standard_Failure" || /^\[object /.test(detail) ? errText(e) : detail });
  }
};
