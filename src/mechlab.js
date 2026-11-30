// MechLab (v2.9.9.9.16): mechanical principles for grades 7–10, in JumpStart.
//
// Principles  the 25 basic principles (levers to planetary gears), each a live simulator with
//             sliders, the idea in plain words, its formula and where you meet it
// Tutorials   the same principles as a course in four levels (Easy, Proficient, Advanced, Expert):
//             each lesson's steps are checked by the simulator, then a question; get both and the
//             lesson is mastered. Build challenges at the higher levels use the Build bench.
// Build       a bench to put a machine together: motors and hand cranks, gears (two layers, so a
//             big and a small gear can share an axle), pulleys and belts, sprockets and chains,
//             racks and winches. Snap them together and run it: speeds, directions, ratios, and
//             whether the motor is strong enough, are worked out live. Jams are shown.
// Bring into JumpStart: the machine (or a principle's model) becomes real 3D parts in the
//             design: gears from the gear library, pulleys, axles, a base plate with holes,
//             with joints linked by the right ratios for a motion study.
import { el, uid, nextColor } from "./util.js";
import { store, nextSeq, IDENTITY } from "./store.js";
import { PRINCIPLES, PRACTICE, LEVELS, byId, freshState, gearShape, spinArrow, COLORS, FAMILIES, MOTION_TYPES } from "./mechlab_lessons.js";
import { GEAR_DEFAULTS, spurGear, rack as rackNode, gearSet, flatPart, circleLoop, polyLoop } from "./gearlib.js"; // jumpstart-3d: his gears.js is gearlib.js here (our gears.js is the Gear dialog)

const KEY = "jumpstart3d.mechlab";
// text with subscripts for the page: "F_E" -> F<sub>E</sub>; keeps <b> from our own strings
export function subHtml(t) {
  return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/&lt;(\/?)b&gt;/g, "<$1b>").replace(/([A-Za-zτωΣ])_([A-Za-z0-9]+)/g, "$1<sub>$2</sub>");
}
const M = 2; // gear module on the bench (mm): a gear's pitch radius in mm = its teeth
const LAYER_Z = 7; // mm between gear layers when brought into JumpStart

// ------------------------------------------------------------------ the Build bench (a model)
// parts: { id, type, x, y (mm, y up), layer, z (teeth) | r (mm), rpm, torque, force, len, load, drum }
// belts: { id, a, b, crossed }
export function solveBench(B) {
  const rot = B.parts.filter((p) => p.type !== "rack");
  const radius = (p) => (p.type === "gear" || p.type === "sprocket" ? (M * p.z) / 2 : p.type === "pulley" ? p.r : p.type === "winch" ? p.drum : p.type === "crank" ? 8 : 6);
  // axles: rotating parts whose centres coincide
  const axles = [];
  for (const p of rot) {
    let a = axles.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.6);
    if (!a) { a = { x: p.x, y: p.y, parts: [], w: null }; axles.push(a); }
    a.parts.push(p);
  }
  const axleOf = new Map(); axles.forEach((a, i) => a.parts.forEach((p) => axleOf.set(p.id, i)));
  const edges = []; // [i, j, k] : w_j = k * w_i
  const notes = [];
  let jam = null;
  // gear meshes (same layer, different axles)
  const gears = B.parts.filter((p) => p.type === "gear");
  for (let i = 0; i < gears.length; i++) for (let j = i + 1; j < gears.length; j++) {
    const a = gears[i], b = gears[j];
    if ((a.layer || 0) !== (b.layer || 0) || axleOf.get(a.id) === axleOf.get(b.id)) continue;
    const d = Math.hypot(a.x - b.x, a.y - b.y), ra = radius(a), rb = radius(b);
    if (Math.abs(d - (ra + rb)) < 1.2) edges.push([axleOf.get(a.id), axleOf.get(b.id), -ra / rb, "mesh", a.id, b.id]);
    else if (d < ra + rb - 1.2) jam = jam || `Gears ${a.z}T and ${b.z}T overlap without meshing`;
  }
  // belts and chains
  for (const bl of B.belts) {
    const a = B.parts.find((p) => p.id === bl.a), b = B.parts.find((p) => p.id === bl.b);
    if (!a || !b) continue;
    const i = axleOf.get(a.id), j = axleOf.get(b.id);
    if (i === j) continue;
    edges.push([i, j, (bl.crossed ? -1 : 1) * (radius(a) / radius(b)), a.type === "sprocket" ? "chain" : "belt", a.id, b.id]);
  }
  // the driver: the first motor or crank
  const drivers = B.parts.filter((p) => p.type === "motor" || p.type === "crank");
  const drv = drivers[0];
  if (drivers.length > 1) notes.push("Only the first motor or crank drives; the others are ignored.");
  let w0 = 0, T0 = 0;
  if (drv) {
    w0 = ((drv.rpm || 30) * 2 * Math.PI) / 60 * (drv.dir === -1 ? -1 : 1);
    T0 = drv.type === "motor" ? (drv.torque ?? 0.5) : ((drv.force ?? 50) * (drv.arm ?? 100)) / 1000;
    const start = axleOf.get(drv.id);
    axles[start].w = w0;
    const queue = [start];
    while (queue.length) {
      const i = queue.shift();
      for (const [a, b, k] of edges) {
        let from, to, kk;
        if (a === i) { from = a; to = b; kk = k; } else if (b === i) { from = b; to = a; kk = 1 / k; } else continue;
        const w = axles[from].w * kk;
        if (axles[to].w == null) { axles[to].w = w; queue.push(to); }
        else if (Math.abs(axles[to].w - w) > 1e-6 * Math.max(1, Math.abs(w))) jam = jam || "Two paths try to turn one axle at different speeds";
      }
    }
  }
  // racks: driven by a gear on their pitch line
  const racks = [];
  for (const r of B.parts.filter((p) => p.type === "rack")) {
    let v = null;
    for (const gr of gears) {
      if ((gr.layer || 0) !== (r.layer || 0)) continue;
      const rg = radius(gr);
      if (Math.abs(gr.x - r.x) > r.len / 2) continue;
      const above = Math.abs(gr.y - rg - r.y) < 1.2, below = Math.abs(gr.y + rg - r.y) < 1.2;
      if (!above && !below) { if (Math.abs(gr.y - r.y) < rg - 1.2) jam = jam || "A gear cuts into the rack"; continue; }
      const w = axles[axleOf.get(gr.id)].w;
      if (w == null) continue;
      v = (above ? 1 : -1) * w * rg; // mm/s
      r._gear = gr.id; r._above = above;
    }
    racks.push({ id: r.id, v: v || 0, driven: v != null, gear: r._gear });
  }
  // torque: power through, worked back to each axle; winches need load × drum radius
  let stall = null;
  const winches = [];
  for (const wn of B.parts.filter((p) => p.type === "winch")) {
    const w = axles[axleOf.get(wn.id)].w;
    const need = ((wn.load ?? 200) * wn.drum) / 1000; // N·m
    const have = w ? Math.abs((T0 * w0) / w) * 0.9 : 0;
    winches.push({ id: wn.id, need, have, v: w ? w * wn.drum : 0, lifts: w ? have >= need : false });
    if (w && have < need) stall = stall || `The winch needs ${need.toFixed(2)} N·m but only gets ${have.toFixed(2)} N·m: gear it down more (or a smaller drum)`;
  }
  // a belt (not a chain) slips under overload instead of stalling the motor
  if (stall && edges.some((e) => e[3] === "belt")) stall = "SLIP:" + stall;
  const status = !drv ? "idle" : jam ? "jammed" : stall ? (stall.startsWith("SLIP:") ? "slipping" : "stalled") : "running";
  const omega = new Map();
  for (const p of B.parts) if (p.type !== "rack") omega.set(p.id, status === "running" ? (axles[axleOf.get(p.id)].w || 0) : 0);
  for (const r of racks) if (status !== "running") r.v = 0;
  for (const w of winches) if (status !== "running") w.v = 0;
  return { status, jam, stall, notes, axles, axleOf, edges, omega, w0, T0, driver: drv, racks, winches, radius };
}

