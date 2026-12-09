// jumpstart-3d: designs storage. Designs (the document and its Your-designs list entry with the
// thumbnail) live in this browser's IndexedDB, which has room for big designs. Where IndexedDB
// cannot be opened (browsers or sandboxes that block it, a hanging open, the claude.ai sandbox) the
// same calls use the older localStorage keys. If IndexedDB opens after the 3 s startup wait, the
// store switches from localStorage and copies the intervening saves across once (see `adopt`).
// Not stored here: the version counters and the last-open id, which projects.js reads synchronously.
import { uid } from "./util.js";
import { embedMeshDoc, meshRefs, prepareMeshAssets, pruneAssets, splitMeshDoc } from "./meshstore.js";

const DBNAME = "jumpstart3d-projects";
const MESH = "meshBytes", SNAPSHOTS = "meshRecovery";
const QUOTA = Symbol("quota");
const SWEEP_EVERY = 60_000;
const LS_INDEX = "workplane.index.v1", LS_DOC = "workplane.doc.v1.";
const RESCUE = "workplane.rescue.v1"; // unsaved edits, written when a tab closes: one key per tab and design ("<RESCUE>.<tab>.<id>"; the bare key is the older single copy)
const OTHER = "(other tab)", BEFORE = "(before fallback)";
const LOCK = "jumpstart3d-local-designs";
const TAB = uid("t"); // names this page's saves (list entry `rev`: "<tab>:<n>") and its rescue keys
const rescueKey = (id) => RESCUE + "." + TAB + "." + id;
const GONE = "workplane.gone.v1."; // a deleted design leaves a marker (its time; cleared when the design is written again, pruned after 30 days) so an older rescue copy cannot bring it back; IndexedDB: meta key GONE + id
const GONE_TTL = 30 * 864e5;
// When was the design deleted, from the marker(s) found (Infinity if a marker has no readable time)? null: no marker.
const deletedAt = (...marks) => marks.reduce((t, v) => { if (v == null) return t; const n = +v; return Math.max(t == null ? -Infinity : t, Number.isFinite(n) ? n : Infinity); }, null);
// A rescue copy is dropped when the design was deleted at or after its last edit (`edited`, written by the closing tab; a copy without one counts as older).
const deletedSince = (r, ...marks) => { const t = deletedAt(...marks); return t != null && t >= (+r.edited || 0); };

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const readJSON = (k, d) => { try { const v = ls.get(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
// the save stamp: record() in projects.js writes it last, so the tail of the text has it; any other layout is parsed
const stamp = (docString) => {
  const m = typeof docString === "string" && /"_updated":(\d+)\}$/.exec(docString.slice(-48));
  if (m) return +m[1];
  try { return +JSON.parse(docString)._updated || 0; } catch (e) { return 0; }
};
const preserved = new Set(); // ids whose fallback version a merge kept as a copy (the page opened that design from the older copy)
const seen = new Map(); // id -> the `_updated` of the copy this page last read or wrote (0 = none): the base of a write that names none

// ---------------------------------------------------------------- IndexedDB driver
function openDB(target, onLegacyClose, onLateSuccess) {
  return new Promise((res) => {
    function open(version) {
      let fresh = false;
      try {
        const r = version ? indexedDB.open(DBNAME, version) : indexedDB.open(DBNAME);
        r.onupgradeneeded = (e) => {
          if (!version) {
            // Roll back the implicit v1 creation so other new tabs only see v2.
            fresh = true;
            (e.target?.transaction || r.transaction)?.abort(); // the request that fired owns the upgrade transaction
            return;
          }
          if (e.oldVersion < 1) {
            r.result.createObjectStore("docs"); // key = design id, value = JSON string
            r.result.createObjectStore("entries", { keyPath: "id" });
            r.result.createObjectStore("meta");
          }
          r.result.createObjectStore(MESH);
          r.result.createObjectStore(SNAPSHOTS, { keyPath: "key" });
        };
        let blocked = false;
        r.onblocked = () => { blocked = true; res(null); };
        r.onsuccess = () => {
          const db = r.result;
          db.onversionchange = () => {
            db.close();
            if (db.version === 1) onLegacyClose?.(db);
          };
          if (blocked) { if (onLateSuccess) onLateSuccess(db); else db.close(); }
          else res(db);
        };
        r.onerror = () => { if (fresh) open(2); else res(null); };
      } catch (e) { res(null); }
    }
    // A blocked versioned request queues later opens behind it. Open the
    // current schema first so older tabs can keep sharing their v1 documents.
    open(target);
  });
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const committed = (tx, failure = () => false) => new Promise((res) => {
  let error;
  tx.oncomplete = () => res(true);
  tx.onerror = (e) => { error ||= e.target.error; };
  tx.onabort = () => res(failure(error || tx.error));
});
const abort = (tx) => { try { tx.abort(); } catch (e) {} };
const docOf = (value) => typeof value === "string" ? JSON.parse(value) : value;

function writeMeshBytes(tx, refs, bytes, fail) {
  if (!refs.size) return;
  const meshes = tx.objectStore(MESH);
  for (const id of refs) {
    const get = meshes.getKey(id);
    get.onsuccess = () => {
      if (get.result !== undefined) return;
      try {
        if (bytes.has(id)) meshes.put(bytes.get(id), id);
        else abort(tx); // An existing reference must still have its bytes.
      } catch (e) { fail(e); }
    };
  }
}

export function putRecoveryRecord(store, record) {
  const get = store.get(record.key);
  get.onsuccess = () => {
    if (get.result?.time > record.time) return;
    try { store.put(record); } catch (e) { abort(store.transaction); }
  };
}

export function deleteRecoveryRecord(store, key, time, older = false) {
  const matches = (current) => older ? current < time : current === time;
  const get = store.get(key);
  get.onsuccess = () => {
    if (matches(get.result?.time)) store.delete(key);
  };
  const prefix = key + "|closed|";
  const scan = store.openCursor(IDBKeyRange.bound(prefix, prefix + "￿"));
  scan.onsuccess = () => {
    const cursor = scan.result;
    if (!cursor) return;
    if (cursor.value.slot === key && matches(cursor.value.time)) cursor.delete();
    cursor.continue();
  };
}

const rescueRange = () => IDBKeyRange.bound(RESCUE, RESCUE + "￿");

function markMeshRefs(store, garbage, read, complete, range) {
  const request = store.openCursor(range);
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor || !garbage.size) { complete(); return; }
    const raw = read(cursor.value);
    if (typeof raw === "string" && raw.includes('"ref"')) {
      for (const id of refsOf(raw)) garbage.delete(id);
    }
    cursor.continue();
  };
}

// The sweep and every reference writer overlap on meshBytes. Read keys instead of
// payloads, and keep scanning and deletion in one transaction across all roots.
async function sweepMeshes(db) {
  const tx = db.transaction([MESH, "docs", "meta", SNAPSHOTS], "readwrite");
  const done = committed(tx), meshes = tx.objectStore(MESH);
  const keys = meshes.getAllKeys();
  keys.onsuccess = () => {
    const garbage = new Set(keys.result);
    if (!garbage.size) return;
    let pending = 3;
    const complete = () => {
      if (--pending) return;
      for (const key of rescueKeysHere()) {
        const raw = readJSON(key, null)?.doc;
        if (typeof raw === "string") for (const id of refsOf(raw)) garbage.delete(id);
      }
      for (const id of garbage) meshes.delete(id);
    };
    markMeshRefs(tx.objectStore("docs"), garbage, (raw) => raw, complete);
    markMeshRefs(tx.objectStore("meta"), garbage, (r) => r?.doc, complete, rescueRange());
    markMeshRefs(tx.objectStore(SNAPSHOTS), garbage, (r) => r?.data, complete);
  };
  return done;
}

const embedIn = (tx, doc) => embedMeshDoc(doc, (id) => req(tx.objectStore(MESH).get(id)));
const noMeshes = new Map();
const refsOf = (raw) => {
  try { return meshRefs(JSON.parse(raw) || {}); } catch (e) { return new Set(); }
};
function prepareSource(source) {
  let doc;
  try { doc = docOf(source); } catch (e) { /* Preserve raw strings for old callers. */ }
  prepareMeshAssets(doc);
  return doc;
}
function storedSource(source, parsed, split) {
  if (!parsed || typeof parsed !== "object") return { raw: typeof source === "string" ? source : JSON.stringify(source), bytes: noMeshes, refs: new Set() };
  const { doc, bytes } = split ? splitMeshDoc(parsed) : { doc: pruneAssets(parsed), bytes: noMeshes };
  const refs = meshRefs(doc);
  const hasInlineMesh = !refs.size && Object.values(doc.assets || {}).some((a) => a?.kind === "mesh" && typeof a.data === "string");
  return { raw: JSON.stringify(doc), bytes, refs, hasInlineMesh };
}

// A version to keep as a design of its own, named "<name> <suffix>". The id comes from the design's content, so keeping the same
// content again lands on the same copy (see putCopy). Returns [id, document string, list entry], or null if it cannot be read.
function copyOf(str, ent, suffix) {
  let d = null;
  try { d = JSON.parse(str); } catch (e) {}
  if (!d || typeof d !== "object") return null;
  const { _updated, ...rest } = d, text = d.id + "|" + JSON.stringify(rest);
  const h = (seed) => { let x = seed; for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36).padStart(7, "0"); };
  const id = "d" + h(0x811c9dc5) + h(0x9747b28c), name = (d.name || "Untitled") + " " + suffix;
  return [id, JSON.stringify({ ...d, id, name }), { ver: d.ver || 0, mode: d.mode, updated: d._updated || 0, thumb: null, ...ent, id, name }];
}
const withId = (c, id) => [id, JSON.stringify({ ...JSON.parse(c[1]), id }), { ...c[2], id }];

