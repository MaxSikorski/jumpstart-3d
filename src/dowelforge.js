// Dowel Connector Forge (Makers): 3D-printed connectors for dowel and rod frames, and the frames
// themselves (domes, cubbies, dollhouses, trusses…). It runs in its own window over the app.
// "Send to JumpStart" brings the whole design in as real, editable shapes: every connector is a
// group of solids and holes (hub ball, arms, bores, chamfers, pin holes, crush ribs) and every dowel
// is a cylinder (or square / hex rod) cut to length, in a group folder in the Browser.
import { helperAsset, helperLoadingNote, helperFailText } from "./helperpages.js"; // jumpstart-3d: the page loads the first time it is opened, like Layerscape
import { store, nextSeq, IDENTITY } from "./store.js";
import { uid } from "./util.js";
import { nextName, nextFolderName } from "./ops.js";

// jumpstart-3d: the page opens project, dowel and shape files made elsewhere and writes parts of them into its HTML as they are, so
// it runs in a sandboxed frame with no access to the app, its storage or the design. It talks to the app by messages only: the app
// takes them from this frame alone, and cleanForge checks everything a "send" brings. The page keeps its dowel list and units in
// localStorage, which a sandboxed frame has none of: this stand-in starts from what the app kept and hands back what changes.
const KEEP = "jumpstart3d.dowelforge", KEYS = ["dcf_dowels", "dcf_unit"];
const readKept = () => { const out = {}; try { const o = JSON.parse(localStorage.getItem(KEEP) || "{}"); for (const k of KEYS) if (typeof o?.[k] === "string") out[k] = o[k]; } catch (e) {} return out; };
function keep(key, value) {
  if (!KEYS.includes(key) || typeof value !== "string" || value.length > 200000) return;
  try { localStorage.setItem(KEEP, JSON.stringify({ ...readKept(), [key]: value })); } catch (e) {}
}
const STORAGE = (kept) => `<script>(function () {
  const d = new Map(Object.entries(${JSON.stringify(kept).replace(/</g, "\\u003c")}));
  Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (k) => (d.has(k) ? d.get(k) : null),
    setItem(k, v) { d.set(k, String(v)); parent.postMessage({ js3dDowel: "keep", key: k, value: String(v) }, "*"); } } });
})();</script>`;