// set-ups that match the principles
export function preset(name, S = {}) {
  const P = (o) => ({ id: uid("p"), layer: 0, ...o });
  const parts = [], belts = [];
  if (name === "pair") {
    const z1 = S.z1 || 12, z2 = S.z2 || 36;
    parts.push(P({ type: "motor", x: -40, y: 0, rpm: S.rpm || 30, torque: 0.5, layer: 1 }), P({ type: "gear", x: -40, y: 0, z: z1 }), P({ type: "gear", x: -40 + z1 + z2, y: 0, z: z2 }));
  } else if (name === "idler") {
    const z1 = S.z1 || 16, zi = S.zi || 24, z2 = S.z2 || 32;
    parts.push(P({ type: "motor", x: -80, y: 0, rpm: 60, torque: 0.5, layer: 1 }), P({ type: "gear", x: -80, y: 0, z: z1 }), P({ type: "gear", x: -80 + z1 + zi, y: 0, z: zi }), P({ type: "gear", x: -80 + z1 + 2 * zi + z2, y: 0, z: z2 }));
  } else if (name === "train") {
    const a = S.a || 10, b = S.b || 30, c = S.c || 10, d = S.d || 30;
    parts.push(P({ type: "motor", x: -70, y: 0, rpm: S.rpm || 90, torque: 0.5, layer: 1 }), P({ type: "gear", x: -70, y: 0, z: a }), P({ type: "gear", x: -70 + a + b, y: 0, z: b }), P({ type: "gear", x: -70 + a + b, y: 0, z: c, layer: 1 }), P({ type: "gear", x: -70 + a + b + c + d, y: 0, z: d, layer: 1 }));
  } else if (name === "belt") {
    const p1 = P({ type: "pulley", x: -90, y: 0, r: (S.d1 || 60) / 2 }), p2 = P({ type: "pulley", x: 90, y: 0, r: (S.d2 || 120) / 2 });
    parts.push(P({ type: "motor", x: -90, y: 0, rpm: Math.min(300, S.rpm || 120), torque: 0.5, layer: 1 }), p1, p2);
    belts.push({ id: uid("b"), a: p1.id, b: p2.id, crossed: !!S.crossed });
  } else if (name === "chain") {
    const s1 = P({ type: "sprocket", x: -80, y: 0, z: S.front || 42 }), s2 = P({ type: "sprocket", x: 110, y: 0, z: S.rear || 21 });
    parts.push(P({ type: "crank", x: -80, y: 0, rpm: S.cad || 70, force: 200, arm: 170, layer: 1 }), s1, s2);
    belts.push({ id: uid("b"), a: s1.id, b: s2.id, crossed: false });
  } else if (name === "rack") {
    const z = S.z || 16;
    parts.push(P({ type: "motor", x: 0, y: 30, rpm: S.rpm || 30, torque: 0.5, layer: 1 }), P({ type: "gear", x: 0, y: 30, z }), P({ type: "rack", x: 0, y: 30 - z, len: 260 }));
  } else if (name === "winch") {
    parts.push(P({ type: "motor", x: -90, y: 40, rpm: 120, torque: 0.5, layer: 1 }), P({ type: "gear", x: -90, y: 40, z: 10 }), P({ type: "gear", x: -40, y: 40, z: 40 }), P({ type: "winch", x: -40, y: 40, drum: 10, load: S.load || 200, layer: 1 }));
  } else return null;
  return { parts, belts };
}
const BUILD_CHALLENGES = [
  { id: "b-reduce", level: "proficient", title: "Build: a speed reducer", tag: "Gears on the bench",
    idea: "Use the Build bench to make a machine whose output turns exactly 3 times slower than the motor. Add a motor, put a small gear on its axle, then snap a bigger gear beside it.",
    check: (B, R) => R.status === "running" && B.parts.some((p) => p.type !== "motor" && p.type !== "crank" && Math.abs(Math.abs(R.omega.get(p.id) / R.w0) - 1 / 3) < 1e-3) },
  { id: "b-cross", level: "proficient", title: "Build: reverse with a belt", tag: "Pulleys on the bench",
    idea: "Join two pulleys of the same size with a belt, then cross it, so the second pulley turns the other way at the same speed.",
    check: (B, R) => R.status === "running" && B.belts.some((b) => b.crossed && Math.abs(R.omega.get(b.b) + R.omega.get(b.a)) < 1e-6 && Math.abs(R.omega.get(b.a)) > 0) },
  { id: "b-rack", level: "advanced", title: "Build: a sliding gate", tag: "Rack and pinion",
    idea: "Make a rack slide at 40 mm/s or faster with a motor turning at 30 rpm. Hint: a bigger pinion moves the rack farther each turn.",
    check: (B, R) => R.status === "running" && Math.abs((R.driver?.rpm || 0) - 30) < 1e-6 && R.racks.some((r) => Math.abs(r.v) >= 40) },
  { id: "b-lift", level: "advanced", title: "Build: lift 400 N", tag: "Torque and gearing",
    idea: "A winch must lift a 400 N load with the small 0.5 N·m motor. The drum alone can't: gear it down until the motor is strong enough.",
    check: (B, R) => R.status === "running" && R.winches.some((w) => w.lifts && (B.parts.find((p) => p.id === w.id)?.load || 0) >= 400) },
  { id: "b-train", level: "expert", title: "Build: a 20 : 1 gearbox", tag: "Compound train",
    idea: "Use gears on both layers (Front and Back on the same axle) to make an output that turns at least 20 times slower than the motor.",
    check: (B, R) => R.status === "running" && B.parts.some((p) => p.type === "gear" && R.omega.get(p.id) && Math.abs(R.w0 / R.omega.get(p.id)) >= 20 - 1e-6) },
  { id: "b-capstone", level: "expert", title: "Capstone: motion converter", tag: "Linked sub-assemblies",
    idea: "Link sub-assemblies to turn a motor's rotary motion into linear motion: motor → a compound gear train (at least 6 : 1, using both layers) → a pinion → a rack sliding between 5 and 20 mm/s.",
    check: (B, R) => R.status === "running" && R.racks.some((r) => { if (!r.driven || Math.abs(r.v) < 5 || Math.abs(r.v) > 20) return false; const w = R.omega.get(r.gear); return w && Math.abs(R.w0 / w) >= 6 - 1e-6; }) && B.parts.some((p) => p.type === "gear" && (p.layer || 0) === 1) },
  { id: "b-same", level: "expert", title: "Build: half speed, same direction", tag: "Idlers or layers",
    idea: "Make a gear that turns the SAME way as the motor at exactly half its speed, with gears only (no belts).",
    check: (B, R) => R.status === "running" && !B.belts.length && B.parts.some((p) => p.type === "gear" && Math.abs(R.omega.get(p.id) / R.w0 - 0.5) < 1e-3) },
];