// the same design apart from its save stamp
function sameDesign(a, b) {
  try { const x = JSON.parse(a), y = JSON.parse(b); delete x._updated; delete y._updated; return JSON.stringify(x) === JSON.stringify(y); } catch (e) { return false; }
}

// Inside a transaction: write copy c, unless the same design is already there under its id (then it is kept as it is), or something
// else is (a copy that was edited since): then the new copy gets an id of its own.
function putCopy(docs, entries, c) {
  const g = docs.get(c[0]);
  g.onsuccess = () => {
    if (g.result != null) { if (sameDesign(g.result, c[1])) return; c = withId(c, uid("d")); }
    docs.put(c[1], c[0]);
    entries.put(c[2]);
  };
}
async function idbKeep(db, c) {
  try {
    const refs = refsOf(c[1]);
    const tx = db.transaction(refs.size ? ["docs", "entries", MESH] : ["docs", "entries"], "readwrite");
    const done = committed(tx);
    writeMeshBytes(tx, refs, noMeshes, () => abort(tx));
    putCopy(tx.objectStore("docs"), tx.objectStore("entries"), c);
    const ok = await done;
    if (ok) tell(c[2].name);
    return ok;
  } catch (e) { return false; }
}

// Notices that edits displaced another tab's version (kept as a copy). Replays at startup can raise one before projects.js listens.
const notices = { listener: null, held: [] };
const tell = (name) => { if (notices.listener) notices.listener(name); else notices.held.push(name); };