// what the Forge window gets on top of its own page: the Send to JumpStart and Close buttons, and
// the design as plain data (the page's own state and functions are in scope here)
const BRIDGE = `
<style>
#js3d-bar{display:flex;gap:6px;align-items:center;margin-left:8px}
#js3d-bar button{background:#f0a36f;color:#2b2620;border:1px solid #f0a36f;border-radius:7px;padding:5px 10px;font-weight:650;cursor:pointer;font-size:13px}
#js3d-bar button.x{background:transparent;color:#e9e2d6;border-color:#4a4238;font-weight:500}
</style>
<script>
(function(){
  "use strict";
  const P = window.parent;
  const armData = (A) => ({ a: A.a, u: A.u, v: A.v, n: A.n || 0, ai: A.ai, ao: A.ao, aiC: A.aiC, aoC: A.aoC, s: A.s, L: A.L, ch: A.ch, depth: A.depth,
    ribs: !!A.ribs, ribN: A.ribN, ribH: A.ribH, ribW: A.ribW, pin: !!A.pin, pr: A.pr, zp: A.zp, dowel: A.dowel ? { d: A.dowel.d, n: A.dowel.n || 0, name: A.dowel.name } : null });
  const specData = (sp) => ({ hub: sp.hub, Rc: sp.Rc, arms: sp.arms.map(armData) });
  function structureData() {
    const m = state.struct.model; if (!m) return null;
    const an = analyze(); if (!an) return null;
    return { kind: "structure", name: m.name || "Dowel frame", V: m.V, E: m.E, F: m.F || [], allow: state.struct.allow,
      dowel: { d: an.dowel.d, n: an.dowel.n || 0, name: an.dowel.name },
      joints: an.joints.map((J) => J ? { i: J.i, label: J.group.label, spec: specData(J.spec) } : null),
      cuts: an.cuts.map((c) => ({ a: c.a, b: c.b, L: c.L, cut: c.cut, sa: c.sa, sb: c.sb })) };
  }
  function connectorData() {
    if (!state.conn.arms.length) return null;
    const sp = makeSpec(designerArms(null), connSettings());
    const lab = (PRESETS[state.conn.preset] && PRESETS[state.conn.preset].label) || "Connector";
    return { kind: "connector", name: lab, spec: specData(sp) };
  }
  function send(what) {
    const data = what === "connector" ? connectorData() : what === "structure" ? structureData() : (state.view === "conn" ? connectorData() : structureData());
    if (!data) { alert(what === "connector" ? "Add at least one arm first." : "Build or import a structure first."); return; }
    P.postMessage({ js3dDowel: "send", data }, "*"); // jumpstart-3d: a message, see STORAGE above
  }
  window.__dcf = { structureData, connectorData, send };
  const mk = (txt, title, fn, cls) => { const b = document.createElement("button"); b.type = "button"; b.textContent = txt; b.title = title; if (cls) b.className = cls; b.onclick = fn; return b; };
  // the header: send what's on screen, or close
  const bar = document.createElement("div"); bar.id = "js3d-bar";
  bar.append(mk("⤓ Send to JumpStart", "Bring this into your JumpStart design as shapes you can edit: the whole structure (connectors and dowels), or the connector you are designing", () => send(), ""),
    mk("✕ Close", "Back to JumpStart (this design is kept while JumpStart stays open)", () => P.postMessage({ js3dDowel: "close" }, "*"), "x"));
  const unit = document.querySelector(".unitSel"); unit.parentNode.insertBefore(bar, unit.nextSibling);
  // next to the downloads: the same, for each
  const b1 = mk("Send connector to JumpStart", "This connector as an editable shape in your JumpStart design", () => send("connector"), "sec");
  b1.id = "js3d-conn"; document.getElementById("expCoupon").after(b1);
  const b2 = mk("Send whole structure to JumpStart", "Every connector and dowel as editable shapes in your JumpStart design, in a group folder", () => send("structure"), "sec");
  b2.id = "js3d-struct"; document.getElementById("kitZip").after(b2);
  const b3 = mk("Send to JumpStart", "Every connector and dowel as editable shapes in your JumpStart design", () => send("structure"), "sec");
  b3.id = "js3d-struct2"; document.getElementById("braceBtn").after(b3);
  const h = document.querySelector("#tab-help .card");
  if (h) { const p = document.createElement("p"); p.className = "note"; p.innerHTML = "<b>5. Send to JumpStart.</b> The Send to JumpStart button brings the connector or the whole structure into your design as real shapes you can edit: each connector is a group of solids and holes you can ungroup and change, and each dowel is a rod cut to length. They arrive in a group folder in the Browser."; h.append(p); }
})();
</script>`;