// ------------------------------------------------------------------ bodies for JumpStart
function Tm(x, y, z, rot = 0) { const c = Math.cos(rot), s = Math.sin(rot); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, +x.toFixed(4), +y.toFixed(4), +z.toFixed(4), 1]; }
const prim = (kind, p) => ({ t: "prim", kind, p, mods: [] });
const box = (w, d, h) => prim("box", { w, d, h, r: 0, c: 0 });
const cylP = (dia, h) => prim("cylinder", { w: dia, d: dia, h, r: 0, c: 0 });
// the bench as bodies (and joints): returns { bodies, joints }
export function benchBodies(B, R, name = "Machine") {
  const bodies = [], joints = [];
  const gopt = { ...GEAR_DEFAULTS, m: M, thick: 6, bore: "round", boreD: 5.4, hub: false, spokes: false, backlash: 0.15 };
  if (!B.parts.length) return { bodies, joints };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of B.parts) {
    const r = p.type === "rack" ? p.len / 2 : R.radius(p) + 6;
    x0 = Math.min(x0, p.x - r); x1 = Math.max(x1, p.x + r); y0 = Math.min(y0, p.y - (p.type === "rack" ? 20 : r)); y1 = Math.max(y1, p.y + (p.type === "rack" ? 10 : r));
  }
  const pad = 12, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const plateH = 4;
  // the base plate, with a hole at every axle
  const axles = R.axles.map((a) => [a.x - cx, a.y - cy]);
  const plate = box(+(x1 - x0 + 2 * pad).toFixed(2), +(y1 - y0 + 2 * pad).toFixed(2), plateH);
  if (axles.length) plate.mods.push({ id: uid("m"), seq: 1, t: "hole", kind: "simple", dia: 5.4, through: true, depth: plateH, at: axles.map(([x, y]) => ({ p: [+x.toFixed(3), +y.toFixed(3), plateH], n: [0, 0, 1] })) });
  bodies.push({ key: "plate", name: name + " base plate", node: plate, m: Tm(0, 0, 0), color: "#c9ced8" });
  // axles
  const maxLayer = Math.max(0, ...B.parts.map((p) => p.layer || 0));
  R.axles.forEach((a, i) => bodies.push({ key: "ax" + i, name: "Axle " + (i + 1), node: cylP(5, plateH + 2 + (maxLayer + 1) * LAYER_Z + 3), m: Tm(a.x - cx, a.y - cy, 0), color: "#8a93a3" }));
  // gear phases so teeth mesh: walk the meshes from each gear
  const phase = new Map();
  const gears = B.parts.filter((p) => p.type === "gear" || p.type === "sprocket");
  for (const g0 of gears) {
    if (phase.has(g0.id)) continue;
    phase.set(g0.id, 0);
    const stack = [g0];
    while (stack.length) {
      const a = stack.pop();
      for (const e of R.edges) {
        if (e[3] !== "mesh") continue;
        const [, , , , ia, ib] = e;
        let other = null; if (ia === a.id) other = ib; else if (ib === a.id) other = ia; else continue;
        if (phase.has(other)) continue;
        const b = B.parts.find((p) => p.id === other);
        const th = Math.atan2(b.y - a.y, b.x - a.x);
        const da = ((phase.get(a.id) - th) % ((2 * Math.PI) / a.z) + (2 * Math.PI) / a.z) % ((2 * Math.PI) / a.z);
        phase.set(b.id, th + Math.PI + Math.PI / b.z - (da * a.z) / b.z);
        stack.push(b);
      }
    }
  }
  const zOf = (p) => plateH + 1 + (p.layer || 0) * LAYER_Z;
  for (const p of B.parts) {
    const x = p.x - cx, y = p.y - cy;
    if (p.type === "gear" || p.type === "sprocket") bodies.push({ key: p.id, part: p, name: `${p.type === "gear" ? "Gear" : "Sprocket"} ${p.z}T`, node: spurGear(gopt, p.z).node, m: Tm(x, y, zOf(p), phase.get(p.id) || 0), color: p.type === "sprocket" ? "#9aa6b8" : (p.layer || 0) ? "#4f86d9" : "#e8a03a" });
    else if (p.type === "pulley") bodies.push({ key: p.id, part: p, name: `Pulley Ø${Math.round(p.r * 2)}`, node: flatPart([{ outer: circleLoop(p.r), holes: [circleLoop(2.7)] }], 6), m: Tm(x, y, zOf(p)), color: "#cfd6e2" });
    else if (p.type === "winch") {
      bodies.push({ key: p.id, part: p, name: `Winch drum Ø${p.drum * 2}`, node: flatPart([{ outer: circleLoop(p.drum), holes: [circleLoop(2.7)] }], 12), m: Tm(x, y, zOf(p)), color: "#c8925a" });
      bodies.push({ key: p.id + "L", name: `Load (${p.load} N)`, node: box(30, 30, 30), m: Tm(x + p.drum + 15, y - 70, 0), color: "#e8833a" });
    } else if (p.type === "motor") bodies.push({ key: p.id, part: p, name: "Motor", node: box(30, 24, 24), m: Tm(x, y, -24), color: "#4f5868" });
    else if (p.type === "crank") bodies.push({ key: p.id, part: p, name: "Hand crank", node: flatPart([{ outer: polyLoop([[-6, -5], [p.arm ? Math.min(60, p.arm / 3) : 40, -5], [p.arm ? Math.min(60, p.arm / 3) : 40, 5], [-6, 5]]), holes: [circleLoop(2.7)] }], 5), m: Tm(x, y, zOf(p)), color: "#8f5f33" });
    else if (p.type === "rack") {
      const n = Math.max(4, Math.round(p.len / (Math.PI * M)));
      const below = p._above === false;
      bodies.push({ key: p.id, part: p, name: "Rack", node: rackNode({ ...gopt, rackH: 8 }, n).node, m: Tm(x, y, zOf(p), below ? Math.PI : 0), color: "#4f86d9" });
    }
  }
  // joints: every turning part about its axle, linked to the driver by its speed ratio
  const drvBody = bodies.find((b) => b.part && R.driver && b.part.id === R.driver.id);
  const jid = new Map();
  if (drvBody && R.w0) {
    for (const b of bodies) {
      if (!b.part) continue;
      const p = b.part;
      const id = uid("j");
      jid.set(b.key, id);
      if (p.type === "rack") {
        const rk = R.racks.find((q) => q.id === p.id);
        if (!rk || !rk.driven) continue;
        joints.push({ key: b.key, id, type: "slider", o: [p.x - cx, p.y - cy, zOf(p)], d: [1, 0, 0], link: b === drvBody ? null : { to: drvBody.key, ratio: (rk.v / R.w0) * (Math.PI / 180) } });
      } else {
        const w = R.omega.get(p.id) || 0;
        if (!w && b !== drvBody) continue;
        joints.push({ key: b.key, id, type: "revolute", o: [p.x - cx, p.y - cy, 0], d: [0, 0, 1], link: b === drvBody ? null : { to: drvBody.key, ratio: w / R.w0 } });
      }
    }
  }
  return { bodies, joints };
}
// simple-shape models of the principles without gears (the gear ones use the bench)
function principleModel(id, S) {
  const B = [];
  const add = (name, node, x, y, z, rot = 0, color) => B.push({ key: uid("k"), name, node, m: Tm(x, y, z, rot), color: color || nextColor() });
  if (id === "lever1" || id === "lever2" || id === "lever3") {
    const L = id === "lever1" ? (S.dr + S.de) * 1.5 : id === "lever2" ? S.de * 1.2 : S.dr * 1.5;
    const fx = id === "lever1" ? -L / 2 + S.dr * 1.5 : -L / 2;
    add("Lever", box(+L.toFixed(1), 20, 6), 0, 0, 30, 0, "#c8925a");
    add("Fulcrum", prim("wedge", { w: 30, d: 30, h: 30 }), fx, 0, 0, 0, "#9aa6b8");
    const lx = id === "lever1" ? -L / 2 + 12 : id === "lever2" ? -L / 2 + Math.min(S.dr, S.de - 5) * 1.2 : L / 2 - 12;
    add("Load", box(24, 24, 24), lx, 0, 36, 0, "#e8833a");
  } else if (id === "incline") {
    const run = Math.sqrt(Math.max(0.01, S.l * S.l - S.h * S.h));
    add("Ramp", prim("wedge", { w: +(run * 60).toFixed(1), d: 60, h: +(S.h * 60).toFixed(1) }), 0, 0, 0, Math.PI, "#cbb595");
    add("Crate", box(25, 25, 25), -run * 30 - 20, 0, 0, 0, "#e8833a");
  } else if (id === "wedge") {
    add("Wedge", prim("wedge", { w: S.len * 4, d: 30, h: S.th * 4 }), 0, 0, 0, 0, "#9aa6b8");
  } else if (id === "wheelaxle") {
    add("Wheel", cylP(S.R * 2, 8), 0, 0, 30, 0, "#cfd6e2");
    add("Axle", cylP(S.r * 2, 60), 0, 0, 0, 0, "#8f5f33");
    add("Bucket", cylP(30, 30), S.r + 20, 0, -60, 0, "#e8833a");
  } else if (id === "pulleyFixed" || id === "pulleyMove" || id === "tackle") {
    const n = id === "tackle" ? S.n : id === "pulleyMove" ? 2 : 1;
    for (let i = 0; i < Math.max(1, Math.ceil(n / 2)); i++) add("Top pulley " + (i + 1), flatPart([{ outer: circleLoop(20), holes: [circleLoop(3)] }], 8), i * 45, 0, 140, 0, "#cfd6e2");
    for (let i = 0; i < Math.floor(n / 2); i++) add("Bottom pulley " + (i + 1), flatPart([{ outer: circleLoop(20), holes: [circleLoop(3)] }], 8), i * 45, 0, 60, 0, "#cfd6e2");
    add("Load", box(40, 40, 40), 20, 0, 0, 0, "#e8833a");
    add("Beam", box(160, 20, 10), 20, 0, 170, 0, "#5f6b7d");
  } else if (id === "screw") {
    add("Screw", cylP(20, 120), 0, 0, 10, 0, "#9aa6b8");
    add("Base", box(80, 80, 10), 0, 0, 0, 0, "#5f6b7d");
    add("Top plate", box(90, 60, 8), 0, 0, 130, 0, "#4f5868");
    add("Handle", box(+(S.d * 12.7).toFixed(1), 8, 8), S.d * 6.35, 0, 60, 0, "#8f5f33");
  } else if (id === "bevel") {
    // two pitch cones meeting at the tip (the origin), shafts at 90°
    const Lc = 40, t1 = Math.atan(S.z1 / S.z2), t2 = Math.PI / 2 - t1, fw = 0.35;
    const a1 = Lc * Math.cos(t1), r1 = Lc * Math.sin(t1), a2 = Lc * Math.cos(t2), r2 = Lc * Math.sin(t2);
    B.push({ key: uid("k"), name: `Bevel gear ${S.z1}T (input)`, node: prim("cone", { w: +(2 * r1).toFixed(2), d: +(2 * r1).toFixed(2), h: +(a1 * fw).toFixed(2), top: 1 - fw }), m: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, +(-a1).toFixed(3), 0, 0, 1], color: "#e8a03a" });
    B.push({ key: uid("k"), name: `Bevel gear ${S.z2}T (output)`, node: prim("cone", { w: +(2 * r2).toFixed(2), d: +(2 * r2).toFixed(2), h: +(a2 * fw).toFixed(2), top: 1 - fw }), m: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, +a2.toFixed(3), 1], color: "#4f86d9" });
    add("Input shaft", cylP(5, 60), 0, 0, 0, 0, "#8a93a3"); B[B.length - 1].m = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, +(-a1 - 50).toFixed(3), 0, 0, 1];
    add("Output shaft", cylP(5, 60), 0, 0, +(a2 * (1 - fw)).toFixed(3), 0, "#8a93a3");
  } else if (id === "cam") {
    const L = S.lift, base = 25, pts = [];
    for (let i = 0; i < 72; i++) { const th = (i / 72) * 2 * Math.PI; const u = th; let r; if (S.shape === "circle") r = base + L / 2 + (L / 2) * Math.cos(u); else if (S.shape === "pear") r = base + (u < Math.PI * 0.6 || u > Math.PI * 1.4 ? 0 : L * Math.sin(((u - Math.PI * 0.6) / (Math.PI * 0.8)) * Math.PI)); else if (S.shape === "snail") r = base + (L * u) / (2 * Math.PI); else r = base + L * (1 - Math.abs(u - Math.PI) / Math.PI); pts.push([r * Math.cos(th), r * Math.sin(th)]); }
    add("Cam", flatPart([{ outer: polyLoop(pts), holes: [circleLoop(2.7)] }], 8), 0, 0, 0, 0, "#4f86d9");
    add("Follower", cylP(8, 80), 0, base + L + 4, 2, 0, "#9aa6b8");
  } else if (id === "crank") {
    add("Crank disc", cylP(S.r * 2 + 16, 6), 0, 0, 0, 0, "#c8925a");
    add("Connecting rod", box(S.l, 10, 5), S.r + S.l / 2, 0, 8, 0, "#9aa6b8");
    add("Piston", cylP(30, 30), S.r + S.l + 15, 0, 0, 0, "#4f86d9");
  } else if (id === "linkage") {
    const th = Math.PI / 3, A = [0, 0], D = [S.d, 0], Bp = [S.a * Math.cos(th), S.a * Math.sin(th)];
    const dx = D[0] - Bp[0], dy = D[1] - Bp[1], dd = Math.hypot(dx, dy), x = (S.b * S.b - S.c * S.c + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, S.b * S.b - x * x));
    const Cp = [Bp[0] + (dx * x) / dd - (dy * h) / dd, Bp[1] + (dy * x) / dd + (dx * h) / dd];
    const bar = (name, p, q, z) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); add(name, box(+L.toFixed(2), 10, 4), (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z, Math.atan2(q[1] - p[1], q[0] - p[0]), "#c8925a"); };
    bar("Ground", A, D, 0); bar("Crank", A, Bp, 5); bar("Coupler", Bp, Cp, 10); bar("Rocker", D, Cp, 5);
  } else if (id === "ratchet") {
    const n = S.teeth, R = 30, pts = [];
    for (let i = 0; i < n; i++) { const a0 = (i * 2 * Math.PI) / n, a1 = ((i + 1) * 2 * Math.PI) / n; pts.push([(R - 6) * Math.cos(a0), (R - 6) * Math.sin(a0)], [R * Math.cos(a1 - 0.02), R * Math.sin(a1 - 0.02)]); }
    add("Ratchet wheel", flatPart([{ outer: polyLoop(pts), holes: [circleLoop(2.7)] }], 6), 0, 0, 0, 0, "#e8a03a");
    add("Pawl", box(30, 6, 6), R + 8, R * 0.5, 0, -0.6, "#5f6b7d");
  } else if (id === "worm") {
    add("Worm wheel", spurGear({ ...GEAR_DEFAULTS, m: M, thick: 8, bore: "round", boreD: 5.4 }, S.teeth).node, 0, 0, 0, 0, "#4f86d9");
    add("Worm (screw)", cylP(16, 60), 0, -(M * S.teeth) / 2 - 8, -26, 0, "#9aa6b8");
  } else if (id === "planetary") {
    const set = gearSet({ type: "planet", m: M, zs: S.zs, zp: S.zp, nPlanets: 3, thick: 6, bore: "round", boreD: 5.4 });
    for (const p of set.parts) add(p.name, p.node, p.x, p.y, 0, p.rot, p.color);
  } else if (id === "efficiency") {
    add("Pulley", flatPart([{ outer: circleLoop(25), holes: [circleLoop(3)] }], 8), 0, 0, 120, 0, "#cfd6e2");
    add("Load", box(40, 40, 40), 0, 0, 0, 0, "#e8833a");
  }
  return B;
}