const seqOf = (rev) => +String(rev).slice(String(rev).lastIndexOf(":") + 1);
// A write's `base` is what its edits started from: { at: the `_updated` of the copy the tab read or last saved, rev: that save's `rev` }
// (a bare stamp, from an older build, counts by stamp only). With none, the page's last look at the design stands in for it ({ weak: true }, by stamp only).
// Was the stored copy replaced by someone else since, with something other than these edits? When in doubt it was: the stored copy is
// then kept. Revisions decide when both sides have one (two saves can share a millisecond); a design identical to the write never counts.
// `own`: the tab whose earlier saves are not "someone else" (this tab, or the one that wrote a replayed rescue copy).
function displaced(stored, ent, entry, docString, base, own) {
  if (stored == null) return false;
  const rev = ent && ent.rev;
  if (rev && (rev === entry.rev || rev === base.rev)) return false; // the same write again, or the copy these edits started from
  if (rev && own && rev.startsWith(own + ":")) return false;
  let hit;
  if (base.rev) hit = rev ? true : stamp(stored) !== base.at; // a save without a revision since: an older build, a restore
  else if (rev && !base.weak) hit = true; // saved by a newer build after this copy (which had no revision) was read
  else hit = stamp(stored) > base.at;
  return hit && !sameDesign(stored, docString);
}
// A save clears only a deletion marker that is not newer than the edit: another tab's Delete may have committed right after it.
const clearGone = (id, at) => { if (!(+ls.get(GONE + id) > at)) ls.del(GONE + id); };
const baseOf = (b, id) => { b = typeof b === "function" ? b() : b; return b == null ? { at: seen.get(id) || 0, weak: true } : typeof b === "object" ? b : { at: +b || 0, weak: true }; };

// The stored copy is read in the SAME transaction: if someone else saved it since (see `displaced`), it is kept first as
// "<name> <suffix>", so edits made on an older copy never replace a newer one. Both writes commit or neither.
// `rescue`: { key, raw } a rescue copy in the `meta` store that this write replays; it is deleted in the same transaction if it still holds raw.
// Only a replay adds `meta` to the write transaction.
// An ordinary save clears the design's deletion marker once it has committed (a separate small transaction, best effort).
function idbPut(db, id, docString, entry, base, { suffix = OTHER, own, rescue, refs = refsOf(docString), bytes = noMeshes, onMeshChange } = {}) {
  try {
    const scopes = ["docs", "entries"];
    if (rescue) scopes.push("meta");
    if (refs.size) scopes.push(MESH);
    const tx = db.transaction(scopes, "readwrite");
    let error, meshChanged = refs.size > 0;
    const fail = (e) => { error = e; abort(tx); };
    const done = committed(tx, (err) => (error || err)?.name === "QuotaExceededError" ? QUOTA : false);
    writeMeshBytes(tx, refs, bytes, fail);
    const docs = tx.objectStore("docs"), entries = tx.objectStore("entries"), meta = rescue ? tx.objectStore("meta") : null;
    let kept = null;
    const b = baseOf(base, id), d = docs.get(id), e = entries.get(id), r = meta ? meta.get(rescue.key) : null;
    let waiting = meta ? 3 : 2;
    const go = () => {
      if (--waiting) return;
      try {
        meshChanged ||= typeof d.result === "string" && d.result.includes('"ref":true');
        const c = displaced(d.result, e.result, entry, docString, b, own) && copyOf(d.result, e.result, suffix);
        if (c) { putCopy(docs, entries, c); kept = c[2].name; }
        docs.put(docString, id); entries.put({ ...entry, id });
        if (meta) { meta.delete(GONE + id); if (JSON.stringify(r.result) === rescue.raw) meta.delete(rescue.key); }
      } catch (err) { fail(err); }
    };
    d.onsuccess = go; e.onsuccess = go; if (r) r.onsuccess = go;
    return done.then((ok) => {
      if (ok === true) { seen.set(id, entry.updated || 0); clearGone(id, entry.updated || 0); if (!meta) { try { const m = db.transaction("meta", "readwrite").objectStore("meta"), g = m.get(GONE + id); g.onsuccess = () => { if (!(+g.result > (entry.updated || 0))) m.delete(GONE + id); }; } catch (e2) {} } }
      if (ok === true && kept && suffix === OTHER) tell(kept);
      if (ok === true && meshChanged) onMeshChange?.();
      return ok;
    });
  } catch (e) { return Promise.resolve(e?.name === "QuotaExceededError" ? QUOTA : false); }
}