// a frame from three unit columns and an origin (column-major 4×4, like the app's matrices)
const frameM = (x, y, z, o) => [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const neg = (a) => [-a[0], -a[1], -a[2]];
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const rv = (a) => a.map(r4);
// a rod's cross-section as a primitive: round → cylinder, square → box, hex → prism (across flats = 2r)
function rodPrim(n, r, h) {
  if (n === 4) return { t: "prim", kind: "box", p: { w: r4(2 * r), d: r4(2 * r), h: r4(h), r: 0, c: 0 }, mods: [] };
  if (n >= 3) return { t: "prim", kind: "prism", p: { w: r4(2 * r / Math.cos(Math.PI / n)), d: r4(2 * r / Math.cos(Math.PI / n)), h: r4(h), sides: n, r: 0, c: 0 }, mods: [] };
  return { t: "prim", kind: "cylinder", p: { w: r4(2 * r), d: r4(2 * r), h: r4(h), r: 0, c: 0 }, mods: [] };
}

// one connector as a group of solids and holes around its centre (local coordinates):
// [ [hub ball + arms − bores − chamfers] + crush ribs ] − pin holes
export function connectorNode(spec) {
  const inner = [];
  if (spec.hub === "sphere" && spec.Rc > 0) inner.push({ node: { t: "prim", kind: "sphere", p: { w: r4(2 * spec.Rc), d: r4(2 * spec.Rc), h: r4(2 * spec.Rc) }, mods: [] }, m: frameM([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -r4(spec.Rc)]), hole: false, name: "Hub" });
  const ribs = [], pins = [];
  spec.arms.forEach((A, k) => {
    const n = A.n || 0;
    inner.push({ node: rodPrim(n, A.ao, A.L), m: frameM(rv(A.u), rv(A.v), rv(A.a), [0, 0, 0]), hole: false, name: "Arm " + (k + 1) });
    // the bore: from the stop to past the mouth
    inner.push({ node: rodPrim(n, A.ai, A.L - A.s + 0.6), m: frameM(rv(A.u), rv(A.v), rv(A.a), rv(mul(A.a, A.s))), hole: true, name: "Socket " + (k + 1) });
    // the entry chamfer: a cone opening out at the mouth (round sockets)
    if (!n && A.ch > 0.05) {
      const e = 0.3, R0 = A.ai + A.ch + e;
      inner.push({ node: { t: "prim", kind: "cone", p: { w: r4(2 * R0), d: r4(2 * R0), h: r4(A.ch + e), top: r4(A.ai / R0) }, mods: [] }, m: frameM(rv(A.u), rv(neg(A.v)), rv(neg(A.a)), rv(mul(A.a, A.L + e))), hole: true, name: "Chamfer " + (k + 1) });
    }
    if (A.ribs && !n) {
      const z0 = A.s, z1 = A.L - A.ch - 0.5;
      if (z1 > z0) for (let q = 0; q < A.ribN; q++) {
        const ph = 2 * Math.PI * q / A.ribN + Math.PI / 2, c = Math.cos(ph), s = Math.sin(ph);
        const R = add(mul(A.u, c), mul(A.v, s)), T = add(mul(A.u, -s), mul(A.v, c));
        const r0 = A.ai - A.ribH, r1 = A.ai + 0.4;
        ribs.push({ node: { t: "prim", kind: "box", p: { w: r4(r1 - r0), d: r4(A.ribW), h: r4(z1 - z0), r: 0, c: 0 }, mods: [] }, m: frameM(rv(R), rv(T), rv(A.a), rv(add(mul(A.a, z0), mul(R, (r0 + r1) / 2)))), hole: false, name: "Crush rib" });
      }
    }
    if (A.pin) {
      const len = 2 * A.aoC + 1;
      pins.push({ node: rodPrim(0, A.pr, len), m: frameM(rv(A.v), rv(A.a), rv(A.u), rv(add(mul(A.a, A.zp), mul(A.u, -len / 2)))), hole: true, name: "Pin hole " + (k + 1) });
    }
  });
  const core = { t: "group", children: inner, mods: [] };
  if (!ribs.length && !pins.length) return core;
  return { t: "group", children: [{ node: core, m: IDENTITY.slice(), hole: false, name: "Connector" }, ...ribs, ...pins], mods: [] };
}

const MAX_SHAPES = 60000; // (a big dome, 400 joints of 6 arms with ribs and pins, makes about 20,000)
// jumpstart-3d: what the Forge's frame sends is outside data: a plain copy with only the known fields, every number in range, or an error
export function cleanForge(d) {
  const bad = (why = "one of its sizes isn't usable") => { throw new Error(why); };
  const num = (v, lo = -1e5, hi = 1e5) => (typeof v === "number" && v >= lo && v <= hi ? v : bad());
  const list = (a, max) => (!Array.isArray(a) ? bad() : a.length > max ? bad(`it has more than ${max} parts`) : a);
  const vec = (a) => (Array.isArray(a) && a.length === 3 ? a.map((v) => num(v)) : bad());
  const unit = (a) => { const v = vec(a); return Math.abs(Math.hypot(...v) - 1) < 1e-3 ? v : bad("two of its joints are in the same place"); };
  const sides = (n) => (n === 0 || (Number.isInteger(n) && n >= 3 && n <= 24) ? n : bad());
  const text = (s, or) => (typeof s === "string" && s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60)) || or;
  // an arm's three directions: square to each other and right-handed, or its shapes would come out flat or inside out
  const frame = (A) => { const a = unit(A?.a), u = unit(A.u), v = unit(A.v); return Math.abs(u[0] * (v[1] * a[2] - v[2] * a[1]) + u[1] * (v[2] * a[0] - v[0] * a[2]) + u[2] * (v[0] * a[1] - v[1] * a[0]) - 1) < 1e-2 ? { a, u, v } : bad("one of its arms has no clear direction"); };
  // every shape the design makes is counted: 5000 joints of 64 arms of 60 ribs would hang the app long before the 600-part question
  let shapes = 0;
  const count = (n) => { if ((shapes += n) > MAX_SHAPES) bad(`it makes more than ${MAX_SHAPES} shapes`); };
  const spec = (s) => (!s || typeof s !== "object" ? bad() : { hub: s.hub === "sphere" ? "sphere" : "none", Rc: num(s.Rc, 0), arms: list(s.arms, 64).map((A) => {
    const arm = { ...frame(A), n: sides(A.n), ai: num(A.ai, 0.01), ao: num(A.ao, 0.01), aoC: num(A.aoC, 0.01), s: num(A.s, 0), L: num(A.L, 0.01), ch: num(A.ch, 0),
      ribs: !!A.ribs, ...(A.ribs ? { ribN: Math.round(num(A.ribN, 0, 60)), ribH: num(A.ribH, 0), ribW: num(A.ribW, 0.01) } : {}), pin: !!A.pin, ...(A.pin ? { pr: num(A.pr, 0.01), zp: num(A.zp) } : {}) };
    if (arm.ao <= arm.ai || arm.L <= arm.s) bad();
    count(4 + (arm.ribs ? arm.ribN : 0));
    return arm;
  }) });
  if (d?.kind === "connector") return { kind: "connector", name: text(d.name, "Connector"), spec: spec(d.spec) };
  if (d?.kind !== "structure") bad();
  const V = list(d.V, 5000).map(vec), at = (i) => (Number.isInteger(i) && i >= 0 && i < V.length ? i : bad());
  if (!V.length) bad("it is empty");
  return { kind: "structure", name: text(d.name, "Dowel frame"), V, allow: num(d.allow || 0, -1000, 1000), dowel: { d: num(d.dowel?.d, 0.01), n: sides(d.dowel.n) },
    joints: list(d.joints, 5000).map((J) => (J ? { i: at(J.i), label: text(J.label, "A"), spec: spec(J.spec) } : null)),
    cuts: list(d.cuts, 5000).map((c) => ({ a: at(c?.a), b: at(c.b), cut: num(c.cut), sa: num(c.sa), sb: num(c.sb) })) };
}

