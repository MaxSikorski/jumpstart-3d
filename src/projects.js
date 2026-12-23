// Saving designs (account storage when available, plus this browser), export and import.
import { isSafeThumb } from "./safeurl.js"; // jumpstart-3d: thumbnails must be embedded images
import { store, newDoc, IDENTITY, resolveNode } from "./store.js";
import { CONVERT } from "./convertmode.js";
import { fullMeshAssets } from "./fullmesh.js";
import { translateMeshMatrix } from "./fullmeshview.js";
import { el, uid, debounce, makeZip, fmt } from "./util.js";
import { handOff } from "./sendslicer.js"; // jumpstart-3d: send to slicer
import { ICON } from "./icons.js";
import { initRecovery } from "./recovery.js";
import { openProjectStore } from "./projstore.js"; // jumpstart-3d: designs storage
import { hasPendingAssetKey, isPlainMesh, meshRefs, prepareMeshAssets, pruneAssets } from "./meshstore.js"; // jumpstart-3d: portable asset tables
import { initFolder } from "./folder.js"; // jumpstart-3d: copies in a folder
import { glbBytes } from "./gltf.js"; // jumpstart-3d: glTF export
import { initRemote } from "./remote.js"; // jumpstart-3d: remote
import { embedActive } from "./embedmode.js"; // jumpstart-3d: a framed app is a temporary workspace
import { triangleCodes, paintAttrs, PAINT_NS } from "./paint3mf.js"; // jumpstart-3d: painted 3MF
import { texturedMesh, textureSig } from "./scene.js";
import { packMesh, unpackMesh, unpackBudget } from "./meshpack.js"; // jumpstart-3d: unpackBudget
import { openBodyDrawing } from "./bodydrawing.js"; // jumpstart-3d: body drawing

const LS_PREF = "workplane.pref.v1";

// jumpstart-3d: built meshes from a project file belong to the one load of the design that file opened. They are matched by recipe,
// so if they stayed, a later design with the same recipe (opened, made new, loaded by the agent or a link, even under the same id,
// as JS3D.load(json, { keepId }) allows) would show, export and pack the first file's shape. seedFor() arms them for the next load,
// which must be that design; every later load forgets them before anything is drawn: this wraps store.load once, so it runs ahead
// of the scene's own load listener. seedFor() is the only way meshes are seeded (Open and convert mode).
let seeds = { kernel: null, next: null }; // jumpstart-3d: next: the id of the one load the seeds are for, until that load runs
const storeLoad = store.load;
store.load = function (doc) {
  if (seeds.kernel && seeds.next != null && seeds.next === (doc && doc.id)) seeds.next = null; // jumpstart-3d: the load they came with
  else if (seeds.kernel) { const k = seeds.kernel; seeds = { kernel: null, next: null }; if (k.unseed) k.unseed(); } // jumpstart-3d: any other
  return storeLoad.apply(this, arguments);
};
async function unpackBuilt(j, kind) { // jumpstart-3d: a file's built meshes, unpacked within one budget for the whole file (meshpack.js LIMITS)
  const list = [], budget = unpackBudget(kind);
  if (j && j.built && Array.isArray(j.built.items)) {
    for (const it of j.built.items) { try { list.push({ key: it.key, ms: it.ms, mesh: await unpackMesh(it.data, budget) }); } catch (e) {} }
  }
  return list;
}
// jumpstart-3d: rf4-convert. What is wrong with a project's bodies, or null: each needs a string id no other body has, a node with a
// type, and a placement m of 16 finite numbers (JSON reads 1e400 as Infinity). The checks JS3D.load makes (bridge.js), plus unique ids:
// the scene keeps one view per id, so two bodies with one id would be one shape in the view and twice in a file.
export function bodyProblem(doc) {
  const seen = new Map(), label = (b, i) => "body " + (i + 1) + (b && typeof b.name === "string" ? " (" + JSON.stringify(b.name.slice(0, 60)) + ")" : "");
  for (const [i, b] of doc.bodies.entries()) {
    if (!b || typeof b.id !== "string" || !b.node || typeof b.node.t !== "string" || !Array.isArray(b.m) || b.m.length !== 16 || !b.m.every((x) => typeof x === "number" && isFinite(x))) {
      return label(b, i) + " needs an id, a node and a placement m of 16 finite numbers";
    }
    if (seen.has(b.id)) return label(doc.bodies[seen.get(b.id)], seen.get(b.id)) + " and " + label(b, i) + " share the id " + JSON.stringify(b.id.slice(0, 60)) + "; each body needs its own";
    seen.set(b.id, i);
  }
  return null;
}
function seedFor(kernel, docId, list) { // jumpstart-3d: only this design's meshes, called right before the design is loaded
  if (!kernel || !kernel.seed) return;
  if (kernel.unseed) kernel.unseed();
  seeds = { kernel: null, next: null };
  if (!list.length) return;
  kernel.seed(list);
  seeds = { kernel, next: docId }; // jumpstart-3d: armed for the load of docId that follows at once
}

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