// If the size, content hash or number of documents of the old localStorage keys differ from what the
// last merge saw, something wrote them: only `del` writes them; anything else that changes them is an
// older build or a fallback visit.
function fingerprint() {
  const idx = ls.get(LS_INDEX) || "";
  let hash = 0x811c9dc5;
  for (let i = 0; i < idx.length; i++) { hash ^= idx.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  let docs = 0;
  try { docs = Object.keys(localStorage).filter((k) => k.startsWith(LS_DOC)).length; } catch (e) {}
  return { len: idx.length, hash: hash >>> 0, docs };
}
const sameFingerprint = (a, b) => !!a && !!b && a.len === b.len && a.hash === b.hash && a.docs === b.docs;

// Copy what the older storage left behind into IndexedDB, in ONE transaction (read and write), so an
// interrupted copy runs again and two tabs cannot interleave. Per design: one that IndexedDB lacks is
// added; one with a newer `_updated` replaces the IndexedDB one, whose version is first kept as a new
// design named "<name> (before fallback)"; an identical one is ignored, and so is an older one that was already there at the last merge
// (an old copy left behind); an older one that differs and was saved since (a fallback save the other copy never saw) is kept as a
// new design "<name> (before fallback)" too.
function merge(db, fp, since) {
  const list = readJSON(LS_INDEX, []);
  const index = new Map((Array.isArray(list) ? list : []).filter((e) => e && e.id).map((e) => [e.id, e]));
  const found = [];
  let keys = [];
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith(LS_DOC)); } catch (e) {}
  for (const k of keys) {
    const str = ls.get(k), id = k.slice(LS_DOC.length);
    let doc = null;
    try { doc = JSON.parse(str); } catch (e) {}
    if (!doc || typeof doc !== "object") continue;
    found.push({ id, str, entry: { id, name: doc.name, ver: doc.ver || 0, mode: doc.mode, updated: doc._updated || 0, thumb: null, ...index.get(id) } });
  }
  const tx = db.transaction(["docs", "entries", "meta"], "readwrite");
  const docs = tx.objectStore("docs"), entries = tx.objectStore("entries");
  const have = found.map(() => ({}));
  let waiting = found.length * 2, copied = 0;
  const write = () => {
    found.forEach((f, i) => {
      const { str, ent } = have[i];
      if (str != null) {
        if (sameDesign(f.str, str)) return;
        const newer = stamp(f.str) > stamp(str);
        if (!newer && stamp(f.str) <= since) return;
        const c = newer ? copyOf(str, ent, BEFORE) : copyOf(f.str, f.entry, BEFORE);
        if (c) putCopy(docs, entries, c);
        if (!newer) { preserved.add(f.id); return; }
      }
      docs.put(f.str, f.id);
      entries.put(f.entry);
      copied++;
    });
    tx.objectStore("meta").put({ at: Date.now(), count: copied, fp }, "migrated");
  };
  if (!found.length) write();
  found.forEach((f, i) => {
    const d = docs.get(f.id), e = entries.get(f.id);
    d.onsuccess = () => { have[i].str = d.result; if (--waiting === 0) write(); };
    e.onsuccess = () => { have[i].ent = e.result; if (--waiting === 0) write(); };
  });
  return committed(tx);
}

// Rescue copies are the edits a tab had not saved when it closed. Each one found, in localStorage or in the database's `meta` store
// (either may be missing: storage full, or the page torn down first), is replayed on its own, oldest first, and removed once its own
// replay has committed and only if it still holds the value that was read. Replaying twice changes nothing (the entry's `rev` says the
// write is already there), so a crash between the two is harmless.
// What a replay does with copy r when the stored design is cur (list entry ent): "skip" (already there, or that tab's later save is),
// "write" (r goes in; a stored version it does not descend from is kept first by the write), "copy" (r is older than what is stored and
// from elsewhere: it is kept as a design of its own).
function replayPlan(r, cur, ent) {
  if (cur == null) return "write";
  const rev = ent && ent.rev, mine = r.entry && r.entry.rev;
  if ((rev && rev === mine) || sameDesign(cur, r.doc)) return "skip";
  if (rev && r.tab && rev.startsWith(r.tab + ":")) return seqOf(mine) > seqOf(rev) ? "write" : "skip"; // that tab's own saves: the later one wins, whatever the clocks say
  return (rev && r.base && r.base.rev === rev) || stamp(r.doc) > stamp(cur) ? "write" : "copy";
}
const validRescue = (r) => r && typeof r === "object" && r.id && typeof r.doc === "string";
const byAge = (a, b) => stamp(a.r.doc) - stamp(b.r.doc) || seqOf(a.r.entry && a.r.entry.rev) - seqOf(b.r.entry && b.r.entry.rev) || 0;
const rescueKeysHere = () => { try { return Object.keys(localStorage).filter((k) => k === RESCUE || k.startsWith(RESCUE + ".")); } catch (e) { return []; } };

