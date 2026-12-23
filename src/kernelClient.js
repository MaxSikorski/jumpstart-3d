// Talks to the geometry worker; caches meshes by body key.
import { fontAssetKey } from "./fontguard.js"; // jumpstart-3d: the fonts a design carries
import { diskGet, diskPut, looseKey } from "./meshcache.js";
import { VERSION as UP_VERSION, BUILD } from "./version.js";
import { fullMeshAssets, MISSING_IMPORTED_ASSET } from "./fullmesh.js"; // jumpstart-3d: full meshes already have a reloadable source
import { hasPendingAssetKey, isPlainMesh, nodeAssets, ownFontIds } from "./meshstore.js"; // jumpstart-3d: plain imports already have a stored asset
// jumpstart-3d: saved meshes belong to one community build (his VERSION stays the same across our builds, while our kernel changes)
const VERSION = UP_VERSION + "+" + BUILD;
// jumpstart-3d: a built mesh from a project file or the browser's saved meshes is used only when it has the shape the view draws
// (a hand-edited or foreign file must not break drawing, nor be saved for later visits); a huge one is not saved in the browser
const pairsIn = (g, max) => Array.isArray(g) && g.every((p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[1] >= 0 && p[0] + p[1] <= max);
function meshOk(m) {
  if (!m || !(m.vertices instanceof Float32Array) || !(m.normals instanceof Float32Array) || !(m.triangles instanceof Uint32Array) || !(m.lines instanceof Float32Array)) return false;
  const nv = m.vertices.length / 3;
  if (!Number.isInteger(nv) || m.normals.length !== m.vertices.length || m.triangles.length % 3 || m.lines.length % 3) return false;
  if (!m.triangles.length) return false; // jumpstart-3d: a shape with no triangles is no shape: that body is built from its recipe
  for (let i = 0; i < m.triangles.length; i++) if (m.triangles[i] >= nv) return false;
  if (!pairsIn(m.faceGroups, m.triangles.length) || !pairsIn(m.edgeGroups, m.lines.length / 3)) return false; // jumpstart-3d: split so faceKids can be checked against faceGroups
  // jumpstart-3d: a multicolour group's part of each face (the JumpStart original 3.0.8.5) must be the kernel's Int16Array, one per
  // face: scene.js calls faceKids.forEach while drawing, so a number, text or short list from a file would stop every later body drawing
  return m.faceKids == null || (m.faceKids instanceof Int16Array && m.faceKids.length === m.faceGroups.length); // jumpstart-3d
}
const DISK_MAX = 20 * 1048576;
const diskSize = (m) => ["vertices", "normals", "triangles", "lines"].reduce((n, k) => n + ((m && m[k] && m[k].byteLength) || 0), 0);
// bodies that took at least this long to build are remembered in the browser for next time
const DISK_MS = 1500;
const cacheBuilt = (it) => it && !isPlainMesh(it.node) && !fullMeshAssets(it.node).size && !hasPendingAssetKey(it.key);
// How much work a body is, in "curved tools" (about 20 s each): sweeps, lofts, revolves, pipes and
// coils in it, and offset faces on free-form surfaces (each one a slow boolean, ~20-30 s).
// (a paper honeycomb cuts hundreds of cells: it counts as very slow, so it builds in the second
// engine while the shape without it stands in)
const curvedTools = (j) => (j.match(/"t":"(sweep|loft|revolve|pipe|coil)"/g) || []).length + 1.5 * (j.match(/"t":"(BSPLINE_SURFACE|BEZIER_SURFACE|REVOLUTION_SURFACE|OFFSET_SURFACE|OTHER_SURFACE)"/g) || []).length + 15 * (j.match(/"t":"honeycomb"/g) || []).length;
// a body expected to take several minutes builds in a second engine of its own, so the rest of
// the design appears (and can be worked on) while it builds
const VERY_SLOW = 15;
// jumpstart-3d: what the queue needs to know about a body, read from its recipe once (a queue of 200 bodies is looked at on every pump).
// heavy (imported meshes, face patterns, 3D Sketch tubes along free curves): goes alone, with its own time limit, so a few of them never add
// up past the limit together. shared: pieces of one shape (a puzzle, storage, the parts of a STEP file, a body split into its pieces). The
// engine that made one piece has all of them, so they stay in the main engine: in any other the whole shape would be worked out again.
const traits = new WeakMap();
function work(it) {
  let w = traits.get(it);
  if (!w) {
    const j = JSON.stringify(it.node) || "", curved = curvedTools(j);
    const heavy = !!(it.node && it.node.t === "group" && (it.node.children || []).length > 40) || j.includes('"asset"') || j.includes('"t":"facepat"') || j.includes('"t":"wrap"') || j.includes('"t":"shell"') || j.includes('"t":"route"') || j.includes('"t":"puzzle"') || j.includes('"logs":true') || (j.includes('"pipe"') && (j.includes('"bez"') || j.includes('"bsp"'))) || curved >= 3; // jumpstart-3d: a shell (hollow) goes alone with the long time limit: an oval capsule's Auto hollow takes 20-35 s
    traits.set(it, w = { curved, heavy, shared: /"t":"(puzzle|storage|keeppiece)"/.test(j) });
  }
  return w;
}
// a very slow body without its last heavy features: the earliest prefix that builds quickly
function standInNode(node) {
  if (!node || !Array.isArray(node.mods) || !node.mods.length) return null;
  let mods = node.mods.slice();
  while (mods.length) {
    mods = mods.slice(0, -1);
    const n = { ...node, mods };
    if (curvedTools(JSON.stringify(n)) < VERY_SLOW / 2) return n;
  }
  return null;
}
// ---------------------------------------------------------------- how many engines
// Each geometry engine is a copy of the modeling engine in a background thread: more of them build
// separate bodies at the same time (a lamp's parts, a fitted case, a big project opening). Memory
// is what runs out first on a Chromebook or tablet (each engine takes a few hundred MB), so the
// number comes from the cores and the memory, and drops on battery. "Save memory" keeps to one,
// "Maximum" uses every core the memory allows. A device that once ran out of memory remembers how
// many it managed ("learned").
// jumpstart-3d: Auto stays small: at most 4 (the JumpStart original goes to 12), 2 on Android, 1 on 4 GB or less. More engines than that
// cost memory other tabs need and gain little on designs of ordinary size; Maximum is his table.
const AUTO_MOST = 4;
export function planEngines({ cores = 2, mem = 0, ios = false, android = false, chromeos = false, battery = false, speed = "auto", learned = 0 } = {}) {
  if (ios || speed === "save") return 1;
  const byCores = Math.max(1, (cores | 0) - 1);
  let byMem;
  if (speed !== "max") byMem = mem && mem <= 4 ? 1 : mem && mem < 8 ? 3 : android ? 2 : AUTO_MOST; // jumpstart-3d
  else if (!mem) byMem = 12;                            // the browser doesn't say (Safari, Firefox)
  else if (mem <= 2) byMem = 1;
  else if (mem <= 4) byMem = 3;
  else if (mem < 8) byMem = 4;
  else byMem = 12;                                      // Chrome says 8 for 8 GB or more
  let n = Math.min(byCores, byMem, 12);
  if (battery && speed !== "max") n = Math.max(1, Math.ceil(n / 2));
  if (learned > 0) n = Math.min(n, learned);
  return Math.max(1, n);
}
// memory the engines may use together, in MB
export function engineMemBudget(mem, ios) { return ios ? 1100 : !mem ? 4000 : mem >= 8 ? 6000 : mem * 1024 * 0.5; }
const ENGINE_MB = 350;      // what a new engine takes before it reports
const BIG_ENGINE_MB = 1500; // an idle engine this big is closed (its memory never shrinks)
// jumpstart-3d: an extra engine takes a second and a few hundred MB to start, so it starts only when work has waited this long
const GROW_AFTER_MS = 400;
const LEARNED_MS = 7 * 86400000; // jumpstart-3d: a memory shortage is remembered for a week, not for ever
// jumpstart-3d: the engine itself is gone, not just this shape: a WebAssembly trap or no memory left. kernel.js puts friendly words on a
// trap, so its results also say broken: true. (A model over the engine's 4 GB has its own message, and is final: it matches neither.)
const TRAP = /memory access out of bounds|null function|function signature mismatch|table index is out of bounds|unreachable|remainder by zero|divide by zero|Aborted\(/i;
const NO_MEMORY = /out of memory|enlarge memory|allocation failed|bad_alloc|Aborted\(OOM/i;
const noMemory = (r) => !r.ok && (r.noMemory === true || NO_MEMORY.test(String(r.error || ""))); // jumpstart-3d: noMemory: true from kernel.js, whose friendly words hide the reason
// (Manifold, the mesh library, is a second engine with its own memory: when it stops, its own message is what helps, and a fresh geometry engine would not)
const engineGone = (r) => !r.ok && !/\bManifold\b/.test(String(r.error || "")) && (r.broken === true || TRAP.test(String(r.error || "")) || noMemory(r));
const ENGINE_GONE = "The geometry engine stopped while building this shape. Undo the last change or try slightly different sizes.";
export function deviceInfo() {
  const n = typeof navigator !== "undefined" ? navigator : {};
  const ua = n.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (n.maxTouchPoints || 0) > 1);
  return { cores: n.hardwareConcurrency || 2, mem: n.deviceMemory || 0, ios, android: /Android/i.test(ua), chromeos: /CrOS/.test(ua) }; // jumpstart-3d: android
}

export class KernelClient {
  // jumpstart-3d: build stages have their own callback.
  constructor({ parts, workerUrl, workerType, onReady, onProgress, onBuildProgress, onResults, onFail }) {
    Object.assign(this, { parts, workerUrl, workerType, onReady, onProgress, onBuildProgress, onResults, onFail });
    this.meshes = new Map(); // key -> {ok, mesh|error}
    this.queue = new Map(); // key -> {id,key,node}
    this.inflight = null;
    this.ready = false;
    this.failed = null; // jumpstart-3d: why the engine could not start (Class Quest's convert frame stops waiting on it), until it is ready
    // jumpstart-3d: retain stall details after mesh-cache eviction.
    this.bad = new Map();
    this.solo = new Set(); // jumpstart-3d: keys of bodies a timed-out batch is retrying one at a time
    this.req = 0;
    this.stepWaiters = new Map();
    this.readyWaiters = []; // jumpstart-3d: questions (ask) that came while the main engine was starting: { go, fail }
    this.crashes = 0; // jumpstart-3d: times the main engine stopped since it last answered
    this.assets = new Map(); // reloadable source for imported files
    this.sentAssets = new WeakMap(); // jumpstart-3d: each worker receives only the assets it uses
    this.probes = new Map(); // jumpstart-3d: Code CAD. key -> function that takes the answer for a one-off build
    this.stale = new Set(); // jumpstart-3d: extra fonts. keys built in flight before the fonts came in: the reply is dropped and the body built again
    this.looking = new Map(); // key -> item, being looked up in the browser's saved meshes
    this.buildMs = new Map(); // key -> how long the body took to build (to know the slow ones)
    this.disk = typeof indexedDB !== "undefined"; // jumpstart-3d: no saved meshes where there is no IndexedDB (Node tests drive this class)
    this.seeded = new Map(); // built shapes from an opened project file, by looseKey
    // one engine: used if the second engine can't start or runs out of memory (a browser tab on
    // a tablet or phone has less of it); very slow bodies then build in the main engine, after
    // their stand-in and after everything else, with no time limit
    this.oneEngine = false;
    // the second engine, for very slow bodies (started when one turns up)
    this.slow = { worker: null, ready: false, queue: new Map(), inflight: null, at: 0, watchdog: null };
    // more engines, for building separate bodies at once (started when there's work for them)
    this.helpers = [];
    this.helperN = 0;
    this.affinity = new Map(); // body id -> engine that built it last (it keeps the body's pieces)
    this.mem = new Map();      // engine -> MB it reported
    this.dev = deviceInfo();
    let pref = {};
    try { pref = JSON.parse(localStorage.getItem("jumpstart3d.engines") || "{}") || {}; } catch (e) {}
    this.speed = ["save", "max"].includes(pref.speed) ? pref.speed : "auto"; // jumpstart-3d: only what we know
    this.learnedAt = +pref.at || 0; // jumpstart-3d
    this.learned = pref.learned > 0 && Date.now() - this.learnedAt < LEARNED_MS ? pref.learned | 0 : 0; // jumpstart-3d: LEARNED_MS
    this.battery = false;
    try { if (typeof navigator !== "undefined" && navigator.getBattery) navigator.getBattery().then((b) => { const f = () => { this.battery = !b.charging; }; f(); b.addEventListener("chargingchange", f); }, () => {}); } catch (e) {}
    // jumpstart-3d: (closeIdle's timer runs only while there are extra engines: startHelper)
    this.healed = new Set(); // jumpstart-3d: keys of bodies tried again because their engine broke; the next time is final
    this.helperFails = 0; // jumpstart-3d: extra engines that never got ready, in a row
    this.waitingSince = 0; this.growTimer = null; this.growAfter = GROW_AFTER_MS; // jumpstart-3d: growPool
    this.away = new Map(); // jumpstart-3d: body id -> ms, for bodies another engine built: the main engine builds them again for an export
  }
  // ---- more engines
  enginesWanted() { return this.oneEngine ? 1 : planEngines({ ...this.dev, battery: this.battery, speed: this.speed, learned: this.learned }); }
  // jumpstart-3d: no room for an engine of its own for very slow bodies (iPhone, iPad, little memory, Save memory): the main engine builds them, last.
  // The number of cores and the battery do not count here: a slow body is built either way, and beside the main engine it holds nothing up.
  get single() { return this.oneEngine || planEngines({ ...this.dev, cores: Math.max(3, this.dev.cores), speed: this.speed, learned: this.learned }) < 2; }
  // jumpstart-3d: how many may run now
  mostEngines() { return Math.max(this.enginesWanted(), this.slow.worker && !this.single ? 2 : 1); }
  enginesRunning() { return 1 + this.helpers.length + (this.slow.worker ? 1 : 0); } // jumpstart-3d: the engine for very slow bodies counts too
  // jumpstart-3d: every engine that is running, for whatever must reach all of them (assets, fonts, "clear")
  engines() { return [this, this.slow, ...this.helpers].filter((e) => e.worker); }
  // jumpstart-3d: every engine forgets the shapes it made (the client's own meshes are the caller's to forget)
  clearEngines() { for (const e of this.engines()) if (e.ready) e.worker.postMessage({ type: "clear" }); }
  setSpeed(speed) {
    this.speed = speed;
    this.helperFails = 0; // jumpstart-3d: a new choice tries again
    if (speed === "max") this.learned = 0; // jumpstart-3d: asking for everything forgets an earlier shortage
    this.savePref();
    this.closeExtra();
    this.pump();
  }
  // fewer wanted: idle extra engines close now, busy ones when they finish
  closeExtra() { // jumpstart-3d: also when the engine for very slow bodies starts, and after memory ran short
    while (this.enginesRunning() > this.mostEngines()) { const h = this.helpers.find((x) => !x.inflight); if (!h) break; this.closeHelper(h); }
    const L = this.slow;
    if (L.worker && this.single && !L.inflight && !L.queue.size) { try { L.worker.terminate(); } catch (e) {} L.worker = null; L.ready = false; this.mem.delete("slow"); }
  }
  savePref() { try { localStorage.setItem("jumpstart3d.engines", JSON.stringify({ speed: this.speed, learned: this.learned, at: this.learnedAt })); } catch (e) {} } // jumpstart-3d: at
  learnLimit() { this.learned = this.enginesRunning(); this.learnedAt = Date.now(); this.savePref(); this.closeExtra(); } // jumpstart-3d: how many engines this device managed
  memUsed() {
    let t = this.mem.get("main") || ENGINE_MB;
    for (const h of this.helpers) t += this.mem.get(h) || ENGINE_MB;
    if (this.slow.worker) t += this.mem.get("slow") || ENGINE_MB;
    return t;
  }
  canAddHelper() {
    if (this.oneEngine || !this.ready) return false;
    if (!this.workerUrl || typeof Worker === "undefined" || this.helperFails >= 2) return false; // jumpstart-3d: (Node tests; engines that will not start)
    if (this.enginesRunning() >= this.enginesWanted()) return false;
    if (this.helpers.some((h) => !h.ready)) return false; // one starting at a time
    return this.memUsed() + ENGINE_MB <= engineMemBudget(this.dev.mem, this.dev.ios);
  }
  // jumpstart-3d: starts one more engine when two or more bodies need building and one an extra engine could take has waited a moment. An edit of
  // one body, or a design the main engine is through with at once, never costs a second engine.
  growPool() {
    clearTimeout(this.growTimer);
    if (!this.queue.size) { this.waitingSince = 0; return; }
    this.waitingSince ||= Date.now();
    if (!this.canAddHelper()) return;
    const free = [...this.queue.values()].filter((it) => !this.mainOnly(it) && !this.held(it));
    if (!free.length || new Set([...free, ...this.buildingNames()].map((it) => it.id)).size < 2) return;
    const left = this.growAfter - (Date.now() - this.waitingSince);
    if (left > 0) this.growTimer = setTimeout(() => this.growPool(), left);
    else this.startHelper();
  }
  startHelper() {
    const h = { n: ++this.helperN, worker: null, ready: false, inflight: null, at: 0, watchdog: null, idleSince: Date.now() };
    h.name = "extra " + h.n; // jumpstart-3d: perf panel
    try { h.worker = new Worker(this.workerUrl, this.workerType === "classic" ? {} : { type: "module" }); } catch (e) { this.helperFails = 2; return null; } // jumpstart-3d: the main engine carries on
    h.worker.onmessage = (ev) => this.helpers.includes(h) && this.handleHelper(h, ev.data); // jumpstart-3d: ignore a late reply from a closed engine
    h.worker.onerror = () => this.helpers.includes(h) && this.helperLost(h); // jumpstart-3d
    this.initWorker(h.worker);
    this.helpers.push(h);
    this.idleTimer ||= setInterval(() => this.closeIdle(), 5000); // jumpstart-3d
    return h;
  }
  initWorker(w) {
    // the engine compiled once is shared, so the next engines start quicker and use less memory
    if (this.wasmModule) { try { w.postMessage({ type: "init", parts: this.parts, module: this.wasmModule }); return; } catch (e) { this.wasmModule = null; } }
    // (not on iPads and iPhones: there the memory is better spent on the engines themselves)
    w.postMessage({ type: "init", parts: this.parts, share: !this.dev.ios });
  }
  closeHelper(h) {
    clearTimeout(h.watchdog);
    clearTimeout(h.noteTimer); // jumpstart-3d
    try { h.worker.terminate(); } catch (e) {}
    this.helpers = this.helpers.filter((x) => x !== h);
    this.mem.delete(h);
    for (const [id, e] of this.affinity) if (e === h) this.affinity.delete(id);
    if (!this.helpers.length) { clearInterval(this.idleTimer); this.idleTimer = null; } // jumpstart-3d
  }
  // an extra engine ran out of memory, broke or stopped
  // jumpstart-3d: its bodies go to the main engine, each on its own, so one bad shape costs only itself and no body is lost with an extra
  // engine. If the main engine breaks on it as well, that is final (engineBroken).
  helperLost(h, memory = false) {
    const items = h.inflight || [];
    if (!h.ready) this.helperFails++; // jumpstart-3d: after two in a row that never got ready no more are started
    this.perf && items.length && this.perf.drop(h.name); // jumpstart-3d: perf panel
    this.closeHelper(h);
    if (memory) this.learnLimit(); // remember how many engines this device managed
    for (const it of items) if (this.wanted(it)) this.healed.add(it.key);
    this.retryInMain(items);
    this.pump();
  }
  // jumpstart-3d: nothing that goes wrong in an extra engine is final (it may be short of memory, or slowed by the others): the main engine builds
  // the body once more, and only its answer counts
  retryInMain(items) {
    for (const it of items) it.mainOnly = true;
    this.requeue(items);
  }
  // jumpstart-3d: is this body still part of the design (or a one-off build, one feature shown by itself, or the stand-in of one that is)?
  wanted(it) { return !this.needed || it.pinned || it.key.startsWith("feat:") || this.needed.has(it.key) || (it.key.startsWith("pre:") && this.needed.has(it.key.slice(4))); }
  // jumpstart-3d: back to the front of the queue, each to be built on its own; bodies a newer edit replaced are dropped
  requeue(items) {
    const again = items.filter((it) => this.wanted(it));
    for (const it of again) { this.solo.add(it.key); this.stale.delete(it.key); delete it.assetChanged; }
    this.queue = new Map([...again.map((it) => [it.key, it]), ...this.queue]);
  }
  // jumpstart-3d: bodies that must not go to an extra engine: pieces of one shape (work), one-off builds, very slow ones when there is one engine (Stop
  // ends them there), and what an extra engine broke on
  mainOnly(it) { return !!(it.mainOnly || it.pinned || it.verySlow || work(it).shared); }
  handleHelper(h, msg) {
    if (msg.type === "module") { this.wasmModule = this.wasmModule || msg.module; return; }
    if (msg.mem) this.mem.set(h, msg.mem);
    if (msg.type === "ready") { h.ready = true; this.helperFails = 0; h.idleSince = Date.now(); this.sendFonts(h.worker); this.pump(); return; } // jumpstart-3d: other assets go with the bodies that use them
    if (msg.type === "progress") { // jumpstart-3d: build stages, as in the main engine; loading an extra engine is not shown
      if (msg.req !== undefined && msg.req === h.req && h.inflight?.some((b) => b.id === msg.id && b.key === msg.rev)) { h.stage = msg.detail === "repairing" ? "repairing" : msg.stage; this.onBuildProgress?.(msg); }
      return;
    }
    if (msg.type !== "built" && msg.type !== "error") return;
    if (!h.ready) { this.helperLost(h, noMemory(msg)); return; }
    if (msg.req !== undefined && (msg.req !== h.req || !h.inflight)) return; // jumpstart-3d: late results cannot complete a newer batch
    const answers = msg.type === "built" ? msg.results : [msg];
    if (answers.some(engineGone)) { this.helperLost(h, answers.some(noMemory)); return; }
    clearTimeout(h.watchdog); clearTimeout(h.noteTimer);
    const items = h.inflight || [];
    h.inflight = null; h.idleSince = Date.now();
    const results = this.resultsOf(msg, items), failed = new Set(results.filter((r) => !r.ok).map((r) => r.key)); // jumpstart-3d: retryInMain
    this.retryInMain(items.filter((it) => failed.has(it.key)));
    this.settle(results.filter((r) => r.ok), items, h.name);
    if (this.enginesRunning() > this.enginesWanted() && !h.inflight) this.closeHelper(h); // jumpstart-3d
    this.pump();
  }
  // jumpstart-3d: an engine's answer as results by key; an error stands for every body of the batch
  resultsOf(msg, items) {
    if (msg.type === "error") return items.map((b) => ({ id: b.id, key: b.key, ok: false, error: msg.error }));
    for (const r of msg.results) { r.key = r.rev; delete r.rev; }
    return msg.results;
  }
  // jumpstart-3d: one path for the answers of every engine (engine: its perf panel name; none for the main one)
  settle(results, items, engine) {
    for (const r of results) {
      this.solo.delete(r.key);
      if (r.ok) this.healed.delete(r.key);
      if (this.dropStale(r.key, items)) continue; // jumpstart-3d: extra fonts
      const one = this.isProbeKey(r.key); // jumpstart-3d: a one-off probe is not a body of the design: no build time, no disk cache
      if (r.ok && r.ms && !one) this.buildMs.set(r.key, r.ms);
      if (r.ok && !one) { if (engine) this.away.set(r.id, r.ms || 0); else this.away.delete(r.id); }
      if (r.ok && this.disk && !one && cacheBuilt(items.find((it) => it.key === r.key)) && r.ms >= DISK_MS && diskSize(r.mesh) <= DISK_MAX && !this.fontless(r.key)) diskPut(VERSION, r.key, r.mesh, r.ms); // jumpstart-3d: skip redundant built mesh copies
      this.cacheResult(r, items);
    }
    this.perf && this.perf.done(results, engine); // jumpstart-3d: perf panel
    this.trimMeshes(); // jumpstart-3d: STEP parts (#173)
    this.settleProbes(results.filter((r) => this.meshes.get(r.key) === r)); // jumpstart-3d: Code CAD
    this.onResults && this.onResults(results);
  }
  // extra engines with nothing to do close after a while (sooner on battery), and big ones
  // close as soon as they're idle (their memory comes back)
  closeIdle() {
    if (this.queue.size) this.pump();
    const now = Date.now(), wait = this.battery ? 20000 : 60000;
    for (const h of [...this.helpers]) {
      if (!h.ready && now - h.idleSince > 120000) { this.wasmModule = null; this.helperLost(h); continue; } // jumpstart-3d: never got ready (perhaps on the shared module): the next one loads its own
      if (h.inflight || !h.ready) continue; // jumpstart-3d: (what is still queued is not for it: pump just ran)
      if (now - h.idleSince > wait || (this.mem.get(h) || 0) > BIG_ENGINE_MB) this.closeHelper(h);
    }
  }
  // anything building (in any engine)
  building() { return !!(this.inflight || this.helpers.some((h) => h.inflight)); }
  buildingNames() { return [...(this.inflight || []), ...this.helpers.flatMap((h) => h.inflight || [])]; }
  hasAsset(id) { return this.assets.has(id); }
  addAsset(id, kind, bytes) {
    if (this.assets.has(id)) return;
    this.assets.set(id, { kind, bytes });
    if (kind === "font") {
      for (const e of this.engines()) if (e.ready) this.sendAsset(id, e.worker); // jumpstart-3d
      // jumpstart-3d: text being built in it may come out in Rounded sans: not kept. (Text built before is told apart by its mesh key, meshstore.js
      // assetKeySuffix, and the engine forgets its own stand-ins, kernel.js setAsset. The fonts of the app's own list: morefonts.js forget.)
      if (fontAssetKey(id)) this.markAssetChanges(new Set([id]));
    } else {
      for (const [key, result] of this.meshes) if (result.missingAssets?.has(id)) this.meshes.delete(key);
      this.markAssetChanges(new Set([id]));
    }
  }
  // jumpstart-3d: Code CAD. forget a file nothing in the open design uses any more (an undo that needs it sends it again)
  dropAsset(id) {
    if (!this.assets.delete(id)) return;
    if (fontAssetKey(id)) this.markAssetChanges(new Set([id])); // jumpstart-3d: text being built in it may come out with or without it: not kept
    for (const { worker } of this.engines()) {
      if (this.sentAssets.get(worker)?.delete(id)) worker.postMessage({ type: "dropasset", id });
    }
  }
  // jumpstart-3d: a replaced id must not reuse shapes built from its earlier bytes.
  clearAssetCaches(replaced) {
    this.markAssetChanges(replaced);
    this.clearEngines();
  }
  markAssetChanges(replaced) {
    for (const it of [...this.buildingNames(), ...(this.slow.inflight || [])]) {
      if ([...nodeAssets(it.node), ...ownFontIds(it.node)].some((id) => replaced.has(id))) it.assetChanged = true; // jumpstart-3d: fonts
    }
  }
  cacheResult(result, items) {
    if (!result.ok && result.error?.includes(MISSING_IMPORTED_ASSET)) {
      result.missingAssets = nodeAssets(items?.find(it => it.key === result.key)?.node);
    }
    this.meshes.set(result.key, result);
  }
  // jumpstart-3d: Code CAD. builds one node in the design's own worker, outside the scene, and answers with its result (or a failure after ms)
  // jumpstart-3d: inspect probes are keyed "inspect:..."; a late answer after a timeout is dropped too (settleProbes)
  isProbeKey(key) { return typeof key === "string" && key.startsWith("inspect:"); }
  probe(item, ms = 120000) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.probes.delete(item.key); this.queue.delete(item.key); if (item.key.startsWith("inspect:")) this.meshes.delete(item.key); resolve({ ok: false, error: "The geometry engine did not answer in time." }); }, ms);
      this.probes.set(item.key, (r) => { clearTimeout(timer); resolve(r); });
      this.request([{ ...item, pinned: true }]);
    });
  }
  settleProbes(results) {
    for (const r of results) {
      const done = this.probes.get(r.key);
      if (!done) { if (r.key.startsWith("inspect:")) this.meshes.delete(r.key); continue; } // jumpstart-3d: late answer of a timed-out probe
      this.probes.delete(r.key);
      this.meshes.delete(r.key);
      done(r);
    }
  }
  // jumpstart-3d: transfer a copy once, keeping source bytes available on restart.
  sendAsset(id, worker = this.worker) {
    const a = this.assets.get(id);
    if (!a) return;
    let sent = this.sentAssets.get(worker);
    if (!sent) this.sentAssets.set(worker, sent = new Set());
    if (sent.has(id)) return;
    const copy = Uint8Array.from(a.bytes).buffer;
    worker.postMessage({ type: "asset", id, kind: a.kind, bytes: copy }, [copy]);
    sent.add(id);
  }
  sendFonts(worker) {
    for (const [id, asset] of this.assets) if (asset.kind === "font") this.sendAsset(id, worker);
  }
  sendNodeAssets(nodes, worker = this.worker) {
    const ids = new Set();
    for (const node of nodes) nodeAssets(node, ids);
    for (const id of ids) this.sendAsset(id, worker);
  }
  // ---- the second engine, for very slow bodies
  startSlow() {
    const L = this.slow;
    if (L.worker) return;
    L.ready = false;
    const w = (L.worker = new Worker(this.workerUrl, this.workerType === "classic" ? {} : { type: "module" }));
    L.worker.onmessage = (ev) => w === L.worker && this.handleSlow(ev.data); // jumpstart-3d: ignore a late reply from a terminated worker
    L.worker.onerror = () => w === L.worker && this.slowFailed("The second engine stopped"); // jumpstart-3d
    this.mem.delete("slow");
    this.initWorker(L.worker);
    this.closeExtra(); // jumpstart-3d: it takes an idle extra engine's place
  }
  // the second engine failed (often memory on a tablet): carry on with one engine
  slowFailed(why) {
    const L = this.slow;
    clearTimeout(L.watchdog);
    try { if (L.worker) L.worker.terminate(); } catch (e) {}
    const items = [...(L.inflight || []), ...L.queue.values()];
    L.worker = null; L.ready = false; L.inflight = null; L.queue.clear();
    this.oneEngine = true;
    this.closeExtra(); // jumpstart-3d: memory is short
    for (const it of items) { it.verySlow = true; this.queue.set(it.key, it); }
    this.perf && this.perf.drop("slow"); // jumpstart-3d: perf panel
    this.onSlowFallback && this.onSlowFallback(why);
    this.pump();
  }
  handleSlow(msg) {
    const L = this.slow;
    if (msg.type === "module") { this.wasmModule = this.wasmModule || msg.module; return; }
    if (msg.mem) this.mem.set("slow", msg.mem);
    if (msg.type === "error" && /memory|out of bounds|abort|RangeError/i.test(msg.error || "")) { this.slowFailed(msg.error); return; }
    if (msg.type === "built" && msg.results.some(noMemory)) { this.slowFailed("out of memory"); return; } // jumpstart-3d: as above: the main engine builds it
    if (msg.type === "ready") { L.ready = true; this.sendFonts(L.worker); this.pump(); } // jumpstart-3d: pump, not pumpSlow (also below)
    else if (msg.type === "built" || msg.type === "error") {
      clearTimeout(L.watchdog);
      const items = L.inflight || [];
      L.inflight = null;
      if (msg.type === "built" && msg.results.some(engineGone)) { try { L.worker.terminate(); } catch (e) {} L.worker = null; L.ready = false; } // jumpstart-3d: a broken engine builds nothing more (no second try: this took minutes)
      this.settle(this.resultsOf(msg, items), items, "slow"); // jumpstart-3d
      this.closeExtra(); // jumpstart-3d: Save memory was chosen meanwhile
      this.pump(); // jumpstart-3d: extra fonts (a body put back in the main queue)
      this.onBusy && this.onBusy(true);
    }
  }
  // jumpstart-3d: may the engine for very slow bodies start? It counts under the same limits as every other one. An idle extra engine makes
  // room for it, a busy one when it is done ("wait"); where there never is room the main engine does the work ("main").
  roomForSlow() {
    for (;;) {
      if (this.single) return "main";
      if (this.enginesRunning() < Math.max(2, this.enginesWanted()) && this.memUsed() + ENGINE_MB <= engineMemBudget(this.dev.mem, this.dev.ios)) return "yes";
      const idle = this.helpers.find((h) => !h.inflight);
      if (!idle) return this.helpers.length ? "wait" : "main";
      this.closeHelper(idle);
    }
  }
  pumpSlow() { // jumpstart-3d: only from pump(), which then sends what this puts in the main queue
    const L = this.slow;
    if (!L.queue.size) return;
    const room = L.worker && !this.single ? "yes" : this.roomForSlow();
    if (room === "main") { // after its stand-in and everything else
      for (const [k, it] of L.queue) { it.verySlow = true; this.queue.set(k, it); }
      L.queue.clear();
      return;
    }
    if (!L.worker) { if (room === "yes") this.startSlow(); return; }
    if (!L.ready || L.inflight) return;
    const [k, it] = L.queue.entries().next().value;
    L.queue.delete(k);
    L.inflight = [it]; L.at = Date.now();
    this.sendNodeAssets([it.node], L.worker); // jumpstart-3d: assets precede the consuming request
    L.worker.postMessage({ type: "build", req: ++this.req, quality: this.quality || 1, perf: !!this.perf, bodies: [{ id: it.id, rev: it.key, node: it.node }] }); // jumpstart-3d: perf panel; mesh detail
    this.perf && this.perf.start("slow"); // jumpstart-3d: perf panel
    // known to be slow, and it doesn't hold anything else up: no time limit (a slower computer
    // just takes longer), only a 2-hour safety net; Stop in the status bar ends it sooner
    L.watchdog = setTimeout(() => {
      try { L.worker.terminate(); } catch (e) {}
      L.worker = null; L.ready = false; L.inflight = null;
      const r = { id: it.id, key: it.key, ok: false, error: "This shape took too long and was stopped. Undo the last change, or make it lighter: fewer offset curved faces, or Clearance instead of Offset face (About → Slow bodies has tips)." };
      if (!this.isProbeKey(it.key)) this.bad.set(it.key, r); // jumpstart-3d: bad is a Map of the stalled results
      this.meshes.set(it.key, r);
      this.perf && this.perf.done([r], "slow"); // jumpstart-3d: perf panel
      this.settleProbes([r]); // jumpstart-3d: Code CAD
      this.onResults && this.onResults([r]);
      this.pump(); // jumpstart-3d
    }, 7200000);
    this.onBusy && this.onBusy(true);
  }
  // Stop in the status bar: end the slow body's build. It isn't marked as stalled, so opening the
  // design again (or changing the body) tries again.
  stopSlow() {
    const L = this.slow;
    // one engine (iPad): stop the very slow body it is building; the engine starts again
    if (this.inflight && this.inflight.some((it) => it.verySlow)) {
      clearTimeout(this.watchdog); clearTimeout(this.noteTimer);
      const items = [...this.inflight, ...[...this.queue.values()].filter((it) => it.verySlow)];
      for (const it of items) this.queue.delete(it.key);
      this.inflight = null;
      this.restart(); // jumpstart-3d: before anything is told, so nothing is sent to the stopped engine
      const res = items.map((it) => ({ id: it.id, key: it.key, ok: false, stopped: true, error: "Stopped before it finished building. Open the design again to build it. About → Slow bodies has tips for making it quicker." }));
      for (const r of res) this.meshes.set(r.key, r);
      this.perf && this.perf.done(res); // jumpstart-3d: perf panel
      this.onResults && this.onResults(res);
      return;
    }
    if (!L.inflight && !L.queue.size) return;
    clearTimeout(L.watchdog);
    try { if (L.worker) L.worker.terminate(); } catch (e) {}
    const items = [...(L.inflight || []), ...L.queue.values()];
    L.worker = null; L.ready = false; L.inflight = null; L.queue.clear();
    const res = items.map((it) => ({ id: it.id, key: it.key, ok: false, stopped: true, error: "Stopped before it finished building. Open the design again to build it. About → Slow bodies has tips for making it quicker." }));
    // shown as stopped, but the next request builds it again (has() is false for these)
    for (const r of res) this.meshes.set(r.key, r);
    this.perf && this.perf.done(res, "slow"); // jumpstart-3d: perf panel
    this.onResults && this.onResults(res);
    this.onBusy && this.onBusy(true);
  }
  // The geometry engine's memory can get broken (WebAssembly errors like "memory access out of
  // bounds" or "null function"): every build after that fails, which looked like fonts or
  // features that "don't work". The engine is started fresh and the bodies built again (once).
  // jumpstart-3d: every body of the batch is tried again on its own, so the one that breaks the engine is found; the second time is final for that
  // body, and the engine is started fresh then too (the bodies after it must not be built in a broken one)
  engineBroken(results) {
    if (!this.inflight || !results.some(engineGone)) return false;
    this.recover(results.some(noMemory));
    return true;
  }
  recover(memory = false) {
    clearTimeout(this.watchdog); clearTimeout(this.noteTimer);
    const items = this.inflight || [];
    this.inflight = null;
    this.perf && items.length && this.perf.drop("main"); // jumpstart-3d: perf panel
    if (this.helpers.length && memory) this.learnLimit();
    const lost = items.filter((it) => this.healed.has(it.key)), again = items.filter((it) => !this.healed.has(it.key));
    for (const it of again) this.healed.add(it.key);
    this.requeue(again);
    this.restart();
    if (lost.length) {
      for (const it of lost) this.healed.delete(it.key);
      this.settle(lost.map((it) => ({ id: it.id, key: it.key, ok: false, error: ENGINE_GONE })), lost);
    }
    this.pump();
  }
  // jumpstart-3d: the main engine stopped by itself. Once it had been running that is recovered from like a broken build, also when only an export
  // was waiting (it is told). Three times without an answer in between, or while starting: it does not work here, and everybody waiting is told.
  crashed(why) {
    if (this.ready && ++this.crashes <= 3) { this.recover(); return; }
    this.ready = false;
    clearTimeout(this.watchdog); clearTimeout(this.noteTimer);
    const items = this.inflight || [];
    this.inflight = null;
    this.requeue(items);
    this.cannotStart(why);
  }
  cannotStart(why) {
    this.failed = why || "The geometry engine failed to start";
    const e = new Error(this.failed);
    for (const w of [...this.stepWaiters.values()]) w.reject(e);
    this.stepWaiters.clear();
    for (const w of this.readyWaiters.splice(0)) w.fail(e);
    this.onFail && this.onFail(this.failed);
  }
  // jumpstart-3d: the main engine again from nothing
  restart() {
    try { this.worker.terminate(); } catch (e) {}
    // jumpstart-3d: load. a restart drops the old worker's STEP jobs: say so instead of waiting forever
    for (const w of this.stepWaiters.values()) w.reject(new Error("the geometry engine restarted. Try the export again"));
    this.stepWaiters.clear();
    this.start();
  }
  start() {
    this.ready = false;
    this.mem.delete("main"); // jumpstart-3d
    const w = (this.worker = new Worker(this.workerUrl, this.workerType === "classic" ? {} : { type: "module" })); // jumpstart-3d: w
    this.worker.onmessage = (ev) => w === this.worker && this.handle(ev.data); // jumpstart-3d: ignore a late reply from a terminated worker
    this.worker.onerror = (e) => w === this.worker && this.crashed(e.message); // jumpstart-3d
    this.initWorker(this.worker);
  }
  handle(msg) {
    if (msg.type === "module") { this.wasmModule = this.wasmModule || msg.module; return; }
    if (msg.mem) this.mem.set("main", msg.mem);
    // jumpstart-3d: build stages never satisfy readiness or touch the watchdog.
    if (msg.type === "progress") {
      if (msg.req !== undefined) {
        if (msg.req === this.inflightReq && this.inflight?.some(b => b.id === msg.id && b.key === msg.rev)) {
          this.lastBuildStage = msg.detail === "repairing" ? "repairing" : msg.stage;
          this.onBuildProgress?.(msg);
        }
      } else this.onProgress?.(msg);
    }
    else if (msg.type === "ready") { this.ready = true; this.failed = null; this.sendFonts(this.worker); for (const q of this.readyWaiters.splice(0)) q.go(); this.onReady && this.onReady(); this.pump(); } // jumpstart-3d: failed; questions after the fonts
    else if (msg.type === "built") {
      // jumpstart-3d: late results cannot complete a newer batch.
      if (msg.req !== undefined && (msg.req !== this.inflightReq || !this.inflight)) return;
      if (this.engineBroken(msg.results)) return; // jumpstart-3d: after the check above: a late answer must not stop a newer batch
      this.crashes = 0; // jumpstart-3d
      clearTimeout(this.watchdog);
      clearTimeout(this.noteTimer); // jumpstart-3d: clear the long-build note when results arrive
      const items = this.inflight || [];
      this.inflight = null;
      this.settle(this.resultsOf(msg, items), items); // jumpstart-3d
      this.pump();
    } else if (msg.type === "step" || msg.type === "exportMesh" || msg.type === "contacts" || msg.type === "puzzleInfo" || msg.type === "storageInfo") {
      const w = this.stepWaiters.get(msg.req);
      this.stepWaiters.delete(msg.req);
      this.crashes = 0; // jumpstart-3d
      w && w.resolve(msg.type === "step" ? { data: msg.data, failed: msg.failed || [] } : msg.results); // jumpstart-3d: failed: bodies that are not in the file
    } else if (msg.type === "error") {
      const w = this.stepWaiters.get(msg.req);
      if (w) {
        this.stepWaiters.delete(msg.req); w.reject(new Error(msg.error));
        if (engineGone({ ok: false, error: msg.error })) this.recover(noMemory({ ok: false, error: msg.error })); // jumpstart-3d: the export broke the engine: nothing more is built in it
        return;
      }
      // jumpstart-3d: scoped errors must also belong to the current batch.
      if (msg.req !== undefined && this.ready && (msg.req !== this.inflightReq || !this.inflight)) return;
      if (!this.ready) { this.cannotStart(msg.error); return; } // jumpstart-3d: failed
      if (this.engineBroken([msg])) return;
      clearTimeout(this.watchdog);
      clearTimeout(this.noteTimer); // jumpstart-3d: clear the long-build note when results arrive
      const items = this.inflight || [];
      this.inflight = null;
      this.settle(this.resultsOf(msg, items), items); // jumpstart-3d
      this.pump();
    }
  }
  // jumpstart-3d: extra fonts. A reply for a key marked stale is not kept; the body goes back in the queue (pumped after the reply).
  dropStale(key, items = this.inflight || []) {
    const it = items.find((b) => b.key === key);
    const stale = this.stale.delete(key);
    if (!stale && !it?.assetChanged) return false;
    if (it && (!it.assetChanged || it.pinned || this.needed?.has(key))) {
      delete it.assetChanged;
      this.queue.set(key, it);
    }
    return true;
  }
  // jumpstart-3d: STEP parts (#173). Over 160 results, the oldest ones that no body of the open design needs go. A design of 200 bodies used to lose its first
  // 40 meshes to this and leave them unbuilt; now the cache grows only while all of it is needed, and shrinks back when a smaller design is shown.
  trimMeshes() {
    // jumpstart-3d: bound retained geometry beyond the meshes in use by the current design.
    let bytes = 0, count = 0;
    for (const [k, result] of [...this.meshes].reverse()) {
      if (this.needed?.has(k) || this.keepAlso?.has(k) || this.probes.has(k)
        || k.startsWith("pre:") && this.needed?.has(k.slice(4))) continue;
      bytes += diskSize(result.mesh) + (result.mesh?.indexed ? result.mesh.edgeGroups.length * 192 : 0);
      count++;
      if (bytes > 48 * 1024 ** 2 || count > 160) this.meshes.delete(k);
    }
  }
  has(key) { const r = this.meshes.get(key); return !!r && !r.stopped; }
  get(key) { return this.meshes.get(key); }
  fontless() { return false; } // jumpstart-3d: extra fonts. morefonts.js: true for a key whose text needs fonts not in yet (such a mesh is not saved in the browser)
  isPending(key) { return this.queue.has(key) || this.looking.has(key) || this.buildingNames().some((b) => b.key === key) || this.slow.queue.has(key) || (this.slow.inflight || []).some((b) => b.key === key); }
  isLooking() { return this.looking.size > 0; }
  // the stand-in shown while a very slow body builds (an earlier step of it), if built
  standIn(key) { const r = this.meshes.get("pre:" + key); return r && r.ok && this.isPending(key) ? r : null; }
  // the second engine is building or has bodies waiting
  slowBusy() { return !!(this.slow.inflight || this.slow.queue.size); }
  // a very slow body is building (in either engine)
  slowNow() { return !!(this.slow.inflight || (this.inflight && this.inflight.some((it) => it.verySlow))); }
  request(items) {
    for (const it of items) {
      if (this.has(it.key) || this.isPending(it.key)) continue;
      if (this.bad.has(it.key)) {
        const r = { ...this.bad.get(it.key), id: it.id };
        this.meshes.set(it.key, r);
        continue;
      }
      // a built shape that came in the opened project file
      const sd = !fullMeshAssets(it.node).size && !hasPendingAssetKey(it.key) && this.seeded.size && this.seeded.get(looseKey(it.key));
      if (sd) {
        const r = { id: it.id, key: it.key, ok: true, mesh: sd.mesh, fromFile: true };
        this.meshes.set(it.key, r); this.buildMs.set(it.key, sd.ms || 20000);
        // jumpstart-3d: a mesh from a file is never put in the browser's saved meshes. The file says which recipe it is for but nothing
        // checks that it is that shape, so saving it would put a shared file's shape into the person's other designs with the same
        // recipe on later visits. The body builds for real once on the next visit and is saved then.
        this.settleProbes([r]); // jumpstart-3d: Code CAD
        this.onResults && this.onResults([r]);
        continue;
      }
      if (this.disk && cacheBuilt(it) && !String(it.key).startsWith("feat:") && !this.isProbeKey(it.key)) this.lookUp(it); // jumpstart-3d: skip redundant built mesh copies and one-off probes
      else this.queue.set(it.key, it);
    }
    this.pump();
  }
  // a body built before (in an earlier visit) comes straight from the browser's saved meshes
  lookUp(it) {
    this.looking.set(it.key, it);
    diskGet(VERSION, it.key).then((hit) => {
      if (this.looking.get(it.key) !== it) { this.perf && this.perf.finish(); return; } // jumpstart-3d: perf panel
      this.looking.delete(it.key);
      const mesh = hit && meshOk(hit.mesh) ? hit.mesh : null; // jumpstart-3d: meshOk
      if (hit && hit.ms) this.buildMs.set(it.key, hit.ms);
      if (mesh && !this.meshes.has(it.key)) {
        const r = { id: it.id, key: it.key, ok: true, mesh, fromDisk: true };
        this.meshes.set(it.key, r);
        this.settleProbes([r]); // jumpstart-3d: Code CAD
        this.onResults && this.onResults([r]);
      } else if (!this.meshes.has(it.key)) this.queue.set(it.key, it);
      this.pump();
      this.perf && this.perf.finish(); // jumpstart-3d: perf panel
    }, () => { this.looking.delete(it.key); this.queue.set(it.key, it); this.pump(); this.perf && this.perf.finish(); }); // jumpstart-3d: perf panel
  }
  // the built meshes of bodies that took at least minMs to build (to go in a project file)
  // jumpstart-3d: not text in Rounded sans because its font was missing: the file would show it so where the font is there (fontless)
  slowMeshes(keys, minMs = 10000) {
    const out = [];
    for (const k of keys) { const r = this.meshes.get(k); if (r && r.ok && !r.mesh.indexed && !this.fontless(k) && (this.buildMs.get(k) || 0) >= minMs) out.push({ key: k, mesh: r.mesh, ms: this.buildMs.get(k) }); }
    return out;
  }
  // meshes that came in a project file: used instead of building those bodies again
  seed(list) {
    // matched by looseKey when bodies are requested: the file may come from another browser
    for (const it of list) if (it && typeof it.key === "string" && meshOk(it.mesh)) this.seeded.set(looseKey(it.key), { mesh: it.mesh, ms: it.ms });
  }
  // jumpstart-3d: forget every mesh that came in a project file, and the bodies drawn from them, so the next file is built from its
  // own recipe. Convert mode (Class Quest) calls this before each student's file: one file's shapes must never end up in another's print.
  unseed() { // jumpstart-3d
    this.seeded.clear();
    for (const [k, r] of [...this.meshes]) if (r && r.fromFile) { this.meshes.delete(k); this.buildMs.delete(k); } // jumpstart-3d
  }
  // drop queued work nobody needs any more
  prune(neededKeys) {
    this.needed = neededKeys; // jumpstart-3d: stalled() skips timed-out bodies that a newer edit replaced
    // (a stand-in stays while the body it stands in for is still wanted)
    for (const k of [...this.queue.keys()]) if (!neededKeys.has(k) && !(k.startsWith("pre:") && neededKeys.has(k.slice(4))) && !this.queue.get(k).pinned) { this.queue.delete(k); this.solo.delete(k); this.healed.delete(k); } // jumpstart-3d: pinned (Code CAD), solo and healed
    if (!this.queue.size) this.waitingSince = 0; // jumpstart-3d: growPool
    for (const k of [...this.looking.keys()]) if (!neededKeys.has(k) && !this.looking.get(k).pinned) this.looking.delete(k); // jumpstart-3d: pinned
    this.perf && this.perf.finish(); // jumpstart-3d: perf panel (a dropped lookup may have been the last thing the record waited for)
    for (const k of [...this.slow.queue.keys()]) if (!neededKeys.has(k) && !this.slow.queue.get(k).pinned) this.slow.queue.delete(k); // jumpstart-3d: pinned
    this.trimMeshes(); // jumpstart-3d: STEP parts (#173)
  }
  // jumpstart-3d: a body whose text uses an extra font waits in the queue until the fonts are in (morefonts.js); the others go on.
  // The wait always ends (loaded or not), and then the queue is pumped again.
  held(it) {
    const w = this.waitFor && this.waitFor(it);
    if (w && !this.fontWait) this.fontWait = Promise.resolve(w).catch(() => {}).finally(() => { this.fontWait = null; this.pump(); });
    return !!w;
  }
  pump() {
    // very slow bodies go to the second engine; meanwhile the body as it was before its last
    // heavy features (quick to build) stands in for it, see-through
    for (const [k, it] of [...this.queue]) {
      if (it.verySlow || work(it).curved >= VERY_SLOW) {
        if (it.verySlow) continue;
        if (this.held(it)) continue; // jumpstart-3d: extra fonts (the second engine never builds text before the fonts are in)
        const pre = standInNode(it.node), pk = "pre:" + k;
        const wantPre = pre && !this.meshes.has(pk) && !this.queue.has(pk);
        // (one engine: pumpSlow puts it back, last in the queue)
        this.queue.delete(k); this.slow.queue.set(k, it);
        if (wantPre) this.queue.set(pk, { id: it.id, key: pk, node: pre });
      }
    }
    this.pumpSlow();
    if (this.queue.size && this.ready && !this.inflight) this.dispatch(null);
    for (const h of this.helpers) if (this.queue.size && h.ready && !h.inflight) this.dispatch(h);
    // still waiting: another engine, if this device has the cores and memory for it
    this.growPool(); // jumpstart-3d
  }
  // send a batch from the queue to an engine (null: the main engine)
  dispatch(h) {
    const me = h || "main";
    // very slow bodies (one engine) wait until everything else has been built; a body goes back to
    // the engine that built it before when it can (that engine still has its pieces)
    const mine = (it) => { const e = this.affinity.get(it.id); return !e || e === me || (e !== "main" && !this.helpers.includes(e)) ? 0 : 1; };
    // a body whose own engine is still busy with it waits a little for that engine (it builds
    // quicker there) rather than starting from scratch in another
    const now = Date.now();
    const waitsForOwn = (it) => {
      const e = this.affinity.get(it.id);
      if (!e || e === me || this.mainOnly(it)) return false; // jumpstart-3d: mainOnly
      if (e === "main") return !!this.inflight && now - (this.inflightAt || 0) < 3000;
      return this.helpers.includes(e) && (e.inflight ? now - e.at < 3000 : e.ready); // jumpstart-3d: an idle one takes it in this same pump
    };
    const order = [...this.queue].filter(([, it]) => !(h && this.mainOnly(it)) && !waitsForOwn(it)).sort((a, b) => (a[1].verySlow ? 1 : 0) - (b[1].verySlow ? 1 : 0) || mine(a[1]) - mine(b[1]));
    // with several engines the work is spread out: smaller batches
    const engines = 1 + this.helpers.filter((x) => x.ready).length; // jumpstart-3d: the engines that build now
    const most = engines > 1 ? Math.max(1, Math.min(4, Math.floor(this.queue.size / engines))) : 4;
    const alone = (it) => work(it).heavy || this.solo.has(it.key); // jumpstart-3d: a retried body also goes alone
    const batch = [];
    for (const [k, it] of order) {
      if (this.held(it)) continue; // jumpstart-3d: extra fonts
      if (batch.length && (alone(it) || alone(batch[0]))) break;
      if (batch.length && mine(it) !== mine(batch[0])) break;
      batch.push(it); this.queue.delete(k);
      if (batch.length >= most || alone(it)) break;
    }
    if (!batch.length) { if (!h) this.onBusy && this.onBusy(true); return; } // jumpstart-3d: extra fonts (everything queued is waiting for them; the status bar says so)
    for (const it of batch) if (!it.pinned) this.affinity.set(it.id, me);
    // imported meshes take longer to turn into solids: give them more time
    const slow = batch.some((it) => work(it).heavy);
    // curved tools (sweeps, lofts, revolves) cut or joined into a body: each boolean with such a
    // surface takes seconds, so a pattern of them gets time in proportion
    const curved = Math.max(0, ...batch.map((it) => work(it).curved));
    // a very slow body in the one engine (iPad): no time limit, only a 2-hour safety net
    const limit = batch.some((it) => it.verySlow) ? 7200000 : Math.min(1200000, Math.max(slow ? 120000 : 25000, 25000 + curved * 20000)) * (this.quality || 1); // jumpstart-3d: finer mesh detail gets more time
    // jumpstart-3d: identify the active batch separately from export requests.
    const req = ++this.req;
    const msg = { type: "build", req, quality: this.quality || 1, perf: !!this.perf, bodies: batch.map((b) => ({ id: b.id, rev: b.key, node: b.node })) }; // jumpstart-3d: perf panel; mesh detail
    this.perf && this.perf.start(h ? h.name : "main"); // jumpstart-3d: perf panel
    this.sendNodeAssets(batch.map((b) => b.node), h ? h.worker : this.worker); // jumpstart-3d: assets precede the consuming request
    // jumpstart-3d: a long build gets its note in the status bar after 3 s
    const note = () => setTimeout(() => this.onBusy && this.onBusy(true), 3000);
    if (!h) {
      this.inflight = batch; this.inflightReq = req; this.inflightAt = now;
      this.lastBuildStage = "waiting";
      // jumpstart-3d: wording uses production time, even when tests shorten scheduling.
      this.buildLimitMs = limit;
      this.worker.postMessage(msg);
      clearTimeout(this.watchdog); clearTimeout(this.noteTimer);
      // jumpstart-3d: an STL/3MF/STEP export already with the worker runs first: its time does not count against this batch
      this.watchdog = setTimeout(() => this.stalled(batch), this.watchdogMs || limit + this.exportAllowance()); // jumpstart-3d: watchdogMs is a test-only override
      this.noteTimer = note();
    } else {
      h.inflight = batch; h.req = req; h.at = now; h.stage = "waiting"; h.limitMs = limit;
      h.worker.postMessage(msg);
      clearTimeout(h.watchdog); clearTimeout(h.noteTimer);
      h.watchdog = setTimeout(() => this.stalled(batch, h), this.watchdogMs || limit); // jumpstart-3d: one rule for every engine
      h.noteTimer = note();
    }
    this.onBusy && this.onBusy(true);
  }
  // jumpstart-3d: how long an export already with the main engine may hold up the batch behind it. Bodies other engines built are built again for it.
  exportAllowance() {
    if (!this.stepWaiters.size) return 0;
    let ms = 240000;
    for (const t of this.away.values()) ms += 2 * t;
    return Math.min(ms, 1200000);
  }
  // jumpstart-3d: h: the extra engine it was in (none: the main engine). That one is closed, the main engine is started again.
  stalled(batch, h = null) {
    const limitMs = this.buildLimitMs, stage = this.lastBuildStage;
    if (this.perf) { if (h) this.perf.drop(h.name); else this.perf.abort(batch); } // jumpstart-3d: perf panel
    // OpenCascade occasionally loops forever on extreme fillets; restart the worker.
    if (h) { h.inflight = null; this.closeHelper(h); } else { clearTimeout(this.noteTimer); this.inflight = null; }
    // jumpstart-3d: a slow device or busy runner can push a healthy batch of several bodies past the limit. Retry each body alone with its own full limit; only a body that stalls alone is marked bad, and only in the main engine (retryInMain).
    if (batch.length > 1 || h) {
      if (batch.length > 1) this.requeue(batch); else this.retryInMain(batch); // replaced bodies are dropped, not marked bad
      if (!h) this.restart();
      this.pump();
      return;
    }
    this.solo.delete(batch[0].key);
    const res = batch.map((b) => {
      // jumpstart-3d: import UI reports the actual production deadline and last stage.
      return { id: b.id, key: b.key, ok: false, error: "This shape stalled the geometry engine. Undo the last change or adjust its values.", limitMs, stage };
    });
    res.forEach((r) => {
      if (!this.isProbeKey(r.key)) this.bad.set(r.key, r);
      this.meshes.set(r.key, r);
    });
    this.restart(); // jumpstart-3d: before anything is told, so nothing is sent to the stopped engine
    this.settleProbes(res); // jumpstart-3d: Code CAD
    this.onResults && this.onResults(res);
    this.pump();
  }
  // STL / 3MF: fine meshes of the exact shapes (level: standard, fine, extra)
  exportMesh(bodies, level) { return this.ask({ type: "exportMesh", level, bodies, quality: this.quality || 1 }, bodies.map((b) => b.node)); } // jumpstart-3d: ask
  // jumpstart-3d: one question for the main engine about these nodes. The extra fonts their text uses come in first, as for a build
  // (else the text would be measured or exported in Rounded sans), then the files they use, then the question. An engine that is
  // still starting (or starting again) has no fonts yet: the question waits for it. ms: an optional limit,
  // the wait for a font included; the answer of a timed-out question is ignored.
  ask(msg, nodes, ms = 0) {
    return new Promise((resolve, reject) => {
      let req = null, over = false, timer = null;
      const end = (settle) => (v) => { over = true; clearTimeout(timer); settle(v); };
      if (ms) timer = setTimeout(() => { this.stepWaiters.delete(req); end(reject)(new Error("The geometry engine did not answer in time.")); }, ms);
      const send = () => {
        if (over) return;
        const wait = this.waitFor && nodes.map((node) => this.waitFor({ node })).find(Boolean);
        if (wait) { Promise.resolve(wait).catch(() => {}).then(send).catch(end(reject)); return; }
        if (!this.ready) {
          if (this.failed) end(reject)(new Error(this.failed)); else this.readyWaiters.push({ go: send, fail: end(reject) });
          return;
        }
        req = ++this.req;
        this.stepWaiters.set(req, { resolve: end(resolve), reject: end(reject) });
        this.sendNodeAssets(nodes); // only the assets used here
        this.worker.postMessage({ ...msg, req });
      };
      send();
    });
  }
  // Clearance: which bodies touch, overlap or are closer than gap ({ pairs, vols })
  contacts(bodies, gap, ms) { return this.ask({ type: "contacts", gap, bodies }, bodies.map((b) => b.node), ms); } // jumpstart-3d: optional ms limit (inspect calls)
  // Puzzlefier: { count, made, skipped, counts, boxes, vols } for { src, p }
  puzzleInfo(node) { return this.ask({ type: "puzzleInfo", node }, [node]); } // jumpstart-3d: ask
  // Storage from a shape: { parts: [{ name, color, vol }], info, how } or { error }
  storageInfo(node) { return this.ask({ type: "storageInfo", node }, [node]); } // jumpstart-3d: ask
  // STEP: { data: the file's bytes, failed: ids of the bodies that could not be built and are not in it }
  step(bodies) { return this.ask({ type: "step", bodies }, bodies.map((b) => b.node)); } // jumpstart-3d: ask
}