// the design → bodies (connectors at the joints, dowels cut to length between them)
export function forgeBodies(data) {
  const out = { connectors: [], dowels: [], short: 0 };
  if (data.kind === "connector") {
    out.connectors.push({ name: data.name, node: connectorNode(data.spec), at: [0, 0, 0] });
    return out;
  }
  const V = data.V;
  for (const J of data.joints) if (J) out.connectors.push({ name: "Connector " + J.label, node: connectorNode(J.spec), at: V[J.i], label: J.label });
  const dw = data.dowel, r = dw.d / 2, allow = data.allow || 0;
  for (const c of data.cuts) {
    const p0 = V[c.a], p1 = V[c.b], d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], l = Math.hypot(...d);
    if (!(c.cut > 0.05) || !(l > 1e-6)) { out.short++; continue; } // jumpstart-3d: joints in one place give a rod no direction
    const a = mul(d, 1 / l);
    const h = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], dt = h[0] * a[0] + h[1] * a[1] + h[2] * a[2];
    let u = [h[0] - a[0] * dt, h[1] - a[1] * dt, h[2] - a[2] * dt]; const ul = Math.hypot(...u); u = mul(u, 1 / ul);
    const v = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
    out.dowels.push({ name: "Dowel " + (out.dowels.length + 1), cut: c.cut, node: rodPrim(dw.n, r, c.cut), m: frameM(rv(u), rv(v), rv(a), rv(add(p0, mul(a, c.sa + allow / 2)))) });
  }
  return out;
}

const fmtLen = (mm) => { const i = mm / 25.4, w = Math.floor(i), f = Math.round((i - w) * 16); const g = (a, b) => (b ? g(b, a % b) : a); const n = f === 16 ? 0 : f, W = f === 16 ? w + 1 : w; const fr = n ? (n / g(n, 16)) + "/" + (16 / g(n, 16)) : ""; return (W && fr ? W + "-" + fr : W ? String(W) : fr || "0") + "″ / " + (+mm.toFixed(1)) + " mm"; };