async function applyRescue(db) {
  const jobs = [], junk = [];
  for (const k of rescueKeysHere()) {
    const raw = ls.get(k);
    let r = null;
    try { r = JSON.parse(raw); } catch (e) {}
    (validRescue(r) ? jobs : junk).push({ where: "ls", k, raw, r });
  }
  let keys = [];
  try { keys = await req(db.transaction("meta").objectStore("meta").getAllKeys(rescueRange())); } catch (e) {}
  for (const k of keys) {
    let r = null;
    try { r = await req(db.transaction("meta").objectStore("meta").get(k)); } catch (e) {}
    (validRescue(r) ? jobs : junk).push({ where: "idb", k, r, raw: JSON.stringify(r) });
  }
  for (const j of jobs.sort(byAge)) {
    const tx = db.transaction(["docs", "entries", "meta"]);
    const [cur, ent, gone] = await Promise.all([req(tx.objectStore("docs").get(j.r.id)), req(tx.objectStore("entries").get(j.r.id)), req(tx.objectStore("meta").get(GONE + j.r.id))]);
    const plan = cur == null && deletedSince(j.r, gone, ls.get(GONE + j.r.id)) ? "skip" : replayPlan(j.r, cur, ent); // deleted in another tab since the last edit: the rescue copy must not bring it back (a later edit is kept: an autosave would have)
    if (plan === "write") {
      if (await idbPut(db, j.r.id, j.r.doc, { ...j.r.entry, thumb: ent ? ent.thumb : null }, j.r.base, { own: j.r.tab, rescue: j.where === "idb" ? { key: j.k, raw: j.raw } : null }) !== true) return; // kept for the next visit
      if (j.where === "idb") continue; // removed in the write's own transaction
    }
    if (plan === "copy") { const c = copyOf(j.r.doc, j.r.entry, OTHER); if (c && !await idbKeep(db, c)) return; }
    await drop(db, j);
  }
  for (const j of junk) await drop(db, j);
}
// Deletion markers older than 30 days (or unreadable) go.
function pruneGone() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(GONE) && !(+ls.get(k) > Date.now() - GONE_TTL)) ls.del(k); } catch (e) {}
}
async function pruneGoneIdb(db) {
  try {
    const tx = db.transaction("meta", "readwrite"), c = tx.objectStore("meta").openCursor(IDBKeyRange.bound(GONE, GONE + "￿"));
    c.onsuccess = () => { const cur = c.result; if (!cur) return; if (!(+cur.value > Date.now() - GONE_TTL)) cur.delete(); cur.continue(); };
    await committed(tx);
  } catch (e) {}
}
async function drop(db, j) {
  if (j.where === "ls") { if (ls.get(j.k) === j.raw) ls.del(j.k); return; }
  try {
    const tx = db.transaction("meta", "readwrite"), m = tx.objectStore("meta"), g = m.get(j.k);
    g.onsuccess = () => { if (JSON.stringify(g.result) === j.raw) m.delete(j.k); };
    await committed(tx);
  } catch (e) {}
}

const rescueOf = (id, docString, entry, base, edited) => ({ tab: TAB, id, doc: docString, entry: { ...entry, thumb: null }, base: base == null ? null : base, edited: edited || 0 }); // edited: when the last edit was made (the stamp in doc is the close time)
const rescueWrite = (id, docString, entry, base, edited) => {
  const k = rescueKey(id), raw = JSON.stringify(rescueOf(id, docString, entry, base, edited));
  ls.del(k); // A refused write must not leave the older copy to be mistaken for the newest.
  return ls.set(k, raw) ? raw : null;
};
// the tab closing on localStorage: the rescue copy only; if it does not fit (a second full copy of a big design next to the first), the design is written over itself instead, as before the rescue copies existed
const localNow = (id, docString, entry, base, edited) => { if (!rescueWrite(id, docString, entry, base, edited)) localPut(id, docString, entry, base, TAB); };

