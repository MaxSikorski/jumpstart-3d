// Crash recovery and autosave history. Every change is copied to the browser's
// IndexedDB within a moment (and at once when the page is hidden, closed or hits an
// error), separately from normal saving. On the next start, unsaved work found there is
// offered back. A rolling set of checkpoints per design can be restored any time.
import { el, uid } from "./util.js";
import { ICON } from "./icons.js";
import { meshRefs, splitMeshDoc } from "./meshstore.js"; // jumpstart-3d: shared mesh bytes
import { deleteRecoveryRecord, putRecoveryRecord } from "./projstore.js"; // jumpstart-3d: use the same timestamp guards for inline and mesh copies

const DBNAME = "jumpstart3d-recovery", STORE = "snaps";
const LS_FALLBACK = "jumpstart3d.recovery.";
const CHECKPOINT_EVERY = 2 * 60 * 1000; // ms of editing between checkpoints
const KEEP_CHECKPOINTS = 12; // per design
const KEEP_DESIGNS = 10;

function openDB() {
  return new Promise((res) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; res(v); } };
    setTimeout(() => finish(null), 3000);
    try {
      const r = indexedDB.open(DBNAME, 1);
      r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: "key" }); s.createIndex("doc", "docId"); };
      r.onsuccess = () => finish(r.result);
      r.onerror = () => finish(null);
      r.onblocked = () => finish(null);
    } catch (e) { finish(null); }
  });
}