export function initProjects(app) {
  let loads = 0; store.on((k) => { if (k === "load") loads++; }); // jumpstart-3d: the delayed framing of a design is dropped once any other load has happened
  const $ = (id) => document.getElementById(id);
  let db = null, userId = null, downloads = null;
  let remoteOk = false;
  let dirty = false, editedAt = 0; // jumpstart-3d: editedAt: when the last edit was made (the closing tab tells projstore.js, so an older delete cannot be mistaken for a later one)
  let opened = { id: null, at: 0, rev: undefined }; // jumpstart-3d: designs storage. which design is open and the `_updated` and `rev` (list entry, see projstore.js) of the copy it was read from or last saved as
  let revs = 0;
  // jumpstart-3d: designs storage. Designs and the list live in projstore.js (IndexedDB, or localStorage where that fails);
  // the version counters and the last-open id stay in localStorage because they are read synchronously.
  let saving = 0, started = false, openGate;
  const startGate = new Promise((r) => { openGate = r; }); // resume the last design before saving or upgrading the connection
  const ps = openProjectStore({ upgradeAfter: startGate });
  ps.onKept((name) => app.toast(`Saved your edits. Kept "${name}" in Your designs.`)); // jumpstart-3d: another tab's version was displaced by a save; it is kept under this name
  const revOf = async (id) => { try { const e = await ps.entry(id); return (e && e.rev) || undefined; } catch (e) { return undefined; } }; // read before the document: a save in between then shows up as a conflict, never hides one
  const mirror = initFolder({ ps, toast: (m, k) => app.toast(m, k), fileSafe: (t) => fileSafe(t) }); // jumpstart-3d: copies in a folder
  const remote = initRemote({ ps, thumbnail, toast: (m, k) => app.toast(m, k), fileSafe: (t) => fileSafe(t), open: (id) => open(id) }); // jumpstart-3d: remote
  const stateEl = $("savestate");
  const setState = (t) => { stateEl.textContent = t; };

  // ---------------------------------------------------------------- capability setup
  async function capabilities() {
    const c = window.claude;
    if (!c || !c.use) return;
    if (embedActive()) { downloads = await c.use("downloads").catch(() => null); return; } // jumpstart-3d: inside a frame, no account designs either (Max, 2026-11-14); exports still download
    const [d, u, dl] = await Promise.all([c.use("db").catch(() => null), c.use("user").catch(() => null), c.use("downloads").catch(() => null)]);
    downloads = dl;
    if (d && u) {
      try { userId = await u.id(); } catch (e) { userId = null; }
      if (userId) { db = d; remoteOk = true; }
    }
  }
  const col = () => db.collection(`data/users/${userId}/projects`);

  // ---------------------------------------------------------------- index
  const getDoc = (id) => ps.getDoc(id).catch(() => null); // jumpstart-3d: unreadable designs are skipped by local loads
  async function listAll() {
    const map = new Map((await ps.list()).map((p) => [p.id, { ...p, where: "local" }]));
    if (remoteOk) {
      try {
        const snap = await col().orderBy("updated", "desc").limit(200).get();
        for (const d of snap.docs) {
          const v = d.data();
          const cur = map.get(d.id);
          if (!cur || (v.updated || 0) >= (cur.updated || 0)) map.set(d.id, { id: d.id, name: v.name, ver: v.ver || 0, mode: v.mode, updated: v.updated, thumb: v.thumb, where: "account" });
          else cur.where = "both";
        }
      } catch (e) { /* keep local list */ }
    }
    return [...map.values()].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  }
  async function loadDoc(id) {
    let local = await getDoc(id);
    if (remoteOk) {
      try {
        const s = await col().doc(id).get();
        if (s.exists) {
          const v = s.data();
          if (!local || (v.updated || 0) > (local._updated || 0)) local = { ...JSON.parse(v.data), _updated: v.updated };
        }
      } catch (e) {}
    }
    return local;
  }

  // ---------------------------------------------------------------- saving
  function thumbnail() {
    try {
      // draw a fresh frame right before copying it (the canvas doesn't keep old frames)
      app.vp.render();
      const src = app.vp.renderer.domElement;
      const c = document.createElement("canvas");
      c.width = 240; c.height = 150;
      const g = c.getContext("2d");
      const sr = src.width / src.height, tr = 240 / 150;
      let sw = src.width, sh = src.height, sx = 0, sy = 0;
      if (sr > tr) { sw = sh * tr; sx = (src.width - sw) / 2; } else { sh = sw / tr; sy = (src.height - sh) / 2; }
      g.drawImage(src, sx, sy, sw, sh, 0, 0, 240, 150);
      return c.toDataURL("image/jpeg", 0.72);
    } catch (e) { return null; }
  }
  function record(noThumb) { // jumpstart-3d: designs storage. capture the document and list entry (the tab closing skips the thumbnail)
    const doc = store.doc, updated = Date.now();
    return [doc.id, { ...doc, _updated: updated }, { id: doc.id, name: doc.name, ver: doc.ver || 0, mode: doc.mode, updated, rev: ps.tab + ":" + ++revs, thumb: noThumb ? null : thumbnail() }]; // jumpstart-3d: projstore separates the mesh bytes before stringifying
  }
  async function saveRemote(doc, thumb, updated) {
    if (!remoteOk) return false;
    const data = JSON.stringify(pruneAssets(doc)); // jumpstart-3d: account copies embed used assets
    if (data.length > 240000) { remoteNote = "too big for your account storage"; return false; }
    try {
      await col().doc(doc.id).set({ name: doc.name, ver: doc.ver || 0, mode: doc.mode || "beginner", updated, thumb: thumb || "", data });
      return true;
    } catch (e) { remoteNote = e && e.code === "invalid_argument" ? "you can't write here" : "account storage unavailable"; return false; }
  }
  let remoteNote = "";
  async function saveNow() { return (await save()).local; }
  let failToasted = false; // jumpstart-3d: one error toast for a run of failed autosaves; a Save click (loud) always gets its own
  // jumpstart-3d: offer the failed design's self-contained file even if the user has since switched designs.
  const failedMeshDocs = new Set();
  function meshSaveFailed(doc, loud = false) {
    if (!loud && failedMeshDocs.has(doc.id)) return;
    failedMeshDocs.add(doc.id);
    app.toast("Couldn't save the full mesh in this browser. Download the project file to keep it.", "err",
      { label: "Download", run: () => downloadProject(store.doc.id === doc.id ? store.doc : doc) });
  }
  async function save(loud) {
    saving++; // jumpstart-3d: designs storage (the whole block up to the remote save)
    let updated = null, doc, thumb;
    try {
      await startGate;
      // jumpstart-3d: embed scratch
      if (app.embed && app.embed.isScratch(store.doc.id)) return { local: false, any: false };
      doc = store.doc;
      const r = record(); // taken after the wait, so the resumed design is saved, never the blank one
      thumb = r[2].thumb;
      dirty = false;
      // the last argument is read when the write runs: what these edits started from (see `displaced` in projstore.js)
      if (await ps.put(r[0], r[1], r[2], () => (opened.id === r[0] ? opened : null))) { if (store.doc.id === r[0]) opened = { id: r[0], at: r[2].updated, rev: r[2].rev }; if (r[0] !== unproven) ls.set(LS_PREF + ".last", r[0]); updated = r[2].updated; mirror.soon(); } // jumpstart-3d: copies in a folder (soon: not awaited)
      else dirty = true; // not stored: the next edit tries again, and closing the tab still keeps a rescue copy
    } finally { saving--; }
    // jumpstart-3d: account storage cannot stand in for a failed browser mesh save.
    const meshFailed = !updated && Object.values(pruneAssets(doc).assets || {}).some((a) => a?.kind === "mesh");
    if (meshFailed) meshSaveFailed(doc, loud);
    if (updated) failedMeshDocs.delete(doc.id);
    let any = !!updated;
    if (remoteOk) {
      setState("Saving…");
      const ok = await saveRemote(doc, thumb, updated || Date.now());
      any = any || ok;
      setState(ok ? "Saved" : updated ? `Saved in this browser (${remoteNote})` : "Not saved");
    } else setState(updated ? "Saved in this browser" : "Couldn't save: browser storage is full or blocked. Export a project file instead.");
    // jumpstart-3d: the status label is hidden on narrower windows, so a failed save also gets a toast
    if (any) failToasted = false;
    else if (loud || !failToasted) { app.toast("Couldn't save in this browser. Export a project file now.", "err"); failToasted = true; }
    return { local: !!updated, any }; // jumpstart-3d: backup (local: did the write fit?)
  }
  const saveSoon = debounce(saveNow, 1200);

  // jumpstart-3d: designs storage. A slow IndexedDB took over from localStorage. The open design may have been read from an
  // older copy than the one IndexedDB holds (a design moved over on an earlier visit leaves its old copy behind), and a save
  // that failed meanwhile (localStorage full) was never retried.
  ps.onSwitch(async () => {
    // jumpstart-3d: embed scratch
    if (app.embed && app.embed.isScratch(store.doc.id)) return;
    const rev = await revOf(store.doc.id);
    const cur = await getDoc(store.doc.id);
    // jumpstart-3d: embed scratch
    if (app.embed && app.embed.isScratch(store.doc.id)) return;
    const newer = cur && opened.id === store.doc.id && (cur._updated || 0) > opened.at;
    // this tab saved the design on localStorage, IndexedDB holds another version and the copy did not keep ours: do not open the other one over it; the write keeps it as "(before fallback)"
    const mine = newer && opened.rev && opened.rev.startsWith(ps.tab + ":") && rev !== opened.rev && !ps.fallbackKept(opened.id);
    if (dirty || saving || mine) saveSoon(); // edits on an older copy are safe: the write keeps a newer stored copy as "(before fallback)" first
    else if (newer) {
      opened = { id: cur.id, at: cur._updated, rev };
      delete cur._updated;
      app.select([]); if (app.command) app.command.cancel(); app.exitSketch();
      store.load(cur);
      setState("Saved in this browser");
      app.toast("Opened the newer saved copy of this design.");
    }
  });

  // ---------------------------------------------------------------- versions
  // Every Save (the Save button, Ctrl+S, or a project file) is a new version of the same design:
  // "Lopez, Maria, Keychain v1", then v2... The number lives in the design and, so that undo
  // can't wind it back, also in this browser.
  const VER_KEY = "jumpstart3d.ver.";
  const verOf = (doc = store.doc) => Math.max(doc.ver || 0, +(ls.get(VER_KEY + doc.id) || 0) || 0);
  const versionName = (doc = store.doc, v = verOf(doc)) => (doc.name || "Untitled") + (v ? " v" + v : "");
  function bumpVersion() {
    const doc = store.doc, v = verOf(doc) + 1;
    // jumpstart-3d: embed scratch
    if (app.embed && app.embed.isScratch(doc.id)) return doc.ver || 0;
    doc.ver = v;
    if (store.view && store.view !== doc) store.view.ver = v;
    ls.set(VER_KEY + doc.id, String(v));
    app.onVersion && app.onVersion(v);
    return v;
  }
  // Save (and Ctrl+S) also downloads the project file, so the work is in Downloads even when the
  // browser's own storage is wiped (school Chromebooks clear it when a student signs out).
  // It can be turned off in Open/Export; the choice is kept on this computer.
  const SAVE_DL_KEY = "jumpstart.saveDownload";
  const saveDownloads = () => { try { return localStorage.getItem(SAVE_DL_KEY) !== "off"; } catch (e) { return true; } };
  function renderSaveDl() {
    const b = document.getElementById("save-dl-toggle");
    if (b) { b.setAttribute("aria-checked", String(saveDownloads())); b.querySelector("small").textContent = saveDownloads() ? "on" : "off"; }
  }
  // The text of a project file. Bodies that took 10 s or more to build (spiral cuts, many offset
  // curved faces) go in with their built shape, so the file opens at once on any computer.
  async function projectFileText(doc = store.doc) {
    const out = { app: "jumpstart-3d", version: 1, doc: pruneAssets(doc) }; // jumpstart-3d: project files embed only used assets
    try {
      const { resolveNode, bodyKey } = await import("./store.js");
      const keys = [];
      const q = app.kernel && app.kernel.quality > 1 ? "@q" + app.kernel.quality : ""; // jumpstart-3d: mesh detail (scene.js keys carry it)
      // Embedded mesh bytes already carry plain imports. Pending hashes have page-local keys.
      for (const b of doc.bodies || []) {
        if (isPlainMesh(b.node)) continue;
        try {
          const key = bodyKey(resolveNode(b.node, doc), doc) + q;
          if (!hasPendingAssetKey(key)) keys.push(key);
        } catch (e) {}
      }
      const slow = app.kernel && app.kernel.slowMeshes ? app.kernel.slowMeshes(keys) : [];
      if (slow.length) {
        const items = [];
        for (const it of slow) items.push({ key: it.key, ms: it.ms, data: await packMesh(it.mesh) });
        out.built = { note: "Built shapes of slow bodies, so the design opens quickly. Safe to delete.", items };
      }
    } catch (e) {}
    return JSON.stringify(out, null, 1);
  }
  async function saveVersion() {
    // jumpstart-3d: embed scratch
    if (app.embed && app.embed.isScratch(store.doc.id)) return false;
    const v = bumpVersion();
    if (!(await save(true)).any) return false; // jumpstart-3d: failed save: the error toast is already up, no "Saved as"
    mirror.now(); // jumpstart-3d: copies in a folder (not awaited)
    app.onSaved && app.onSaved(v);
    if (saveDownloads()) {
      const fn = safeName() + ".json";
      app.toast(`Saved as "${versionName(store.doc, v)}" and downloaded ${fn}`);
      await downloadProject(store.doc, fn); // jumpstart-3d: shared project download
    } else app.toast(`Saved as "${versionName(store.doc, v)}"`);
    return v;
  }

  // ---------------------------------------------------------------- crash recovery
  const rec = initRecovery({
    getDoc: () => app.embed && app.embed.isScratch(store.doc.id) ? null : store.doc, // jumpstart-3d: embed scratch
    meshStore: ps, meshSaveFailed, // jumpstart-3d: recovery and project saves share mesh bytes
    toast: (m, k) => app.toast(m, k),
    restore: (doc, asCopy, name) => {
      if (asCopy) {
        const t = new Date().toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
        // the copy keeps the autosave's name ("… autosave v3") and starts its own saves at v1
        doc.id = uid("d"); doc.name = /\sautosave v\d+$/.test(name || "") ? name : `${doc.name} autosave (${t})`; doc.ver = 0;
      }
      return createNew(doc, doc.mode);
    },
    savedCopy: async (id) => { const d = await loadDoc(id); if (!d) return null; delete d._updated; return JSON.stringify(d); },
  });
  app.recovery = rec;
  // the Autosave button in the top bar
  const asBtn = $("btn-autosave");
  // jumpstart-3d: the button says what it is: the design is saved after every change anyway, this only keeps extra crash copies (Grok review).
  // The visible label stays as short as "Autosave: Off" (the Original top bar is one row only just); the full name is in the aria-label and tooltip.
  asBtn.title = "Your design is already saved in this browser after every change. Crash recovery keeps extra copies you can go back to.";
  const showAutosave = () => { asBtn.textContent = rec.enabled ? "Recovery: On" : "Recovery: Off"; asBtn.setAttribute("aria-label", rec.enabled ? "Crash recovery: On" : "Crash recovery: Off"); asBtn.setAttribute("aria-pressed", rec.enabled ? "true" : "false"); };
  asBtn.onclick = () => {
    rec.setEnabled(!rec.enabled);
    showAutosave();
    app.toast(rec.enabled ? "Crash recovery is on: extra copies are kept as you work and offered back if the app closes unexpectedly." : "Crash recovery is off. Your design is still saved in this browser after every change.");
  };
  // end jumpstart-3d
  showAutosave();

  // ---------------------------------------------------------------- sample design
  function sampleAdvanced() {
    const d = newDoc("Sample: wall bracket", "advanced");
    const pid = () => uid("p");
    const P = [[0, 0], [50, 0], [50, 5], [5, 5], [5, 40], [0, 40]].map(([x, y]) => ({ id: pid(), x, y }));
    const sk = { id: uid("s"), name: "Sketch 1", seq: ++d.seq, plane: { o: [0, 0, 0], x: [1, 0, 0], n: [0, -1, 0] }, pts: P, ents: P.map((p, i) => ({ id: uid("e"), t: "line", a: p.id, b: P[(i + 1) % P.length].id })), hidden: true };
    d.sketches.push(sk);
    const profiles = [{ key: [...sk.ents.map((e) => e.id)].sort().join(","), pt: [2.5, 20] }];
    const bracket = { id: uid("b"), name: "Bracket", seq: ++d.seq, color: "#9fb1c4", hole: false, hidden: false, m: IDENTITY.slice(), node: { t: "extrude", sketch: sk.id, profiles, dist: 24, mode: "sym", dist2: 0, mods: [] } };
    bracket.node.mods.push({ id: uid("f"), seq: ++d.seq, t: "fillet", r: 4, edges: [{ a: [5, -12, 5], b: [5, 12, 5], m: [5, 0, 5], n: [0.1, 0.5, 0.125], t: "LINE" }] });
    bracket.node.mods.push({ id: uid("f"), seq: ++d.seq, t: "hole", kind: "csink", dia: 4.5, through: true, depth: 10, cbDia: 9, cbDepth: 3, csDia: 9, csAngle: 90, at: [{ p: [36, 0, 5], n: [0, 0, 1] }] });
    bracket.node.mods.push({ id: uid("f"), seq: ++d.seq, t: "hole", kind: "csink", dia: 4.5, through: true, depth: 10, cbDia: 9, cbDepth: 3, csDia: 9, csAngle: 90, at: [{ p: [5, 0, 28], n: [1, 0, 0] }] });
    d.bodies.push(bracket);
    return d;
  }
  function sampleBeginner() {
    const d = newDoc("Sample: peg block", "beginner");
    // a Tinkercad-style group: rounded block minus a cylinder hole
    const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
    d.bodies.push({
      id: uid("b"), name: "Peg block", seq: ++d.seq, color: "#e4572e", hole: false, hidden: false, m: T(-15, 0, 0),
      node: { t: "group", children: [
        { node: { t: "prim", kind: "box", p: { w: 24, d: 24, h: 14, r: 2, c: 0 }, mods: [] }, m: IDENTITY.slice(), hole: false, name: "Box 1", color: "#e4572e" },
        { node: { t: "prim", kind: "cylinder", p: { w: 10, d: 10, h: 20, r: 0, c: 0 }, mods: [] }, m: T(0, 0, 4), hole: true, name: "Cylinder hole 1", color: "#c9cfd6" },
      ], mods: [] },
    });
    d.bodies.push({ id: uid("b"), name: "Cone 1", seq: ++d.seq, color: "#29a35a", hole: false, hidden: false, m: T(20, 10, 0), node: { t: "prim", kind: "cone", p: { w: 16, d: 16, h: 18, top: 0.25 }, mods: [] } });
    d.bodies.push({ id: uid("b"), name: "Sphere 1", seq: ++d.seq, color: "#2b7bb9", hole: false, hidden: false, m: T(20, -18, 0), node: { t: "prim", kind: "sphere", p: { w: 14, d: 14, h: 14 }, mods: [] } });
    return d;
  }

  // ---------------------------------------------------------------- open / new
  async function open(id) {
    const rev = await revOf(id);
    const d = await loadDoc(id);
    if (!d) { app.toast("That design couldn't be found.", "err"); return false; }
    opened = { id, at: d._updated || 0, rev };
    delete d._updated;
    app.select([]);
    if (app.command) app.command.cancel();
    app.exitSketch();
    store.load(d);
    ls.set(LS_PREF + ".last", id);
    setState("Saved");
    app.vp.setView("home", app.scene.allBox().isEmpty() ? null : app.scene.allBox());
    const gen = loads; setTimeout(() => { if (gen !== loads) return; const b = app.scene.allBox(); if (!b.isEmpty()) app.vp.fit(b); }, 900); // jumpstart-3d: only the latest load's
    return true;
  }
  // jumpstart-3d: share link. A design opened from a link becomes the one a reload reopens only after it has built without an error,
  // so a design that stalls or breaks the engine is not reopened (and stalls it again) on the next load.
  let unproven = null;
  function proveShared(id) {
    unproven = id;
    const timer = setInterval(() => {
      if (store.doc.id !== id) { clearInterval(timer); if (unproven === id) unproven = null; return; }
      if (app.scene.busy() || store.doc.bodies.some((b) => app.scene.errors.has(b.id))) return;
      clearInterval(timer); unproven = null; ls.set(LS_PREF + ".last", id);
    }, 400);
  }
  // jumpstart-3d: share link. Adds a checked design from a share link as a NEW design (own id, version 0, own creation time) and opens it.
  // The open design is saved first and stays as it is; nothing is replaced until the new one is safely stored. Returns "ok", "save-failed"
  // (the open design could not be saved: nothing happens), "stale" (the person changed designs while this waited: nothing happens),
  // "storage" (the new design could not be stored: the open one stays) or "chisel" (Chisel keeps its own copy of the open design).
  async function importShared(shared) {
    if (app.mode === "chisel") return "chisel";
    const gen = loads;
    if (app.command) app.command.cancel();
    const open0 = store.doc;
    if (!await saveNow()) return "save-failed";
    if (store.doc !== open0 || loads !== gen) return "stale"; // an edit or another design while the save ran: the person is asked again
    const id = uid("d"), now = Date.now(), doc = { ...structuredClone(shared), id, created: now, ver: 0 };
    delete doc._updated;
    if (!await ps.put(id, { ...doc, _updated: now }, { id, name: doc.name, ver: 0, mode: doc.mode, updated: now, thumb: null })) return "storage";
    if (store.doc !== open0 || loads !== gen) { await ps.del(id, { marker: false }); return "stale"; }
    app.select([]);
    if (app.command) app.command.cancel();
    app.exitSketch();
    proveShared(id);
    store.load(doc);
    setState("Saved");
    mirror.soon();
    saveNow();
    const b = app.scene.allBox(); app.vp.setView("home", b.isEmpty() ? null : b);
    const g2 = loads; setTimeout(() => { if (g2 !== loads) return; const bx = app.scene.allBox(); if (!bx.isEmpty()) app.vp.fit(bx); }, 900);
    return "ok";
  }
  function createNew(doc, mode = "beginner") {
    app.select([]);
    if (app.command) app.command.cancel();
    app.exitSketch();
    store.load(doc || newDoc("Untitled", mode));
    // jumpstart-3d: embed scratch
    const saved = !(app.embed && app.embed.isScratch(store.doc.id)) && saveNow();
    const b = app.scene.allBox(); app.vp.setView("home", b.isEmpty() ? null : b); // jumpstart-3d: frame shapes already built, like open()
    return saved;
  }

  // ---------------------------------------------------------------- designs modal
  async function openModal() {
    const opener = document.activeElement; // jumpstart-3d: focus goes back here when the dialog closes
    const back = el("div", { class: "modal-back", onclick: (e) => { if (e.target === back) close(); } });
    const grid = el("div", { class: "projgrid" }, el("div", { class: "empty" }, "Loading…"));
    const where = (remoteOk ? "Designs are saved to your account and in this browser." : "Designs are saved in this browser. Export a project file to keep a copy elsewhere, or back up every design into one file below.") + " Each design opens in the mode you last used it in; switch any time with the Beginner / Advanced buttons.";
    const modal = el("div", { class: "modal", role: "dialog", "aria-label": "Your designs" },
      el("header", {}, el("h2", {}, "Your designs"), el("button", { class: "btn", id: "btn-sample", title: "Open an example design to explore (a copy you can change)", onclick: () => { close(); createNew(app.mode === "advanced" ? sampleAdvanced() : sampleBeginner()); } }, "Open a sample"), el("button", { class: "btn", id: "btn-tut-from-designs", title: "Step-by-step projects", onclick: () => { close(); app.tutorials && app.tutorials.open(); } }, "Tutorials"), el("button", { class: "btn", id: "btn-autosaves", title: "Copies kept while you work, for getting back lost changes", onclick: () => { close(); rec.openHistory(); } }, "Autosaves…"), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => close() })),
      el("div", { class: "mbody" }, el("p", { class: "hint", style: { margin: "0 0 12px", color: "var(--ink-3)" } }, where),
        el("div", { class: "backup-row" }, // jumpstart-3d: backup
          canShareBackup() ? el("button", { class: "btn", id: "btn-backup-share", title: "Share a backup of every design", onclick: () => backupAll(true) }, "Back up") : null,
          el("button", { class: "btn", id: "btn-backup", title: "Save every design in this browser into one file", onclick: () => backupAll() }, "Back up all designs…"),
          el("button", { class: "btn", id: "btn-restore", title: "Add the designs from a backup file; nothing here is deleted or overwritten", onclick: () => pick.click() }, "Restore from backup…"),
          el("button", { class: "btn", id: "btn-restore-folder", title: "Add the designs from the project files in a folder; nothing here is deleted or overwritten", onclick: () => folderPick.click() }, "Restore from a folder…")), grid));
    back.append(modal);
    document.body.append(back);
    const close = () => { back.remove(); try { if (opener && opener !== document.body && opener.isConnected) opener.focus(); } catch (e) {} };
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }); // jumpstart-3d: stopped here, so the same Escape does not also clear the selection or change the tool (as the share-link dialog does)
    modal.querySelector(".xbtn").focus(); // jumpstart-3d: focus inside so Escape closes it, as in About and Shortcuts
    remote.tabs(modal.querySelector(".mbody"), close); // jumpstart-3d: remote
    await saveNow();
    const fr = await mirror.row(); if (fr) grid.before(fr); // jumpstart-3d: copies in a folder
    const nr = app.backupNudge && app.backupNudge.row(); if (nr) grid.before(nr); // jumpstart-3d: backup reminder
    const list = await listAll();
    grid.innerHTML = "";
    grid.append(el("div", { class: "newcards" },
      el("button", { class: "newcard", onclick: () => { close(); createNew(null, "beginner"); } }, el("div", {}, el("b", {}, "+ Beginner design"), el("span", {}, "Drag and combine shapes"))),
      el("button", { class: "newcard", onclick: () => { close(); createNew(null, "advanced"); } }, el("div", {}, el("b", {}, "+ Advanced design"), el("span", {}, "Sketches, features, timeline")))));
    for (const p of list) {
      const card = el("div", { class: "pcard" + (p.id === store.doc.id ? " current" : "") });
      const th = el("button", { class: "thumb", style: { backgroundImage: isSafeThumb(p.thumb) ? `url(${p.thumb})` : "none", border: 0, cursor: "pointer" }, "aria-label": "Open " + p.name, onclick: async () => { close(); await open(p.id); } });
      const when = p.updated ? new Date(p.updated).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
      const acts = el("div", { class: "acts" });
      acts.append(el("button", { onclick: async () => { close(); await open(p.id); } }, "Open"));
      acts.append(el("button", { onclick: async () => {
        const d = await loadDoc(p.id);
        if (!d) return;
        delete d._updated;
        d.id = uid("d"); d.name = d.name + " copy"; d.ver = 0;
        close(); createNew(d);
      } }, "Duplicate"));
      const delBtn = el("button", { class: "del" }, "Delete");
      delBtn.onclick = () => {
        const confirmRow = el("div", { class: "confirm-row" }, "Delete for good?",
          el("button", { class: "btn danger", style: { padding: "3px 8px" }, onclick: async () => {
            await ps.del(p.id); // jumpstart-3d: designs storage
            if (remoteOk) { try { await col().doc(p.id).delete(); } catch (e) {} }
            card.remove();
            if (p.id === store.doc.id) { close(); createNew(null, store.doc.mode); }
          } }, "Delete"),
          el("button", { class: "btn", style: { padding: "3px 8px" }, onclick: () => confirmRow.replaceWith(acts) }, "Keep"));
        acts.replaceWith(confirmRow);
      };
      acts.append(delBtn);
      // jumpstart-3d: the Architect tag label is added to the mode tag below
      card.append(th, el("div", { class: "meta" }, el("b", {}, (p.name || "Untitled") + (p.ver ? " v" + p.ver : "")), el("span", {}, when + (p.where === "account" ? " · account" : "")), p.mode ? el("span", { class: "tag " + p.mode }, p.mode === "advanced" ? "Advanced" : p.mode === "chisel" ? "Chisel" : p.mode === "arch" ? "Architect" : "Beginner") : null), acts);
      grid.append(card);
    }
  }

  // ---------------------------------------------------------------- export
  // Model files (.stl, .3mf) download as they are from the standalone file. Inside claude.ai
  // the save dialog only accepts some file types, so there they come wrapped in a .zip.
  async function offerModel(filename, bytes) {
    if (!downloads) return (await offer(filename, bytes)) ? "file" : false; // jumpstart-3d: send to slicer
    try { await downloads.save({ filename, data: new Blob([bytes]) }); return "file"; } // jumpstart-3d: send to slicer
    catch (e) {
      if (e && e.code === "declined") return false; // jumpstart-3d: send to slicer
      if (!e || (e.code !== "rejected_extension" && e.code !== "extension_not_enabled")) { app.toast("Couldn't save the file: " + ((e && e.message) || "unavailable"), "err"); return false; } // jumpstart-3d: send to slicer
    }
    app.toast("This view can't save ." + filename.split(".").pop() + " files directly, so it's inside a .zip. The downloaded JumpStart 3D file saves it unzipped.");
    return (await offer(filename.replace(/\.[^.]+$/, "") + ".zip", makeZip([{ name: filename, data: bytes }]))) ? "zip" : false; // jumpstart-3d: send to slicer
  }
  // for other tools (the Notebook): save any file the same way
  app.offerFile = (filename, data) => offer(filename, data);
  async function offer(filename, data) {
    if (!downloads) {
      // running outside claude.ai (the downloaded file): use a normal browser download
      if (!window.claude) {
        const blob = data instanceof Blob ? data : new Blob([data]);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000); // Safari asks first: keep the file around until it is saved
        return true;
      }
      app.toast("Saving files isn't available in this view.", "err"); return;
    }
    try {
      await downloads.save({ filename, data });
      return true;
    } catch (e) {
      if (e && e.code === "declined") return;
      app.toast("Couldn't save the file: " + ((e && e.message) || "unavailable"), "err");
    }
  }
  // file names keep the design's name as typed ("Lopez, Maria, Keychain v2.stl"); only characters
  // that files can't have are left out
  const fileSafe = (t) => t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  const safeName = (doc = store.doc) => fileSafe(versionName(doc)) || "design"; // jumpstart-3d: a failed design may no longer be open when downloaded
  // which bodies an export includes: the selection when there is one, otherwise everything shown
  let exportScope = "all";
  const selectedSolids = () => app.sel.map((id) => store.doc.bodies.find((b) => b.id === id)).filter((b) => b && !b.hole);
  const allSolids = () => store.doc.bodies.filter((b) => !b.hole && !b.hidden);
  const exportBodies = () => (exportScope === "sel" && selectedSolids().length ? selectedSolids() : allSolids());
  const exportName = () => {
    const list = exportBodies();
    if (exportScope === "sel" && list.length === 1 && list.length < allSolids().length) return fileSafe(versionName() + " - " + (list[0].name || "body")) || "design";
    return safeName();
  };
  function renderScope() {
    let box = $("export-scope");
    // jumpstart-3d: send to slicer
    if (!box) { box = el("div", { id: "export-scope", class: "exscope", role: "radiogroup", "aria-label": "Bodies to export" }); const first = menu.querySelector('button[data-act="slicer"]') || menu.querySelector('button[data-act="stl"]'); if (first) first.before(box, el("hr")); else menu.prepend(box, el("hr")); } // jumpstart-3d: import in the file menu (the picker sits just above the exports)
    const nSel = selectedSolids().length, nAll = allSolids().length;
    box.innerHTML = "";
    box.append(el("div", { class: "exhead" }, "Bodies to export"));
    const opt = (v, label, count, disabled) => {
      const b = el("button", { role: "radio", class: "exopt", id: "export-scope-" + v, "aria-checked": exportScope === v ? "true" : "false", disabled: disabled || null, "data-scope": v }, label, el("small", {}, String(count)));
      b.onclick = (e) => { e.stopPropagation(); exportScope = v; renderScope(); };
      return b;
    };
    box.append(opt("sel", "Selected", nSel, !nSel), opt("all", "All bodies", nAll, false));
    // how finely STL and 3MF files follow curves (STEP is always exact)
    box.append(el("div", { class: "exhead" }, "STL / 3MF quality"));
    for (const [v, label, hint] of EXPORT_Q) {
      const b = el("button", { role: "radio", class: "exopt", id: "export-q-" + v, title: hint, "aria-checked": exportQ() === v ? "true" : "false", "data-q": v }, label, el("small", {}, hint.split(":")[0]));
      b.onclick = (e) => { e.stopPropagation(); try { localStorage.setItem(EXPORT_Q_KEY, v); } catch (err) {} renderScope(); };
      box.append(b);
    }
  }
  // STL / 3MF quality: the view's mesh is kept light for speed, so files are meshed again from
  // the exact shapes (kernel.js meshForExport). Fine is the default.
  const EXPORT_Q_KEY = "jumpstart.exportQuality";
  const EXPORT_Q = [
    ["standard", "Standard", "0.05 mm: smaller files, quick"],
    ["fine", "Fine", "0.02 mm: smooth curves (best for most prints)"],
    ["extra", "Extra fine", "0.008 mm: smoothest, larger files"],
  ];
  let convertQ = null; // convert mode: the quality Class Quest asked for
  const exportQ = () => { let v = convertQ; if (!v) try { v = localStorage.getItem(EXPORT_Q_KEY); } catch (e) {} return EXPORT_Q.some((q) => q[0] === v) ? v : "fine"; };
  // the bodies to export with their print meshes: [{ b, data, m }]
  // jumpstart-3d: scripting bridge. Bodies with the view's mesh for the byte writers.
  const viewItems = (bodies) => bodies.map((b) => ({ b, v: app.scene.views.get(b.id) })).filter((x) => x.v && x.v.data).map(({ b, v }) => ({ b, data: v.data, m: v.group.matrix }));
  async function exportItems(bodies = exportBodies()) { // jumpstart-3d: scripting bridge can supply bodies
    const items = [];
    for (const b of bodies) { // jumpstart-3d: use the supplied bodies
      const v = app.scene.views.get(b.id);
      if (v && v.data) items.push({ b, data: v.data, m: v.group.matrix });
    }
    if (!items.length || !app.kernel || !app.kernel.exportMesh) return items;
    const level = exportQ();
    let res = null, timer = null;
    const busy = setTimeout(() => app.toast("Making a smooth mesh for printing…"), 400);
    try {
      const work = app.kernel.exportMesh(items.map(({ b }) => ({ id: b.id, node: resolveNode(b.node, store.doc) })), level);
      // a body that takes too long keeps the view's mesh rather than holding up the file
      const late = new Promise((r) => { timer = setTimeout(() => r(null), 240000); });
      res = await Promise.race([work, late]);
    } catch (e) { res = null; }
    clearTimeout(busy); clearTimeout(timer);
    if (!res) { app.toast("Couldn't make the finer mesh, so the file uses the view's mesh.", "err"); return items; }
    const byId = new Map(res.map((r) => [r.id, r]));
    let kept = 0;
    for (const it of items) {
      const r = byId.get(it.b.id);
      if (!r || !r.ok || !r.mesh.triangles.length) { kept++; continue; }
      let mesh = r.mesh;
      // same shape, same faces in the same order: the view's face facts (for textures) still fit
      mesh.faceInfo = it.data.faceInfo; mesh.bbox = it.data.bbox; mesh.volume = it.data.volume;
      if (textureSig(it.b)) { try { mesh = texturedMesh((it.b._key || it.b.id) + "|export|" + level, mesh, it.b.textures); } catch (e) {} }
      if (it.data.origin || mesh.origin) {
        it.m = translateMeshMatrix(it.m.clone(), it.data.origin, -1);
        translateMeshMatrix(it.m, mesh.origin);
      }
      it.data = mesh;
    }
    if (kept) app.toast(kept + (kept === 1 ? " body uses" : " bodies use") + " the view's mesh in this file.");
    return items;
  }
  // jumpstart-3d: rf3-seed. the writers fill `written` (a Map, optional) with each body's id -> how many triangles with area it put in
  // the file, in the coordinates actually written; convert mode reads it to make sure every body is really in the print
  // jumpstart-3d: rf4-convert. a facet's area in mm² from its corners as written, NaN if any corner is not a finite number. A facet
  // counts only above MIN_AREA, the same in both writers (a body scaled by 1e-12 has float32 area in STL but rounds to nothing in 3MF).
  // A body with any non-finite corner in a file is marked -Infinity in `written`, so convert names it however many good facets it has.
  // stlBytes works the area out in its own body (test/judge.test.mjs runs that function's source alone, with nothing around it) and
  // reads MIN_AREA and tally only when `written` is passed.
  const MIN_AREA = 1e-9;
  const facetArea = (a, b, c) => {
    if (![...a, ...b, ...c].every(Number.isFinite)) return NaN;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  };
  const tally = (written, b, n) => { if (written && b) written.set(b.id, (written.get(b.id) || 0) + n); };
  function stlBytes(tris, written) { // jumpstart-3d: rf3-seed. written
    if (!tris || (tris.length && !tris[0].data)) tris = viewItems(tris || exportBodies()); // jumpstart-3d: scripting bridge (a list of bodies can be passed in)
    const count = tris.reduce((s, t) => s + t.data.triangles.length / 3, 0);
    if (!count) return null;
    const buf = new ArrayBuffer(84 + count * 50);
    const dv = new DataView(buf);
    const head = "JumpStart 3D export (mm)";
    for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
    let o = 84;
    const e = new Float32Array(16);
    const rd = (q) => dv.getFloat32(q, true); // jumpstart-3d: rf5-key-stl. a written corner coordinate, read back
    for (const { data, m, b: body } of tris) { // jumpstart-3d: rf3-seed. body, for `written`
      const M = m.elements;
      const P = data.vertices, T = data.triangles;
      let counted = 0; // jumpstart-3d: rf4-convert
      const tp = (i) => [M[0] * P[i * 3] + M[4] * P[i * 3 + 1] + M[8] * P[i * 3 + 2] + M[12], M[1] * P[i * 3] + M[5] * P[i * 3 + 1] + M[9] * P[i * 3 + 2] + M[13], M[2] * P[i * 3] + M[6] * P[i * 3 + 1] + M[10] * P[i * 3 + 2] + M[14]];
      const det = M[0] * (M[5] * M[10] - M[9] * M[6]) - M[4] * (M[1] * M[10] - M[9] * M[2]) + M[8] * (M[1] * M[6] - M[5] * M[2]);
      for (let t = 0; t < T.length; t += 3) {
        let a = tp(T[t]), b = tp(T[t + 1]), c = tp(T[t + 2]);
        if (det < 0) [b, c] = [c, b];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        for (const f of [nx, ny, nz, ...a, ...b, ...c]) { dv.setFloat32(o, f, true); o += 4; }
        dv.setUint16(o, 0, true); o += 2;
        // jumpstart-3d: test the float32 coordinates actually written, keeping valid facet bytes unchanged.
        // jumpstart-3d: rf5-key-stl. read as plain numbers, no arrays per facet: ordinary Export runs this a million times (rf4's arrays
        // made a million-facet export about 2.5x slower). Only the `written` tally (convert mode) works out the area itself.
        const p = o - 50, ax = rd(p + 12), ay = rd(p + 16), az = rd(p + 20), bx = rd(p + 24), by = rd(p + 28), bz = rd(p + 32), cx = rd(p + 36), cy = rd(p + 40), cz = rd(p + 44); // jumpstart-3d: rf5-key-stl
        const ux2 = bx - ax, uy2 = by - ay, uz2 = bz - az, vx2 = cx - ax, vy2 = cy - ay, vz2 = cz - az; // jumpstart-3d: rf5-key-stl
        const kx = uy2 * vz2 - uz2 * vy2, ky = uz2 * vx2 - ux2 * vz2, kz = ux2 * vy2 - uy2 * vx2, s = kx * kx + ky * ky + kz * kz; // jumpstart-3d: rf5-key-stl. (2 * area)²; float32 corners can't overflow or underflow it
        if (!Number.isFinite(ax + ay + az + bx + by + bz + cx + cy + cz)) { o = p; counted = -Infinity; } // jumpstart-3d: rf4-convert. a corner that is not finite (a sum of finite float32 values is finite): dropped
        else if (!(s > 0)) o = p; // jumpstart-3d: rf4-convert. no area: dropped (only exactly zero, as before)
        else if (written && Math.sqrt(s) / 2 > MIN_AREA) counted++; // jumpstart-3d: rf4-convert
      }
      if (written) tally(written, body, counted); // jumpstart-3d: rf4-convert
    }
    void e;
    dv.setUint32(80, (o - 84) / 50, true);
    return o === 84 ? null : new Uint8Array(buf, 0, o);
  }
  async function exportSTL() {
    const bytes = stlBytes(await exportItems());
    if (!bytes) { app.toast("Nothing to export yet. Holes on their own aren't exported."); return; }
    await offerModel(exportName() + ".stl", bytes);
    app.onExport && app.onExport("stl");
  }
  // OBJ (our addition): one "o" group per body, in mm, same bodies and transforms as STL
  function objBytes(bodies = exportBodies()) { // jumpstart-3d: scripting bridge
    const lines = ["# JumpStart 3D export (mm)"];
    let off = 1;
    const f = (x) => { const v = Math.round(x * 1e5) / 1e5; return Object.is(v, -0) ? "0" : String(v); };
    for (const b of bodies) {
      const v = app.scene.views.get(b.id);
      if (!v || !v.data) continue;
      const M = v.group.matrix.elements, P = v.data.vertices, T = v.data.triangles;
      const det = M[0] * (M[5] * M[10] - M[9] * M[6]) - M[4] * (M[1] * M[10] - M[9] * M[2]) + M[8] * (M[1] * M[6] - M[5] * M[2]);
      lines.push("o " + String(b.name || b.id).replace(/\s+/g, "_"));
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        lines.push("v " + f(M[0] * x + M[4] * y + M[8] * z + M[12]) + " " + f(M[1] * x + M[5] * y + M[9] * z + M[13]) + " " + f(M[2] * x + M[6] * y + M[10] * z + M[14]));
      }
      for (let t = 0; t < T.length; t += 3) {
        let a = T[t] + off, b2 = T[t + 1] + off, c = T[t + 2] + off;
        if (det < 0) [b2, c] = [c, b2];
        lines.push("f " + a + " " + b2 + " " + c);
      }
      off += P.length / 3;
    }
    if (lines.length === 1) return null;
    return new TextEncoder().encode(lines.join("\n") + "\n");
  }
  async function exportOBJ() {
    const bytes = objBytes();
    if (!bytes) { app.toast("Nothing to export yet. Holes on their own aren't exported."); return; }
    await offerModel(exportName() + ".obj", bytes);
    app.onExport && app.onExport("obj");
  }
  // glTF (our addition): the mesh data objBytes reads, one coloured mesh per body; the file format lives in gltf.js
  function glbBytesOf(bodies = exportBodies()) { // jumpstart-3d: scripting bridge
    const parts = [];
    for (const b of bodies) {
      const v = app.scene.views.get(b.id);
      if (v && v.data) parts.push({ name: b.name || b.id, color: b.color, matrix: v.group.matrix.elements, vertices: v.data.vertices, normals: v.data.normals, triangles: v.data.triangles });
    }
    return glbBytes(parts, store.doc.name);
  }
  async function exportGLB() {
    const bytes = glbBytesOf();
    if (!bytes) { app.toast("Nothing to export yet. Holes on their own aren't exported."); return; }
    await offerModel(exportName() + ".glb", bytes);
    app.onExport && app.onExport("glb");
  }
  // laser cut files from flat parts (the selection, or everything shown)
  async function exportLaser(fmt) {
    const items = (await exportItems()).map((it) => ({ name: it.b.name, data: it.data, m: it.m }));
    if (!items.length) { app.toast("Nothing to export yet: make or select a flat part (like a 3 mm acrylic panel)."); return; }
    const { laserParts, laserSVG, laserDXF } = await import("./laser.js");
    const parts = laserParts(items);
    const thick = parts.filter((p) => p.thick > 12);
    const text = fmt === "svg" ? laserSVG(parts, versionName()) : laserDXF(parts);
    await offerModel(exportName() + " laser." + fmt, new TextEncoder().encode(text));
    const eng = parts.reduce((n, p) => n + p.engrave.length, 0);
    app.toast(`Laser file: ${parts.length} part${parts.length > 1 ? "s" : ""}, cut in red${eng ? ", engrave in black" : ""}.` + (thick.length ? " Some parts are thick: laser files are for flat parts like 3 mm acrylic." : ""));
    app.onExport && app.onExport("laser");
  }
  // 3MF: one object per body with its color, vertices shared so slicers see closed meshes
  function threeMFBytes(objs, written) { // jumpstart-3d: rf3-seed. written
    if (!objs || (objs.length && !objs[0].data)) objs = viewItems(objs || exportBodies()); // jumpstart-3d: scripting bridge
    if (!objs.length) return null;
    const codes = objs.map((o) => triangleCodes(store.doc.printPaint, o.b.id, o.data)); // jumpstart-3d: painted 3MF
    const esc = (t) => String(t).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
    const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ""); return "#" + (m ? m[1] : "A7B0BA").toUpperCase() + "FF"; };
    const num = (x) => { const r = Math.round(x * 1e5) / 1e5; return Object.is(r, -0) ? "0" : String(r); };
    const out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"' + (codes.some(Boolean) ? ' xmlns:slic3rpe="' + PAINT_NS + '"' : "") + ">"); // jumpstart-3d: painted 3MF
    out.push(' <metadata name="Application">JumpStart 3D</metadata>');
    out.push(' <metadata name="Title">' + esc(store.doc.name || "design") + '</metadata>');
    out.push(' <resources>\n  <basematerials id="1">');
    objs.forEach((o) => out.push('   <base name="' + esc(o.b.name || "Body") + '" displaycolor="' + hex(o.b.color) + '"/>'));
    out.push('  </basematerials>');
    objs.forEach((o, k) => {
      const M = o.m.elements, P = o.data.vertices, T = o.data.triangles;
      const det = M[0] * (M[5] * M[10] - M[9] * M[6]) - M[4] * (M[1] * M[10] - M[9] * M[2]) + M[8] * (M[1] * M[6] - M[5] * M[2]);
      const index = new Map(), verts = [], remap = new Int32Array(P.length / 3), at = []; // jumpstart-3d: rf3-seed. at: each vertex as written
      // jumpstart-3d: 3MF weld. Corners closer than 0.1 micron become one vertex, not only those that round to the same
      // 0.01 micron: where two tori touch at one point the mesher leaves a patch of triangles that small, and rounding
      // kept one of them with no partner (fuzz seed 33). The first corner of a cluster places its vertex.
      const cell = 1e-4, grid = new Map(), placed = [];
      const closeTo = (x, y, z) => {
        const gx = Math.floor(x / cell), gy = Math.floor(y / cell), gz = Math.floor(z / cell);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
          for (const id of grid.get((gx + dx) + "," + (gy + dy) + "," + (gz + dz)) || []) {
            const p = placed[id];
            if (Math.abs(p[0] - x) <= cell && Math.abs(p[1] - y) <= cell && Math.abs(p[2] - z) <= cell) return id;
          }
        }
      };
      for (let i = 0; i < P.length / 3; i++) {
        const x = M[0] * P[i * 3] + M[4] * P[i * 3 + 1] + M[8] * P[i * 3 + 2] + M[12];
        const y = M[1] * P[i * 3] + M[5] * P[i * 3 + 1] + M[9] * P[i * 3 + 2] + M[13];
        const z = M[2] * P[i * 3] + M[6] * P[i * 3 + 1] + M[10] * P[i * 3 + 2] + M[14];
        const key = num(x) + "," + num(y) + "," + num(z);
        let id = index.get(key);
        if (id === undefined) id = closeTo(x, y, z); // jumpstart-3d: 3MF weld
        if (id === undefined) {
          id = verts.length; verts.push('     <vertex x="' + num(x) + '" y="' + num(y) + '" z="' + num(z) + '"/>');
          at.push([+num(x), +num(y), +num(z)]); // jumpstart-3d: rf3-seed
          // jumpstart-3d: 3MF weld
          placed.push([x, y, z]);
          const g = Math.floor(x / cell) + "," + Math.floor(y / cell) + "," + Math.floor(z / cell);
          if (!grid.has(g)) grid.set(g, []);
          grid.get(g).push(id);
        }
        index.set(key, id);
        remap[i] = id;
      }
      const tris = [];
      let area = 0; // jumpstart-3d: rf3-seed
      for (let t = 0; t < T.length; t += 3) {
        let a = remap[T[t]], b2 = remap[T[t + 1]], c = remap[T[t + 2]];
        if (a === b2 || b2 === c || a === c) continue; // collapsed by welding
        if (det < 0) [b2, c] = [c, b2];
        tris.push('     <triangle v1="' + a + '" v2="' + b2 + '" v3="' + c + '"' + (codes[k] && codes[k][t / 3] ? paintAttrs(codes[k][t / 3]) : "") + "/>"); // jumpstart-3d: painted 3MF
        const fa = facetArea(at[a], at[b2], at[c]); // jumpstart-3d: rf4-convert
        if (Number.isNaN(fa)) area = -Infinity; else if (fa > MIN_AREA) area++; // jumpstart-3d: rf4-convert
      }
      tally(written, o.b, area); // jumpstart-3d: rf3-seed
      out.push('  <object id="' + (k + 2) + '" type="model" name="' + esc(o.b.name || "Body") + '" pid="1" pindex="' + k + '">\n   <mesh>\n    <vertices>');
      out.push(verts.join("\n"));
      out.push('    </vertices>\n    <triangles>');
      out.push(tris.join("\n"));
      out.push('    </triangles>\n   </mesh>\n  </object>');
    });
    out.push(' </resources>\n <build>');
    objs.forEach((o, k) => out.push('  <item objectid="' + (k + 2) + '"/>'));
    out.push(' </build>\n</model>\n');
    const enc = new TextEncoder();
    return makeZipBytes([
      { name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
      { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
      { name: "3D/3dmodel.model", data: enc.encode(out.join("\n")) },
    ]);
  }
  async function makeZipBytes(files) { return new Uint8Array(await makeZip(files).arrayBuffer()); }
  async function export3MF() {
    const bytes = threeMFBytes(await exportItems());
    if (!bytes) { app.toast("Nothing to export yet. Holes on their own aren't exported."); return; }
    await offerModel(exportName() + ".3mf", await bytes);
    app.onExport && app.onExport("3mf");
  }
  // jumpstart-3d: send to slicer. the same bytes and name as Export > 3MF, handed to the slicer (src/sendslicer.js)
  async function sendToSlicer() {
    const bytes = threeMFBytes(); // jumpstart-3d: the view's mesh, straight away: a wait for the finer mesh would lose the tap a phone's share sheet needs
    if (!bytes) { app.toast("Nothing to export yet. Holes on their own aren't exported."); return; }
    if (await handOff(app, exportName() + ".3mf", await bytes, offerModel)) app.onExport && app.onExport("3mf"); // jumpstart-3d: send to slicer
  }
  // jumpstart-3d: scripting bridge. the STEP bytes of a list of bodies, split out of exportSTEP
  // .failed on the result: the bodies that could not be built and are not in the file (from the engine's reply, when it says so)
  async function stepBytes(bodies) {
    const r = await app.kernel.step(bodies.map((b) => ({ id: b.id, node: resolveNode(b.node, store.doc), m: b.m })));
    const out = new Uint8Array(r.data || r);
    out.failed = Array.isArray(r.failed) ? r.failed : [];
    return out;
  }
  async function exportSTEP() {
    const bodies = exportBodies();
    if (!bodies.length) { app.toast("Nothing to export yet."); return; }
    try {
      let unreadable = 0; // bodies whose recipe can't even be read (a sketch that is gone, too many copies): the rest still goes in the file
      const readable = bodies.filter((b) => { try { resolveNode(b.node, store.doc); return true; } catch (e) { unreadable++; return false; } });
      if (!readable.length) throw new Error("none of these bodies could be built");
      const cad = readable.filter(b => !fullMeshAssets(resolveNode(b.node, store.doc)).size);
      const omitted = readable.length - cad.length;
      const warning = omitted === 1 ? "One body containing a full-detail mesh was omitted from the STEP export."
        : `${omitted} bodies containing full-detail meshes were omitted from the STEP export.`;
      if (!cad.length) { app.toast(warning + " Create a CAD copy to export as STEP.", "err"); return; }
      app.toast("Preparing STEP file…");
      const bytes = await stepBytes(cad), failed = bytes.failed.length + unreadable;
      const saved = await offerModel(exportName() + ".step", bytes);
      const missing = failed ? `${failed} ${failed === 1 ? "body" : "bodies"} could not be built and ${failed === 1 ? "is" : "are"} not in this file.` : "";
      if (saved && (omitted || failed)) app.toast([missing, omitted ? warning : ""].filter(Boolean).join(" "), failed ? "err" : undefined);
    } catch (e) { app.toast("STEP export failed: " + e.message, "err"); }
  }
  async function exportJSON() {
    // a project file is a save too: it gets the next version number
    bumpVersion();
    saveNow();
    app.onSaved && app.onSaved(verOf());
    await downloadProject(); // jumpstart-3d: shared project download
  }
  // jumpstart-3d: also used by the storage-failure toast, without another browser save.
  async function downloadProject(doc = store.doc, filename = safeName(doc) + ".json") {
    return offer(filename, await projectFileText(doc));
  }
  function importJSON(file) {
    const r = new FileReader();
    r.onload = async () => {
      try {
        const j = JSON.parse(r.result);
        if (j.backup) { app.toast("That is a backup file: use Your designs › Restore from backup…", "err"); return; } // jumpstart-3d: backup
        const doc = j.doc || j;
        if (!Array.isArray(doc.bodies) || !Array.isArray(doc.sketches)) throw new Error("not a JumpStart 3D project");
        if (meshRefs(doc).size) throw new Error("project file is missing embedded mesh data"); // jumpstart-3d: local refs cannot be opened as files
        const bad = bodyProblem(doc); // jumpstart-3d: as convert does: refused before anything loads
        if (bad) { app.toast("That project file isn't well formed: " + bad + ".", "err"); return; }
        // built shapes saved with the file: those bodies don't need building again
        const built = await unpackBuilt(j, "open"); // jumpstart-3d: capped (meshpack.js LIMITS), seeded below for this design only
        doc.id = uid("d");
        seedFor(app.kernel, doc.id, built); // jumpstart-3d: after the new id, with nothing awaited before createNew loads it
        // an opened file carries on from its version number
        const vm = /\sv(\d+)\.json$/i.exec(file.name);
        if (vm && !(doc.ver > 0)) doc.ver = +vm[1];
        if (doc.ver) ls.set(VER_KEY + doc.id, String(doc.ver));
        createNew(doc);
        app.toast(`Opened ${doc.name || "project"}`);
        const gen = loads; setTimeout(() => { if (gen !== loads) return; const b = app.scene.allBox(); if (!b.isEmpty()) app.vp.fit(b); }, 900); // jumpstart-3d: only the latest load's
      } catch (e) { app.toast("That file isn't a JumpStart 3D project file.", "err"); }
    };
    r.readAsText(file);
  }
  // jumpstart-3d: backup and restore. "Back up all designs…" in Your designs saves every design in
  // this browser into one JSON file; "Restore from backup…" adds back what is missing. It never
  // deletes or overwrites a design. Used mesh assets are embedded in each design; autosave checkpoints
  // (IndexedDB) and settings are not part of it. "Restore from a folder…" adds the designs from the
  // project files in a folder through the same loop.
  const n = (k) => `${k} design${k === 1 ? "" : "s"}`;
  function canShareBackup() {
    try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File([""], "backup.json", { type: "application/json" })] })); } catch (e) { return false; }
  }
  async function backupAll(share = false) {
    const saved = await saveNow();
    const started = Date.now();
    const designs = [];
    let bad = 0;
    for (const entry of await ps.list()) { // jumpstart-3d: designs storage
      const loaded = await getDoc(entry.id);
      if (!loaded) { bad++; continue; }
      const doc = pruneAssets(loaded);
      const ver = +ls.get(VER_KEY + entry.id) || 0;
      designs.push(ver ? { entry, doc, ver } : { entry, doc });
    }
    if (!saved) { // storage is full: the open design's latest edits come from memory instead
      const doc = { ...pruneAssets(store.doc), _updated: Date.now() }, ver = verOf(doc), i = designs.findIndex((d) => d.entry.id === doc.id);
      const entry = i < 0 ? { id: doc.id, name: doc.name, ver: doc.ver || 0, mode: doc.mode, updated: doc._updated, thumb: null } : designs[i].entry;
      designs.splice(i < 0 ? designs.length : i, i < 0 ? 0 : 1, ver ? { entry, doc, ver } : { entry, doc });
    }
    if (!designs.length) { app.toast(bad ? `${n(bad)} could not be read` : "Nothing to back up yet", "err"); return; }
    const now = new Date();
    const filename = `jumpstart-3d-backup-${now.toLocaleDateString("en-CA")}.json`;
    const data = JSON.stringify({ app: "jumpstart-3d", backup: 1, when: now.toISOString(), last: ls.get(LS_PREF + ".last"), designs });
    if (share) {
      const file = new File([data], filename, { type: "application/json" });
      let shared = false;
      try { if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: "JumpStart 3D backup" }); shared = true; } }
      catch (e) { if (e && e.name === "AbortError") return; } // the person closed the share sheet
      if (!shared && !await offer(filename, data)) return; // this browser would not share the real file: download it instead
    } else if (!await offer(filename, data)) return;
    app.toast(`Backed up ${n(designs.length)}` + (bad ? `, ${n(bad)} could not be read` : ""), bad ? "err" : undefined);
    if (!bad) window.dispatchEvent(new CustomEvent("js3d:backup-done", { detail: { at: started } })); // jumpstart-3d: backup reminder
  }
  async function restoreBackup(file) {
    let j;
    try { j = JSON.parse(await file.text()); } catch (e) { j = null; }
    if (j && j.app === "jumpstart-3d" && j.backup > 1) { app.toast("This backup is from a newer version of the app; update first.", "err"); return; }
    if (!j || j.app !== "jumpstart-3d" || j.backup !== 1 || !Array.isArray(j.designs)) { app.toast("That isn't a JumpStart 3D backup file.", "err"); return; }
    return restoreDesigns(j.designs);
  }
  // list: an array or an async generator of { entry, doc, ver }. none: the toast when it holds no design at all.
  async function restoreDesigns(list, none) {
    // same design apart from save time and the bodies' internal keys
    const same = (a, b) => { const f = ({ _updated, bodies, ...r }) => JSON.stringify({ ...r, bodies: (bodies || []).map(({ _key, ...x }) => x) }); return f(a) === f(b); };
    let idx = await ps.list(), added = 0, here = 0, copies = 0, full = 0, bad = 0; // jumpstart-3d: designs storage
    const docs = new Map(); // each stored design is read once
    const docOf = async (id) => { if (!docs.has(id)) docs.set(id, await getDoc(id)); return docs.get(id); };
    for await (const d of list) {
      const source = d?.doc, entry = d?.entry;
      if (!source || !entry || !entry.id || !Array.isArray(source.bodies) || !Array.isArray(source.sketches) || meshRefs(source).size) { bad++; continue; }
      const doc = pruneAssets(source), prior = await docOf(entry.id), have = prior && pruneAssets(prior);
      // already here: the same id, or an earlier "(restored)" copy of it under another id and name
      let dup = !!have && same(have, doc);
      if (have) for (const x of idx) { if (dup) break; const o = await docOf(x.id); dup = !!o && same({ ...pruneAssets(o), id: doc.id, name: doc.name }, doc); }
      if (dup) { here++; continue; }
      const copy = !!have, id = copy ? uid("d") : entry.id;
      const ent = { ...entry, ...(copy ? { id, name: (entry.name || doc.name || "Untitled") + " (restored)" } : {}), thumb: isSafeThumb(entry.thumb) ? entry.thumb : null }; // jumpstart-3d: reject unsafe backup thumbnails
      const stored = copy ? { ...doc, id, name: ent.name } : doc;
      if (!full && ps.meshEnabled) await Promise.all(prepareMeshAssets(stored));
      if (full || !await ps.put(id, stored, ent)) { full++; continue; }
      docs.set(id, stored);
      const ver = Math.max(doc.ver || 0, +d.ver || 0, +ls.get(VER_KEY + id) || 0);
      if (ver) ls.set(VER_KEY + id, String(ver));
      idx = idx.filter((x) => x.id !== id).concat(ent);
      if (copy) copies++; else added++;
    }
    if (none && !(added + here + copies + full + bad)) { app.toast(none, "err"); return; }
    app.toast(`Restored ${n(added)}, ${here} already here` + (copies ? (copies === 1 ? ', 1 kept as a "(restored)" copy' : `, ${copies} kept as "(restored)" copies`) : "") + (full ? `, ${full} did not fit: free space or delete designs first` : "") + (bad ? `, ${bad} unreadable` : ""), full || bad ? "err" : undefined);
    document.querySelectorAll('.modal-back:has([aria-label="Your designs"])').forEach((m) => m.remove());
    mirror.soon(); // jumpstart-3d: copies in a folder
    openModal();
  }
  const pick = document.createElement("input");
  pick.type = "file"; pick.id = "file-backup"; pick.accept = ".json,application/json"; pick.hidden = true;
  document.body.append(pick);
  pick.onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) restoreBackup(f); };
  // jumpstart-3d: restore from a folder. Newest file first, so of two files with one id the newest keeps it.
  // Top level only, .json only, files that claim app "jumpstart-3d" only; backup files are left to Restore from backup.
  // One file is read at a time.
  function restoreFolder(files) {
    async function* read() {
      const all = [...files].filter((f) => (f.webkitRelativePath || "").split("/").length <= 2 && /\.json$/i.test(f.name)).sort((a, b) => b.lastModified - a.lastModified);
      for (const f of all) {
        let j;
        try { j = JSON.parse(await f.text()); } catch (e) { continue; }
        if (!j || j.app !== "jumpstart-3d" || j.backup) continue;
        const doc = j.doc, id = doc && (doc.id || (/-(d[a-z0-9]{7,})\.json$/i.exec(f.name) || [])[1]), updated = f.lastModified || Date.now();
        yield { entry: { id, name: doc && doc.name || "Untitled", ver: doc && doc.ver || 0, mode: doc && doc.mode, updated, thumb: null }, doc: doc && { ...doc, id, _updated: updated }, ver: doc && doc.ver };
      }
    }
    return restoreDesigns(read(), "No JumpStart 3D designs found in that folder.");
  }
  const folderPick = document.createElement("input"); // jumpstart-3d: backup
  folderPick.type = "file"; folderPick.id = "file-folder"; folderPick.webkitdirectory = true; folderPick.hidden = true;
  document.body.append(folderPick);
  folderPick.onchange = (e) => { const l = [...e.target.files]; e.target.value = ""; restoreFolder(l); };
  // Send to Class Quest (beamsend.js): the same file an export would save, as bytes
  // (fmt: "stl", "3mf" or "json"); the selection when there is one, otherwise every body shown
  app.makeExportFile = async (fmt) => {
    if (store.rollTo != null) { app.timelineRoll && app.timelineRoll.stop(); store.setRoll(null); }
    if (fmt === "json") return { name: safeName() + ".json", bytes: new TextEncoder().encode(await projectFileText()), scope: "the whole project" };
    if (buildingNow()) { try { await window.JS3D.ready(130000); } catch (e) {} } // jumpstart-3d: as Export does, a rebuild finishes first, so the code never carries a half-built design
    exportScope = selectedSolids().length ? "sel" : "all";
    const n = exportBodies().length, scope = (exportScope === "sel" ? "the selected " : "all ") + (n === 1 ? "body" : n + " bodies");
    const items = await exportItems();
    const bytes = fmt === "3mf" ? await threeMFBytes(items) : stlBytes(items);
    return bytes ? { name: exportName() + "." + fmt, bytes, scope } : null;
  };
  // Convert mode (convertmode.js, for Class Quest): open a project file's text, build every body,
  // and return the STL / 3MF that Export would save (all bodies shown), plus any bodies that failed
  app.convertProject = async (text, formats, quality) => {
    if (!CONVERT) throw new Error("Convert is only for Class Quest's hidden convert frame."); // jumpstart-3d: never replaces a design someone has open
    const j = JSON.parse(text), doc = j && typeof j === "object" ? (j.doc || j) : null; // jumpstart-3d: null or a number is not a project
    if (!doc || typeof doc !== "object" || !Array.isArray(doc.bodies) || !Array.isArray(doc.sketches)) throw new Error("That isn't a JumpStart 3D project file.");
    if (j.backup) throw new Error("That is a backup file, not one design."); // jumpstart-3d: backup (as Open does)
    const bad = bodyProblem(doc); // jumpstart-3d: rf4-convert. refused before anything loads
    if (bad) throw new Error("That project file isn't well formed: " + bad + ". Save it again from JumpStart 3D and resend it.");
    if (meshRefs(doc).size) throw new Error("The project file is missing embedded mesh data."); // jumpstart-3d: as Open does, a file never points at meshes stored in this browser
    // jumpstart-3d: each student's file starts clean: the shapes an earlier file carried (by recipe) must not stand in for this one's
    // bodies, and nothing is put in the browser's saved meshes here (convertmode.js already hides IndexedDB; this is a second guard)
    if (app.kernel) { app.kernel.disk = false; if (app.kernel.unseed) app.kernel.unseed(); } // jumpstart-3d
    const built = await unpackBuilt(j, "convert"); // jumpstart-3d: capped per request (meshpack.js LIMITS.convert)
    app.select([]);
    if (app.command) app.command.cancel();
    app.exitSketch();
    if (store.rollTo != null) store.setRoll(null);
    // clear the workplane first, so a re-sent design (same bodies, new shapes) can't export the old shapes
    store.load(newDoc("Untitled", doc.mode || "beginner"));
    for (let i = 0; i < 40 && app.scene.views.size; i++) await new Promise((r) => setTimeout(r, 50));
    const id = uid("d"); // jumpstart-3d: a new id, as Open gives, so it can never match a stored design
    seedFor(app.kernel, id, built); // jumpstart-3d: this file's own built meshes only, forgotten when the next file loads
    store.load({ ...doc, id }); // jumpstart-3d
    await new Promise((r) => setTimeout(r, 300));
    // jumpstart-3d: a body is done only when the view shows its own finished shape (or the engine's error for it). Shape data alone is
    // not enough: a very slow body shows an earlier step of itself (a stand-in) while it builds, and an edited body its old shape.
    // jumpstart-3d: and the shape shown must be that result's own mesh (v.src, scene.js). Whether it has anything to print is decided
    // from the files actually written (below), not here. (The scene starts every load with no views and no errors: scene.js)
    const stateOf = (b) => {
      const v = app.scene.views.get(b.id), r = b._key && app.kernel.get ? app.kernel.get(b._key) : null;
      const shown = r && r.ok && r.mesh && v && v.data && !v.pending && v.key === b._key && v.src === r.mesh; // jumpstart-3d: v.src
      if (shown) return "ok"; // jumpstart-3d: rf3-seed. nothing to print is caught in the files written
      if (app.scene.errors.has(b.id) && !(r && r.ok)) return "error";
      return "pending";
    };
    // wait until every body shown has its shape (or an error), and the engine has gone quiet
    const t0 = Date.now(); let calm = 0;
    while (Date.now() - t0 < 300000) {
      await new Promise((r) => setTimeout(r, 250));
      const busy = app.scene.busy() || app.kernel.building?.() || app.kernel.queue.size || (app.kernel.slowBusy && app.kernel.slowBusy()) || (app.kernel.looking && app.kernel.looking.size); // jumpstart-3d: and the mesh cache lookups
      const done = allSolids().every((b) => stateOf(b) !== "pending"); // jumpstart-3d: stateOf
      calm = !busy && done ? calm + 1 : 0;
      if (calm >= 3) break;
    }
    exportScope = "all"; convertQ = quality || null;
    // jumpstart-3d: bodies that failed, and bodies still not finished when the wait ended: either way the print would be missing them,
    // so nothing is exported and convertmode.js answers ok:false with their names (resultMessage)
    const errors = allSolids().filter((b) => stateOf(b) === "error").map((b) => b.name || "body");
    const pending = allSolids().filter((b) => stateOf(b) === "pending").map((b) => b.name || "body"); // jumpstart-3d
    if (errors.length || pending.length) return { files: [], bodies: allSolids().length, errors, pending }; // jumpstart-3d
    let items;
    try { items = await exportItems(); } finally { convertQ = null; }
    // jumpstart-3d: rf3-seed. ok only if every body shown put triangles with area into every file written, counted per body in the
    // bytes themselves: a body built to nothing, or placed at zero scale, is named and nothing is exported
    const files = [], empty = new Set();
    for (const fmt of formats) {
      const written = new Map();
      const bytes = fmt === "3mf" ? await threeMFBytes(items, written) : stlBytes(items, written);
      for (const b of allSolids()) if (!(written.get(b.id) > 0)) empty.add(b.name || "body"); // jumpstart-3d: rf3-seed
      if (bytes) files.push({ fmt, name: exportName() + "." + fmt, bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes) });
    }
    if (empty.size) return { files: [], bodies: allSolids().length, errors: [...empty], pending: [] }; // jumpstart-3d: rf3-seed
    return { files, bodies: allSolids().length, errors };
  };
  // for tools that make parts to print (the Puzzlefier): the selection straight to a file
  app.exportSelected = (fmt) => { exportScope = "sel"; if (fmt === "stl") exportSTL(); else export3MF(); };
  const menu = $("menu-export");
  $("btn-export").onclick = () => {
    // files hold the finished design: leave the stepped-back timeline view first
    if (store.rollTo != null) { app.timelineRoll && app.timelineRoll.stop(); store.setRoll(null); app.toast("Back to the last step: files hold the finished design."); }
    menu.hidden = !menu.hidden;
    // default: just the selection if something is selected, otherwise every body
    if (!menu.hidden) { exportScope = selectedSolids().length ? "sel" : "all"; renderScope(); }
  };
  // jumpstart-3d: an Export clicked while a rebuild runs waits for it (browser test F4: a click during Group found no mesh).
  // One export waits at a time: a later click replaces the format (latest wins); the Selected / All choice is kept from the click.
  let pendingExport = null;
  const buildingNow = () => app.scene.busy() || app.kernel.building?.() || app.kernel.queue.size;
  // jumpstart-3d: body drawing
  function exportBodyDrawing() {
    const bodies = exportBodies();
    if (!bodies.length) { app.toast("Nothing to draw yet."); return; }
    openBodyDrawing(app, { bodies, name: exportName() });
  }
  async function exportWhenBuilt(a) {
    const was = pendingExport;
    pendingExport = { a, scope: exportScope };
    if (was) { app.toast("Already waiting: your file downloads when the build finishes."); return; }
    app.toast("Still building. Your file downloads as soon as it is ready.");
    try { await window.JS3D.ready(130000); } catch (err) { pendingExport = null; app.toast("Still building after two minutes. Try Export again when it has finished.", "err"); return; }
    const { a: act, scope } = pendingExport; pendingExport = null;
    exportScope = scope;
    // jumpstart-3d: send to slicer
    ({ slicer: sendToSlicer, stl: exportSTL, obj: exportOBJ, "3mf": export3MF, glb: exportGLB, step: exportSTEP, bodydxf: exportBodyDrawing })[act](); // jumpstart-3d: body drawing
  }
  // end jumpstart-3d
  menu.addEventListener("click", async (e) => { // jumpstart-3d: async, for the export wait
    const a = e.target.closest("button")?.dataset.act;
    if (!a) return;
    menu.hidden = true;
    // jumpstart-3d: send to slicer
    if (["slicer", "stl", "obj", "3mf", "glb", "step", "bodydxf"].includes(a) && (pendingExport || buildingNow())) { await exportWhenBuilt(a); return; } // jumpstart-3d: export waits for a rebuild
    if (a === "slicer") sendToSlicer(); // jumpstart-3d: send to slicer
    if (a === "stl") exportSTL();
    if (a === "obj") exportOBJ();
    if (a === "3mf") export3MF();
    if (a === "glb") exportGLB(); // jumpstart-3d: glTF export
    if (a === "step") exportSTEP();
    if (a === "bodydxf") exportBodyDrawing(); // jumpstart-3d: body drawing
    if (a === "dxf") app.advanced.exportSketchesDXF(null);
    if (a === "laser-svg" || a === "laser-dxf") exportLaser(a === "laser-svg" ? "svg" : "dxf");
    if (a === "json") exportJSON();
    if (a === "beam") app.beamSend && app.beamSend.open();
    if (a === "import") $("file-import").click();
    if (a === "savedl") {
      const on = !saveDownloads();
      try { localStorage.setItem(SAVE_DL_KEY, on ? "on" : "off"); } catch (e) {}
      renderSaveDl();
      app.toast(on ? "Save (Ctrl+S) also downloads a project file. Open it later with Open/Export → Open a project file." : "Save keeps your work in this browser only. Use Open/Export → Save Project File to download a copy.");
    }
  });
  renderSaveDl();
  $("file-import").onchange = (e) => { const f = e.target.files[0]; if (f) importJSON(f); e.target.value = ""; };
  $("btn-projects").onclick = () => openModal();
  window.addEventListener("beforeunload", () => { if (started && (dirty || saving) && !(app.embed && app.embed.isScratch(store.doc.id))) { const r = record(true); ps.putNow(r[0], r[1], r[2], opened.id === r[0] ? opened : null, editedAt); } }); // jumpstart-3d: embed scratch; designs storage (putNow starts its writes before this returns; nothing is awaited)

  return {
    // a finished render (PNG) goes through the same save path as models
    async saveImage(filename, blob) { await offerModel(filename, new Uint8Array(await blob.arrayBuffer())); },
    async saveModel(filename, bytes) { return offerModel(filename, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); }, // jumpstart-3d: body drawing (false when nothing was saved)
    // jumpstart-3d: report. a copy of the open design for attaching to a bug report: like exportJSON but not a save (no version bump)
    saveCopy(filename) {
      const json = JSON.stringify({ app: "jumpstart-3d", version: 1, doc: pruneAssets(store.doc) }, null, 1);
      if (new Blob([json]).size > 25e6) app.toast("This design file is over 25 MB, more than GitHub takes. Put it in a .zip before you attach it.");
      return offer(filename, json);
    },
    async start() {
      // convert mode (Class Quest): an empty design, no account, no autosave offers
      if (CONVERT) { store.load(newDoc("Untitled", "beginner")); return; }
      const capP = capabilities();
      const last = ls.get(LS_PREF + ".last");
      const lastRev = last ? await revOf(last) : undefined;
      let doc = last ? await getDoc(last) : null; // jumpstart-3d: designs storage
      if (doc) { opened = { id: doc.id, at: doc._updated || 0, rev: lastRev }; delete doc._updated; store.load(doc); setState("Saved in this browser"); }
      else {
        // wait briefly for account storage so returning users get their last design
        await Promise.race([capP, new Promise((r) => setTimeout(r, 2500))]);
        let opened = false;
        if (remoteOk) {
          const list = await listAll();
          if (list.length) opened = await open(list[0].id);
        }
        if (!opened) {
          // first visit: a clean workplane with an untitled design (saved once something is made)
          store.load(newDoc("Untitled", "beginner"));
        }
      }
      started = true; openGate(); // jumpstart-3d: designs storage (saves wait for this)
      // offer back any work that was never saved (a crash, a closed tab)
      Promise.race([capP, new Promise((r) => setTimeout(r, 3000))]).then(() => setTimeout(() => { if (app.sharelink) app.sharelink.afterDecision(() => rec.check()); else rec.check(); }, 300)); // jumpstart-3d: share link (the recovery offer waits for the person's decision)
      capP.then(async () => {
        if (!remoteOk) { if (!stateEl.textContent) setState("Saved in this browser"); return; }
        // the account may hold a newer copy of this design (edited on another device)
        try {
          const id0 = store.doc.id, gen0 = loads; // jumpstart-3d: share link. a design opened while this waited (a shared one) is not replaced
          const s = await col().doc(id0).get();
          if (s.exists && !store.undoStack.length) {
            const v = s.data();
            const local = await getDoc(id0);
            if (store.doc.id === id0 && loads === gen0 && v.updated > ((local && local._updated) || 0)) { store.load(JSON.parse(v.data)); app.toast("Loaded the latest version from your account"); }
          }
          setState("Saved");
        } catch (e) {}
      });
    },
    changed() { if (CONVERT || (app.embed && app.embed.isScratch(store.doc.id))) return; dirty = true; editedAt = Date.now(); setState("Unsaved changes"); saveSoon(); rec.touch(); }, // jumpstart-3d: embed scratch; convert mode (the JumpStart original 3.0.8.4) never saves either
    // jumpstart-3d: embed scratch
    embedReady: startGate,
    embedNew: (doc) => createNew(doc, doc.mode),
    saveNow,
    saveVersion,
    versionName,
    version: () => verOf(),
    newDesign: (mode) => createNew(null, mode),
    exportSTL,
    exportJSON, liveDoc: () => store.doc, importShared, // jumpstart-3d: share link
    exportItems, stlBytes, objBytes, threeMFBytes, stepBytes, glbBytes: glbBytesOf, // jumpstart-3d: scripting bridge
    backupAll, restoreBackup, restoreFolder, // jumpstart-3d: backup
    get started() { return started; }, _store: ps, _folder: mirror, _remote: remote, // jumpstart-3d: designs storage, copies in a folder, remote (tests read these)
  };
}
void fmt;