// guard: after a slow open took over, the first write of each design checks the stored copy against the write's base
function idbDriver(db, guard) {
  const split = db.version >= 2;
  let lastSweep = -Infinity, sweepPending = false, sweeping;
  const sweep = () => {
    if (!sweeping) {
      lastSweep = Date.now();
      sweeping = sweepMeshes(db).catch(() => {}).finally(() => { sweeping = null; });
    }
    return sweeping;
  };
  function scheduleSweep() {
    if (!split || sweepPending) return;
    sweepPending = true;
    const idle = () => {
      const wait = lastSweep + SWEEP_EVERY - Date.now();
      if (wait > 0) { setTimeout(queue, wait); return; }
      sweepPending = false;
      sweep();
    };
    const queue = () => {
      if (typeof requestIdleCallback === "function") requestIdleCallback(idle);
      else setTimeout(idle, 0);
    };
    queue();
  }
  return {
    kind: "idb",
    get meshEnabled() { return split; },
    async list() { return (await req(db.transaction("entries").objectStore("entries").getAll())).sort((a, b) => (b.updated || 0) - (a.updated || 0)); },
    async get(id, parsed) {
      const tx = db.transaction(split ? ["docs", MESH] : "docs"), raw = await req(tx.objectStore("docs").get(id));
      seen.set(id, raw == null ? 0 : stamp(raw));
      if (raw == null) return null;
      if (!parsed && !raw.includes('"ref"')) return raw;
      let doc;
      try { doc = JSON.parse(raw); } catch (e) { if (parsed) throw e; return raw; }
      const embedded = await embedIn(tx, doc);
      if (parsed) prepareMeshAssets(embedded);
      return parsed ? embedded : embedded === doc ? raw : JSON.stringify(embedded);
    },
    async put(id, source, entry, base, parsed) {
      const { raw, refs, bytes } = storedSource(source, parsed, split);
      if (!split && refs.size) return false;
      const opts = { own: TAB, refs, bytes, onMeshChange: scheduleSweep, ...(guard && guard.on && !guard.verified.has(id) ? { suffix: BEFORE } : {}) };
      let ok = await idbPut(db, id, raw, entry, base, opts);
      if (ok === QUOTA && split) {
        await sweep();
        ok = await idbPut(db, id, raw, entry, base, opts);
      }
      if (ok === true && guard) guard.verified.add(id);
      return ok === true;
    },
    embed(doc) { return embedIn(db.transaction(MESH), doc); },
    meshSnapshots() { return split ? req(db.transaction(SNAPSHOTS).objectStore(SNAPSHOTS).getAll()) : []; },
    saveMeshSnapshots(records, refs, bytes, immediate) {
      if (immediate && [...refs].some((id) => !bytes.has(id))) return false;
      const tx = db.transaction([MESH, SNAPSHOTS], "readwrite", immediate ? { durability: "strict" } : undefined);
      const done = committed(tx);
      try {
        const store = tx.objectStore(SNAPSHOTS);
        if (immediate) {
          const meshes = tx.objectStore(MESH);
          for (const [id, value] of bytes) meshes.put(value, id);
          for (const r of records) store.put(r);
          tx.commit?.();
        } else {
          writeMeshBytes(tx, refs, bytes, () => abort(tx));
          for (const r of records) putRecoveryRecord(store, r);
        }
      } catch (e) { abort(tx); }
      return done;
    },
    delMeshSnapshot(key, time, older) {
      if (!split) return false;
      const tx = db.transaction(SNAPSHOTS, "readwrite");
      deleteRecoveryRecord(tx.objectStore(SNAPSHOTS), key, time, older);
      return committed(tx);
    },
    async del(id, { marker = true } = {}) { // marker: false when the design was never really there to lose (a discarded load)
      // an old copy must never come back through a merge, and an older build must not list a card with no document
      ls.del(LS_DOC + id);
      try { const raw = ls.get(LS_INDEX); if (raw) ls.set(LS_INDEX, JSON.stringify(JSON.parse(raw).filter((p) => p.id !== id))); } catch (e) {}
      seen.delete(id);
      const tx = db.transaction(["docs", "entries", "meta"], "readwrite");
      tx.objectStore("docs").delete(id);
      tx.objectStore("entries").delete(id);
      if (marker) tx.objectStore("meta").put(Date.now(), GONE + id);
      const ok = await committed(tx);
      if (ok) scheduleSweep();
      return ok;
    },
    async entry(id) { const v = await req(db.transaction("entries").objectStore("entries").get(id)); return v === undefined ? null : v; },
    async getMeta(key) { const v = await req(db.transaction("meta").objectStore("meta").get(key)); return v === undefined ? null : v; },
    setMeta(key, value) { // null removes the key
      try {
        const tx = db.transaction("meta", "readwrite");
        if (value == null) tx.objectStore("meta").delete(key); else tx.objectStore("meta").put(value, key);
        return committed(tx);
      } catch (e) { return Promise.resolve(false); }
    },
    // Queue the rescue record and any mesh writes before the unload handler returns.
    putNow(id, source, entry, base, edited) {
      const { raw, refs, bytes } = storedSource(source, docOf(source), split);
      if (refs.size !== bytes.size) { rescueWrite(id, typeof source === "string" ? source : JSON.stringify(source), entry, base, edited); return; }
      if (!refs.size) rescueWrite(id, raw, entry, base, edited);
      const tx = db.transaction(refs.size ? [MESH, "meta"] : "meta", "readwrite", { durability: "strict" });
      const done = committed(tx);
      try {
        // Unload may stop request callbacks. Queue the immutable bytes up front
        // so the browser can commit the entire rescue without page JavaScript.
        if (bytes.size) {
          const meshes = tx.objectStore(MESH);
          for (const [key, value] of bytes) meshes.put(value, key);
        }
        tx.objectStore("meta").put(rescueOf(id, raw, entry, base, edited), rescueKey(id));
        tx.commit?.();
      } catch (e) { abort(tx); }
      return done;
    },
  };
}