const PREF = "jumpstart3d.autosave";
// autosaves are numbered per design: "Lopez, Maria, Keychain autosave v1", v2...
const AUTOVER = "jumpstart3d.autover.";
// A fresh physical key lets an unload write commit without a timestamp read.
const closeRecord = (r) => ({ ...r, slot: r.key, key: r.key + "|closed|" + uid("s") });
export function initRecovery({ getDoc, toast, restore, savedCopy, meshStore, meshSaveFailed }) { // jumpstart-3d: shared mesh bytes
  let db = null, ready = null, timer = 0, lastData = "", lastCheckpoint = 0, mem = new Map();
  const restoring = new Set();
  // off unless the user turns it on (remembered in this browser)
  let enabled = false;
  try { enabled = localStorage.getItem(PREF) === "on"; } catch (e) {}
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    keys() { try { return Object.keys(localStorage).filter((k) => k.startsWith(LS_FALLBACK)); } catch (e) { return []; } },
  };
  ready = openDB().then((d) => { db = d; });

  // ---------------------------------------------------------------- storage
  function fallbackRec(key) {
    try { return JSON.parse(ls.get(LS_FALLBACK + key)); } catch (e) { return null; }
  }
  function put(rec, immediate) {
    if (!(mem.get(rec.key)?.time > rec.time)) mem.set(rec.key, rec);
    if (db) {
      try {
        const tx = db.transaction(STORE, "readwrite", immediate ? { durability: "strict" } : undefined);
        const store = tx.objectStore(STORE);
        if (immediate) { store.put(rec); tx.commit?.(); }
        else putRecoveryRecord(store, rec);
        return new Promise((r) => { tx.oncomplete = () => r(true); tx.onabort = () => r(false); });
      }
      catch (e) { /* fall through */ }
    }
    if (fallbackRec(rec.key)?.time > rec.time) return Promise.resolve(true);
    return Promise.resolve(ls.set(LS_FALLBACK + rec.key, JSON.stringify(rec)));
  }
  function delInline(key, time, older = false) {
    const matches = (r) => r && (r.slot || r.key) === key && (older ? r.time < time : r.time === time);
    for (const [physical, r] of mem) if (matches(r)) mem.delete(physical);
    if (db) { try { deleteRecoveryRecord(db.transaction(STORE, "readwrite").objectStore(STORE), key, time, older); } catch (e) {} }
    for (const k of ls.keys()) {
      const physical = k.slice(LS_FALLBACK.length);
      if ((physical === key || physical.startsWith(key + "|closed|")) && matches(fallbackRec(physical))) ls.del(k);
    }
  }
  function del(key, time, older = false) {
    delInline(key, time, older);
    return meshStore.delMeshSnapshot(key, time, older);
  }
  async function all() {
    await ready;
    let out = [];
    if (db) {
      out = await new Promise((r) => {
        try { const q = db.transaction(STORE, "readonly").objectStore(STORE).getAll(); q.onsuccess = () => r(q.result || []); q.onerror = () => r([]); }
        catch (e) { r([]); }
      });
    }
    // jumpstart-3d: a latest copy can move between databases when its last mesh is removed.
    const newest = new Map(), superseded = new Set();
    const take = (r) => {
      if (!r) return;
      const key = r.slot || r.key, previous = newest.get(key);
      if (previous && previous.time !== r.time) superseded.add(key);
      if (!previous || previous.time < r.time || (previous.time === r.time && r.slot && !previous.slot)) newest.set(key, r);
    };
    for (const r of await meshStore.meshSnapshots()) take(r);
    for (const r of out) take(r);
    for (const k of ls.keys()) take(fallbackRec(k.slice(LS_FALLBACK.length)));
    for (const key of superseded) {
      const r = newest.get(key);
      if (!restoring.has(r.docId)) del(key, r.time, true);
    }
    for (const r of mem.values()) take(r);
    return [...newest.values()].map((r) => r.slot ? { ...r, key: r.slot } : r).sort((a, b) => b.time - a.time);
  }

  // ---------------------------------------------------------------- snapshots
  function snapshotNow(reason = "edit") {
    clearTimeout(timer);
    if (!enabled) return;
    const doc = getDoc();
    if (!doc || restoring.has(doc.id)) return;
    // jumpstart-3d: build the small snapshot without serializing mesh payloads into it.
    let data, prepared;
    try { prepared = meshStore.meshEnabled ? splitMeshDoc(doc) : { doc }; data = JSON.stringify(prepared.doc); }
    catch (e) { meshSaveFailed(doc); return; }
    if (data === lastData && reason === "edit") return;
    lastData = data;
    const time = Date.now();
    // a new autosave version with each checkpoint; the latest copy carries the newest number
    let v = +(ls.get(AUTOVER + doc.id) || 0) || 0;
    const checkpoint = time - lastCheckpoint > CHECKPOINT_EVERY;
    if (checkpoint || !v) { v += 1; ls.set(AUTOVER + doc.id, String(v)); }
    const name = `${doc.name || "Untitled"} autosave v${v}`;
    const base = { docId: doc.id, name, ver: v, mode: doc.mode || "beginner", time, size: data.length, data };
    // jumpstart-3d: commit mesh bytes and their snapshots together.
    const latest = { ...base, key: doc.id + "|latest", kind: "latest", reason };
    const records = checkpoint ? [latest, { ...base, key: doc.id + "|" + time, kind: "checkpoint", reason }] : [latest];
    const immediate = reason === "closed";
    const writes = immediate ? records.map(closeRecord) : records;
    const refs = meshRefs(prepared.doc);
    if (refs.size) {
      if (checkpoint) lastCheckpoint = time;
      return meshStore.saveMeshSnapshots(writes, refs, prepared.bytes, immediate).then((ok) => {
        if (ok) {
          if (!immediate && !restoring.has(doc.id)) del(latest.key, time, true);
          if (checkpoint && !immediate) prune(doc.id);
        }
        else {
          if (lastData === data) lastData = "";
          if (checkpoint && lastCheckpoint === time) lastCheckpoint = 0;
          meshSaveFailed(doc);
        }
        return ok;
      });
    }
    put(writes[0], immediate).then((ok) => { if (ok && !immediate && !restoring.has(doc.id)) del(latest.key, time, true); });
    if (checkpoint) {
      lastCheckpoint = time;
      put(writes[1], immediate);
      if (!immediate) prune(doc.id);
    }
  }
  async function prune(docId) {
    const list = await all();
    const cps = list.filter((r) => r.docId === docId && r.kind === "checkpoint");
    for (const r of cps.slice(KEEP_CHECKPOINTS)) if (!restoring.has(r.docId)) del(r.key, r.time);
    // only the most recently edited designs keep autosaves
    const docs = [...new Set(list.map((r) => r.docId))];
    for (const id of docs.slice(KEEP_DESIGNS)) if (!restoring.has(id)) for (const r of list.filter((x) => x.docId === id)) del(r.key, r.time);
  }
  // called on every change: write within a moment
  function touch() { if (!enabled) return; clearTimeout(timer); timer = setTimeout(() => snapshotNow("edit"), 400); }
  function setEnabled(on) {
    enabled = !!on;
    try { localStorage.setItem(PREF, enabled ? "on" : "off"); } catch (e) {}
    if (enabled) { lastData = ""; lastCheckpoint = 0; snapshotNow("enabled"); }
  }
  // the latest copy matches what is saved now: nothing to recover for this design
  function markSaved(doc) { if (doc) lastData = ""; }

  // write at once whenever the page might go away or something breaks
  const urgent = (why) => () => { try { snapshotNow(why); } catch (e) {} };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") urgent("hidden")(); });
  window.addEventListener("pagehide", urgent("closed"));
  window.addEventListener("beforeunload", urgent("closed"));
  let errShown = false;
  const onCrash = (e) => {
    if (!enabled || /^ResizeObserver loop/.test(e && e.message)) return; // jumpstart-3d: Safari reports this harmless note as an error
    urgent("error")();
    if (!errShown) { errShown = true; toast && toast("Something went wrong, but your work is autosaved. If the app misbehaves, reload: you'll be offered your latest work."); setTimeout(() => (errShown = false), 30000); }
  };
  window.addEventListener("error", onCrash);
  window.addEventListener("unhandledrejection", onCrash);
  setInterval(() => snapshotNow("timer"), 20000);

  // ---------------------------------------------------------------- on start: anything unsaved?
  async function check() {
    if (!enabled) return;
    const list = (await all()).filter((r) => r.kind === "latest");
    const found = [];
    for (const r of list) {
      const saved = await savedCopy(r.docId);
      // jumpstart-3d: compare the embedded data for a mesh-backed snapshot.
      if (saved === r.data || (saved && saved === JSON.stringify(await embeddedSnapshot(r)))) continue;
      found.push(r);
    }
    if (!found.length) return;
    showRecover(found);
  }
  const when = (t) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function modal(title, body) {
    const back = el("div", { class: "modal-back" });
    const m = el("div", { class: "modal recover", role: "dialog", "aria-label": title },
      el("header", {}, el("h2", {}, title), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => back.remove() })), el("div", { class: "mbody" }, body));
    back.append(m);
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); back.remove(); } }); // jumpstart-3d: closing the dialog must not change the selection or sketch tool
    document.body.append(back);
    return back;
  }
  function showRecover(found) {
    const box = el("div", {});
    box.append(el("p", { class: "hint", style: { margin: "0 0 12px" } }, found.length === 1
      ? "JumpStart 3D closed before this work was saved. You can get it back."
      : "JumpStart 3D closed before some work was saved. You can get it back."));
    const back = modal("Recover unsaved work", box);
    for (const r of found) {
      const row = el("div", { class: "recrow" },
        el("div", { class: "rinfo" }, el("b", {}, r.name), el("span", {}, `Autosaved ${when(r.time)} · ${r.mode === "advanced" ? "Advanced" : "Beginner"}${r.reason === "error" ? " · saved after an error" : ""}`)),
        el("button", { class: "btn primary", id: "rec-open-" + r.docId, onclick: async () => { if (await doRestore(r, false)) back.remove(); } }, "Recover"),
        el("button", { class: "btn", onclick: () => {
          if (restoring.has(r.docId)) return;
          del(r.key, r.time, true);
          del(r.key, r.time);
          row.remove();
          if (!box.querySelector(".recrow")) back.remove();
        } }, "Discard"));
      box.append(row);
    }
    box.append(el("p", { class: "hint", style: { margin: "12px 0 0" } }, "Discard keeps the last saved version. Earlier autosaves stay under Designs → Autosaves."));
  }
  // jumpstart-3d: a broken reference must never reach the document store.
  async function embeddedSnapshot(r) {
    try {
      const doc = JSON.parse(r.data);
      return meshRefs(doc).size ? await meshStore.embed(doc) : doc;
    } catch (e) { return null; }
  }
  async function doRestore(r, asCopy) {
    if (restoring.has(r.docId)) return false;
    restoring.add(r.docId);
    try {
      let doc;
      try { doc = JSON.parse(r.data); } catch (e) { /* Show the unreadable autosave message below. */ }
      if (!doc) { toast?.("That autosave couldn't be read.", "err"); return false; }
      if (meshRefs(doc).size) {
        try { doc = await meshStore.embed(doc); } catch (e) { doc = null; }
        if (!doc) { toast?.("The mesh data for this autosave is missing.", "err"); return false; }
      }
      if (!await restore(doc, asCopy, r.name)) { toast?.("The autosave was opened but not saved. Export a project file to keep it.", "err"); return false; }
      if (!asCopy) {
        await del(r.key, r.time, true);
        await del(r.key, r.time);
      }
      toast?.(asCopy ? `Opened "${r.name}" (from ${when(r.time)})` : `Recovered ${r.name.replace(/ autosave v\d+$/, "")} from ${when(r.time)}`);
      return true;
    } finally { restoring.delete(r.docId); }
  }
  // every autosave, newest first
  async function openHistory() {
    const list = await all();
    const box = el("div", {});
    const back = modal("Autosaves", box);
    box.append(el("p", { class: "hint", style: { margin: "0 0 12px" } }, "JumpStart 3D keeps copies of your designs while you work: the latest change, plus a checkpoint every couple of minutes. Opening one makes a copy, so nothing is overwritten."));
    if (!list.length) box.append(el("div", { class: "empty" }, "No autosaves yet."));
    for (const r of list) {
      box.append(el("div", { class: "recrow" },
        el("div", { class: "rinfo" }, el("b", {}, r.name), el("span", {}, `${when(r.time)} · ${r.kind === "latest" ? "latest change" : "checkpoint"} · ${Math.max(1, Math.round(r.size / 1024))} KB`)),
        el("button", { class: "btn", onclick: async () => { if (await doRestore(r, true)) back.remove(); } }, "Open copy")));
    }
  }
  return { touch, snapshotNow, markSaved, check, openHistory, all, setEnabled, get enabled() { return enabled; } };
}