// ------------------------------------------------------------------ the studio
export function initMechLab(app) {
  let prog = {}; try { prog = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  prog.done = prog.done || {}; // lesson id -> { steps: [bool], qn: questions answered, mastered }
  prog.trophies = prog.trophies || [];
  const saveProg = () => { try { localStorage.setItem(KEY, JSON.stringify(prog)); } catch (e) {} };
  const mastered = (id) => { const d = prog.done[id]; return !!(d && d.mastered); };
  let root = null, view = "home", raf = 0, cleanupView = null;
  const bench = { parts: [], belts: [] };
  // a practice tutorial borrows its base principle's simulator
  const lessonOf = (id) => { const p = byId(id); if (p) return p; const x = PRACTICE.find((q) => q.id === id); return x ? { ...byId(x.base), ...x, practice: true } : null; };
  const allLessons = () => [...PRINCIPLES.map((p) => ({ ...p, kind: "principle" })), ...PRACTICE.map((x) => ({ ...lessonOf(x.id), kind: "practice" })), ...BUILD_CHALLENGES.map((c) => ({ ...c, kind: "build" }))];
  const lessonsAt = (lv) => allLessons().filter((l) => l.level === lv);
  const quizzes = (p) => (Array.isArray(p.quiz) ? p.quiz : p.quiz ? [p.quiz] : []);

  // ---------------------------------------------------------------- XP, ranks and trophies
  const BONUS = { easy: 50, proficient: 75, advanced: 100, expert: 150 };
  const xpOf = (l) => { const d = prog.done[l.id]; if (!d) return 0; return (d.steps || []).filter(Boolean).length * 10 + (d.qn || (d.quiz ? 1 : 0)) * 15 + (d.mastered ? Math.round(BONUS[l.level] * (l.kind === "build" ? 1.5 : 1)) : 0); };
  const totalXP = () => allLessons().reduce((a, l) => a + xpOf(l), 0);
  const RANKS = [[0, "Apprentice"], [400, "Tinkerer"], [1200, "Mechanic"], [2500, "Technician"], [4000, "Engineer"], [6000, "Senior Engineer"], [8000, "Master Engineer"]];
  const rankOf = (xp) => { let i = 0; while (i + 1 < RANKS.length && xp >= RANKS[i + 1][0]) i++; return { i, name: RANKS[i][1], next: RANKS[i + 1] || null, at: RANKS[i][0] }; };
  const all = (ids) => ids.every(mastered);
  const nMastered = () => allLessons().filter((l) => mastered(l.id)).length;
  const levelDone = (lv) => lessonsAt(lv).every((l) => mastered(l.id));
  const TROPHIES = [
    ["first", "🥉", "First Turn", "Master your first lesson", () => nMastered() >= 1],
    ["five", "⚙️", "Getting Traction", "Master 5 lessons", () => nMastered() >= 5],
    ["ten", "🔩", "Ten Teeth", "Master 10 lessons", () => nMastered() >= 10],
    ["twentyfive", "🥈", "Halfway Machine", "Master 25 lessons", () => nMastered() >= 25],
    ["fifty", "🏆", "Master of Machines", "Master all 50 lessons", () => nMastered() >= allLessons().length],
    ["easy", "🟢", "Easy Level Complete", "Master every Easy lesson", () => levelDone("easy")],
    ["proficient", "🔵", "Proficient Level Complete", "Master every Proficient lesson", () => levelDone("proficient")],
    ["advanced", "🟠", "Advanced Level Complete", "Master every Advanced lesson", () => levelDone("advanced")],
    ["expert", "🟣", "Expert Level Complete", "Master every Expert lesson", () => levelDone("expert")],
    ["simple6", "🛠️", "The Six Simple Machines", "Master the lever, wheel and axle, pulley, inclined plane, wedge and screw lessons", () => all(["lever1", "lever2", "lever3", "wheelaxle", "pulleyFixed", "pulleyMove", "tackle", "incline", "wedge", "screw"])],
    ["moments", "⚖️", "In Equilibrium", "Master all three lever classes and the Lever lab", () => all(["lever1", "lever2", "lever3", "x-lever-lab"])],
    ["efficiency", "📏", "IMA vs. AMA", "Master IMA, AMA and efficiency and Block and tackle", () => all(["efficiency", "tackle"])],
    ["gears", "⚙", "Gear Guru", "Master Gear ratio, idlers, compound trains, bevel, worm and planetary gears", () => all(["gears", "idler", "train", "bevel", "worm", "planetary"])],
    ["motion", "🔄", "Motion Converter", "Master rack and pinion, cams, cranks, linkages and Motion conversion", () => all(["rack", "cam", "crank", "linkage", "motion"])],
    ["builder", "🧰", "Bench Builder", "Finish every Build challenge", () => all(BUILD_CHALLENGES.map((c) => c.id))],
    ["xp1000", "⚡", "1,000 XP", "Earn 1,000 XP", () => totalXP() >= 1000],
    ["xp3000", "⚡", "3,000 XP", "Earn 3,000 XP", () => totalXP() >= 3000],
    ["xp6000", "🌟", "6,000 XP", "Earn 6,000 XP", () => totalXP() >= 6000],
  ];
  // after any progress: new trophies are celebrated once and kept
  function award() {
    saveProg();
    const fresh = TROPHIES.filter(([id, , , , test]) => !prog.trophies.includes(id) && test());
    for (const t of fresh) prog.trophies.push(t[0]);
    if (fresh.length) { saveProg(); fresh.forEach((t, i) => setTimeout(() => pop(`${t[1]} Trophy: ${t[2]}`, t[3], "trophy"), 600 + i * 1600)); }
    refreshHead();
  }
  function pop(title, sub, kind = "") {
    if (!root) return;
    let box = root.querySelector(".ml-pops"); if (!box) { box = el("div", { class: "ml-pops" }); root.append(box); }
    const c = el("div", { class: "ml-celebrate " + kind, role: "status" }, el("b", {}, title), sub ? el("span", {}, sub) : null);
    box.append(c); setTimeout(() => c.remove(), 3000);
  }
  function xpPop(n, near) {
    if (!root || !n) return;
    const r = near ? near.getBoundingClientRect() : { left: innerWidth / 2, top: 120 };
    const c = el("div", { class: "ml-xp" }, "+" + n + " XP");
    c.style.left = r.left + 20 + "px"; c.style.top = r.top + "px";
    root.append(c); setTimeout(() => c.remove(), 1300);
  }
  function refreshHead() {
    if (!root) return;
    const xp = totalXP(), rk = rankOf(xp), h = root.querySelector("#ml-xphead");
    if (h) h.textContent = `⚡ ${xp} XP · ${rk.name} · 🏆 ${prog.trophies.length} · ★ ${nMastered()} / ${allLessons().length}`;
  }

  function open(where = "home", arg) {
    if (!root) {
      root = el("div", { class: "ml-root", id: "mechlab", role: "dialog", "aria-label": "MechLab" });
      root.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape" && !e.target.closest("input, textarea")) close(); });
      document.body.append(root);
    }
    root.hidden = false;
    go(where, arg);
  }
  function close() { stopAnim(); if (root) { root.remove(); root = null; } }
  function stopAnim() { if (raf) cancelAnimationFrame(raf); raf = 0; if (cleanupView) { cleanupView(); cleanupView = null; } }
  function go(where, arg) {
    stopAnim();
    view = where;
    root.innerHTML = "";
    const tab = (k, label) => el("button", { class: "ml-tab", "aria-pressed": view === k || (k === "learn" && view === "lesson" && arg && arg.from !== "tut") || (k === "tutorials" && view === "lesson" && arg && arg.from === "tut") ? "true" : "false", id: "ml-tab-" + k, onclick: () => go(k) }, label);
    root.append(el("header", { class: "ml-head" },
      el("div", { class: "ml-brand" }, el("b", {}, "MechLab"), el("span", {}, "How machines work")),
      tab("learn", "Principles"), tab("tutorials", "Tutorials"), tab("build", "Build"), tab("formulas", "Formulas"),
      el("span", { class: "ml-sp" }),
      el("button", { class: "ml-prog", id: "ml-xphead", title: "Your XP, rank, trophies and lessons mastered (open the trophy case)", onclick: () => go("tutorials", { trophies: true }) }),
      el("button", { class: "btn", id: "ml-close", onclick: close, title: "Back to JumpStart (Esc)" }, "Back to JumpStart")));
    const body = el("div", { class: "ml-body" });
    root.append(body);
    if (where === "home" || where === "learn") renderLibrary(body);
    else if (where === "tutorials") renderTutorials(body, arg);
    else if (where === "lesson") renderLesson(body, arg);
    else if (where === "build") renderBuild(body, arg);
    else if (where === "formulas") renderFormulas(body);
    refreshHead();
  }

  // ---------------------------------------------------------------- the library
  function thumb(p) {
    const c = el("canvas", { width: 900, height: 520, class: "ml-thumb" });
    const S = { ...freshState(p), ...(p.set || {}) };
    try { p.draw(c.getContext("2d"), S, p.calc(S), 1.2); } catch (e) {}
    return c;
  }
  const chip = (txt, cls = "") => el("span", { class: "ml-chip " + cls, html: subHtml(txt) });
  function renderLibrary(body) {
    body.append(el("p", { class: "ml-intro" }, `${PRINCIPLES.length} machines and ideas every engineer uses, from levers to planetary gears. Pick one to play with it: move the sliders, watch what changes, and read why. Then try the Tutorials to master them and earn XP and trophies, or Build your own machine.`));
    // the six simple machines, in their two families
    const fam = (key, ids, note) => el("div", { class: "ml-fam" }, el("b", {}, FAMILIES[key]), el("small", {}, note),
      el("div", { class: "ml-famrow" }, ...ids.map((id) => el("button", { class: "ml-chip link", onclick: () => go("lesson", { id }) }, byId(id).title.replace(/ \(.*\)/, "")))));
    body.append(el("section", { class: "ml-six" }, el("h2", {}, "The six simple machines"),
      el("p", {}, "Simple machines trade force for distance. They fall into two families."),
      el("div", { class: "ml-fams" },
        fam("lever", ["lever1", "lever2", "lever3", "wheelaxle", "pulleyFixed", "pulleyMove", "tackle"], "Levers turn about a fulcrum; a wheel and axle is a lever that turns 360°; pulleys are levers with a rope."),
        fam("incline", ["incline", "wedge", "screw"], "A ramp, two ramps back to back, and a ramp wrapped round a cylinder."))));
    for (const [lv, name, desc] of LEVELS) {
      body.append(el("h2", { class: "ml-lvl" }, name, el("small", {}, desc)));
      const grid = el("div", { class: "ml-grid" });
      for (const p of PRINCIPLES.filter((q) => q.level === lv)) {
        grid.append(el("button", { class: "ml-card", id: "ml-card-" + p.id, onclick: () => go("lesson", { id: p.id }) }, thumb(p),
          el("div", { class: "ml-ct" }, el("b", {}, p.title), mastered(p.id) ? el("span", { class: "ml-star", title: "Mastered" }, "★") : null), el("small", {}, p.tag),
          p.family || p.motion ? el("div", { class: "ml-chips" }, p.family ? chip(FAMILIES[p.family], "fam") : null, p.motion ? chip(p.motion, "mot") : null) : null));
      }
      body.append(grid);
    }
  }
  // ---------------------------------------------------------------- the tutorial studio
  function renderTutorials(body, arg = {}) {
    const xp = totalXP(), rk = rankOf(xp);
    const pct = rk.next ? (100 * (xp - rk.at)) / (rk.next[0] - rk.at) : 100;
    const case_ = el("section", { class: "ml-case", id: "ml-trophies" },
      el("div", { class: "ml-xpbox" },
        el("div", { class: "ml-rank" }, el("b", {}, rk.name), el("span", {}, `${xp} XP`)),
        el("div", { class: "ml-bar xp" }, el("i", { style: { width: pct + "%" } })),
        el("small", {}, rk.next ? `${rk.next[0] - xp} XP to ${rk.next[1]}` : "Top rank!"),
        el("small", { class: "ml-xprules" }, "XP: 10 for each step, 15 for each question, and a mastery bonus (Easy 50, Proficient 75, Advanced 100, Expert 150; Build challenges 1.5×).")),
      el("div", { class: "ml-trophies" }, ...TROPHIES.map(([id, icon, name, how]) => { const got = prog.trophies.includes(id); return el("div", { class: "ml-trophy" + (got ? " got" : ""), id: "ml-tr-" + id, title: how }, el("span", { class: "ml-ti" }, got ? icon : "🔒"), el("b", {}, name), el("small", {}, how)); })));
    body.append(el("p", { class: "ml-intro" }, `${allLessons().length} tutorials in four levels. Master each one: do every step in the simulator (each is checked for you), then answer the questions. Practice tutorials give new goals on the same simulators; Build challenges ask you to make a real machine on the Build bench. Every step earns XP, and milestones earn trophies.`), case_);
    const cols = el("div", { class: "ml-levels" });
    for (const [lv, name, desc] of LEVELS) {
      const ls = lessonsAt(lv), m = ls.filter((l) => mastered(l.id)).length;
      const next = ls.find((l) => !mastered(l.id));
      const startL = (l) => go(l.kind === "build" ? "build" : "lesson", l.kind === "build" ? { challenge: l.id } : { id: l.id, from: "tut" });
      const col = el("section", { class: "ml-col ml-" + lv },
        el("h3", {}, name, el("span", { class: "ml-badge" + (m === ls.length ? " full" : "") }, m === ls.length ? "★ Level mastered" : `${m} / ${ls.length}`)),
        el("p", {}, desc),
        el("div", { class: "ml-bar" }, el("i", { style: { width: (100 * m) / ls.length + "%" } })),
        next ? el("button", { class: "btn primary", id: "ml-next-" + lv, onclick: () => startL(next) }, (m ? "Continue: " : "Start: ") + next.title) : el("p", { class: "ml-done" }, "Every lesson here is mastered."));
      ls.forEach((l, i) => {
        const d = prog.done[l.id];
        const st = mastered(l.id) ? "★" : d ? "…" : String(i + 1);
        col.append(el("button", { class: "ml-li" + (mastered(l.id) ? " ok" : ""), id: "ml-li-" + l.id, onclick: () => startL(l) },
          el("span", { class: "ml-n" }, st), el("span", {}, el("b", {}, l.title), el("small", {}, (l.kind === "build" ? "Build · " : l.kind === "practice" ? "Practice · " : "") + l.tag + (xpOf(l) ? ` · ${xpOf(l)} XP` : "")))));
      });
      cols.append(col);
    }
    body.append(cols);
    if (arg.trophies) setTimeout(() => case_.scrollIntoView({ block: "start" }), 50);
  }
  // ---------------------------------------------------------------- the formula sheet
  function renderFormulas(body) {
    const row = (cells, id) => el("tr", {}, ...cells.map((c, i) => el(i ? "td" : "th", { html: subHtml(c) })), id ? el("td", {}, el("button", { class: "btn", onclick: () => go("lesson", { id }) }, "Try it")) : el("td"));
    const table = (head, rows) => el("table", { class: "ml-ftab" }, el("tr", {}, ...head.map((h) => el("th", {}, h)), el("th")), ...rows.map(([c, id]) => row(c, id)));
    body.append(el("div", { class: "ml-formulas", id: "ml-formulas" },
      el("h2", {}, "Formula sheet"),
      el("h3", {}, "1 · The six simple machines and moments"),
      el("p", { html: subHtml("Simple machines trade force for distance. <b>Lever family:</b> levers, the wheel and axle, and pulleys. <b>Inclined plane family:</b> the inclined plane, the wedge and the screw.") }),
      table(["Machine", "Key idea", "IMA"], [
        [["Lever (1st, 2nd, 3rd class)", "Class set by where the Fulcrum, Effort (F_E) and Resistance (F_R) sit. Moment τ = d × F. Static equilibrium: ΣCCW = ΣCW, d_E × F_E = d_R × F_R", "d_E ÷ d_R"], "lever1"],
        [["Wheel and axle", "A lever turning 360° about a centre fulcrum. Effort on the wheel gains force; on the axle gains speed", "d_wheel ÷ d_axle (effort on wheel)"], "wheelaxle"],
        [["Fixed pulley", "Changes the direction of the force only", "1"], "pulleyFixed"],
        [["Movable pulley, block and tackle", "Multiplies force by the number of supporting strands", "number of supporting strands"], "tackle"],
        [["Inclined plane", "Trades a longer ramp L for less force against the height H", "L ÷ H"], "incline"],
        [["Wedge", "Two inclined planes back to back that split or separate; friction is high", "L ÷ T"], "wedge"],
        [["Screw", "An inclined plane wrapped round a cylinder. pitch = 1 ÷ TPI (20 TPI: 1/20 in); C = π d", "C ÷ pitch"], "screw"],
      ]),
      el("h3", {}, "2 · Mechanical advantage and efficiency"),
      table(["Metric", "Formula", "What it tells you"], [
        [["Ideal Mechanical Advantage", "IMA = D_E ÷ D_R", "Advantage from geometry alone (distance effort moves ÷ distance resistance moves), with no friction"], "efficiency"],
        [["Actual Mechanical Advantage", "AMA = F_R ÷ F_E", "Real force multiplication, measured with force sensors or scales"], "efficiency"],
        [["Efficiency", "(AMA ÷ IMA) × 100 %", "How much input work becomes useful output work. Always less than 100 %"], "efficiency"],
      ]),
      el("h3", {}, "3 · Gears, gear trains and sprockets"),
      table(["Idea", "Formula", "Notes"], [
        [["Gear ratio", "GR = n_out ÷ n_in = d_out ÷ d_in = ω_in ÷ ω_out = τ_out ÷ τ_in", "n teeth, d diameter, ω angular velocity, τ torque"], "gears"],
        [["Speed vs. torque", "GR > 1: slower, more torque · GR < 1: faster, less torque", "Small driver on a big driven gear reduces speed"], "gears"],
        [["Simple gear train", "GR = n_last ÷ n_first", "Gears between are idlers: they reverse direction without changing GR"], "idler"],
        [["Compound gear train", "GR_total = GR_1 × GR_2", "Gears locked on one axle share the same ω: huge ratios in a small space"], "train"],
        [["Chain and sprocket", "GR = n_out ÷ n_in", "Teeth stop slipping; driver and driven turn the same way (meshed spur gears turn opposite ways)"], "chain"],
        [["Belt and pulley", "GR = d_out ÷ d_in", "Rely on friction, run quieter, and slip under overload to protect motors"], "belt"],
      ]),
      el("h3", {}, "4 · Motion conversion"),
      el("p", {}, "Rotary: round and round. Linear: one way in a straight line. Reciprocating: back and forth in a straight line. Oscillating: back and forth along an arc."),
      table(["Mechanism", "Converts", "Used in"], [
        [["Rack and pinion", "rotary → linear", "Car steering, linear slides"], "rack"],
        [["Bevel gears", "rotary → rotary between perpendicular, intersecting shafts (90°)", "Hand drills, differentials"], "bevel"],
        [["Worm and wheel", "rotary → slow rotary at 90°; massive reduction in one stage; self-locking", "Gates, lifts, tuning pegs"], "worm"],
        [["Cam and follower", "rotary → programmed reciprocating", "Engine valves, automata"], "cam"],
        [["Crank and slider", "rotary ↔ straight-line reciprocating", "Engine pistons, pumps"], "crank"],
        [["Four-bar linkage", "rotary → oscillating", "Wipers, pump jacks"], "linkage"],
      ])));
  }
  // ---------------------------------------------------------------- one lesson (a principle or a practice tutorial)
  function renderLesson(body, arg) {
    const p = lessonOf(arg.id);
    const S = { ...freshState(p), ...(p.set || {}) };
    const Q = quizzes(p);
    const d = (prog.done[p.id] = prog.done[p.id] || { steps: p.steps.map(() => false), qn: 0, mastered: false });
    if (d.qn == null) d.qn = d.quiz ? 1 : 0;
    if (d.steps.length !== p.steps.length) d.steps = p.steps.map((_, i) => !!d.steps[i]);
    let playing = true, t = 0, last = performance.now();
    const cv = el("canvas", { class: "ml-canvas", width: 900, height: 520, id: "ml-canvas" });
    const side = el("div", { class: "ml-side" });
    const order = arg.from === "tut" ? allLessons().filter((l) => l.kind !== "build").sort((a, b) => LEVELS.findIndex((x) => x[0] === a.level) - LEVELS.findIndex((x) => x[0] === b.level)).map((l) => l.id) : PRINCIPLES.map((q) => q.id);
    const at = order.indexOf(p.id);
    const bringable = !(p.id === "motion" ? false : !(p.build && preset(p.build, S)) && !principleModel(p.base || p.id, S).length);
    body.append(el("div", { class: "ml-lesson" },
      el("div", { class: "ml-stagecol" },
        el("div", { class: "ml-stagebar" },
          el("button", { class: "btn", onclick: () => go(arg.from === "tut" ? "tutorials" : "learn") }, "← " + (arg.from === "tut" ? "Tutorials" : "Principles")),
          el("h2", {}, p.title, el("small", {}, " · " + LEVELS.find((l) => l[0] === p.level)[1] + (p.practice ? " practice" : ""))),
          p.family ? chip(FAMILIES[p.family], "fam") : null, p.motion ? chip(p.motion, "mot") : null,
          el("span", { class: "ml-sp" }),
          el("button", { class: "btn", id: "ml-play", onclick: (e) => { playing = !playing; e.currentTarget.textContent = playing ? "❚❚ Pause" : "▶ Play"; } }, "❚❚ Pause"),
          el("button", { class: "btn", onclick: () => { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, freshState(p), p.set || {}); renderSide(); } }, "Reset"),
          ...(p.build && preset(p.build, S) ? [el("button", { class: "btn", id: "ml-buildit", title: "Open this set-up on the Build bench, to change and extend it", onclick: () => go("build", { preset: p.build, S: { ...S } }) }, "Build it")] : []),
          bringable ? el("button", { class: "btn primary", id: "ml-bring", title: "Put a model of this machine in your JumpStart design", onclick: () => bringPrinciple(p, S) }, "Bring into JumpStart") : null),
        cv,
        el("div", { class: "ml-nav" },
          at > 0 ? el("button", { class: "btn", onclick: () => go("lesson", { id: order[at - 1], from: arg.from }) }, "← " + lessonOf(order[at - 1]).title) : el("span"),
          at >= 0 && at < order.length - 1 ? el("button", { class: "btn", id: "ml-nextlesson", onclick: () => go("lesson", { id: order[at + 1], from: arg.from }) }, lessonOf(order[at + 1]).title + " →") : el("span"))),
      side));
    const sliders = new Map();
    function renderSide() {
      side.innerHTML = "";
      side.append(el("section", { class: "ml-idea" }, el("p", { html: subHtml(p.idea) }), el("div", { class: "ml-formula", html: subHtml(p.formula) }), el("p", { class: "ml-ex" }, el("b", {}, "You see it in: "), p.examples)));
      const ctr = el("section", { class: "ml-ctrls" }, el("h4", {}, "Try it"));
      for (const q of p.params) {
        if (q.type === "toggle") {
          ctr.append(el("label", { class: "ml-tog" }, el("input", { type: "checkbox", id: "ml-p-" + q.k, checked: !!S[q.k], onchange: (e) => { S[q.k] = e.target.checked ? 1 : 0; } }), el("span", { html: subHtml(q.label) })));
        } else if (q.type === "choice") {
          ctr.append(el("div", { class: "ml-row" }, el("span", { html: subHtml(q.label) })), el("div", { class: "seg ml-choice", id: "ml-p-" + q.k }, ...q.options.map(([v, n]) => el("button", { "aria-pressed": S[q.k] === v ? "true" : "false", "data-v": v, onclick: (e) => { S[q.k] = v; e.currentTarget.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false")); } }, n))));
        } else {
          const out = el("output", {}, fmt(S[q.k]) + (q.unit ? " " + q.unit : ""));
          const inp = el("input", { type: "range", id: "ml-p-" + q.k, min: q.min, max: q.max, step: q.step, value: S[q.k], "aria-label": q.label.replace(/_/g, " "), oninput: (e) => { S[q.k] = +e.target.value; out.textContent = fmt(S[q.k]) + (q.unit ? " " + q.unit : ""); } });
          sliders.set(q.k, inp);
          ctr.append(el("div", { class: "ml-row" }, el("span", { html: subHtml(q.label) }), out), inp);
        }
      }
      side.append(ctr);
      const stepsBox = el("section", { class: "ml-steps", id: "ml-steps" }, el("h4", {}, "Steps to master it"));
      p.steps.forEach((s, i) => stepsBox.append(el("div", { class: "ml-step" + (d.steps[i] ? " ok" : ""), "data-i": i }, el("span", { class: "ml-tick" }, d.steps[i] ? "✓" : String(i + 1)), el("span", { html: subHtml(s.do) }))));
      side.append(stepsBox);
      const qz = el("section", { class: "ml-quiz", id: "ml-quiz" });
      side.append(qz);
      renderQuiz(qz);
    }
    function renderQuiz(qz) {
      qz.innerHTML = "";
      const ready = d.steps.every(Boolean);
      qz.append(el("h4", {}, "Check your understanding" + (Q.length > 1 ? ` (${Math.min(d.qn + 1, Q.length)} of ${Q.length})` : "")));
      if (!ready && !d.qn) { qz.append(el("p", { class: "ml-lock" }, "Finish the steps above to unlock the questions.")); return; }
      for (let i = 0; i < Math.min(d.qn, Q.length); i++) qz.append(el("p", { class: "ml-why", html: "✓ " + subHtml(Q[i].why) }));
      if (d.qn < Q.length) {
        const q = Q[d.qn];
        qz.append(el("p", { html: subHtml(q.q) }));
        q.a.forEach((a, i) => qz.append(el("button", { class: "ml-ans", "data-i": i, html: subHtml(a), onclick: (e) => {
          if (i === q.ok) {
            d.qn++; xpPop(15, e.currentTarget);
            if (d.qn >= Q.length && d.steps.every(Boolean)) { d.mastered = true; renderQuiz(qz); celebrate(); }
            else renderQuiz(qz);
            award();
          } else { e.currentTarget.classList.add("no"); qz.querySelector(".ml-why.no")?.remove(); qz.append(el("p", { class: "ml-why no" }, "Not quite. Think about it, watch the simulator, and try again.")); }
        } })));
      } else if (d.mastered) qz.append(el("p", { class: "ml-master" }, "★ Mastered!"));
    }
    function celebrate() { pop("★ Mastered: " + p.title, `+${Math.round(BONUS[p.level])} XP bonus. On to the next one?`); }
    renderSide();
    const g = cv.getContext("2d");
    const frame = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (playing) t += dt;
      let R;
      try { R = p.calc(S); p.draw(g, S, R, t); } catch (e) { R = {}; }
      const i = d.steps.findIndex((x) => !x);
      if (i >= 0) {
        let ok = false; try { ok = !!p.steps[i].check(S, R); } catch (e) {}
        if (ok) {
          d.steps[i] = true;
          const row = side.querySelector(`.ml-step[data-i="${i}"]`);
          if (row) { row.classList.add("ok"); row.querySelector(".ml-tick").textContent = "✓"; xpPop(10, row); }
          if (d.steps.every(Boolean)) { if (d.qn >= Q.length && !d.mastered) { d.mastered = true; celebrate(); } renderQuiz(side.querySelector("#ml-quiz")); }
          award();
        }
        side.querySelectorAll(".ml-step").forEach((r) => r.classList.toggle("cur", +r.dataset.i === d.steps.findIndex((x) => !x)));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    app.mechlab._set = (k, v) => { S[k] = v; const s = sliders.get(k); if (s) { s.value = v; s.dispatchEvent(new Event("input")); } };
    app.mechlab._state = () => ({ S, R: p.calc(S), d, Q });
  }
  const fmt = (v) => (typeof v === "number" ? (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100) : v);

  // ---------------------------------------------------------------- the Build bench
  function renderBuild(body, arg = {}) {
    if (arg.preset) { const pr = preset(arg.preset, arg.S || {}); if (pr) { bench.parts = pr.parts; bench.belts = pr.belts; } }
    const ch = arg.challenge ? BUILD_CHALLENGES.find((c) => c.id === arg.challenge) : null;
    const s = 2; // px per mm
    const cv = el("canvas", { class: "ml-bench", width: 1000, height: 600, id: "ml-bench" });
    const side = el("div", { class: "ml-side" });
    let sel = null, beltFrom = null, drag = null, playing = true, last = performance.now();
    const ang = new Map(), rackOff = new Map(), lift = new Map();
    const P = (o) => ({ id: uid("p"), layer: 0, x: 0, y: 0, ...o });
    const toScr = (x, y) => [500 + x * s, 300 - y * s];
    const toMM = (px, py) => [(px - 500) / s, (300 - py) / s];
    const tools = el("div", { class: "ml-palette" },
      el("b", {}, "Add"),
      ...[["motor", "Motor"], ["crank", "Hand crank"], ["gear", "Gear"], ["pulley", "Pulley"], ["sprocket", "Sprocket"], ["rack", "Rack"], ["winch", "Winch + load"]].map(([t, n]) => el("button", { class: "btn", id: "ml-add-" + t, onclick: () => addPart(t) }, n)),
      el("button", { class: "btn", id: "ml-belt", title: "Join two pulleys (a belt) or two sprockets (a chain): click this, then the two wheels", onclick: () => { beltFrom = "pick"; hint("Click the first pulley or sprocket."); } }, "Belt / chain"),
      el("span", { class: "ml-sp" }),
      el("button", { class: "btn", onclick: () => { bench.parts = []; bench.belts = []; sel = null; renderSideB(); } }, "Clear"),
      el("button", { class: "btn", id: "ml-bplay", onclick: (e) => { playing = !playing; e.currentTarget.textContent = playing ? "❚❚ Pause" : "▶ Run"; } }, "❚❚ Pause"),
      el("button", { class: "btn primary", id: "ml-bring-bench", title: "Put this machine in your JumpStart design: gears, pulleys, axles, a base plate, and joints for a motion study", onclick: () => bringBench() }, "Bring into JumpStart"));
    const status = el("div", { class: "ml-status", id: "ml-status" });
    body.append(el("div", { class: "ml-lesson" }, el("div", { class: "ml-stagecol" }, ch ? el("div", { class: "ml-chal" }, el("b", {}, ch.title + ": "), ch.idea, el("span", { class: "ml-chal-ok", id: "ml-chal-ok" }, mastered(ch.id) ? " ★ Done" : "")) : null, tools, cv, status), side));
    function hint(t) { status.dataset.hint = t; }
    function addPart(type) {
      const base = { motor: { rpm: 30, torque: 0.5, layer: 1 }, crank: { rpm: 30, force: 50, arm: 100, layer: 1 }, gear: { z: 20 }, pulley: { r: 30 }, sprocket: { z: 18 }, rack: { len: 200 }, winch: { drum: 10, load: 200, layer: 1 } }[type];
      // a free spot near the middle
      let x = -150 + (bench.parts.length % 6) * 55, y = 80 - Math.floor(bench.parts.length / 6) * 60;
      const p = P({ type, x, y, ...base });
      bench.parts.push(p); sel = p.id; renderSideB();
    }
    function hit(mx, my) {
      for (let i = bench.parts.length - 1; i >= 0; i--) {
        const p = bench.parts[i];
        if (p.type === "rack") { if (Math.abs(mx - p.x) < p.len / 2 && my < p.y + 4 && my > p.y - 16) return p; continue; }
        const r = p.type === "motor" ? 14 : p.type === "crank" ? 10 : solveBench({ parts: [p], belts: [] }).radius(p) + 3;
        if (Math.hypot(mx - p.x, my - p.y) < Math.max(r, 8)) return p;
      }
      return null;
    }
    const pt = (e) => { const r = cv.getBoundingClientRect(); return toMM(((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 600); };
    cv.addEventListener("pointerdown", (e) => {
      const [mx, my] = pt(e);
      const p = hit(mx, my);
      if (beltFrom) {
        if (p && (p.type === "pulley" || p.type === "sprocket")) {
          if (beltFrom === "pick") { beltFrom = p.id; hint("Now click the second one."); }
          else if (beltFrom !== p.id) { const a = bench.parts.find((q) => q.id === beltFrom); if (a && a.type === p.type) bench.belts.push({ id: uid("b"), a: beltFrom, b: p.id, crossed: false }); else hint("A belt joins two pulleys; a chain joins two sprockets."); beltFrom = null; renderSideB(); }
        } else { beltFrom = null; hint(""); }
        return;
      }
      sel = p ? p.id : null;
      if (p) { drag = { p, dx: mx - p.x, dy: my - p.y }; cv.setPointerCapture(e.pointerId); }
      renderSideB();
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const [mx, my] = pt(e);
      let x = mx - drag.dx, y = my - drag.dy;
      const p = drag.p, R0 = solveBench(bench), rad = (q) => R0.radius(q);
      // snap: onto an axle, then into mesh with a gear of the same layer, then onto a rack
      let snapped = false;
      for (const q of bench.parts) {
        if (q === p || q.type === "rack") continue;
        if (Math.hypot(q.x - x, q.y - y) < 6) { x = q.x; y = q.y; snapped = true; if (p.type === "gear" && q.type === "gear" && (q.layer || 0) === (p.layer || 0)) p.layer = (q.layer || 0) ? 0 : 1; break; }
      }
      if (!snapped && p.type === "gear") {
        for (const q of bench.parts) {
          if (q === p || q.type !== "gear" || (q.layer || 0) !== (p.layer || 0)) continue;
          const want = rad(p) + rad(q), d = Math.hypot(x - q.x, y - q.y);
          if (Math.abs(d - want) < 9 && d > 0.1) { x = q.x + ((x - q.x) / d) * want; y = q.y + ((y - q.y) / d) * want; snapped = true; break; }
        }
        if (!snapped) for (const r of bench.parts.filter((q) => q.type === "rack" && (q.layer || 0) === (p.layer || 0))) {
          if (Math.abs(x - r.x) > r.len / 2) continue;
          if (Math.abs(y - rad(p) - r.y) < 9) { y = r.y + rad(p); snapped = true; } else if (Math.abs(y + rad(p) - r.y) < 9) { y = r.y - rad(p); snapped = true; }
        }
      }
      // anything sharing the axle moves with it
      const mates = bench.parts.filter((q) => q !== p && q.type !== "rack" && p.type !== "rack" && Math.hypot(q.x - p.x, q.y - p.y) < 0.6);
      const dx = x - p.x, dy = y - p.y;
      p.x = +x.toFixed(3); p.y = +y.toFixed(3);
      if (!snapped) for (const q of mates) { q.x = +(q.x + dx).toFixed(3); q.y = +(q.y + dy).toFixed(3); }
    });
    cv.addEventListener("pointerup", () => { if (drag) { drag = null; renderSideB(); } });
    function renderSideB() {
      side.innerHTML = "";
      const p = bench.parts.find((q) => q.id === sel);
      const R = solveBench(bench);
      if (!p) {
        side.append(el("section", { class: "ml-idea" }, el("h4", {}, "The Build bench"),
          el("p", {}, "Add a motor (or a hand crank), put a gear on its axle by dragging it onto the motor, then drag more gears beside it: they snap into mesh. Gears have two layers (Front and Back): put a small and a big gear on the same axle, one on each layer, to make a compound train. Belts join pulleys; chains join sprockets."),
          el("p", {}, "Run it to see speeds and directions. Click a part to change it.")));
        if (bench.belts.length) {
          const bx = el("section", { class: "ml-ctrls" }, el("h4", {}, "Belts and chains"));
          bench.belts.forEach((b, i) => bx.append(el("div", { class: "ml-row" }, el("span", {}, (bench.parts.find((q) => q.id === b.a)?.type === "sprocket" ? "Chain " : "Belt ") + (i + 1)),
            bench.parts.find((q) => q.id === b.a)?.type === "sprocket" ? el("small", {}, "same direction, no slip") : el("label", { class: "ml-tog" }, el("input", { type: "checkbox", checked: b.crossed, onchange: (e) => { b.crossed = e.target.checked; } }), "crossed"),
            el("button", { class: "btn", onclick: () => { bench.belts.splice(i, 1); renderSideB(); } }, "Remove"))));
          side.append(bx);
        }
        return;
      }
      const sec = el("section", { class: "ml-ctrls" }, el("h4", {}, { motor: "Motor", crank: "Hand crank", gear: "Gear", pulley: "Pulley", sprocket: "Sprocket", rack: "Rack", winch: "Winch and load" }[p.type]));
      const num = (k, label, min, max, step, unit) => { const out = el("output", {}, p[k] + (unit ? " " + unit : "")); sec.append(el("div", { class: "ml-row" }, el("span", {}, label), out), el("input", { type: "range", id: "ml-b-" + k, min, max, step, value: p[k], oninput: (e) => { p[k] = +e.target.value; out.textContent = p[k] + (unit ? " " + unit : ""); } })); };
      if (p.type === "gear" || p.type === "sprocket") num("z", "Teeth", 8, 60, 1, "");
      if (p.type === "pulley") num("r", "Radius", 10, 80, 1, "mm");
      if (p.type === "motor") { num("rpm", "Speed", 5, 300, 5, "rpm"); num("torque", "Strength (torque)", 0.1, 5, 0.1, "N·m"); }
      if (p.type === "crank") { num("rpm", "Turning speed", 5, 120, 5, "rpm"); num("force", "Your push", 10, 300, 10, "N"); num("arm", "Handle length", 30, 300, 10, "mm"); }
      if (p.type === "rack") num("len", "Length", 60, 400, 10, "mm");
      if (p.type === "winch") { num("drum", "Drum radius", 4, 40, 1, "mm"); num("load", "Load", 20, 2000, 10, "N"); }
      if (p.type === "motor" || p.type === "crank") sec.append(el("label", { class: "ml-tog" }, el("input", { type: "checkbox", checked: p.dir === -1, onchange: (e) => { p.dir = e.target.checked ? -1 : 1; } }), "Turn the other way"));
      if (p.type !== "motor" && p.type !== "crank") sec.append(el("div", { class: "ml-row" }, el("span", {}, "Layer"), el("div", { class: "seg", id: "ml-b-layer" }, ...[[0, "Front"], [1, "Back"]].map(([v, n]) => el("button", { "aria-pressed": (p.layer || 0) === v ? "true" : "false", onclick: () => { p.layer = v; renderSideB(); } }, n)))));
      const w = R.omega.get(p.id);
      if (w != null && R.w0) sec.append(el("p", { class: "ml-info" }, `Turns at ${(Math.abs(w) * 60 / (2 * Math.PI)).toFixed(1)} rpm, ${w * R.w0 >= 0 ? "the same way as" : "the opposite way to"} the driver (ratio ${Math.abs(R.w0 / (w || 1e-9)).toFixed(2)} : 1).`));
      sec.append(el("div", { class: "ml-row" }, el("button", { class: "btn", onclick: () => { const c = { ...p, id: uid("p"), x: p.x + 30, y: p.y - 30 }; bench.parts.push(c); sel = c.id; renderSideB(); } }, "Copy"), el("button", { class: "btn", id: "ml-b-del", onclick: () => { bench.parts = bench.parts.filter((q) => q !== p); bench.belts = bench.belts.filter((b) => b.a !== p.id && b.b !== p.id); sel = null; renderSideB(); } }, "Delete")));
      side.append(sec);
    }
    renderSideB();
    const g = cv.getContext("2d");
    const frame = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const R = solveBench(bench);
      if (playing && R.status === "running") {
        for (const p of bench.parts) if (p.type !== "rack") ang.set(p.id, (ang.get(p.id) || 0) + (R.omega.get(p.id) || 0) * dt);
        for (const r of R.racks) rackOff.set(r.id, ((rackOff.get(r.id) || 0) + r.v * dt) % 1e6);
        for (const w of R.winches) lift.set(w.id, Math.max(-60, Math.min(60, (lift.get(w.id) || 0) + (w.lifts ? w.v : 0) * dt * 0.5)));
      }
      drawBench(g, R);
      const msg = R.status === "idle" ? "Add a motor or a hand crank to drive the machine." : R.status === "jammed" ? "Jammed: " + R.jam + "." : R.status === "stalled" ? "Stalled: " + R.stall + "." : R.status === "slipping" ? "Belt slipping: the load is too much, so the belt slips instead of stalling the motor (that protects it). " + R.stall.slice(5).replace(/^The winch/, "The winch still") + "." : "Running.";
      status.textContent = (status.dataset.hint ? status.dataset.hint + "  ·  " : "") + msg + (R.notes.length ? "  " + R.notes.join(" ") : "");
      status.className = "ml-status " + R.status;
      if (ch && !mastered(ch.id)) {
        let ok = false; try { ok = ch.check(bench, R); } catch (e) {}
        if (ok) { prog.done[ch.id] = { mastered: true, steps: [], qn: 0 }; award(); pop("★ Challenge done: " + ch.title, `+${Math.round(BONUS[ch.level] * 1.5)} XP`); const o = root.querySelector("#ml-chal-ok"); if (o) o.textContent = " ★ Done! Challenge mastered."; }
      }
      raf = requestAnimationFrame(frame);
    };
    function drawBench(g, R) {
      g.fillStyle = "#f7f9fc"; g.fillRect(0, 0, 1000, 600);
      g.strokeStyle = "rgba(120,130,150,.16)"; g.lineWidth = 1;
      for (let x = 0; x <= 1000; x += 20) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 600); g.stroke(); }
      for (let y = 0; y <= 600; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(1000, y); g.stroke(); }
      // belts under everything
      for (const b of bench.belts) {
        const a = bench.parts.find((q) => q.id === b.a), c = bench.parts.find((q) => q.id === b.b);
        if (!a || !c) continue;
        const [x1, y1] = toScr(a.x, a.y), [x2, y2] = toScr(c.x, c.y);
        drawBelt(g, x1, y1, R.radius(a) * s + 3, x2, y2, R.radius(c) * s + 3, b.crossed, a.type === "sprocket");
      }
      const order = [...bench.parts].sort((p, q) => (q.layer || 0) - (p.layer || 0));
      for (const p of order) {
        const [x, y] = toScr(p.x, p.y), a = -(ang.get(p.id) || 0), back = (p.layer || 0) === 1;
        if (p.type === "gear") gearShape(g, x, y, R.radius(p) * s, p.z, a, back ? COLORS.gear2 : COLORS.gear1, { alpha: back ? 0.78 : 1 });
        else if (p.type === "sprocket") gearShape(g, x, y, R.radius(p) * s, p.z, a, "#aab4c4", { alpha: back ? 0.8 : 1 });
        else if (p.type === "pulley") { g.fillStyle = back ? "rgba(207,214,226,.8)" : "#cfd6e2"; g.strokeStyle = "#5f6b7d"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, p.r * s, 0, Math.PI * 2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * p.r * s * 0.9, y + Math.sin(a) * p.r * s * 0.9); g.stroke(); }
        else if (p.type === "winch") {
          const ly = (lift.get(p.id) || 0);
          g.strokeStyle = "#6b4a2a"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + p.drum * s, y); g.lineTo(x + p.drum * s, y + 150 - ly * s); g.stroke();
          g.fillStyle = "#e8833a"; g.fillRect(x + p.drum * s - 26, y + 150 - ly * s, 52, 40); g.fillStyle = "#fff"; g.font = "bold 12px system-ui"; g.textAlign = "center"; g.fillText(p.load + " N", x + p.drum * s, y + 174 - ly * s); g.textAlign = "left";
          g.fillStyle = "#c8925a"; g.strokeStyle = "#8f5f33"; g.beginPath(); g.arc(x, y, p.drum * s, 0, Math.PI * 2); g.fill(); g.stroke();
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * p.drum * s, y + Math.sin(a) * p.drum * s); g.stroke();
        } else if (p.type === "rack") {
          const off = (rackOff.get(p.id) || 0) * s, pitch = Math.PI * M * s, L = p.len * s;
          g.save(); g.beginPath(); g.rect(x - L / 2 - 40, y - 40, L + 80, 80); g.clip();
          g.translate(off % (L), 0);
          g.fillStyle = back ? "rgba(79,134,217,.8)" : COLORS.gear2; g.strokeStyle = "rgba(0,0,0,.4)";
          const below = p._above === false;
          const yt = below ? y + M * s : y - M * s, yb = below ? y - 1.25 * M * s : y + 1.25 * M * s;
          g.fillRect(x - L / 2, below ? yb - 16 : yb, L, 16);
          for (let tx = x - L / 2; tx < x + L / 2 - pitch / 2; tx += pitch) { g.beginPath(); g.moveTo(tx, yb); g.lineTo(tx + pitch * 0.22, yt); g.lineTo(tx + pitch * 0.5, yt); g.lineTo(tx + pitch * 0.72, yb); g.closePath(); g.fill(); g.stroke(); }
          g.restore();
        } else if (p.type === "motor") { g.fillStyle = "#4f5868"; g.fillRect(x - 28, y - 22, 56, 44); g.fillStyle = "#fff"; g.font = "bold 13px system-ui"; g.textAlign = "center"; g.fillText("M " + p.rpm, x, y - 4); g.font = "11px system-ui"; g.fillText(p.torque + " N·m", x, y + 12); g.textAlign = "left"; }
        else if (p.type === "crank") { g.strokeStyle = "#8f5f33"; g.lineWidth = 8; const L = Math.min(80, p.arm / 2); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); g.fillStyle = "#c8925a"; g.beginPath(); g.arc(x + Math.cos(a) * L, y + Math.sin(a) * L, 8, 0, Math.PI * 2); g.fill(); }
        if (p.id === sel) { g.strokeStyle = "#e8a317"; g.lineWidth = 2; g.setLineDash([5, 4]); const r = p.type === "rack" ? 0 : (p.type === "motor" ? 34 : R.radius(p) * s + 8); if (r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); } else g.strokeRect(x - p.len * s / 2 - 4, y - 14, p.len * s + 8, 34); g.setLineDash([]); }
      }
      // speeds at each axle, with a turning arrow
      if (R.status === "running") for (const a of R.axles) {
        if (!a.w) continue;
        const [x, y] = toScr(a.x, a.y), rmax = Math.max(...a.parts.map((p) => R.radius(p))) * s;
        spinArrow(g, x, y, rmax + 14, a.w > 0 ? -1 : 1, "rgba(31,111,224,.8)");
        const txt = (Math.abs(a.w) * 60 / (2 * Math.PI)).toFixed(1) + " rpm";
        g.font = "bold 12px system-ui"; const tw = g.measureText(txt).width + 8; g.fillStyle = "rgba(255,255,255,.9)"; g.fillRect(x - tw / 2, y - rmax - 40, tw, 18); g.fillStyle = "#1f4fa8"; g.textAlign = "center"; g.fillText(txt, x, y - rmax - 27); g.textAlign = "left";
      }
      for (const r of R.racks) if (r.v) { const p = bench.parts.find((q) => q.id === r.id), [x, y] = toScr(p.x, p.y); g.fillStyle = "#1f4fa8"; g.font = "bold 12px system-ui"; g.fillText(Math.abs(r.v).toFixed(1) + " mm/s " + (r.v > 0 ? "→" : "←"), x - 40, y + 36); }
      if (R.status === "jammed") { g.fillStyle = "rgba(217,72,15,.12)"; g.fillRect(0, 0, 1000, 600); }
    }
    function drawBelt(g, x1, y1, r1, x2, y2, r2, crossed, chain) {
      const d = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1);
      g.strokeStyle = chain ? "#555" : "#2b2f36"; g.lineWidth = chain ? 5 : 4; if (chain) g.setLineDash([4, 3]);
      if (!crossed) { const b = Math.acos(Math.max(-1, Math.min(1, (r1 - r2) / d))); for (const sg of [1, -1]) { g.beginPath(); g.moveTo(x1 + r1 * Math.cos(a + sg * b), y1 + r1 * Math.sin(a + sg * b)); g.lineTo(x2 + r2 * Math.cos(a + sg * b), y2 + r2 * Math.sin(a + sg * b)); g.stroke(); } g.beginPath(); g.arc(x1, y1, r1, a + b, a - b + Math.PI * 2); g.stroke(); g.beginPath(); g.arc(x2, y2, r2, a - b, a + b); g.stroke(); }
      else { const b = Math.acos(Math.max(-1, Math.min(1, (r1 + r2) / d))); for (const sg of [1, -1]) { g.beginPath(); g.moveTo(x1 + r1 * Math.cos(a + sg * b), y1 + r1 * Math.sin(a + sg * b)); g.lineTo(x2 - r2 * Math.cos(a + sg * b), y2 - r2 * Math.sin(a + sg * b)); g.stroke(); } g.beginPath(); g.arc(x1, y1, r1, a + b, a - b + Math.PI * 2); g.stroke(); g.beginPath(); g.arc(x2, y2, r2, a + b + Math.PI, a - b + Math.PI); g.stroke(); }
      g.setLineDash([]);
    }
    raf = requestAnimationFrame(frame);
    app.mechlab._bench = bench;
    app.mechlab._solve = () => solveBench(bench);
    app.mechlab._renderBench = () => renderSideB();
  }

  // ---------------------------------------------------------------- into the design
  function addToDesign(bodies, joints, label) {
    if (!bodies.length) { app.toast("Nothing to bring in yet."); return; }
    // put it beside what's already there
    let off = 0;
    for (const b of store.doc.bodies) { const e = b.m ? b.m[12] : 0; off = Math.max(off, e + 120); }
    const ids = new Map();
    store.update((doc) => {
      const seq = nextSeq(doc);
      const folder = uid("f");
      doc.folders = doc.folders || [];
      doc.folders.push({ id: folder, name: label, open: true });
      for (const b of bodies) {
        const id = uid("b"); ids.set(b.key, id);
        const m = b.m.slice(); m[12] += off;
        doc.bodies.push({ id, name: b.name, seq, color: b.color || nextColor(), hole: false, hidden: false, m, node: b.node, folder });
      }
      doc.joints = doc.joints || [];
      const jids = new Map(joints.map((j) => [j.key, j.id]));
      for (const j of joints) {
        const o = j.o.slice(); o[0] += off;
        doc.joints.push({ id: j.id, name: (bodies.find((b) => b.key === j.key)?.name || "Joint") + " joint", seq: nextSeq(doc), type: j.type, body: ids.get(j.key), parent: null, o, d: j.d, limited: false, min: j.type === "slider" ? -200 : -180, max: j.type === "slider" ? 200 : 180, ...(j.link ? { link: { to: jids.get(j.link.to), ratio: +j.link.ratio.toFixed(8) } } : {}) });
      }
    }, "MechLab: " + label);
    close();
    app.select && app.select([...ids.values()]);
    setTimeout(() => app.fit && app.fit(), 300);
    app.toast(`${label}: ${bodies.length} parts added${joints.length ? `, with ${joints.length} joints (Simulate → Motion study runs it)` : ""}. Build and design around it.`);
  }
  function bringBench() {
    const R = solveBench(bench);
    const { bodies, joints } = benchBodies(bench, R, "MechLab machine");
    addToDesign(bodies, joints, "MechLab machine");
  }
  function bringPrinciple(p, S) {
    if (p.build && preset(p.build, S)) {
      const pr = preset(p.build, S);
      const R = solveBench(pr);
      const { bodies, joints } = benchBodies(pr, R, p.title);
      return addToDesign(bodies, joints, "MechLab: " + p.title);
    }
    if (p.id === "motion") { const sub = byId(S.mech), SS = S._sub ? S._sub.S : freshState(sub); return bringPrinciple(sub, SS); }
    addToDesign(principleModel(p.base || p.id, S), [], "MechLab: " + p.title);
  }
  const api = { open, close, go: (w, a) => (root ? go(w, a) : open(w, a)), progress: () => prog, xp: () => totalXP(), trophies: () => prog.trophies.slice(), solveBench, preset, counts: () => LEVELS.map(([lv, name, desc]) => ({ lv, name, desc, n: lessonsAt(lv).length })), total: () => allLessons().length };
  return api;
}