// ---------------------------------------------------------------- localStorage driver (the older way)
// localStorage has no atomic compare-and-write, so the calls that change it run inside one origin-wide Web Lock. Known limit: a browser
// without Web Locks (or one that refuses the lock) runs them unlocked, so two tabs saving in the same instant can still overwrite each
// other there; saving must keep working, so it is not refused. The tab closing cannot wait for a lock: it only writes a rescue copy,
// which is replayed under the lock the next time the page starts on localStorage.
async function locked(f) {
  let ran = false;
  try { if (navigator.locks) return await navigator.locks.request(LOCK, () => { ran = true; return f(); }); } catch (e) { if (ran) throw e; }
  return f();
}
const restore = (k, v) => { if (v == null) ls.del(k); else ls.set(k, v); };
function localPut(id, docString, entry, base, own) {
  const before = ls.get(LS_DOC + id), index = readJSON(LS_INDEX, []);
  const old = index.find((p) => p.id === id);
  // someone else's newer copy goes into a design of its own first; if that does not fit, nothing is touched
  let c = displaced(before, old, entry, docString, baseOf(base, id), own) ? copyOf(before, old, OTHER) : null, haveCopy = false;
  if (c) {
    const there = ls.get(LS_DOC + c[0]);
    if (there != null) { if (sameDesign(there, c[1])) haveCopy = true; else c = withId(c, uid("d")); }
  }
  const copyBefore = c ? ls.get(LS_DOC + c[0]) : null;
  if (c && !haveCopy && !ls.set(LS_DOC + c[0], c[1])) return false;
  const undo = () => { restore(LS_DOC + id, before); if (c && !haveCopy) restore(LS_DOC + c[0], copyBefore); };
  if (!ls.set(LS_DOC + id, docString)) { undo(); return false; }
  const listed = c && index.some((p) => p.id === c[0]);
  const next = [{ ...entry, id }, ...(c && !listed ? [c[2]] : []), ...index.filter((p) => p.id !== id)];
  if (ls.set(LS_INDEX, JSON.stringify(next))) { seen.set(id, entry.updated || 0); clearGone(id, entry.updated || 0); if (c) tell(c[2].name); return true; }
  // a document with no list entry would be invisible: put back what was there
  undo();
  return false;
}
function localKeep(c) { // putCopy for localStorage
  const there = ls.get(LS_DOC + c[0]);
  if (there != null) { if (sameDesign(there, c[1])) return true; c = withId(c, uid("d")); }
  return localPut(c[0], c[1], c[2]);
}
// the rescue copies left by tabs closed on localStorage, under the lock; same plan as for IndexedDB
async function localReplay() {
  const jobs = [], junk = [];
  for (const k of rescueKeysHere()) {
    const raw = ls.get(k);
    let r = null;
    try { r = JSON.parse(raw); } catch (e) {}
    (validRescue(r) ? jobs : junk).push({ k, raw, r });
  }
  await locked(() => {
    for (const j of jobs.sort(byAge)) {
      const r = j.r, ent = readJSON(LS_INDEX, []).find((p) => p.id === r.id), cur = ls.get(LS_DOC + r.id),
        plan = cur == null && deletedSince(r, ls.get(GONE + r.id)) ? "skip" : replayPlan(r, cur, ent);
      if (plan === "write" && !localPut(r.id, r.doc, { ...r.entry, thumb: ent ? ent.thumb : null }, r.base, r.tab)) return; // kept for the next visit
      if (plan === "copy") { const c = copyOf(r.doc, r.entry, OTHER); if (c && !localKeep(c)) return; if (c) tell(c[2].name); }
      if (ls.get(j.k) === j.raw) ls.del(j.k);
    }
    for (const j of junk) if (ls.get(j.k) === j.raw) ls.del(j.k);
  });
  pruneGone();
}
const localDriver = {
  kind: "local",
  async list() { return readJSON(LS_INDEX, []); },
  async get(id, parsed) {
    const raw = ls.get(LS_DOC + id);
    seen.set(id, raw == null ? 0 : stamp(raw));
    if (!parsed) return raw;
    const doc = docOf(raw);
    prepareMeshAssets(doc);
    return doc;
  },
  async entry(id) { return readJSON(LS_INDEX, []).find((p) => p.id === id) || null; },
  put(id, source, entry, base, parsed) {
    const { raw, refs } = storedSource(source, parsed, false);
    return !refs.size && locked(() => localPut(id, raw, entry, base, TAB));
  },
  del: (id, { marker = true } = {}) => locked(() => {
    seen.delete(id);
    ls.del(LS_DOC + id);
    ls.set(LS_INDEX, JSON.stringify(readJSON(LS_INDEX, []).filter((p) => p.id !== id)));
    if (marker) ls.set(GONE + id, String(Date.now()));
    return true;
  }),
  async getMeta() { return null; },
  async setMeta() { return false; },
  putNow(id, source, entry, base, edited) {
    const { raw, refs } = storedSource(source, docOf(source), false);
    if (!refs.size) localNow(id, raw, entry, base, edited);
  },
};

// ---------------------------------------------------------------- the store
const FIRST_WAIT = 3000; // how long the first start waits for IndexedDB before it begins on localStorage

// Bring a freshly opened database up to date: drop what was deleted meanwhile, copy the localStorage leftovers over, apply a rescue copy.
// Returns the database, or null (closed) when the copy could not be made.
async function adopt(db, gone) {
  try {
    if (gone && gone.size) { // designs deleted on localStorage while IndexedDB was still opening: their IndexedDB copies go too, unless a newer one is there
      const tx = db.transaction(["docs", "entries"], "readwrite");
      const docs = tx.objectStore("docs"), entries = tx.objectStore("entries");
      for (const [id, at] of gone) {
        const g = docs.get(id);
        g.onsuccess = () => { if (g.result != null && stamp(g.result) <= at) { docs.delete(id); entries.delete(id); } };
      }
      if (!await committed(tx)) { db.close(); return null; }
    }
    const migrated = await req(db.transaction("meta").objectStore("meta").get("migrated"));
    const fp = fingerprint();
    if ((!migrated || !sameFingerprint(migrated.fp, fp)) && !await merge(db, fp, migrated ? migrated.at : Infinity)) { db.close(); return null; }
  } catch (e) { try { db.close(); } catch (e2) {} return null; }
  try { await applyRescue(db); } catch (e) {}
  pruneGone(); await pruneGoneIdb(db);
  return db;
}