export function initDowelForge(app) {
  let frame = null;
  // jumpstart-3d: messages count only from the Forge's own frame, and (but for the kept settings) only while it is on screen
  window.addEventListener("message", (e) => {
    const ifr = frame && frame.querySelector("iframe"), m = e.data;
    if (!ifr || e.source !== ifr.contentWindow || !m || typeof m !== "object") return;
    if (m.js3dDowel === "keep") { keep(m.key, m.value); return; }
    if (frame.hidden) return;
    if (m.js3dDowel === "close") close();
    else if (m.js3dDowel === "send") { try { sendToDesign(m.data); } catch (err) { console.error(err); app.toast("Couldn't bring that in: " + err.message, "err"); } }
  });
  function sendToDesign(raw) {
    const data = cleanForge(raw); // jumpstart-3d
    const B = forgeBodies(data);
    const n = B.connectors.length + B.dowels.length;
    if (!n) { app.toast("Nothing to bring in yet."); return; }
    if (n > 600 && !confirm(`This brings in ${n} parts (${B.connectors.length} connectors, ${B.dowels.length} dowels). Big frames can be slow to edit. Bring them in?`)) return;
    // beside what's already in the design
    let off = 0;
    for (const b of store.doc.bodies) { const bb = app.scene.bodyTightBox && app.scene.bodyTightBox(b.id); if (bb) off = Math.max(off, bb.max.x + 40); }
    if (data.kind === "structure") { let mn = Infinity; for (const p of data.V) mn = Math.min(mn, p[0]); if (isFinite(mn) && off) off -= mn; }
    const ids = [];
    let top = null;
    store.update((doc) => {
      doc.folders = doc.folders || [];
      // a group (picked together) with the connectors and the dowels in folders inside it
      top = { id: uid("fd"), name: nextFolderName(doc, data.kind === "structure" ? (data.name || "Dowel frame").replace(/\s*\(.*\)$/, "") : "Connector").replace(/ 1$/, ""), open: true, group: true };
      doc.folders.push(top);
      let fc = top.id, fdw = top.id;
      if (data.kind === "structure") {
        fc = uid("fd"); fdw = uid("fd");
        doc.folders.push({ id: fc, name: `Connectors (${B.connectors.length})`, open: false, parent: top.id }, { id: fdw, name: `Dowels (${B.dowels.length})`, open: false, parent: top.id });
      }
      const seq = nextSeq(doc);
      for (const c of B.connectors) {
        const id = uid("b"); ids.push(id);
        doc.bodies.push({ id, name: nextName(doc, c.name), seq, color: "#d9763a", hole: false, hidden: false, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, c.at[0] + off, c.at[1], c.at[2], 1], node: c.node, folder: fc });
      }
      for (const d of B.dowels) {
        const id = uid("b"); ids.push(id);
        const m = d.m.slice(); m[12] += off;
        doc.bodies.push({ id, name: `${d.name} (${fmtLen(d.cut)})`, seq, color: "#c9a06a", hole: false, hidden: false, m, node: d.node, folder: fdw });
      }
    }, "Dowel Connector Forge");
    close();
    app.select && app.select(ids);
    setTimeout(() => app.fit && app.fit(), 300);
    const what = data.kind === "structure" ? `${B.connectors.length} connectors and ${B.dowels.length} dowels` : "the connector";
    app.toast(`${top.name}: ${what} added as shapes you can edit${app.mode === "advanced" ? ", in a group folder in the Browser (Ctrl+Shift+G ungroups)" : ""}. Each connector is a group of solids and holes: ungroup it to change its parts.${B.short ? ` ${B.short} dowel(s) were too short for the connectors and were left out.` : ""}`);
  }
  function open() {
    if (frame) { frame.hidden = false; return; }
    frame = document.createElement("div");
    frame.className = "flexigen dowelforge";
    const ifr = document.createElement("iframe");
    ifr.title = "Dowel Connector Forge";
    ifr.setAttribute("sandbox", "allow-scripts allow-downloads allow-modals"); // jumpstart-3d: never allow-same-origin, see STORAGE above
    ifr.addEventListener("load", () => { try { ifr.contentWindow.focus(); } catch (e) {} });
    // jumpstart-3d: the page arrives on first use, with Loading and Close until then; a failed download says so and is tried again next time
    const drop = () => { if (frame === mine) frame = null; mine.remove(); };
    const mine = frame, note = helperLoadingNote(drop);
    ifr.style.visibility = "hidden";
    helperAsset("dowelforge.html").then((html) => {
      if (frame !== mine) return;
      note.done(); ifr.style.visibility = "";
      ifr.srcdoc = html.replace("</head>", () => STORAGE(readKept()) + "\n</head>").replace("</body>", () => BRIDGE + "\n</body>");
    }, (e) => {
      if (frame !== mine) return;
      note.done(); drop();
      app.toast(helperFailText("the Dowel Connector Forge", e), "err");
    });
    frame.append(ifr, note);
    document.body.append(frame);
  }
  // closing keeps the Forge (and its design) for next time; it is just hidden
  function close() { if (frame) frame.hidden = true; }
  return { open, close, sendToDesign, get isOpen() { return !!frame && !frame.hidden; }, get frame() { return frame && frame.querySelector("iframe"); } };
}
