// Convert mode (v3.0.8.4): Class Quest 1.2 loads this app, invisibly, in a frame with
// "#js3d-convert" and sends it students' project files; the app rebuilds each design with the
// geometry engine and sends back the STL and/or 3MF, the same files Open/Export would save. Nothing
// is shown, saved or remembered: this module is imported first, so before any other code runs it
// turns this copy's browser storage into a no-op (local files can share storage with the
// teacher's own JumpStart 3D, whose designs and settings must not change).
//
// Messages (window.postMessage between Class Quest and this frame):
//   → parent  { js3d: "hello", version }            as soon as the app's code runs
//   → parent  { js3d: "ready" }                      the geometry engine has started
//   ← parent  { js3d: "convert", id, text, formats: ["stl","3mf"], quality: "standard"|"fine"|"extra" }
//   → parent  { js3d: "result", id, ok, files: [{ fmt, name, bytes }], bodies, errors, error }
import { VERSION } from "./version.js";

export const CONVERT = (() => {
  try { return window.parent !== window && /(^#|[#&])js3d-convert\b/.test(location.hash); } catch (e) { return false; }
})();

// jumpstart-3d: convert mode reads nothing stored either. The original only made writes no-ops, so this frame still read the
// person's settings and saved records (a file:// page shares storage with the teacher's own copy, and our designs storage,
// autosave checkpoints, folder copies and "Your server" address live there). Here localStorage and sessionStorage become
// empty in-memory stores and IndexedDB is absent, the same private workspace src/embed.js gives a framed page, so every part
// of the app (backups, autosave, recovery, the mesh cache, folder copies, Your server) starts empty and writes nowhere.
// The original's no-ops stay as a second guard; if the browser refuses the swap, the convert service refuses to work.
let isolated = false;
function memoryStorage() {
  const values = new Map();
  const methods = {
    key(i) { return [...values.keys()][i] ?? null; },
    getItem(k) { return values.get(String(k)) ?? null; },
    setItem(k, v) { values.set(String(k), String(v)); },
    removeItem(k) { values.delete(String(k)); },
    clear() { values.clear(); },
  };
  return new Proxy({}, {
    get(_, key) { if (key === "length") return values.size; if (Object.hasOwn(methods, key)) return methods[key]; return values.get(key); },
    set(_, key, value) { values.set(String(key), String(value)); return true; },
    deleteProperty(_, key) { values.delete(key); return true; },
    has(_, key) { return values.has(key) || key === "length" || Object.hasOwn(methods, key); },
    ownKeys() { return [...values.keys()]; },
    getOwnPropertyDescriptor(_, key) { if (values.has(key)) return { configurable: true, enumerable: true, writable: true, value: values.get(key) }; },
  });
}

if (CONVERT) {
  try {
    const noop = function () {};
    Storage.prototype.setItem = noop; Storage.prototype.removeItem = noop; Storage.prototype.clear = noop;
  } catch (e) {}
  try { indexedDB.open = () => { throw new Error("storage is off in convert mode"); }; } catch (e) {}
  try { // jumpstart-3d: private, empty storage (see above)
    for (const name of ["localStorage", "sessionStorage"]) { const mem = memoryStorage(); Object.defineProperty(window, name, { configurable: true, get: () => mem }); }
    Object.defineProperty(window, "indexedDB", { configurable: true, get: () => undefined });
    const S = typeof Storage === "function" ? Storage : null; // jumpstart-3d: Node 22 (CI) has no Storage global; every browser does
    isolated = window.indexedDB === undefined && !(S && window.localStorage instanceof S);
  } catch (e) { isolated = false; }
  try { window.parent.postMessage({ js3d: "hello", version: VERSION }, "*"); } catch (e) {}
}

// jumpstart-3d: what a convert request may carry
const MAX_TEXT = 64 * 1024 * 1024; // characters of project file text (a design with big imported meshes is a few MB; this stops a page from swamping the frame)
const MAX_WAITING = 16; // designs queued at once
const FORMATS = ["stl", "3mf"], QUALITIES = ["standard", "fine", "extra"];
const ENGINE_WAIT = 4 * 60000; // jumpstart-3d: how long a request waits for the geometry engine to start (a slow school laptop takes well under a minute)

// jumpstart-3d: the answer to one convert request, from what app.convertProject gave back. A print with a body missing is never a good
// submission: if a body failed to build, or was still building when the wait ended, the answer is ok:false with those bodies named
// (and no files, so Class Quest cannot keep the incomplete print as the student's work). The shape of the answer is the original's.
export function resultMessage(id, r) {
  const files = Array.isArray(r && r.files) ? r.files : [];
  const failed = Array.isArray(r && r.errors) ? r.errors.map(String) : [];
  const pending = Array.isArray(r && r.pending) ? r.pending.map(String) : [];
  const names = (list) => (list.length > 12 ? list.slice(0, 12).join(", ") + " and " + (list.length - 12) + " more" : list.join(", "));
  const errors = [...failed, ...pending.map((n) => n + " (did not finish building)")];
  const why = [];
  if (failed.length) why.push("these bodies could not be built: " + names(failed));
  if (pending.length) why.push("these bodies did not finish building in time: " + names(pending));
  const error = why.length ? "This design was not converted, because " + why.join("; and ") + "." : files.length ? null : "There was nothing to print in this design.";
  return { js3d: "result", id, ok: !error, files: error ? [] : files, bodies: r && r.bodies, errors, error };
}

// started by app.js once the app is up
export function startConvertService(app) {
  if (!CONVERT) return;
  // jumpstart-3d: replies go to the parent window only. The answer to a request goes to the origin that sent it, so it cannot
  // reach another site if the parent page navigates meanwhile; a file:// parent has the opaque origin "null", which postMessage
  // cannot name, so that one (and the version-only "ready") goes to "*". A reply only ever holds what the request sent.
  const reply = (m, transfer, origin) => {
    const to = origin && origin !== "null" ? origin : "*";
    try { window.parent.postMessage(m, to, [...new Set(transfer || [])]); } // each buffer once, or the browser refuses the transfer
    catch (e) { try { window.parent.postMessage(m, to); } catch (e2) {} } // copying instead of moving still answers
  };
  let ready = false, chain = Promise.resolve(), waiting = 0;
  // jumpstart-3d: one shared wait for the engine (the original started another 200 ms timer for every request sent before it was up).
  // It ends with an error when the engine reports that it could not start (kernel.failed) or after ENGINE_WAIT, so the requests
  // waiting on it are answered instead of waiting forever. A request sent after that starts a new wait (the engine may be up by then).
  let engineUp = null;
  const waitReady = () => engineUp || (engineUp = new Promise((res, rej) => {
    const t0 = Date.now();
    const t = setInterval(() => {
      const k = app.kernel;
      if (k && k.ready) { clearInterval(t); res(); }
      else if (k && k.failed) { clearInterval(t); rej(new Error("The geometry engine could not start here (" + k.failed + "), so nothing can be converted.")); }
      else if (Date.now() - t0 > ENGINE_WAIT) { clearInterval(t); rej(new Error("The geometry engine did not start within " + ENGINE_WAIT / 60000 + " minutes, so nothing can be converted.")); }
    }, 200);
  }).then(() => { if (!ready) { ready = true; reply({ js3d: "ready", version: VERSION }); } }, (err) => { engineUp = null; throw err; }));
  waitReady().catch(() => {}); // jumpstart-3d: answered per request below
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || window.parent === window) return; // jumpstart-3d: only the page this frame is in may ask
    const m = e.data;
    if (!m || typeof m !== "object" || m.js3d !== "convert" || typeof m.text !== "string") return;
    // jumpstart-3d: the id comes back as sent: a number or a short text only
    const id = typeof m.id === "string" && m.id.length <= 256 ? m.id : Number.isFinite(m.id) ? m.id : null;
    if (id === null && m.id != null) return;
    const fail = (error) => reply({ js3d: "result", id, ok: false, files: [], error }, null, e.origin);
    if (!isolated) { fail("This browser would not keep the convert frame's storage private, so it will not convert."); return; } // jumpstart-3d
    if (m.text.length > MAX_TEXT) { fail("That project file is too big to convert here (over 64 MB)."); return; } // jumpstart-3d
    if (waiting >= MAX_WAITING) { fail("Too many designs are waiting: send it again when the others are done."); return; } // jumpstart-3d
    const formats = Array.isArray(m.formats) ? FORMATS.filter((f) => m.formats.includes(f)) : []; // jumpstart-3d: known formats, each once
    const quality = QUALITIES.includes(m.quality) ? m.quality : undefined; // jumpstart-3d
    const text = m.text, origin = e.origin;
    if (!ready) reply({ js3d: "busy", id, note: "starting" }, null, origin);
    waiting++;
    const up = waitReady(); // jumpstart-3d: the wait this request joins: if it fails, every request that joined it is answered with the error
    up.catch(() => {}); // jumpstart-3d: handled when this request's turn comes
    // one design at a time
    chain = chain.then(async () => {
      try {
        await up; // jumpstart-3d: inside the try, so a failed engine start is answered
        const r = await app.convertProject(text, formats.length ? formats : ["stl"], quality);
        const m = resultMessage(id, r); // jumpstart-3d: ok:false when a body failed or did not finish
        reply(m, m.files.map((f) => f.bytes.buffer), origin);
      } catch (err) {
        reply({ js3d: "result", id, ok: false, files: [], error: (err && err.message) || String(err) }, null, origin);
      } finally { waiting--; }
    });
  });
}