export function openProjectStore({ upgradeAfter = Promise.resolve() } = {}) {
  let driver = null, legacy = null, upgrading, gap = false;
  const closing = new Map(); // latest unload rescue per design while v1 is closing
  const closedLegacy = new WeakSet();
  const switched = []; // called once, after a slow IndexedDB open took over from localStorage
  const gone = new Map(); // id -> the `_updated` of the copy deleted on localStorage while IndexedDB was still opening
  const guard = { on: false, verified: new Set() };
  const onLegacyClose = (db) => {
    closedLegacy.add(db);
    if (db !== legacy) return;
    gap = true;
    upgrade();
  };
  function upgrade() {
    if (!legacy || upgrading) return;
    upgrading = openDB(2, undefined, takeOver).then(async (db) => {
      if (!db && !gap) return; // The original connection can still serve inline saves.
      activate(db, guard.on ? guard : undefined);
      for (const [id, { args, backup }] of closing) {
        try {
          driver.putNow(...args)?.then((ok) => {
            if (ok && backup && ls.get(rescueKey(id)) === backup) ls.del(rescueKey(id));
          });
        } catch (e) {}
      }
      closing.clear();
      gap = false;
    }).finally(() => { upgrading = null; });
  }
  function activate(db, saveGuard) {
    driver = db ? idbDriver(db, saveGuard) : localDriver;
    legacy = db?.version === 1 ? db : null;
  }
  let opened = openDB(undefined, onLegacyClose);
  let slow = false;
  const ready = (async () => {
    const waited = Symbol();
    const initial = await Promise.race([opened, new Promise((r) => setTimeout(() => r(waited), FIRST_WAIT))]);
    const db = initial && initial !== waited ? await adopt(initial) : null;
    const interrupted = closedLegacy.has(initial);
    if (interrupted) opened = openDB(2);
    slow = initial === waited || interrupted;
    activate(slow ? null : db);
    if (legacy) upgradeAfter.then(upgrade);
    if (driver === localDriver) await localReplay().catch(() => {});
    return driver.kind;
  })();
  // every call waits for ready and for the call before it, so un-awaited saves land in order
  let chain = ready;
  const enqueue = (name, args, before) => {
    const p = chain.then(async () => {
      // Existing transactions may finish through v1. Calls after versionchange
      // stay in memory in order until there is a connection to commit them.
      if (gap) await upgrading;
      if (before) before(...args);
      return driver[name](...args);
    });
    chain = p.catch(() => {});
    return p;
  };
  const run = (name, bad, before) => (...args) => enqueue(name, args, before).catch(() => bad);
  // Slow open: it joins the same chain, so the copy runs between two calls, never inside one. Saves made
  // on localStorage before this point are in the old keys that `merge` reads; saves after it go to IndexedDB.
  function takeOver(db) {
    if (!db) return;
    chain = chain.then(async () => {
      const ok = await adopt(db, gone);
      if (closedLegacy.has(db)) { openDB(2).then(takeOver); return; }
      if (!ok) return;
      guard.on = true;
      activate(ok, guard);
      if (legacy) upgradeAfter.then(upgrade);
      for (const f of switched) { try { f(); } catch (e) {} }
    }).catch(() => {});
  }
  ready.then(() => slow && opened).then(takeOver);
  const put = run("put", false);
  const meshSnapshots = run("meshSnapshots", []), delMeshSnapshot = run("delMeshSnapshot", false);
  return {
    ready,
    get kind() { return driver ? driver.kind : null; },
    get meshEnabled() { return !!driver?.meshEnabled; },
    onSwitch: (f) => switched.push(f),
    tab: TAB,
    fallbackKept: (id) => preserved.has(id),
    onKept: (f) => { notices.listener = f; for (const n of notices.held.splice(0)) f(n); }, // called with the name of a copy kept because another tab's version was displaced
    list: run("list", []),
    get: run("get", null),
    getDoc: (id) => enqueue("get", [id, true]),
    put(id, source, entry, base) {
      return put(id, source, entry, base, prepareSource(source));
    },
    embed: run("embed", null),
    meshSnapshots() { return gap ? Promise.resolve([]) : meshSnapshots(); },
    async saveMeshSnapshots(records, refs, bytes, immediate) {
      try { return await driver?.saveMeshSnapshots?.(records, refs, bytes, immediate) || false; } catch (e) { return false; }
    },
    delMeshSnapshot(...args) { return gap ? Promise.resolve(false) : delMeshSnapshot(...args); },
    del: run("del", false, (id) => { if (slow && driver === localDriver) gone.set(id, stamp(ls.get(LS_DOC + id)) || (readJSON(LS_INDEX, []).find((p) => p.id === id) || {}).updated || 0); }),
    entry: run("entry", null), // the list entry alone (its `rev` goes with the document a tab opens)
    getMeta: run("getMeta", null), // small records kept beside the designs (IndexedDB only; the older storage has no place for them)
    setMeta: run("setMeta", false),
    // for the tab closing: no waiting, no promise
    putNow(id, source, entry, base, edited) {
      try {
        if (gap) {
          const rescue = { args: [id, source, entry, base, edited], backup: null };
          closing.set(id, rescue);
          const { raw, refs } = storedSource(source, docOf(source), false);
          // The v1 connection is already closed here. If localStorage is full
          // and the page is torn down before v2 opens, this edit cannot be saved.
          if (!refs.size) rescue.backup = rescueWrite(id, raw, entry, base, edited);
        } else (driver || localDriver).putNow(id, source, entry, base, edited);
      } catch (e) {}
    },
  };
}
