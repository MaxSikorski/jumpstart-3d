// Game Studio: the free asset library. Every asset is made from code (no files to download), so
// games stay small and work offline: 3D models built from simple shapes, 2D sprites drawn on a
// canvas. Each asset says how big it is, what it does when dropped into a game (its behaviours)
// and which modes (2D, 3D) it works in. The same code runs in the editor and in exported games.
// THREE is passed in (the editor's module, or the exported game's built-in copy).

// behaviours an asset gets when dropped in (can be changed in the inspector)
// player, solid, collect, goal, hazard, enemy, mover, spin, ball, scorezone, npc, door, key,
// push, switch, checkpoint, bounce, text, portal
export const CATS = [
  ["chars", "Characters"], ["items", "Items"], ["blocks", "Blocks & platforms"], ["nature", "Nature"],
  ["build", "Buildings"], ["sports", "Sports"], ["vehicles", "Vehicles"], ["goals", "Goals & signs"], ["effects", "Effects"], ["logic", "Logic"], ["shapes", "Shapes"], ["mine", "My assets"],
];

const C = {
  skin: "#f2c8a0", hero: "#3f7fe0", red: "#e0463c", green: "#4cae4f", dkgreen: "#2f7a3a", leaf: "#58b850", wood: "#9a6a3c", dkwood: "#6b4524",
  stone: "#9aa3ad", dkstone: "#6c757f", gold: "#ffcc33", white: "#f4f4f4", black: "#22252a", sand: "#e8d39a", water: "#3ea6e8", lava: "#ff6a1a",
  purple: "#9a5ae0", pink: "#ff7aa8", grass: "#62c14e", dirt: "#8a5a32", sky: "#8fd0ff", brick: "#c4583e", metal: "#b8c2cc", orange: "#ff9a2e",
};

// ------------------------------------------------------------------ 3D helpers
function kit(THREE) {
  const mats = new Map();
  const mat = (color, o = {}) => {
    const k = color + JSON.stringify(o);
    if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.75, metalness: o.m ?? 0.05, flatShading: o.flat ?? true, emissive: o.e || "#000000", emissiveIntensity: o.ei ?? 1, transparent: o.op != null, opacity: o.op ?? 1 }));
    return mats.get(k);
  };
  const add = (g, geo, color, x = 0, y = 0, z = 0, o = {}) => {
    const m = new THREE.Mesh(geo, mat(color, o));
    m.position.set(x, y, z);
    if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
    m.castShadow = o.shadow !== false; m.receiveShadow = true;
    g.add(m); return m;
  };
  const box = (g, w, h, d, c, x, y, z, o) => add(g, new THREE.BoxGeometry(w, h, d), c, x, y, z, o);
  const cyl = (g, r1, r2, h, c, x, y, z, o = {}) => add(g, new THREE.CylinderGeometry(r1, r2, h, o.seg || 12), c, x, y, z, o);
  const sph = (g, r, c, x, y, z, o = {}) => add(g, new THREE.SphereGeometry(r, o.seg || 14, o.seg2 || 10), c, x, y, z, o);
  const cone = (g, r, h, c, x, y, z, o = {}) => add(g, new THREE.ConeGeometry(r, h, o.seg || 10), c, x, y, z, o);
  const tor = (g, r, t, c, x, y, z, o = {}) => add(g, new THREE.TorusGeometry(r, t, 8, o.seg || 18), c, x, y, z, o);
  const ico = (g, r, c, x, y, z, o = {}) => add(g, new THREE.IcosahedronGeometry(r, o.det || 0), c, x, y, z, o);
  const dod = (g, r, c, x, y, z, o = {}) => add(g, new THREE.DodecahedronGeometry(r, 0), c, x, y, z, o);
  const eyes = (g, y, z, sep = 0.12, r = 0.06) => { for (const s of [-1, 1]) { sph(g, r, C.white, s * sep, y, z, { seg: 8, seg2: 6, flat: false }); sph(g, r * 0.55, C.black, s * sep, y, z + r * 0.6, { seg: 8, seg2: 6, flat: false }); } };
  const person = (g, body, o = {}) => {
    const lg = o.legs || "#334a7a";
    for (const s of [-1, 1]) { box(g, 0.2, 0.55, 0.22, lg, s * 0.13, 0.28, 0); box(g, 0.22, 0.12, 0.3, C.black, s * 0.13, 0.06, 0.04); }
    box(g, 0.56, 0.62, 0.32, body, 0, 0.86, 0);
    for (const s of [-1, 1]) { box(g, 0.15, 0.56, 0.18, body, s * 0.36, 0.86, 0); sph(g, 0.09, o.skin || C.skin, s * 0.36, 0.54, 0, { seg: 8, seg2: 6 }); }
    sph(g, 0.27, o.skin || C.skin, 0, 1.43, 0, { flat: false });
    eyes(g, 1.46, 0.22, 0.1, 0.05);
    if (o.hair) { const h = sph(g, 0.285, o.hair, 0, 1.5, -0.03, { flat: false }); h.scale.set(1, 0.72, 1); }
    return g;
  };
  return { mat, add, box, cyl, sph, cone, tor, ico, dod, eyes, person };
}

// ------------------------------------------------------------------ 2D helpers
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const circ = (g, x, y, r, fill, stroke) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.stroke(); } };
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return "#" + ((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, "0"); };
const eyes2 = (g, x, y, s) => { for (const k of [-1, 1]) { circ(g, x + k * s, y, s * 0.55, "#fff"); circ(g, x + k * s + s * 0.15, y, s * 0.28, "#222"); } };
function blockTile(g, W, H, top, side, line) {
  g.fillStyle = side; g.fillRect(0, 0, W, H);
  if (top) { g.fillStyle = top; g.fillRect(0, 0, W, H * 0.28); g.fillStyle = shade(top, 0.8); for (let i = 0; i < 6; i++) g.fillRect(i * W / 6, H * 0.26, W / 12, H * 0.08); }
  g.strokeStyle = line || shade(side, 0.75); g.lineWidth = 3; g.strokeRect(1.5, 1.5, W - 3, H - 3);
}

// ------------------------------------------------------------------ the library
// id: { name, cat, size: [w,h,d] (3D, metres), s2: [w,h] (2D, tiles), b: behaviours, m(K, g, col) builds 3D, d(g, W, H, col) draws 2D,
//       tile: 2D drawing repeats per tile, only: "2d" | "3d", col: default colour }
export const ASSETS = {
  hero: { name: "Hero", cat: "chars", size: [0.8, 1.8, 0.5], s2: [1, 1.4], b: { player: {} }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: C.hero,
    m: (K, g, c) => K.person(g, c, { hair: "#5a3a1e" }),
    d: (g, W, H, c) => { rr(g, W * 0.2, H * 0.36, W * 0.6, H * 0.46, 10); g.fillStyle = c; g.fill(); g.fillStyle = "#334a7a"; g.fillRect(W * 0.26, H * 0.8, W * 0.18, H * 0.2); g.fillRect(W * 0.56, H * 0.8, W * 0.18, H * 0.2); circ(g, W / 2, H * 0.24, W * 0.26, C.skin); g.fillStyle = "#5a3a1e"; g.beginPath(); g.arc(W / 2, H * 0.2, W * 0.27, Math.PI, 0); g.fill(); eyes2(g, W / 2, H * 0.26, W * 0.09); } },
  knight: { name: "Knight", cat: "chars", size: [0.9, 1.9, 0.6], s2: [1, 1.4], b: { player: {} }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: C.metal,
    m: (K, g, c) => { K.person(g, c, { legs: C.dkstone, skin: c }); K.box(g, 0.5, 0.12, 0.08, C.black, 0, 1.46, 0.24); K.cone(g, 0.06, 0.3, C.red, 0, 1.78, 0); K.box(g, 0.08, 0.9, 0.04, C.white, 0.5, 0.95, 0.2); K.box(g, 0.3, 0.06, 0.06, C.gold, 0.5, 0.56, 0.2); return g; },
    d: (g, W, H, c) => { rr(g, W * 0.18, H * 0.36, W * 0.64, H * 0.46, 8); g.fillStyle = c; g.fill(); g.fillStyle = C.dkstone; g.fillRect(W * 0.26, H * 0.8, W * 0.18, H * 0.2); g.fillRect(W * 0.56, H * 0.8, W * 0.18, H * 0.2); circ(g, W / 2, H * 0.24, W * 0.27, c); g.fillStyle = "#222"; g.fillRect(W * 0.3, H * 0.22, W * 0.4, H * 0.05); g.fillStyle = C.red; g.fillRect(W * 0.47, 0, W * 0.06, H * 0.1); } },
  robot: { name: "Robot", cat: "chars", size: [0.8, 1.6, 0.6], s2: [1, 1.3], b: { player: {} }, rig: { hip: 0.5, shoulder: 1.08, armX: 0.36, neck: 1.1 }, col: "#7ec8e3",
    m: (K, g, c) => { for (const s of [-1, 1]) K.cyl(g, 0.1, 0.12, 0.5, C.metal, s * 0.16, 0.25, 0); K.box(g, 0.66, 0.6, 0.5, c, 0, 0.8, 0); K.box(g, 0.5, 0.42, 0.42, c, 0, 1.33, 0); K.box(g, 0.36, 0.12, 0.05, "#1a1a1a", 0, 1.36, 0.22); K.sph(g, 0.04, "#7dfcff", -0.08, 1.36, 0.25, { e: "#7dfcff" }); K.sph(g, 0.04, "#7dfcff", 0.08, 1.36, 0.25, { e: "#7dfcff" }); K.cyl(g, 0.02, 0.02, 0.2, C.metal, 0, 1.64, 0); K.sph(g, 0.05, C.red, 0, 1.76, 0, { e: C.red }); for (const s of [-1, 1]) K.box(g, 0.14, 0.5, 0.16, C.metal, s * 0.42, 0.82, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.metal; g.fillRect(W * 0.28, H * 0.75, W * 0.16, H * 0.25); g.fillRect(W * 0.56, H * 0.75, W * 0.16, H * 0.25); rr(g, W * 0.15, H * 0.4, W * 0.7, H * 0.38, 6); g.fillStyle = c; g.fill(); rr(g, W * 0.22, H * 0.08, W * 0.56, H * 0.3, 6); g.fill(); g.fillStyle = "#1a1a1a"; g.fillRect(W * 0.3, H * 0.18, W * 0.4, H * 0.08); g.fillStyle = "#7dfcff"; g.fillRect(W * 0.34, H * 0.2, W * 0.08, H * 0.04); g.fillRect(W * 0.58, H * 0.2, W * 0.08, H * 0.04); } },
  wizard: { name: "Wizard", cat: "chars", size: [0.9, 2, 0.6], s2: [1, 1.5], b: { npc: { text: "Greetings, traveller!" } }, rig: { hip: 0, shoulder: 1.15, armX: 0.42, armTop: 2.2, neck: 1.12, robe: true }, col: C.purple,
    m: (K, g, c) => { K.cone(g, 0.45, 1.2, c, 0, 0.6, 0, { seg: 12 }); K.sph(g, 0.25, C.skin, 0, 1.35, 0, { flat: false }); K.eyes(g, 1.38, 0.2, 0.09, 0.045); K.cone(g, 0.18, 0.28, C.white, 0, 1.12, 0.12, { rx: Math.PI }); K.cone(g, 0.36, 0.7, c, 0, 1.75, 0); K.cyl(g, 0.38, 0.38, 0.04, c, 0, 1.47, 0, { seg: 16 }); K.cyl(g, 0.03, 0.03, 1.7, C.wood, 0.5, 0.85, 0.1); K.sph(g, 0.08, "#7df9ff", 0.5, 1.72, 0.1, { e: "#3fd0ff" }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.15, H); g.lineTo(W * 0.85, H); g.lineTo(W * 0.6, H * 0.35); g.lineTo(W * 0.4, H * 0.35); g.fill(); circ(g, W / 2, H * 0.32, W * 0.2, C.skin); eyes2(g, W / 2, H * 0.32, W * 0.07); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(W * 0.38, H * 0.4); g.lineTo(W * 0.62, H * 0.4); g.lineTo(W / 2, H * 0.6); g.fill(); g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.22, H * 0.22); g.lineTo(W * 0.78, H * 0.22); g.lineTo(W * 0.55, 0); g.fill(); } },
  villager: { name: "Villager", cat: "chars", size: [0.8, 1.8, 0.5], s2: [1, 1.4], b: { npc: { text: "Hello! Nice day, isn't it?" } }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: "#d98a3a",
    m: (K, g, c) => K.person(g, c, { hair: "#2b1d12", legs: "#5a4632" }),
    d: (g, W, H, c) => { rr(g, W * 0.2, H * 0.36, W * 0.6, H * 0.5, 10); g.fillStyle = c; g.fill(); g.fillStyle = "#5a4632"; g.fillRect(W * 0.28, H * 0.84, W * 0.16, H * 0.16); g.fillRect(W * 0.56, H * 0.84, W * 0.16, H * 0.16); circ(g, W / 2, H * 0.24, W * 0.25, C.skin); eyes2(g, W / 2, H * 0.25, W * 0.08); g.fillStyle = "#2b1d12"; g.beginPath(); g.arc(W / 2, H * 0.19, W * 0.26, Math.PI, 0); g.fill(); } },
  slime: { name: "Slime", cat: "chars", size: [0.9, 0.7, 0.9], s2: [1, 0.8], b: { enemy: { move: "patrol", speed: 1.5, range: 3 } }, rig: { blob: true }, col: "#5ad05a",
    m: (K, g, c) => { const b = K.sph(g, 0.45, c, 0, 0.32, 0, { flat: false, op: 0.92 }); b.scale.set(1, 0.75, 1); K.eyes(g, 0.42, 0.36, 0.13, 0.08); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.05, H); g.quadraticCurveTo(W * 0.05, H * 0.05, W / 2, H * 0.05); g.quadraticCurveTo(W * 0.95, H * 0.05, W * 0.95, H); g.fill(); eyes2(g, W / 2, H * 0.45, W * 0.12); } },
  ghost: { name: "Ghost", cat: "chars", size: [0.8, 1.2, 0.8], s2: [1, 1.2], b: { enemy: { move: "chase", speed: 1.4, range: 7 } }, rig: { float: true }, col: "#e8f0ff",
    m: (K, g, c) => { K.sph(g, 0.4, c, 0, 0.8, 0, { flat: false, op: 0.85 }); K.cyl(g, 0.4, 0.45, 0.6, c, 0, 0.4, 0, { op: 0.85, seg: 16 }); K.eyes(g, 0.88, 0.34, 0.13, 0.07); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.1, H); g.lineTo(W * 0.1, H * 0.45); g.arc(W / 2, H * 0.45, W * 0.4, Math.PI, 0); g.lineTo(W * 0.9, H); for (let i = 4; i >= 0; i--) g.lineTo(W * (0.1 + i * 0.2), H * (i % 2 ? 0.88 : 1)); g.fill(); eyes2(g, W / 2, H * 0.42, W * 0.12); } },
  bat: { name: "Bat", cat: "chars", size: [1.1, 0.5, 0.4], s2: [1.2, 0.7], b: { enemy: { move: "patrol", speed: 2, range: 4, fly: true } }, rig: { wingX: 0.2, wingY: 0, fly: true }, col: "#4a3a5a",
    m: (K, g, c) => { K.sph(g, 0.2, c, 0, 0.25, 0); K.eyes(g, 0.3, 0.16, 0.07, 0.045); for (const s of [-1, 1]) K.cone(g, 0.22, 0.45, c, s * 0.38, 0.25, 0, { rz: s * Math.PI / 2, seg: 3 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H * 0.3); g.lineTo(W * 0.35, H * 0.4); g.lineTo(W * 0.65, H * 0.4); g.lineTo(W, H * 0.3); g.lineTo(W * 0.8, H * 0.8); g.lineTo(W * 0.6, H * 0.6); g.lineTo(W * 0.5, H * 0.9); g.lineTo(W * 0.4, H * 0.6); g.lineTo(W * 0.2, H * 0.8); g.fill(); circ(g, W / 2, H * 0.45, H * 0.3, c); eyes2(g, W / 2, H * 0.42, H * 0.1); } },
  goblin: { name: "Goblin", cat: "chars", size: [0.7, 1.2, 0.5], s2: [1, 1.1], b: { enemy: { move: "chase", speed: 2.2, range: 6 } }, rig: { hip: 0.36, shoulder: 0.74, armX: 0.32, neck: 0.76 }, col: "#6fae3a",
    m: (K, g, c) => { for (const s of [-1, 1]) K.box(g, 0.14, 0.36, 0.16, "#5a3a1e", s * 0.1, 0.18, 0); K.box(g, 0.4, 0.42, 0.26, "#7a5a2a", 0, 0.56, 0); K.sph(g, 0.26, c, 0, 0.98, 0, { flat: false }); for (const s of [-1, 1]) K.cone(g, 0.07, 0.3, c, s * 0.3, 1.02, 0, { rz: -s * Math.PI / 2.3 }); K.eyes(g, 1.02, 0.2, 0.09, 0.05); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#7a5a2a"; rr(g, W * 0.25, H * 0.5, W * 0.5, H * 0.35, 6); g.fill(); g.fillStyle = "#5a3a1e"; g.fillRect(W * 0.3, H * 0.85, W * 0.14, H * 0.15); g.fillRect(W * 0.56, H * 0.85, W * 0.14, H * 0.15); g.fillStyle = c; g.beginPath(); g.moveTo(0, H * 0.25); g.lineTo(W * 0.3, H * 0.3); g.lineTo(W * 0.3, H * 0.4); g.fill(); g.beginPath(); g.moveTo(W, H * 0.25); g.lineTo(W * 0.7, H * 0.3); g.lineTo(W * 0.7, H * 0.4); g.fill(); circ(g, W / 2, H * 0.3, W * 0.24, c); eyes2(g, W / 2, H * 0.3, W * 0.08); } },
  dragon: { name: "Dragon", cat: "chars", size: [2.2, 1.8, 3], s2: [2.4, 1.8], b: { enemy: { move: "patrol", speed: 1, range: 3 } }, rig: { quad: true, hip: 0.5, wingX: 0.5, wingY: 1.0, neck: 1.2, neckZ: 0.8 }, col: "#d23c3c",
    m: (K, g, c) => { const b = K.sph(g, 0.7, c, 0, 0.9, 0); b.scale.set(1, 0.8, 1.4); K.sph(g, 0.4, c, 0, 1.45, 1.05); K.eyes(g, 1.55, 1.38, 0.15, 0.07); for (const s of [-1, 1]) { K.cone(g, 0.08, 0.3, C.white, s * 0.2, 1.85, 0.95); K.cone(g, 0.6, 1.2, shade(c, 0.8), s * 0.9, 1.3, 0, { rz: -s * 1.2, seg: 3 }); K.cyl(g, 0.14, 0.12, 0.5, c, s * 0.4, 0.25, 0.4); K.cyl(g, 0.14, 0.12, 0.5, c, s * 0.4, 0.25, -0.4); } K.cone(g, 0.25, 1.2, c, 0, 0.8, -1.4, { rx: -Math.PI / 2 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W * 0.45, H * 0.6, W * 0.3, H * 0.25, 0, 0, Math.PI * 2); g.fill(); circ(g, W * 0.78, H * 0.35, H * 0.18, c); g.beginPath(); g.moveTo(W * 0.15, H * 0.6); g.lineTo(0, H * 0.4); g.lineTo(W * 0.2, H * 0.5); g.fill(); g.fillStyle = shade(c, 0.8); g.beginPath(); g.moveTo(W * 0.35, H * 0.45); g.lineTo(W * 0.5, 0); g.lineTo(W * 0.6, H * 0.45); g.fill(); g.fillRect(W * 0.3, H * 0.75, W * 0.08, H * 0.25); g.fillRect(W * 0.55, H * 0.75, W * 0.08, H * 0.25); eyes2(g, W * 0.8, H * 0.32, H * 0.06); } },
  cat: { name: "Cat", cat: "chars", size: [0.4, 0.5, 0.8], s2: [1, 0.8], b: { npc: { text: "Meow!" } }, rig: { quad: true, hip: 0.2, neck: 0.38, neckZ: 0.22 }, col: "#e89a4a",
    m: (K, g, c) => { const b = K.sph(g, 0.2, c, 0, 0.3, 0); b.scale.set(1, 0.9, 1.6); K.sph(g, 0.15, c, 0, 0.45, 0.3); for (const s of [-1, 1]) { K.cone(g, 0.05, 0.1, c, s * 0.08, 0.6, 0.3); K.cyl(g, 0.04, 0.04, 0.2, c, s * 0.1, 0.1, 0.18); K.cyl(g, 0.04, 0.04, 0.2, c, s * 0.1, 0.1, -0.18); } K.eyes(g, 0.48, 0.43, 0.06, 0.03); K.cyl(g, 0.03, 0.02, 0.4, c, 0, 0.45, -0.38, { rx: -0.6 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W * 0.45, H * 0.65, W * 0.3, H * 0.2, 0, 0, Math.PI * 2); g.fill(); circ(g, W * 0.75, H * 0.4, H * 0.2, c); g.beginPath(); g.moveTo(W * 0.62, H * 0.3); g.lineTo(W * 0.66, H * 0.08); g.lineTo(W * 0.74, H * 0.25); g.lineTo(W * 0.82, H * 0.08); g.lineTo(W * 0.88, H * 0.3); g.fill(); g.fillRect(W * 0.2, H * 0.75, W * 0.08, H * 0.25); g.fillRect(W * 0.6, H * 0.75, W * 0.08, H * 0.25); eyes2(g, W * 0.75, H * 0.4, H * 0.06); } },

  coin: { name: "Coin", cat: "items", size: [0.6, 0.6, 0.1], s2: [0.6, 0.6], b: { collect: { points: 1 }, spin: { speed: 2 } }, col: C.gold, float: 0.6,
    m: (K, g, c) => { K.cyl(g, 0.3, 0.3, 0.08, c, 0, 0.3, 0, { rx: Math.PI / 2, seg: 20, m: 0.6, r: 0.3, e: "#553300", ei: 0.3 }); K.cyl(g, 0.2, 0.2, 0.1, shade(c, 0.85), 0, 0.3, 0, { rx: Math.PI / 2, seg: 20, m: 0.6, r: 0.3 }); return g; },
    d: (g, W, H, c) => { circ(g, W / 2, H / 2, W * 0.45, c); circ(g, W / 2, H / 2, W * 0.3, shade(c, 0.85)); g.fillStyle = "#fff8"; g.fillRect(W * 0.42, H * 0.25, W * 0.08, H * 0.5); } },
  gem: { name: "Gem", cat: "items", size: [0.5, 0.6, 0.5], s2: [0.6, 0.6], b: { collect: { points: 5 }, spin: { speed: 1.5 } }, col: "#3fd6ff", float: 0.6,
    m: (K, g, c) => { K.add(g, new (K.THREE.OctahedronGeometry)(0.3, 0), c, 0, 0.32, 0, { m: 0.3, r: 0.15, e: c, ei: 0.25 }).scale.set(0.8, 1.1, 0.8); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W / 2, H * 0.05); g.lineTo(W * 0.9, H * 0.4); g.lineTo(W / 2, H * 0.95); g.lineTo(W * 0.1, H * 0.4); g.fill(); g.fillStyle = "#fff6"; g.beginPath(); g.moveTo(W / 2, H * 0.05); g.lineTo(W * 0.62, H * 0.4); g.lineTo(W / 2, H * 0.6); g.lineTo(W * 0.38, H * 0.4); g.fill(); } },
  star: { name: "Star", cat: "items", size: [0.7, 0.7, 0.2], s2: [0.7, 0.7], b: { collect: { points: 10 }, spin: { speed: 2 } }, col: "#ffe14d", float: 0.6,
    m: (K, g, c) => { const s = new K.THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.15 : 0.35, a = (i / 10) * Math.PI * 2 + Math.PI / 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } K.add(g, new K.THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }), c, 0, 0.36, -0.06, { e: c, ei: 0.3 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 10; i++) { const r = (i % 2 ? 0.2 : 0.48) * W, a = (i / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r); } g.fill(); } },
  heart: { name: "Heart (extra life)", cat: "items", size: [0.6, 0.6, 0.3], s2: [0.6, 0.6], b: { collect: { points: 0, life: 1 }, spin: { speed: 1.5 } }, col: "#ff4d6d", float: 0.6,
    m: (K, g, c) => { for (const s of [-1, 1]) K.sph(g, 0.15, c, s * 0.12, 0.42, 0, { flat: false }); K.cone(g, 0.24, 0.32, c, 0, 0.24, 0, { rx: Math.PI, seg: 12 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W / 2, H * 0.9); g.bezierCurveTo(-W * 0.1, H * 0.45, W * 0.2, -H * 0.05, W / 2, H * 0.3); g.bezierCurveTo(W * 0.8, -H * 0.05, W * 1.1, H * 0.45, W / 2, H * 0.9); g.fill(); } },
  key: { name: "Key", cat: "items", size: [0.6, 0.3, 0.1], s2: [0.8, 0.5], b: { key: { color: "gold" }, spin: { speed: 1.5 } }, col: C.gold, float: 0.6,
    m: (K, g, c) => { K.tor(g, 0.1, 0.035, c, -0.18, 0.3, 0, { m: 0.6 }); K.box(g, 0.34, 0.06, 0.05, c, 0.06, 0.3, 0, { m: 0.6 }); K.box(g, 0.05, 0.1, 0.05, c, 0.18, 0.24, 0, { m: 0.6 }); K.box(g, 0.05, 0.08, 0.05, c, 0.1, 0.25, 0, { m: 0.6 }); return g; },
    d: (g, W, H, c) => { g.lineWidth = H * 0.12; g.strokeStyle = c; g.beginPath(); g.arc(W * 0.25, H / 2, H * 0.22, 0, Math.PI * 2); g.stroke(); g.fillStyle = c; g.fillRect(W * 0.4, H * 0.44, W * 0.55, H * 0.12); g.fillRect(W * 0.8, H * 0.5, W * 0.07, H * 0.25); g.fillRect(W * 0.66, H * 0.5, W * 0.07, H * 0.2); } },
  chest: { name: "Treasure chest", cat: "items", size: [1, 0.8, 0.7], s2: [1.2, 1], b: { goal: {} }, col: C.wood,
    m: (K, g, c) => { K.box(g, 1, 0.5, 0.7, c, 0, 0.25, 0); const l = K.cyl(g, 0.35, 0.35, 1, shade(c, 1.1), 0, 0.5, 0, { rz: Math.PI / 2, seg: 10 }); l.scale.set(1, 1, 1); for (const x of [-0.42, 0.42]) K.box(g, 0.08, 0.86, 0.74, C.gold, x, 0.43, 0, { m: 0.5 }); K.box(g, 0.14, 0.18, 0.06, C.gold, 0, 0.48, 0.36, { m: 0.5 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.05, H * 0.45, W * 0.9, H * 0.5); g.fillStyle = shade(c, 1.15); g.beginPath(); g.moveTo(W * 0.05, H * 0.45); g.quadraticCurveTo(W / 2, 0, W * 0.95, H * 0.45); g.fill(); g.fillStyle = C.gold; g.fillRect(W * 0.12, H * 0.2, W * 0.08, H * 0.75); g.fillRect(W * 0.8, H * 0.2, W * 0.08, H * 0.75); g.fillRect(W * 0.44, H * 0.4, W * 0.12, H * 0.18); } },
  potion: { name: "Potion", cat: "items", size: [0.4, 0.6, 0.4], s2: [0.6, 0.8], b: { collect: { points: 0, speed: 1.5 } }, col: "#c04dff", float: 0.4,
    m: (K, g, c) => { K.sph(g, 0.2, c, 0, 0.22, 0, { flat: false, op: 0.85, e: c, ei: 0.2 }); K.cyl(g, 0.07, 0.07, 0.18, "#ddeeff", 0, 0.46, 0, { op: 0.7 }); K.cyl(g, 0.08, 0.08, 0.06, C.wood, 0, 0.57, 0); return g; },
    d: (g, W, H, c) => { circ(g, W / 2, H * 0.62, W * 0.36, c); g.fillStyle = "#ddeeff"; g.fillRect(W * 0.4, H * 0.12, W * 0.2, H * 0.3); g.fillStyle = C.wood; g.fillRect(W * 0.37, H * 0.04, W * 0.26, H * 0.1); } },
  crate: { name: "Crate (pushable)", cat: "items", size: [1, 1, 1], s2: [1, 1], b: { push: {}, solid: {} }, col: "#c08a4a",
    m: (K, g, c) => { K.box(g, 1, 1, 1, c, 0, 0.5, 0); for (const [x, z, w, d] of [[0, 0.505, 0.9, 0.02], [0, -0.505, 0.9, 0.02], [0.505, 0, 0.02, 0.9], [-0.505, 0, 0.02, 0.9]]) { K.box(g, w || 0.02, 0.12, d || 0.02, shade(c, 0.7), x, 0.1, z); K.box(g, w || 0.02, 0.12, d || 0.02, shade(c, 0.7), x, 0.9, z); } return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); g.strokeStyle = shade(c, 0.65); g.lineWidth = W * 0.08; g.strokeRect(W * 0.04, H * 0.04, W * 0.92, H * 0.92); g.beginPath(); g.moveTo(W * 0.08, H * 0.08); g.lineTo(W * 0.92, H * 0.92); g.stroke(); } },
  barrel: { name: "Barrel", cat: "items", size: [0.7, 1, 0.7], s2: [0.8, 1], b: { solid: {} }, col: "#a0682e",
    m: (K, g, c) => { K.cyl(g, 0.32, 0.32, 1, c, 0, 0.5, 0, { seg: 14 }); K.cyl(g, 0.36, 0.36, 0.08, C.dkstone, 0, 0.82, 0, { seg: 14 }); K.cyl(g, 0.36, 0.36, 0.08, C.dkstone, 0, 0.18, 0, { seg: 14 }); return g; },
    d: (g, W, H, c) => { rr(g, W * 0.1, 0, W * 0.8, H, W * 0.2); g.fillStyle = c; g.fill(); g.fillStyle = C.dkstone; g.fillRect(W * 0.1, H * 0.15, W * 0.8, H * 0.08); g.fillRect(W * 0.1, H * 0.77, W * 0.8, H * 0.08); } },
  bomb: { name: "Bomb (hazard)", cat: "items", size: [0.6, 0.7, 0.6], s2: [0.7, 0.8], b: { hazard: {} }, col: "#2a2a33",
    m: (K, g, c) => { K.sph(g, 0.3, c, 0, 0.3, 0, { flat: false, m: 0.4, r: 0.4 }); K.cyl(g, 0.03, 0.03, 0.18, C.wood, 0, 0.66, 0); K.sph(g, 0.05, C.orange, 0, 0.76, 0, { e: C.orange }); return g; },
    d: (g, W, H, c) => { circ(g, W / 2, H * 0.6, W * 0.38, c); g.fillStyle = C.wood; g.fillRect(W * 0.47, H * 0.08, W * 0.06, H * 0.16); circ(g, W / 2, H * 0.08, W * 0.07, C.orange); } },

  ground: { name: "Ground block", cat: "blocks", size: [4, 1, 4], s2: [4, 1], b: { solid: {} }, col: C.grass, tile: true,
    m: (K, g, c) => { K.box(g, 4, 0.25, 4, c, 0, 0.875, 0, { flat: true }); K.box(g, 4, 0.75, 4, C.dirt, 0, 0.375, 0); return g; },
    d: (g, W, H, c) => blockTile(g, W, H, c, C.dirt) },
  platform: { name: "Platform", cat: "blocks", size: [3, 0.4, 2], s2: [3, 0.5], b: { solid: {} }, col: "#a87b4f", tile: true,
    m: (K, g, c) => { K.box(g, 3, 0.4, 2, c, 0, 0.2, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); g.fillStyle = shade(c, 0.75); g.fillRect(0, H * 0.75, W, H * 0.25); g.fillRect(W * 0.48, 0, W * 0.04, H); } },
  stone: { name: "Stone block", cat: "blocks", size: [1, 1, 1], s2: [1, 1], b: { solid: {} }, col: C.stone, tile: true,
    m: (K, g, c) => { K.box(g, 1, 1, 1, c, 0, 0.5, 0); return g; },
    d: (g, W, H, c) => { blockTile(g, W, H, null, c); g.strokeStyle = shade(c, 0.75); g.lineWidth = 2; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H / 2); g.moveTo(W / 4, H / 2); g.lineTo(W / 4, H); g.moveTo(W * 0.75, H / 2); g.lineTo(W * 0.75, H); g.stroke(); } },
  brick: { name: "Brick wall", cat: "blocks", size: [2, 2, 0.5], s2: [1, 1], b: { solid: {} }, col: C.brick, tile: true,
    m: (K, g, c) => { K.box(g, 2, 2, 0.5, c, 0, 1, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); g.strokeStyle = "#f3e2d0"; g.lineWidth = 2; for (let r = 0; r < 4; r++) { g.beginPath(); g.moveTo(0, r * H / 4); g.lineTo(W, r * H / 4); g.stroke(); for (let k = 0; k < 2; k++) { const x = (k + (r % 2) * 0.5) * W / 2; g.beginPath(); g.moveTo(x, r * H / 4); g.lineTo(x, (r + 1) * H / 4); g.stroke(); } } } },
  grassblock: { name: "Grass block", cat: "blocks", size: [1, 1, 1], s2: [1, 1], b: { solid: {} }, col: C.grass, tile: true,
    m: (K, g, c) => { K.box(g, 1, 0.25, 1, c, 0, 0.875, 0); K.box(g, 1, 0.75, 1, C.dirt, 0, 0.375, 0); return g; },
    d: (g, W, H, c) => blockTile(g, W, H, c, C.dirt) },
  ice: { name: "Ice block", cat: "blocks", size: [1, 1, 1], s2: [1, 1], b: { solid: { slippery: true } }, col: "#bfeaff", tile: true,
    m: (K, g, c) => { K.box(g, 1, 1, 1, c, 0, 0.5, 0, { op: 0.85, r: 0.1 }); return g; },
    d: (g, W, H, c) => { blockTile(g, W, H, null, c, "#8fd0f0"); g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.2, H * 0.3); g.lineTo(W * 0.45, H * 0.15); g.stroke(); } },
  mover: { name: "Moving platform", cat: "blocks", size: [2, 0.4, 2], s2: [2, 0.5], b: { solid: {}, mover: { dx: 4, dy: 0, dz: 0, time: 3 } }, col: "#4aa3df", tile: true,
    m: (K, g, c) => { K.box(g, 2, 0.4, 2, c, 0, 0.2, 0); K.box(g, 1.6, 0.42, 0.2, C.gold, 0, 0.2, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); g.fillStyle = C.gold; for (let i = 0; i < 4; i++) g.fillRect(i * W / 4 + W / 16, H * 0.35, W / 8, H * 0.3); } },
  spikes: { name: "Spikes", cat: "blocks", size: [1, 0.5, 1], s2: [1, 0.5], b: { hazard: {} }, col: C.metal, tile: true,
    m: (K, g, c) => { K.box(g, 1, 0.1, 1, C.dkstone, 0, 0.05, 0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) K.cone(g, 0.12, 0.4, c, -0.33 + i * 0.33, 0.3, -0.33 + j * 0.33, { seg: 4, m: 0.6 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(i * W / 3, H); g.lineTo((i + 0.5) * W / 3, 0); g.lineTo((i + 1) * W / 3, H); g.fill(); } } },
  lava: { name: "Lava", cat: "blocks", size: [3, 0.2, 3], s2: [2, 0.6], b: { hazard: {} }, col: C.lava, tile: true,
    m: (K, g, c) => { K.box(g, 3, 0.2, 3, c, 0, 0.1, 0, { e: "#ff3a00", ei: 0.7 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, H * 0.2, W, H * 0.8); g.fillStyle = "#ffd23f"; for (let i = 0; i < 4; i++) circ(g, (i + 0.5) * W / 4, H * 0.3, H * 0.15, "#ffd23f"); } },
  water: { name: "Water", cat: "blocks", size: [4, 0.2, 4], s2: [2, 0.6], b: { hazard: { water: true } }, col: C.water, tile: true,
    m: (K, g, c) => { K.box(g, 4, 0.2, 4, c, 0, 0.1, 0, { op: 0.75, r: 0.1 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, H * 0.15, W, H * 0.85); g.strokeStyle = "#cfefff"; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= W; x += W / 8) g.lineTo(x, H * 0.15 + Math.sin(x / W * Math.PI * 4) * H * 0.08); g.stroke(); } },
  bouncepad: { name: "Bounce pad", cat: "blocks", size: [1, 0.3, 1], s2: [1, 0.4], b: { bounce: { power: 14 } }, col: "#ff5ad0",
    m: (K, g, c) => { K.cyl(g, 0.5, 0.5, 0.15, C.dkstone, 0, 0.075, 0, { seg: 16 }); K.cyl(g, 0.42, 0.42, 0.12, c, 0, 0.21, 0, { seg: 16, e: c, ei: 0.3 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.dkstone; g.fillRect(0, H * 0.6, W, H * 0.4); g.fillStyle = c; rr(g, W * 0.08, 0, W * 0.84, H * 0.6, 6); g.fill(); } },
  ramp: { name: "Ramp", cat: "blocks", size: [2, 1, 2], b: { solid: { ramp: true } }, col: C.stone, only: "3d",
    m: (K, g, c) => { const s = new K.THREE.Shape(); s.moveTo(-1, 0); s.lineTo(1, 0); s.lineTo(1, 1); s.closePath(); K.add(g, new K.THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false }), c, 0, 0, -1); return g; } },
  ladderplat: { name: "Cloud platform", cat: "blocks", size: [2, 0.6, 2], s2: [2, 0.7], b: { solid: { oneway: true } }, col: "#ffffff",
    m: (K, g, c) => { for (const [x, z, r] of [[-0.5, 0, 0.5], [0.4, 0.1, 0.55], [0, -0.3, 0.45], [0.1, 0.4, 0.4]]) K.sph(g, r, c, x, 0.3, z, { flat: false }).scale.y = 0.55; return g; },
    d: (g, W, H, c) => { for (const [x, r] of [[0.25, 0.3], [0.5, 0.4], [0.75, 0.3]]) circ(g, W * x, H * 0.55, H * r * 1.2, c); } },

  tree: { name: "Tree", cat: "nature", size: [1.6, 3, 1.6], s2: [1.6, 2.4], b: { solid: {} }, col: C.leaf,
    m: (K, g, c) => { K.cyl(g, 0.16, 0.22, 1.4, C.wood, 0, 0.7, 0, { seg: 8 }); K.ico(g, 0.9, c, 0, 1.9, 0, { det: 1 }); K.ico(g, 0.6, shade(c, 1.1), 0.35, 2.4, 0.2, { det: 0 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.wood; g.fillRect(W * 0.42, H * 0.55, W * 0.16, H * 0.45); circ(g, W / 2, H * 0.38, W * 0.42, c); circ(g, W * 0.62, H * 0.25, W * 0.25, shade(c, 1.12)); } },
  pine: { name: "Pine tree", cat: "nature", size: [1.6, 3.5, 1.6], s2: [1.4, 2.6], b: { solid: {} }, col: C.dkgreen,
    m: (K, g, c) => { K.cyl(g, 0.14, 0.18, 0.8, C.dkwood, 0, 0.4, 0, { seg: 8 }); for (let i = 0; i < 3; i++) K.cone(g, 0.8 - i * 0.2, 1.2, shade(c, 1 + i * 0.08), 0, 1.2 + i * 0.7, 0, { seg: 9 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.dkwood; g.fillRect(W * 0.43, H * 0.8, W * 0.14, H * 0.2); for (let i = 0; i < 3; i++) { g.fillStyle = shade(c, 1 + i * 0.1); g.beginPath(); g.moveTo(W * (0.05 + i * 0.1), H * (0.85 - i * 0.22)); g.lineTo(W / 2, H * (0.25 - i * 0.12) + H * 0.1); g.lineTo(W * (0.95 - i * 0.1), H * (0.85 - i * 0.22)); g.fill(); } } },
  palm: { name: "Palm tree", cat: "nature", size: [2, 3.6, 2], s2: [1.6, 2.6], b: { solid: {} }, col: "#3fae4a",
    m: (K, g, c) => { for (let i = 0; i < 6; i++) K.cyl(g, 0.13 - i * 0.01, 0.15 - i * 0.01, 0.55, i % 2 ? "#b88a54" : "#a07444", i * 0.05, 0.27 + i * 0.5, 0, { seg: 8 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, l = K.box(g, 1.3, 0.04, 0.32, c, 0.3 + Math.cos(a) * 0.6, 3.2, Math.sin(a) * 0.6); l.rotation.set(0, -a, -0.35); } K.sph(g, 0.12, C.dkwood, 0.3, 3.1, 0.1); return g; },
    d: (g, W, H, c) => { g.strokeStyle = "#a07444"; g.lineWidth = W * 0.1; g.beginPath(); g.moveTo(W * 0.5, H); g.quadraticCurveTo(W * 0.4, H * 0.5, W * 0.55, H * 0.18); g.stroke(); g.fillStyle = c; for (let i = 0; i < 5; i++) { const a = Math.PI + (i / 4) * Math.PI; g.beginPath(); g.ellipse(W * 0.55 + Math.cos(a) * W * 0.25, H * 0.2 + Math.sin(a) * H * 0.08 + H * 0.05, W * 0.28, H * 0.05, a, 0, Math.PI * 2); g.fill(); } } },
  bush: { name: "Bush", cat: "nature", size: [1.2, 0.8, 1.2], s2: [1.2, 0.8], b: {}, col: "#4aa548",
    m: (K, g, c) => { for (const [x, z, r] of [[-0.3, 0, 0.4], [0.3, 0.1, 0.42], [0, -0.2, 0.38]]) K.ico(g, r, c, x, 0.35, z, { det: 1 }); return g; },
    d: (g, W, H, c) => { for (const [x, r] of [[0.28, 0.32], [0.55, 0.42], [0.78, 0.3]]) circ(g, W * x, H * 0.6, H * r, c); } },
  rock: { name: "Rock", cat: "nature", size: [1.2, 0.9, 1], s2: [1.2, 0.9], b: { solid: {} }, col: C.stone,
    m: (K, g, c) => { const r = K.dod(g, 0.6, c, 0, 0.42, 0); r.scale.set(1, 0.75, 0.85); r.rotation.y = 0.5; return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); g.lineTo(W * 0.1, H * 0.4); g.lineTo(W * 0.45, H * 0.05); g.lineTo(W * 0.85, H * 0.3); g.lineTo(W, H); g.fill(); g.fillStyle = shade(c, 1.15); g.beginPath(); g.moveTo(W * 0.45, H * 0.05); g.lineTo(W * 0.85, H * 0.3); g.lineTo(W * 0.55, H * 0.45); g.fill(); } },
  flower: { name: "Flowers", cat: "nature", size: [0.6, 0.5, 0.6], s2: [0.6, 0.6], b: { collect: { points: 1 } }, col: "#ff6fa8",
    m: (K, g, c) => { for (const [x, z] of [[0, 0], [0.2, 0.15], [-0.18, 0.1]]) { K.cyl(g, 0.015, 0.015, 0.35, C.green, x, 0.17, z, { seg: 4 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; K.sph(g, 0.05, c, x + Math.cos(a) * 0.06, 0.36, z + Math.sin(a) * 0.06, { seg: 6, seg2: 4 }); } K.sph(g, 0.04, C.gold, x, 0.37, z, { seg: 6, seg2: 4 }); } return g; },
    d: (g, W, H, c) => { g.fillStyle = C.green; g.fillRect(W * 0.47, H * 0.4, W * 0.06, H * 0.6); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; circ(g, W / 2 + Math.cos(a) * W * 0.16, H * 0.3 + Math.sin(a) * W * 0.16, W * 0.13, c); } circ(g, W / 2, H * 0.3, W * 0.1, C.gold); } },
  mushroom: { name: "Mushroom", cat: "nature", size: [0.6, 0.6, 0.6], s2: [0.7, 0.7], b: { collect: { points: 2 } }, col: C.red,
    m: (K, g, c) => { K.cyl(g, 0.1, 0.12, 0.3, C.white, 0, 0.15, 0); const h = K.sph(g, 0.3, c, 0, 0.3, 0, { flat: false }); h.scale.set(1, 0.7, 1); for (const [x, z] of [[0.1, 0.2], [-0.15, 0.12], [0.05, -0.2]]) K.sph(g, 0.05, C.white, x, 0.47, z, { seg: 6, seg2: 4 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.white; g.fillRect(W * 0.38, H * 0.45, W * 0.24, H * 0.55); g.fillStyle = c; g.beginPath(); g.arc(W / 2, H * 0.5, W * 0.45, Math.PI, 0); g.fill(); circ(g, W * 0.35, H * 0.3, W * 0.07, "#fff"); circ(g, W * 0.62, H * 0.25, W * 0.06, "#fff"); } },
  cloud: { name: "Cloud", cat: "nature", size: [3, 1.2, 1.5], s2: [2.4, 1.2], b: {}, col: "#ffffff", float: 6,
    m: (K, g, c) => { for (const [x, y, r] of [[-0.9, 0, 0.6], [0, 0.2, 0.8], [0.9, 0, 0.6]]) K.sph(g, r, c, x, 0.6 + y, 0, { flat: false, shadow: false }); return g; },
    d: (g, W, H, c) => { for (const [x, y, r] of [[0.25, 0.6, 0.3], [0.5, 0.45, 0.42], [0.75, 0.6, 0.3]]) circ(g, W * x, H * y, H * r, c); g.fillStyle = c; g.fillRect(W * 0.25, H * 0.6, W * 0.5, H * 0.3); } },
  fence: { name: "Fence", cat: "nature", size: [2, 1, 0.2], s2: [2, 1], b: { solid: {} }, col: "#d8b98a", tile: true,
    m: (K, g, c) => { for (const x of [-0.9, 0, 0.9]) K.box(g, 0.12, 1, 0.12, c, x, 0.5, 0); for (const y of [0.35, 0.75]) K.box(g, 2, 0.1, 0.06, c, 0, y, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; for (const x of [0.1, 0.5, 0.9]) g.fillRect(W * x - W * 0.04, H * 0.05, W * 0.08, H * 0.95); g.fillRect(0, H * 0.3, W, H * 0.1); g.fillRect(0, H * 0.65, W, H * 0.1); } },

  house: { name: "House", cat: "build", size: [4, 3.6, 4], s2: [4, 3.6], b: { solid: {} }, col: "#f0e0c0",
    m: (K, g, c) => { K.box(g, 4, 2.2, 4, c, 0, 1.1, 0); const r = K.cone(g, 3.1, 1.4, C.brick, 0, 2.9, 0, { seg: 4, ry: Math.PI / 4 }); r.scale.set(1, 1, 1); K.box(g, 0.8, 1.4, 0.06, C.dkwood, 0, 0.7, 2.01); for (const x of [-1.2, 1.2]) K.box(g, 0.7, 0.6, 0.06, "#9fd8ff", x, 1.4, 2.01); K.box(g, 0.4, 0.8, 0.4, C.brick, 1.1, 3.3, 0.6); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.1, H * 0.4, W * 0.8, H * 0.6); g.fillStyle = C.brick; g.beginPath(); g.moveTo(0, H * 0.42); g.lineTo(W / 2, 0); g.lineTo(W, H * 0.42); g.fill(); g.fillStyle = C.dkwood; g.fillRect(W * 0.42, H * 0.68, W * 0.16, H * 0.32); g.fillStyle = "#9fd8ff"; g.fillRect(W * 0.17, H * 0.52, W * 0.16, H * 0.14); g.fillRect(W * 0.67, H * 0.52, W * 0.16, H * 0.14); } },
  tower: { name: "Castle tower", cat: "build", size: [2.4, 5.5, 2.4], s2: [2.4, 5], b: { solid: {} }, col: C.stone,
    m: (K, g, c) => { K.cyl(g, 1.1, 1.2, 4.5, c, 0, 2.25, 0, { seg: 12 }); K.cyl(g, 1.25, 1.25, 0.4, shade(c, 0.9), 0, 4.6, 0, { seg: 12 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; K.box(g, 0.4, 0.5, 0.4, c, Math.cos(a) * 1.05, 5.05, Math.sin(a) * 1.05); } K.box(g, 0.9, 1.6, 0.1, C.dkwood, 0, 0.8, 1.13); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.1, H * 0.12, W * 0.8, H * 0.88); for (let i = 0; i < 4; i++) g.fillRect(W * (0.1 + i * 0.22), 0, W * 0.14, H * 0.14); g.fillStyle = C.dkwood; g.beginPath(); g.moveTo(W * 0.35, H); g.lineTo(W * 0.35, H * 0.8); g.arc(W / 2, H * 0.8, W * 0.15, Math.PI, 0); g.lineTo(W * 0.65, H); g.fill(); g.fillStyle = "#222"; g.fillRect(W * 0.45, H * 0.35, W * 0.1, H * 0.12); } },
  castlewall: { name: "Castle wall", cat: "build", size: [4, 3, 1], s2: [4, 3], b: { solid: {} }, col: C.stone, tile: true,
    m: (K, g, c) => { K.box(g, 4, 2.6, 1, c, 0, 1.3, 0); for (let i = 0; i < 4; i++) K.box(g, 0.6, 0.4, 1, c, -1.5 + i, 2.8, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, H * 0.15, W, H * 0.85); for (let i = 0; i < 4; i++) g.fillRect(i * W / 4 + W / 16, 0, W / 8, H * 0.16); g.strokeStyle = shade(c, 0.8); g.lineWidth = 2; for (let r = 1; r < 6; r++) { g.beginPath(); g.moveTo(0, H * 0.15 + r * H * 0.14); g.lineTo(W, H * 0.15 + r * H * 0.14); g.stroke(); } } },
  gate: { name: "Door / gate (locked)", cat: "build", size: [1.4, 2.2, 0.3], s2: [1, 2], b: { door: { color: "gold" }, solid: {} }, col: C.dkwood,
    m: (K, g, c) => { K.box(g, 1.4, 2.2, 0.25, c, 0, 1.1, 0); for (const y of [0.4, 1.1, 1.8]) K.box(g, 1.42, 0.1, 0.28, C.dkstone, 0, y, 0); K.box(g, 0.2, 0.3, 0.3, C.gold, 0.4, 1.1, 0, { m: 0.6 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.05, 0, W * 0.9, H); g.fillStyle = C.dkstone; for (const y of [0.2, 0.5, 0.8]) g.fillRect(W * 0.05, H * y, W * 0.9, H * 0.05); g.fillStyle = C.gold; g.fillRect(W * 0.62, H * 0.45, W * 0.16, H * 0.12); } },
  bridge: { name: "Bridge", cat: "build", size: [5, 0.6, 1.6], s2: [5, 0.6], b: { solid: {} }, col: "#a87b4f",
    m: (K, g, c) => { for (let i = 0; i < 10; i++) K.box(g, 0.45, 0.12, 1.6, i % 2 ? c : shade(c, 0.9), -2.25 + i * 0.5, 0.3, 0); for (const z of [-0.75, 0.75]) { K.box(g, 5, 0.06, 0.06, C.dkwood, 0, 0.9, z); for (const x of [-2.4, 0, 2.4]) K.box(g, 0.1, 0.7, 0.1, C.dkwood, x, 0.6, z); } return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, H * 0.4, W, H * 0.6); g.fillStyle = shade(c, 0.8); for (let i = 0; i < 10; i++) g.fillRect(i * W / 10, H * 0.4, 2, H * 0.6); } },
  well: { name: "Well", cat: "build", size: [1.6, 2.2, 1.6], s2: [1.6, 2], b: { solid: {} }, col: C.stone,
    m: (K, g, c) => { K.cyl(g, 0.75, 0.75, 0.8, c, 0, 0.4, 0, { seg: 14 }); K.cyl(g, 0.6, 0.6, 0.82, "#1c2a3a", 0, 0.4, 0, { seg: 14 }); for (const x of [-0.65, 0.65]) K.box(g, 0.1, 1.4, 0.1, C.dkwood, x, 1.3, 0); K.cone(g, 1.1, 0.6, C.brick, 0, 2.0, 0, { seg: 4, ry: Math.PI / 4 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.1, H * 0.6, W * 0.8, H * 0.4); g.fillStyle = C.dkwood; g.fillRect(W * 0.15, H * 0.25, W * 0.06, H * 0.35); g.fillRect(W * 0.79, H * 0.25, W * 0.06, H * 0.35); g.fillStyle = C.brick; g.beginPath(); g.moveTo(0, H * 0.3); g.lineTo(W / 2, 0); g.lineTo(W, H * 0.3); g.fill(); } },
  lamp: { name: "Lamp post", cat: "build", size: [0.5, 3, 0.5], s2: [0.6, 2.6], b: { solid: {} }, col: "#2d333b",
    m: (K, g, c) => { K.cyl(g, 0.06, 0.09, 2.6, c, 0, 1.3, 0, { seg: 8 }); K.box(g, 0.32, 0.4, 0.32, "#ffe9a8", 0, 2.75, 0, { e: "#ffd96a", ei: 0.8 }); K.cone(g, 0.3, 0.2, c, 0, 3.05, 0, { seg: 4, ry: Math.PI / 4 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.42, H * 0.2, W * 0.16, H * 0.8); g.fillStyle = "#ffe9a8"; g.fillRect(W * 0.2, H * 0.05, W * 0.6, H * 0.16); } },
  sign: { name: "Sign", cat: "goals", size: [1.2, 1.4, 0.2], s2: [1.2, 1.2], b: { npc: { text: "This way to the treasure!" } }, col: C.wood,
    m: (K, g, c) => { K.box(g, 0.12, 1.2, 0.12, C.dkwood, 0, 0.6, 0); K.box(g, 1.2, 0.6, 0.08, c, 0, 1.1, 0.06); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.dkwood; g.fillRect(W * 0.45, H * 0.4, W * 0.1, H * 0.6); g.fillStyle = c; g.fillRect(W * 0.05, H * 0.05, W * 0.9, H * 0.45); } },
  tent: { name: "Tent", cat: "build", size: [2.4, 1.8, 2.4], s2: [2.4, 1.8], b: { solid: {} }, col: "#e07a3a",
    m: (K, g, c) => { K.cone(g, 1.6, 1.8, c, 0, 0.9, 0, { seg: 4, ry: Math.PI / 4 }); K.box(g, 0.6, 1, 0.05, "#3a2a1a", 0, 0.5, 1.12); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); g.lineTo(W / 2, 0); g.lineTo(W, H); g.fill(); g.fillStyle = "#3a2a1a"; g.beginPath(); g.moveTo(W * 0.38, H); g.lineTo(W / 2, H * 0.45); g.lineTo(W * 0.62, H); g.fill(); } },

  soccerball: { name: "Soccer ball", cat: "sports", size: [0.5, 0.5, 0.5], s2: [0.6, 0.6], b: { ball: { bounce: 0.6 } }, col: C.white,
    m: (K, g, c) => { K.ico(g, 0.25, c, 0, 0.25, 0, { det: 1 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; K.sph(g, 0.07, C.black, Math.cos(a) * 0.2, 0.25 + Math.sin(a) * 0.2 * 0.6, Math.sin(a) * 0.12, { seg: 5, seg2: 4 }); } K.sph(g, 0.07, C.black, 0, 0.5, 0, { seg: 5, seg2: 4 }); return g; },
    d: (g, W, H, c) => { circ(g, W / 2, H / 2, W * 0.46, c, "#333"); g.fillStyle = "#222"; g.beginPath(); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; g.lineTo(W / 2 + Math.cos(a) * W * 0.16, H / 2 + Math.sin(a) * W * 0.16); } g.fill(); } },
  basketball: { name: "Basketball", cat: "sports", size: [0.5, 0.5, 0.5], s2: [0.6, 0.6], b: { ball: { bounce: 0.75 } }, col: "#e8702a",
    m: (K, g, c) => { K.sph(g, 0.25, c, 0, 0.25, 0, { flat: false }); K.tor(g, 0.252, 0.008, C.black, 0, 0.25, 0); K.tor(g, 0.252, 0.008, C.black, 0, 0.25, 0, { ry: Math.PI / 2 }); return g; },
    d: (g, W, H, c) => { circ(g, W / 2, H / 2, W * 0.46, c); g.strokeStyle = "#222"; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2, H * 0.04); g.lineTo(W / 2, H * 0.96); g.moveTo(W * 0.04, H / 2); g.lineTo(W * 0.96, H / 2); g.stroke(); } },
  soccergoal: { name: "Soccer goal (score zone)", cat: "sports", size: [4, 2, 1.5], s2: [1, 2.4], b: { scorezone: { points: 1 } }, col: C.white,
    m: (K, g, c) => { for (const x of [-2, 2]) K.cyl(g, 0.06, 0.06, 2, c, x, 1, 0.7, { seg: 8 }); K.cyl(g, 0.06, 0.06, 4, c, 0, 2, 0.7, { rz: Math.PI / 2, seg: 8 }); K.box(g, 4, 2, 0.02, "#dddddd", 0, 1, -0.7, { op: 0.35 }); for (const x of [-2, 2]) K.box(g, 0.02, 2, 1.4, "#dddddd", x, 1, 0, { op: 0.35 }); K.box(g, 4, 0.02, 1.4, "#dddddd", 0, 2, 0, { op: 0.35 }); return g; },
    d: (g, W, H, c) => { g.strokeStyle = c; g.lineWidth = 6; g.strokeRect(W * 0.1, H * 0.05, W * 0.8, H * 0.9); g.lineWidth = 1; g.strokeStyle = "#ffffff99"; for (let y = 0; y < H; y += 8) { g.beginPath(); g.moveTo(W * 0.1, y); g.lineTo(W * 0.9, y); g.stroke(); } } },
  hoop: { name: "Basketball hoop", cat: "sports", size: [1.8, 3.6, 1.2], s2: [1.6, 3.4], b: { scorezone: { points: 2 } }, col: C.white,
    m: (K, g, c) => { K.cyl(g, 0.08, 0.08, 3.2, C.dkstone, 0, 1.6, -0.5); K.box(g, 1.8, 1.1, 0.08, c, 0, 3.2, -0.4); K.tor(g, 0.3, 0.03, C.orange, 0, 2.9, 0, { rx: Math.PI / 2 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#555"; g.fillRect(W * 0.08, H * 0.25, W * 0.08, H * 0.75); g.fillStyle = c; g.fillRect(W * 0.12, H * 0.05, W * 0.12, H * 0.3); g.fillStyle = C.orange; g.fillRect(W * 0.24, H * 0.24, W * 0.6, H * 0.03); g.strokeStyle = "#fff"; g.beginPath(); g.moveTo(W * 0.26, H * 0.27); g.lineTo(W * 0.4, H * 0.38); g.lineTo(W * 0.68, H * 0.38); g.lineTo(W * 0.82, H * 0.27); g.stroke(); } },
  cone: { name: "Traffic cone", cat: "sports", size: [0.5, 0.7, 0.5], s2: [0.6, 0.8], b: { solid: {} }, col: C.orange,
    m: (K, g, c) => { K.box(g, 0.5, 0.06, 0.5, c, 0, 0.03, 0); K.cone(g, 0.2, 0.65, c, 0, 0.38, 0, { seg: 12 }); K.cyl(g, 0.14, 0.17, 0.1, C.white, 0, 0.35, 0, { seg: 12 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.1, H); g.lineTo(W / 2, 0); g.lineTo(W * 0.9, H); g.fill(); g.fillStyle = "#fff"; g.fillRect(W * 0.32, H * 0.45, W * 0.36, H * 0.12); } },
  field: { name: "Sports field", cat: "sports", size: [20, 0.1, 12], b: { solid: {} }, col: "#3fa34d", only: "3d",
    m: (K, g, c) => { K.box(g, 20, 0.1, 12, c, 0, 0.05, 0, { shadow: false }); const w = "#f4f4f4"; K.box(g, 20, 0.11, 0.1, w, 0, 0.06, 5.9); K.box(g, 20, 0.11, 0.1, w, 0, 0.06, -5.9); K.box(g, 0.1, 0.11, 12, w, 9.95, 0.06, 0); K.box(g, 0.1, 0.11, 12, w, -9.95, 0.06, 0); K.box(g, 0.1, 0.11, 12, w, 0, 0.06, 0); K.tor(g, 1.8, 0.05, w, 0, 0.11, 0, { rx: Math.PI / 2, seg: 32 }); return g; } },
  checkpointring: { name: "Checkpoint ring", cat: "sports", size: [3, 3, 0.4], s2: [1, 2], b: { checkpoint: {} }, col: "#33e0a0",
    m: (K, g, c) => { K.tor(g, 1.3, 0.12, c, 0, 1.5, 0, { e: c, ei: 0.3 }); return g; },
    d: (g, W, H, c) => { g.strokeStyle = c; g.lineWidth = W * 0.15; g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.35, H * 0.42, 0, 0, Math.PI * 2); g.stroke(); } },

  car: { name: "Car", cat: "vehicles", size: [1.8, 1.2, 3.4], s2: [2, 1], b: { player: { style: "car" } }, col: C.red,
    m: (K, g, c) => { K.box(g, 1.7, 0.5, 3.3, c, 0, 0.55, 0); K.box(g, 1.4, 0.45, 1.6, "#9fd8ff", 0, 1.0, -0.2, { op: 0.9 }); K.box(g, 1.42, 0.08, 1.62, c, 0, 1.24, -0.2); for (const x of [-0.85, 0.85]) for (const z of [-1.1, 1.1]) K.cyl(g, 0.32, 0.32, 0.25, C.black, x, 0.32, z, { rz: Math.PI / 2, seg: 12 }); for (const x of [-0.55, 0.55]) K.box(g, 0.3, 0.15, 0.04, "#ffffcc", x, 0.62, 1.66, { e: "#ffffaa", ei: 0.6 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; rr(g, 0, H * 0.35, W, H * 0.4, 8); g.fill(); g.fillStyle = "#9fd8ff"; g.beginPath(); g.moveTo(W * 0.25, H * 0.36); g.lineTo(W * 0.35, H * 0.08); g.lineTo(W * 0.68, H * 0.08); g.lineTo(W * 0.78, H * 0.36); g.fill(); circ(g, W * 0.22, H * 0.78, H * 0.2, "#222"); circ(g, W * 0.78, H * 0.78, H * 0.2, "#222"); } },
  kart: { name: "Go-kart", cat: "vehicles", size: [1.3, 0.9, 2], s2: [1.6, 0.9], b: { player: { style: "car" } }, col: "#3fbf5f",
    m: (K, g, c) => { K.box(g, 1.1, 0.25, 1.9, c, 0, 0.3, 0); K.box(g, 0.6, 0.5, 0.5, C.black, 0, 0.6, -0.3); for (const x of [-0.6, 0.6]) for (const z of [-0.7, 0.7]) K.cyl(g, 0.22, 0.22, 0.2, C.black, x, 0.22, z, { rz: Math.PI / 2, seg: 10 }); K.sph(g, 0.22, C.hero, 0, 1.0, -0.3); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; rr(g, W * 0.05, H * 0.45, W * 0.9, H * 0.25, 6); g.fill(); circ(g, W * 0.45, H * 0.3, H * 0.2, C.hero); circ(g, W * 0.2, H * 0.78, H * 0.2, "#222"); circ(g, W * 0.8, H * 0.78, H * 0.2, "#222"); } },
  boat: { name: "Boat", cat: "vehicles", size: [1.6, 1.2, 3], s2: [2.4, 1.2], b: { solid: {} }, col: "#f4f4f4",
    m: (K, g, c) => { const h = K.cyl(g, 0.8, 0.5, 3, c, 0, 0.4, 0, { rx: Math.PI / 2, seg: 8 }); h.scale.set(1, 1, 0.5); K.box(g, 0.06, 1.4, 0.06, C.dkwood, 0, 1.2, 0); K.cone(g, 0.6, 1.2, "#e04a4a", 0.3, 1.4, 0, { seg: 3, rz: -0.1 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H * 0.6); g.lineTo(W, H * 0.6); g.lineTo(W * 0.85, H); g.lineTo(W * 0.15, H); g.fill(); g.fillStyle = "#e04a4a"; g.beginPath(); g.moveTo(W * 0.52, 0); g.lineTo(W * 0.52, H * 0.55); g.lineTo(W * 0.85, H * 0.55); g.fill(); } },

  flag: { name: "Goal flag", cat: "goals", size: [1, 3, 0.3], s2: [1, 3], b: { goal: {} }, col: "#33cc55",
    m: (K, g, c) => { K.cyl(g, 0.05, 0.05, 3, C.metal, 0, 1.5, 0, { seg: 8 }); K.box(g, 0.9, 0.6, 0.04, c, 0.45, 2.6, 0); K.sph(g, 0.09, C.gold, 0, 3.02, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#ccc"; g.fillRect(W * 0.1, H * 0.05, W * 0.08, H * 0.95); g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.18, H * 0.06); g.lineTo(W * 0.95, H * 0.15); g.lineTo(W * 0.18, H * 0.26); g.fill(); circ(g, W * 0.14, H * 0.04, W * 0.08, C.gold); } },
  portal: { name: "Portal", cat: "goals", size: [1.6, 2.4, 0.4], s2: [1.4, 2], b: { goal: {} }, col: "#9a5aff",
    m: (K, g, c) => { K.tor(g, 0.85, 0.12, C.stone, 0, 1.2, 0); const d = K.add(g, new K.THREE.CircleGeometry(0.8, 24), c, 0, 1.2, 0, { e: c, ei: 0.8, op: 0.8 }); d.material.side = 2; return g; },
    d: (g, W, H, c) => { g.fillStyle = "#888"; g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.46, H * 0.46, 0, 0, Math.PI * 2); g.fill(); const gr = g.createRadialGradient(W / 2, H / 2, 2, W / 2, H / 2, W * 0.4); gr.addColorStop(0, "#fff"); gr.addColorStop(1, c); g.fillStyle = gr; g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.38, H * 0.4, 0, 0, Math.PI * 2); g.fill(); } },
  trophy: { name: "Trophy", cat: "goals", size: [0.6, 0.9, 0.6], s2: [0.8, 1], b: { goal: {}, spin: { speed: 1 } }, col: C.gold, float: 0.3,
    m: (K, g, c) => { K.box(g, 0.4, 0.12, 0.4, C.dkwood, 0, 0.06, 0); K.cyl(g, 0.05, 0.08, 0.3, c, 0, 0.27, 0, { m: 0.7, r: 0.25 }); K.cyl(g, 0.26, 0.1, 0.36, c, 0, 0.6, 0, { m: 0.7, r: 0.25, seg: 14 }); for (const s of [-1, 1]) K.tor(g, 0.1, 0.025, c, s * 0.27, 0.62, 0, { m: 0.7 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.dkwood; g.fillRect(W * 0.25, H * 0.85, W * 0.5, H * 0.15); g.fillStyle = c; g.fillRect(W * 0.44, H * 0.55, W * 0.12, H * 0.3); g.beginPath(); g.moveTo(W * 0.15, H * 0.05); g.lineTo(W * 0.85, H * 0.05); g.lineTo(W * 0.65, H * 0.58); g.lineTo(W * 0.35, H * 0.58); g.fill(); } },
  checkpoint: { name: "Checkpoint", cat: "goals", size: [0.6, 1.6, 0.3], s2: [0.6, 1.4], b: { checkpoint: {} }, col: "#4ad0ff",
    m: (K, g, c) => { K.cyl(g, 0.04, 0.04, 1.6, C.metal, 0, 0.8, 0); K.box(g, 0.5, 0.35, 0.03, c, 0.25, 1.4, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#bbb"; g.fillRect(W * 0.15, 0, W * 0.1, H); g.fillStyle = c; g.fillRect(W * 0.25, H * 0.05, W * 0.65, H * 0.25); } },
  switchpad: { name: "Floor switch", cat: "goals", size: [1, 0.15, 1], s2: [1, 0.3], b: { switch: { target: "gate" } }, col: "#ff4d4d",
    m: (K, g, c) => { K.box(g, 1, 0.08, 1, C.dkstone, 0, 0.04, 0); K.box(g, 0.7, 0.08, 0.7, c, 0, 0.12, 0, { e: c, ei: 0.3 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#555"; g.fillRect(0, H * 0.5, W, H * 0.5); g.fillStyle = c; g.fillRect(W * 0.15, 0, W * 0.7, H * 0.5); } },
  textlabel: { name: "Text sign", cat: "goals", size: [3, 0.8, 0.1], s2: [3, 0.8], b: { text: { text: "Hello!" } }, col: "#ffffff", float: 1.5,
    m: (K, g) => g, d: () => {} },

  box: { name: "Box", cat: "shapes", size: [1, 1, 1], s2: [1, 1], b: { solid: {} }, col: "#7aa7e0",
    m: (K, g, c) => { K.box(g, 1, 1, 1, c, 0, 0.5, 0); return g; }, d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); } },
  ball: { name: "Sphere", cat: "shapes", size: [1, 1, 1], s2: [1, 1], b: { solid: {} }, col: "#e07a7a",
    m: (K, g, c) => { K.sph(g, 0.5, c, 0, 0.5, 0, { flat: false, seg: 20, seg2: 14 }); return g; }, d: (g, W, H, c) => circ(g, W / 2, H / 2, W / 2, c) },
  cylinder: { name: "Cylinder", cat: "shapes", size: [1, 1, 1], s2: [1, 1], b: { solid: {} }, col: "#8ad08a",
    m: (K, g, c) => { K.cyl(g, 0.5, 0.5, 1, c, 0, 0.5, 0, { seg: 20, flat: false }); return g; }, d: (g, W, H, c) => { g.fillStyle = c; rr(g, 0, 0, W, H, W * 0.2); g.fill(); } },
  pyramid: { name: "Cone", cat: "shapes", size: [1, 1, 1], s2: [1, 1], b: { solid: {} }, col: "#e0c06a",
    m: (K, g, c) => { K.cone(g, 0.5, 1, c, 0, 0.5, 0, { seg: 20 }); return g; }, d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); g.lineTo(W / 2, 0); g.lineTo(W, H); g.fill(); } },
  ring: { name: "Ring", cat: "shapes", size: [1, 1, 0.3], s2: [1, 1], b: {}, col: "#c07ae0",
    m: (K, g, c) => { K.tor(g, 0.4, 0.1, c, 0, 0.5, 0); return g; }, d: (g, W, H, c) => { g.strokeStyle = c; g.lineWidth = W * 0.18; g.beginPath(); g.arc(W / 2, H / 2, W * 0.38, 0, Math.PI * 2); g.stroke(); } },
  wall: { name: "Wall", cat: "shapes", size: [4, 2, 0.3], s2: [0.5, 3], b: { solid: {} }, col: "#cfd6de", tile: true,
    m: (K, g, c) => { K.box(g, 4, 2, 0.3, c, 0, 1, 0); return g; }, d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); g.strokeStyle = shade(c, 0.8); g.strokeRect(1, 1, W - 2, H - 2); } },
  // ---------------------------------------------------------------- more free assets (v3.0)
  princess: { name: "Princess", cat: "chars", size: [0.8, 1.9, 0.5], s2: [1, 1.45], b: { player: {} }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: "#e86aa8",
    m: (K, g, c) => { K.person(g, c, { hair: "#e8c050", legs: c }); K.cone(g, 0.42, 0.7, c, 0, 0.35, 0, { seg: 12 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; K.cone(g, 0.04, 0.12, C.gold, Math.cos(a) * 0.14, 1.78, Math.sin(a) * 0.14, { seg: 4 }); } K.cyl(g, 0.16, 0.16, 0.06, C.gold, 0, 1.72, 0, { seg: 12 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.5, H * 0.38); g.lineTo(W * 0.12, H); g.lineTo(W * 0.88, H); g.fill(); circ(g, W / 2, H * 0.26, W * 0.25, C.skin); g.fillStyle = "#e8c050"; g.beginPath(); g.arc(W / 2, H * 0.22, W * 0.27, Math.PI, 0); g.fill(); g.fillRect(W * 0.23, H * 0.22, W * 0.08, H * 0.22); g.fillRect(W * 0.69, H * 0.22, W * 0.08, H * 0.22); g.fillStyle = C.gold; g.beginPath(); g.moveTo(W * 0.32, H * 0.08); g.lineTo(W * 0.36, 0); g.lineTo(W * 0.43, H * 0.06); g.lineTo(W * 0.5, 0); g.lineTo(W * 0.57, H * 0.06); g.lineTo(W * 0.64, 0); g.lineTo(W * 0.68, H * 0.08); g.fill(); eyes2(g, W / 2, H * 0.28, W * 0.09); } },
  ninja: { name: "Ninja", cat: "chars", size: [0.8, 1.8, 0.5], s2: [1, 1.4], b: { player: { speed: 6, jump: 10 } }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: "#2c2f3a",
    m: (K, g, c) => { K.person(g, c, { legs: c, skin: c }); K.box(g, 0.5, 0.1, 0.06, C.skin, 0, 1.46, 0.24); K.box(g, 0.58, 0.07, 0.34, C.red, 0, 0.58, 0); K.box(g, 0.06, 0.06, 0.3, C.red, 0.12, 1.5, -0.3, { rx: 0.5 }); return g; },
    d: (g, W, H, c) => { rr(g, W * 0.2, H * 0.36, W * 0.6, H * 0.46, 10); g.fillStyle = c; g.fill(); g.fillRect(W * 0.26, H * 0.8, W * 0.18, H * 0.2); g.fillRect(W * 0.56, H * 0.8, W * 0.18, H * 0.2); g.fillStyle = C.red; g.fillRect(W * 0.2, H * 0.6, W * 0.6, H * 0.05); circ(g, W / 2, H * 0.24, W * 0.26, c); g.fillStyle = C.skin; g.fillRect(W * 0.3, H * 0.2, W * 0.4, H * 0.08); eyes2(g, W / 2, H * 0.24, W * 0.09); g.fillStyle = C.red; g.fillRect(W * 0.72, H * 0.12, W * 0.24, H * 0.04); } },
  alien: { name: "Alien", cat: "chars", size: [0.7, 1.5, 0.5], s2: [1, 1.3], b: { player: {} }, rig: { hip: 0.46, shoulder: 0.92, armX: 0.28, neck: 0.98 }, col: "#7fdc5a",
    m: (K, g, c) => { for (const s of [-1, 1]) K.box(g, 0.16, 0.46, 0.18, c, s * 0.12, 0.23, 0); K.box(g, 0.46, 0.5, 0.3, "#b0b8c8", 0, 0.72, 0); for (const s of [-1, 1]) K.box(g, 0.12, 0.46, 0.14, c, s * 0.3, 0.72, 0); const h = K.sph(g, 0.3, c, 0, 1.22, 0, { flat: false }); h.scale.set(1.15, 1, 1); for (const s of [-1, 1]) { K.sph(g, 0.09, C.black, s * 0.13, 1.25, 0.24, { flat: false }); K.cyl(g, 0.015, 0.015, 0.25, c, s * 0.12, 1.55, 0, { rz: -s * 0.4 }); K.sph(g, 0.05, C.gold, s * 0.17, 1.67, 0, { e: C.gold, ei: 0.5 }); } return g; },
    d: (g, W, H, c) => { g.fillStyle = "#b0b8c8"; rr(g, W * 0.24, H * 0.45, W * 0.52, H * 0.36, 8); g.fill(); g.fillStyle = c; g.fillRect(W * 0.28, H * 0.8, W * 0.16, H * 0.2); g.fillRect(W * 0.56, H * 0.8, W * 0.16, H * 0.2); g.beginPath(); g.ellipse(W / 2, H * 0.3, W * 0.34, H * 0.17, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.38, H * 0.15); g.lineTo(W * 0.3, 0.02 * H); g.moveTo(W * 0.62, H * 0.15); g.lineTo(W * 0.7, H * 0.02); g.stroke(); circ(g, W * 0.3, H * 0.03, W * 0.05, C.gold); circ(g, W * 0.7, H * 0.03, W * 0.05, C.gold); circ(g, W * 0.38, H * 0.3, W * 0.08, "#111"); circ(g, W * 0.62, H * 0.3, W * 0.08, "#111"); } },
  pirate: { name: "Pirate", cat: "chars", size: [0.8, 1.9, 0.5], s2: [1, 1.45], b: { npc: { text: "Arr! The gold be buried by the palm trees!" } }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: "#c23a3a",
    m: (K, g, c) => { K.person(g, c, { legs: "#3a2a20", hair: "#2a1a10" }); K.cyl(g, 0.34, 0.34, 0.06, C.black, 0, 1.68, 0, { seg: 12 }); K.cyl(g, 0.2, 0.24, 0.2, C.black, 0, 1.8, 0, { seg: 12 }); K.box(g, 0.1, 0.08, 0.03, C.black, 0.1, 1.47, 0.27); K.box(g, 0.58, 0.07, 0.34, C.gold, 0, 0.6, 0); return g; },
    d: (g, W, H, c) => { rr(g, W * 0.2, H * 0.36, W * 0.6, H * 0.46, 10); g.fillStyle = c; g.fill(); g.fillStyle = "#3a2a20"; g.fillRect(W * 0.26, H * 0.8, W * 0.18, H * 0.2); g.fillRect(W * 0.56, H * 0.8, W * 0.18, H * 0.2); circ(g, W / 2, H * 0.26, W * 0.25, C.skin); g.fillStyle = "#222"; g.fillRect(W * 0.12, H * 0.1, W * 0.76, H * 0.05); g.beginPath(); g.moveTo(W * 0.25, H * 0.1); g.lineTo(W * 0.5, 0); g.lineTo(W * 0.75, H * 0.1); g.fill(); eyes2(g, W / 2, H * 0.27, W * 0.09); g.fillRect(W * 0.52, H * 0.22, W * 0.14, H * 0.08); } },
  skeleton: { name: "Skeleton", cat: "chars", size: [0.7, 1.8, 0.4], s2: [1, 1.4], b: { enemy: { move: "patrol", speed: 1.4, range: 3 } }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: "#ece6d6",
    m: (K, g, c) => { for (const s of [-1, 1]) K.box(g, 0.08, 0.55, 0.08, c, s * 0.12, 0.28, 0); K.box(g, 0.36, 0.08, 0.16, c, 0, 0.58, 0); K.box(g, 0.06, 0.5, 0.06, c, 0, 0.86, 0); for (let i = 0; i < 3; i++) K.box(g, 0.44 - i * 0.06, 0.05, 0.2, c, 0, 0.8 + i * 0.12, 0); for (const s of [-1, 1]) K.box(g, 0.07, 0.56, 0.07, c, s * 0.3, 0.86, 0); K.sph(g, 0.24, c, 0, 1.38, 0, { flat: false }); for (const s of [-1, 1]) K.sph(g, 0.06, C.black, s * 0.09, 1.4, 0.19, { seg: 8 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.3, H * 0.75, W * 0.08, H * 0.25); g.fillRect(W * 0.62, H * 0.75, W * 0.08, H * 0.25); g.fillRect(W * 0.47, H * 0.4, W * 0.06, H * 0.38); for (let i = 0; i < 3; i++) g.fillRect(W * (0.28 + i * 0.03), H * (0.45 + i * 0.09), W * (0.44 - i * 0.06), H * 0.04); g.fillRect(W * 0.18, H * 0.42, W * 0.06, H * 0.32); g.fillRect(W * 0.76, H * 0.42, W * 0.06, H * 0.32); circ(g, W / 2, H * 0.22, W * 0.22, c); circ(g, W * 0.42, H * 0.22, W * 0.06, "#222"); circ(g, W * 0.58, H * 0.22, W * 0.06, "#222"); } },
  zombie: { name: "Zombie", cat: "chars", size: [0.8, 1.8, 0.5], s2: [1, 1.4], b: { enemy: { move: "chase", speed: 1, range: 6 } }, rig: { hip: 0.56, shoulder: 1.12, armX: 0.3, neck: 1.18 }, col: "#5a8a6a",
    m: (K, g, c) => { K.person(g, "#6a5a8a", { skin: c, legs: "#3a3a4a", hair: "#2a3a2a" }); return g; },
    d: (g, W, H, c) => { rr(g, W * 0.2, H * 0.36, W * 0.6, H * 0.46, 10); g.fillStyle = "#6a5a8a"; g.fill(); g.fillStyle = "#3a3a4a"; g.fillRect(W * 0.26, H * 0.8, W * 0.18, H * 0.2); g.fillRect(W * 0.56, H * 0.8, W * 0.18, H * 0.2); g.fillStyle = c; g.fillRect(W * 0.6, H * 0.4, W * 0.4, H * 0.08); circ(g, W / 2, H * 0.24, W * 0.26, c); eyes2(g, W / 2, H * 0.24, W * 0.09); } },
  spider: { name: "Spider", cat: "chars", size: [1, 0.5, 1], s2: [1.2, 0.7], b: { enemy: { move: "patrol", speed: 2, range: 3 } }, rig: { blob: true }, col: "#3a2a3a",
    m: (K, g, c) => { const b = K.sph(g, 0.3, c, 0, 0.32, -0.1, { flat: false }); b.scale.set(1, 0.8, 1.2); K.sph(g, 0.18, c, 0, 0.3, 0.28, { flat: false }); K.eyes(g, 0.36, 0.42, 0.07, 0.04); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) K.box(g, 0.5, 0.04, 0.04, c, s * 0.4, 0.2, -0.25 + i * 0.16, { rz: s * 0.5 }); return g; },
    d: (g, W, H, c) => { g.strokeStyle = c; g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(W / 2, H * 0.5); g.lineTo(W * (0.08 + i * 0.08), H * 0.3); g.lineTo(W * (0.02 + i * 0.06), H); g.moveTo(W / 2, H * 0.5); g.lineTo(W * (0.92 - i * 0.08), H * 0.3); g.lineTo(W * (0.98 - i * 0.06), H); g.stroke(); } g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H * 0.5, W * 0.24, H * 0.3, 0, 0, Math.PI * 2); g.fill(); eyes2(g, W / 2, H * 0.45, W * 0.07); } },
  bee: { name: "Bee", cat: "chars", size: [0.6, 0.5, 0.7], s2: [0.8, 0.7], b: { enemy: { move: "patrol", speed: 2.5, range: 3, fly: true } }, rig: { wingX: 0.05, wingY: 0.4, fly: true }, col: C.gold, float: 0.8,
    m: (K, g, c) => { const b = K.sph(g, 0.22, c, 0, 0.3, 0, { flat: false }); b.scale.set(1, 1, 1.4); for (const z of [-0.1, 0.06]) K.cyl(g, 0.225, 0.225, 0.06, C.black, 0, 0.3, z, { rx: Math.PI / 2, seg: 14 }); K.eyes(g, 0.36, 0.27, 0.08, 0.04); for (const s of [-1, 1]) { const w = K.sph(g, 0.14, "#e8f6ff", s * 0.2, 0.5, 0, { op: 0.7, flat: false }); w.scale.set(1, 0.3, 0.7); } K.cone(g, 0.05, 0.12, C.black, 0, 0.3, -0.36, { rx: -Math.PI / 2 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#e8f6ffcc"; g.beginPath(); g.ellipse(W * 0.4, H * 0.25, W * 0.16, H * 0.22, -0.4, 0, Math.PI * 2); g.ellipse(W * 0.6, H * 0.25, W * 0.16, H * 0.22, 0.4, 0, Math.PI * 2); g.fill(); g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H * 0.62, W * 0.4, H * 0.3, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = "#222"; g.fillRect(W * 0.35, H * 0.34, W * 0.08, H * 0.56); g.fillRect(W * 0.55, H * 0.34, W * 0.08, H * 0.56); eyes2(g, W * 0.78, H * 0.55, W * 0.06); } },
  penguin: { name: "Penguin", cat: "chars", size: [0.6, 0.9, 0.5], s2: [0.8, 1], b: { npc: { text: "Brrr! Watch out, the ice is slippery." } }, rig: { blob: true }, col: "#22252a",
    m: (K, g, c) => { const b = K.sph(g, 0.3, c, 0, 0.42, 0, { flat: false }); b.scale.set(1, 1.4, 0.9); const f = K.sph(g, 0.24, C.white, 0, 0.4, 0.08, { flat: false }); f.scale.set(1, 1.4, 0.8); K.eyes(g, 0.72, 0.22, 0.08, 0.04); K.cone(g, 0.05, 0.14, C.orange, 0, 0.66, 0.3, { rx: Math.PI / 2 }); for (const s of [-1, 1]) K.box(g, 0.12, 0.04, 0.18, C.orange, s * 0.1, 0.02, 0.06); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H * 0.55, W * 0.38, H * 0.44, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.ellipse(W / 2, H * 0.62, W * 0.26, H * 0.32, 0, 0, Math.PI * 2); g.fill(); eyes2(g, W / 2, H * 0.28, W * 0.1); g.fillStyle = C.orange; g.beginPath(); g.moveTo(W * 0.42, H * 0.38); g.lineTo(W * 0.58, H * 0.38); g.lineTo(W / 2, H * 0.46); g.fill(); } },
  frog: { name: "Frog", cat: "chars", size: [0.6, 0.5, 0.6], s2: [0.9, 0.7], b: { player: { jump: 11 } }, rig: { quad: true, hip: 0.18, neck: 0.4, neckZ: 0.2 }, col: "#4cbf4c",
    m: (K, g, c) => { const b = K.sph(g, 0.26, c, 0, 0.26, 0, { flat: false }); b.scale.set(1.1, 0.8, 1); for (const s of [-1, 1]) { K.sph(g, 0.09, c, s * 0.13, 0.46, 0.14); K.sph(g, 0.05, C.white, s * 0.13, 0.5, 0.2, { seg: 8 }); K.sph(g, 0.03, C.black, s * 0.13, 0.5, 0.24, { seg: 8 }); K.box(g, 0.1, 0.16, 0.1, c, s * 0.18, 0.08, 0.14); K.box(g, 0.12, 0.16, 0.2, c, s * 0.2, 0.08, -0.14); } return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H * 0.62, W * 0.42, H * 0.32, 0, 0, Math.PI * 2); g.fill(); circ(g, W * 0.33, H * 0.28, W * 0.14, c); circ(g, W * 0.67, H * 0.28, W * 0.14, c); eyes2(g, W / 2, H * 0.28, W * 0.17); g.strokeStyle = shade(c, 0.6); g.lineWidth = 2; g.beginPath(); g.arc(W / 2, H * 0.55, W * 0.15, 0.2, Math.PI - 0.2); g.stroke(); } },
  dog: { name: "Dog", cat: "chars", size: [0.5, 0.7, 1], s2: [1.1, 0.9], b: { npc: { text: "Woof! Woof!" } }, rig: { quad: true, hip: 0.26, neck: 0.5, neckZ: 0.3 }, col: "#c8925a",
    m: (K, g, c) => { const b = K.sph(g, 0.24, c, 0, 0.42, 0); b.scale.set(1, 0.9, 1.7); K.sph(g, 0.18, c, 0, 0.62, 0.42); K.box(g, 0.14, 0.12, 0.16, shade(c, 1.15), 0, 0.57, 0.6); K.sph(g, 0.04, C.black, 0, 0.6, 0.68, { seg: 8 }); K.eyes(g, 0.68, 0.56, 0.08, 0.035); for (const s of [-1, 1]) { K.box(g, 0.06, 0.2, 0.12, shade(c, 0.7), s * 0.17, 0.62, 0.38); K.cyl(g, 0.05, 0.05, 0.3, c, s * 0.12, 0.15, 0.24); K.cyl(g, 0.05, 0.05, 0.3, c, s * 0.12, 0.15, -0.24); } K.cyl(g, 0.03, 0.02, 0.3, c, 0, 0.55, -0.48, { rx: -0.8 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W * 0.45, H * 0.55, W * 0.3, H * 0.2, 0, 0, Math.PI * 2); g.fill(); circ(g, W * 0.76, H * 0.35, H * 0.2, c); g.fillStyle = shade(c, 0.7); g.beginPath(); g.ellipse(W * 0.68, H * 0.38, W * 0.05, H * 0.14, 0.3, 0, Math.PI * 2); g.fill(); g.fillStyle = c; g.fillRect(W * 0.2, H * 0.65, W * 0.08, H * 0.35); g.fillRect(W * 0.6, H * 0.65, W * 0.08, H * 0.35); g.fillRect(W * 0.08, H * 0.36, W * 0.06, H * 0.2); eyes2(g, W * 0.8, H * 0.32, H * 0.05); circ(g, W * 0.94, H * 0.4, H * 0.04, "#222"); } },
  sword: { name: "Sword", cat: "items", size: [0.2, 1, 0.1], s2: [0.5, 1], b: { collect: { points: 3 }, spin: { speed: 1 } }, col: "#d6dee8", float: 0.3,
    m: (K, g, c) => { K.box(g, 0.1, 0.7, 0.03, c, 0, 0.6, 0, { m: 0.8, r: 0.3 }); K.box(g, 0.34, 0.06, 0.08, C.gold, 0, 0.24, 0); K.box(g, 0.06, 0.2, 0.06, C.dkwood, 0, 0.12, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.42, H * 0.7); g.lineTo(W * 0.42, H * 0.1); g.lineTo(W / 2, 0); g.lineTo(W * 0.58, H * 0.1); g.lineTo(W * 0.58, H * 0.7); g.fill(); g.fillStyle = C.gold; g.fillRect(W * 0.15, H * 0.7, W * 0.7, H * 0.07); g.fillStyle = C.dkwood; g.fillRect(W * 0.43, H * 0.77, W * 0.14, H * 0.23); } },
  shield: { name: "Shield", cat: "items", size: [0.6, 0.7, 0.1], s2: [0.7, 0.8], b: { collect: { points: 0, life: 1 }, spin: { speed: 1 } }, col: "#3f7fe0", float: 0.3,
    m: (K, g, c) => { K.cyl(g, 0.3, 0.3, 0.06, c, 0, 0.35, 0, { rx: Math.PI / 2, seg: 16 }); K.cyl(g, 0.2, 0.2, 0.07, C.white, 0, 0.35, 0.01, { rx: Math.PI / 2, seg: 16 }); K.sph(g, 0.07, C.gold, 0, 0.35, 0.05); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.1, H * 0.05); g.lineTo(W * 0.9, H * 0.05); g.lineTo(W * 0.9, H * 0.5); g.quadraticCurveTo(W * 0.9, H * 0.85, W / 2, H); g.quadraticCurveTo(W * 0.1, H * 0.85, W * 0.1, H * 0.5); g.fill(); g.fillStyle = "#fff"; g.fillRect(W * 0.44, H * 0.12, W * 0.12, H * 0.7); g.fillRect(W * 0.2, H * 0.35, W * 0.6, H * 0.12); } },
  crown: { name: "Crown", cat: "items", size: [0.5, 0.4, 0.5], s2: [0.8, 0.6], b: { collect: { points: 25 }, spin: { speed: 1 } }, col: C.gold, float: 0.4,
    m: (K, g, c) => { K.cyl(g, 0.24, 0.22, 0.18, c, 0, 0.09, 0, { seg: 10, m: 0.6, r: 0.3 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; K.cone(g, 0.06, 0.18, c, Math.cos(a) * 0.2, 0.27, Math.sin(a) * 0.2, { seg: 4, m: 0.6 }); K.sph(g, 0.035, C.red, Math.cos(a) * 0.235, 0.09, Math.sin(a) * 0.235, { seg: 6 }); } return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.08, H); g.lineTo(W * 0.08, H * 0.2); g.lineTo(W * 0.3, H * 0.55); g.lineTo(W / 2, H * 0.05); g.lineTo(W * 0.7, H * 0.55); g.lineTo(W * 0.92, H * 0.2); g.lineTo(W * 0.92, H); g.fill(); circ(g, W / 2, H * 0.78, W * 0.08, C.red); circ(g, W * 0.25, H * 0.8, W * 0.06, "#3f7fe0"); circ(g, W * 0.75, H * 0.8, W * 0.06, "#3f7fe0"); } },
  apple: { name: "Apple", cat: "items", size: [0.4, 0.45, 0.4], s2: [0.6, 0.6], b: { collect: { points: 2 } }, col: C.red, float: 0.3,
    m: (K, g, c) => { K.sph(g, 0.2, c, 0, 0.2, 0, { flat: false }); K.cyl(g, 0.015, 0.015, 0.1, C.dkwood, 0, 0.42, 0, { seg: 4 }); const l = K.sph(g, 0.06, C.green, 0.06, 0.44, 0); l.scale.set(1, 0.4, 0.6); return g; },
    d: (g, W, H, c) => { circ(g, W * 0.38, H * 0.6, W * 0.32, c); circ(g, W * 0.62, H * 0.6, W * 0.32, c); g.fillStyle = C.dkwood; g.fillRect(W * 0.47, H * 0.05, W * 0.06, H * 0.25); g.fillStyle = C.green; g.beginPath(); g.ellipse(W * 0.65, H * 0.15, W * 0.14, H * 0.07, -0.4, 0, Math.PI * 2); g.fill(); } },
  coinbag: { name: "Bag of gold", cat: "items", size: [0.5, 0.6, 0.5], s2: [0.7, 0.8], b: { collect: { points: 15 } }, col: "#b8864a", float: 0.2,
    m: (K, g, c) => { const b = K.sph(g, 0.25, c, 0, 0.25, 0, { flat: false }); b.scale.set(1, 0.95, 1); K.cyl(g, 0.08, 0.12, 0.12, c, 0, 0.52, 0); K.cyl(g, 0.1, 0.1, 0.04, C.gold, 0, 0.47, 0); K.box(g, 0.14, 0.14, 0.02, C.gold, 0, 0.25, 0.25); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H * 0.65, W * 0.42, H * 0.34, 0, 0, Math.PI * 2); g.fill(); g.fillRect(W * 0.38, H * 0.12, W * 0.24, H * 0.25); g.fillStyle = C.gold; g.fillRect(W * 0.34, H * 0.28, W * 0.32, H * 0.06); g.font = `bold ${Math.round(H * 0.35)}px sans-serif`; g.textAlign = "center"; g.fillText("$", W / 2, H * 0.8); } },
  lantern: { name: "Lantern", cat: "items", size: [0.4, 0.6, 0.4], s2: [0.5, 0.7], b: {}, col: "#ffd96a",
    m: (K, g, c) => { K.box(g, 0.3, 0.06, 0.3, C.black, 0, 0.03, 0); K.box(g, 0.24, 0.34, 0.24, c, 0, 0.23, 0, { e: c, ei: 0.9, op: 0.9 }); K.cone(g, 0.22, 0.14, C.black, 0, 0.47, 0, { seg: 4, ry: Math.PI / 4 }); K.tor(g, 0.06, 0.015, C.black, 0, 0.58, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#222"; g.fillRect(W * 0.2, H * 0.9, W * 0.6, H * 0.1); g.beginPath(); g.moveTo(W * 0.15, H * 0.3); g.lineTo(W / 2, H * 0.1); g.lineTo(W * 0.85, H * 0.3); g.fill(); g.fillStyle = c; g.fillRect(W * 0.25, H * 0.3, W * 0.5, H * 0.6); } },
  sandblock: { name: "Sand block", cat: "blocks", size: [1, 1, 1], s2: [1, 1], tile: true, b: { solid: {} }, col: C.sand,
    m: (K, g, c) => { K.box(g, 1, 1, 1, c, 0, 0.5, 0); return g; },
    d: (g, W, H, c) => { blockTile(g, W, H, null, c); g.fillStyle = shade(c, 0.85); for (let i = 0; i < 9; i++) g.fillRect(((i * 37) % 9) * W / 9, ((i * 53) % 9) * H / 9, W / 14, H / 14); } },
  snowblock: { name: "Snow block", cat: "blocks", size: [1, 1, 1], s2: [1, 1], tile: true, b: { solid: {} }, col: "#9aa8c0",
    m: (K, g, c) => { K.box(g, 1, 0.8, 1, c, 0, 0.4, 0); K.box(g, 1.02, 0.22, 1.02, C.white, 0, 0.89, 0); return g; },
    d: (g, W, H, c) => blockTile(g, W, H, "#ffffff", c) },
  woodplank: { name: "Wooden plank (jump through)", cat: "blocks", size: [3, 0.25, 1], s2: [3, 0.35], tile: true, b: { solid: { oneway: true } }, col: C.wood,
    m: (K, g, c) => { for (let i = 0; i < 3; i++) K.box(g, 0.96, 0.2, 1, i % 2 ? shade(c, 0.9) : c, -1 + i, 0.12, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, 0, W, H); g.fillStyle = shade(c, 0.75); for (let i = 1; i < 3; i++) g.fillRect((i * W) / 3 - 1, 0, 2, H); g.fillRect(0, H - 3, W, 3); } },
  glassblock: { name: "Glass block", cat: "blocks", size: [1, 1, 1], s2: [1, 1], tile: true, b: { solid: {} }, col: "#9fe0ff",
    m: (K, g, c) => { K.box(g, 1, 1, 1, c, 0, 0.5, 0, { op: 0.45, r: 0.1, shadow: false }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c + "88"; g.fillRect(0, 0, W, H); g.strokeStyle = "#ffffffcc"; g.lineWidth = 3; g.strokeRect(2, 2, W - 4, H - 4); g.beginPath(); g.moveTo(W * 0.2, H * 0.5); g.lineTo(W * 0.5, H * 0.2); g.stroke(); } },
  qblock: { name: "Bonus block", cat: "blocks", size: [1, 1, 1], s2: [1, 1], b: { solid: {} }, col: "#ffb627",
    m: (K, g, c) => { K.box(g, 1, 1, 1, c, 0, 0.5, 0); for (const z of [-0.51, 0.51]) { K.box(g, 0.3, 0.1, 0.02, C.white, 0, 0.66, z); K.box(g, 0.1, 0.18, 0.02, C.white, 0.1, 0.55, z); K.box(g, 0.1, 0.1, 0.02, C.white, 0, 0.25, z); } return g; },
    d: (g, W, H, c) => { blockTile(g, W, H, null, c, shade(c, 0.6)); g.fillStyle = "#fff"; g.font = `bold ${Math.round(H * 0.7)}px sans-serif`; g.textAlign = "center"; g.fillText("?", W / 2, H * 0.78); } },
  cactus: { name: "Cactus", cat: "nature", size: [0.8, 1.6, 0.5], s2: [0.9, 1.5], b: { hazard: {} }, col: "#3f9a4a",
    m: (K, g, c) => { K.cyl(g, 0.18, 0.2, 1.5, c, 0, 0.75, 0, { seg: 8 }); for (const s of [-1, 1]) { K.cyl(g, 0.1, 0.1, 0.4, c, s * 0.3, 0.7 + (s > 0 ? 0.2 : 0), 0, { rz: Math.PI / 2, seg: 6 }); K.cyl(g, 0.1, 0.1, 0.4, c, s * 0.45, 0.9 + (s > 0 ? 0.2 : 0), 0, { seg: 6 }); } return g; },
    d: (g, W, H, c) => { g.fillStyle = c; rr(g, W * 0.36, H * 0.02, W * 0.28, H * 0.98, W * 0.14); g.fill(); rr(g, W * 0.06, H * 0.3, W * 0.2, H * 0.3, W * 0.1); g.fill(); rr(g, W * 0.74, H * 0.2, W * 0.2, H * 0.3, W * 0.1); g.fill(); g.fillRect(W * 0.15, H * 0.5, W * 0.25, H * 0.08); g.fillRect(W * 0.6, H * 0.42, W * 0.25, H * 0.08); } },
  crystal: { name: "Crystal", cat: "nature", size: [0.6, 1, 0.6], s2: [0.7, 1], b: { collect: { points: 10 } }, col: "#8a6aff",
    m: (K, g, c) => { K.cone(g, 0.2, 0.9, c, 0, 0.45, 0, { seg: 5, e: c, ei: 0.35, op: 0.9 }); K.cone(g, 0.12, 0.5, shade(c, 1.2), 0.16, 0.25, 0.05, { seg: 5, rz: -0.4, e: c, ei: 0.3 }); K.cone(g, 0.1, 0.4, shade(c, 0.9), -0.15, 0.2, -0.05, { seg: 5, rz: 0.4, e: c, ei: 0.3 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W * 0.7, H * 0.3); g.lineTo(W * 0.62, H); g.lineTo(W * 0.38, H); g.lineTo(W * 0.3, H * 0.3); g.fill(); g.fillStyle = shade(c, 1.3); g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W * 0.5, H); g.lineTo(W * 0.38, H); g.lineTo(W * 0.3, H * 0.3); g.fill(); } },
  stump: { name: "Tree stump", cat: "nature", size: [0.8, 0.5, 0.8], s2: [0.9, 0.5], b: { solid: {} }, col: C.wood,
    m: (K, g, c) => { K.cyl(g, 0.36, 0.42, 0.5, c, 0, 0.25, 0, { seg: 10 }); K.cyl(g, 0.34, 0.34, 0.02, "#e0c08a", 0, 0.51, 0, { seg: 10 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.1, H * 0.2, W * 0.8, H * 0.8); g.fillStyle = "#e0c08a"; g.beginPath(); g.ellipse(W / 2, H * 0.2, W * 0.4, H * 0.18, 0, 0, Math.PI * 2); g.fill(); } },
  snowman: { name: "Snowman", cat: "nature", size: [0.9, 1.7, 0.9], s2: [1, 1.6], b: { solid: {} }, col: C.white,
    m: (K, g, c) => { K.sph(g, 0.45, c, 0, 0.42, 0, { flat: false }); K.sph(g, 0.32, c, 0, 1.05, 0, { flat: false }); K.sph(g, 0.22, c, 0, 1.5, 0, { flat: false }); K.cone(g, 0.04, 0.2, C.orange, 0, 1.5, 0.28, { rx: Math.PI / 2 }); K.eyes(g, 1.57, 0.18, 0.08, 0.035); K.cyl(g, 0.16, 0.16, 0.24, C.black, 0, 1.8, 0); K.cyl(g, 0.24, 0.24, 0.03, C.black, 0, 1.69, 0); K.tor(g, 0.25, 0.05, C.red, 0, 1.3, 0, { rx: Math.PI / 2 }); return g; },
    d: (g, W, H, c) => { circ(g, W / 2, H * 0.78, W * 0.42, c, "#ccd"); circ(g, W / 2, H * 0.45, W * 0.3, c, "#ccd"); circ(g, W / 2, H * 0.22, W * 0.2, c, "#ccd"); g.fillStyle = "#222"; g.fillRect(W * 0.34, 0, W * 0.32, H * 0.1); circ(g, W * 0.44, H * 0.2, W * 0.03, "#222"); circ(g, W * 0.56, H * 0.2, W * 0.03, "#222"); g.fillStyle = C.orange; g.fillRect(W * 0.5, H * 0.23, W * 0.16, H * 0.03); } },
  lilypad: { name: "Lily pad (floats)", cat: "nature", size: [1.4, 0.1, 1.4], s2: [1.4, 0.3], b: { solid: {} }, col: "#4cae4f",
    m: (K, g, c) => { K.cyl(g, 0.7, 0.7, 0.08, c, 0, 0.04, 0, { seg: 14 }); K.sph(g, 0.1, C.pink, 0.2, 0.12, 0.1); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H / 2, W / 2, H / 2, 0, 0.3, Math.PI * 2); g.lineTo(W / 2, H / 2); g.fill(); } },
  sunflower: { name: "Sunflower", cat: "nature", size: [0.6, 1.6, 0.4], s2: [0.7, 1.5], b: {}, col: C.gold,
    m: (K, g, c) => { K.cyl(g, 0.03, 0.04, 1.4, C.green, 0, 0.7, 0, { seg: 5 }); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; K.box(g, 0.08, 0.16, 0.02, c, Math.cos(a) * 0.17, 1.45 + Math.sin(a) * 0.17, 0.02, { rz: a - Math.PI / 2 }); } K.cyl(g, 0.12, 0.12, 0.05, C.dkwood, 0, 1.45, 0.04, { rx: Math.PI / 2, seg: 10 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.green; g.fillRect(W * 0.46, H * 0.3, W * 0.08, H * 0.7); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; circ(g, W / 2 + Math.cos(a) * W * 0.26, H * 0.2 + Math.sin(a) * W * 0.26, W * 0.12, c); } circ(g, W / 2, H * 0.2, W * 0.18, C.dkwood); } },
  windmill: { name: "Windmill", cat: "build", size: [3, 6, 3], s2: [3, 5.5], b: { solid: {} }, col: "#e8dcc8",
    m: (K, g, c) => { K.cyl(g, 0.9, 1.3, 4, c, 0, 2, 0, { seg: 8 }); K.cone(g, 1.1, 1.2, C.brick, 0, 4.6, 0, { seg: 8 }); K.box(g, 0.5, 0.9, 0.1, C.dkwood, 0, 0.45, 1.25); for (let i = 0; i < 4; i++) K.box(g, 0.35, 2.4, 0.05, C.white, Math.cos((i * Math.PI) / 2) * 1.2, 3.8 + Math.sin((i * Math.PI) / 2) * 1.2, 1.2, { rz: (i * Math.PI) / 2 + Math.PI / 2 }); K.sph(g, 0.18, C.dkwood, 0, 3.8, 1.2); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.3, H); g.lineTo(W * 0.38, H * 0.35); g.lineTo(W * 0.62, H * 0.35); g.lineTo(W * 0.7, H); g.fill(); g.fillStyle = C.brick; g.beginPath(); g.moveTo(W * 0.34, H * 0.36); g.lineTo(W / 2, H * 0.22); g.lineTo(W * 0.66, H * 0.36); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = W * 0.06; g.beginPath(); g.moveTo(W * 0.05, H * 0.05); g.lineTo(W * 0.95, H * 0.55); g.moveTo(W * 0.95, H * 0.05); g.lineTo(W * 0.05, H * 0.55); g.stroke(); g.fillStyle = C.dkwood; g.fillRect(W * 0.44, H * 0.82, W * 0.12, H * 0.18); } },
  fountain: { name: "Fountain", cat: "build", size: [2.4, 1.6, 2.4], s2: [2.4, 1.5], b: { solid: {} }, col: C.stone,
    m: (K, g, c) => { K.cyl(g, 1.2, 1.2, 0.45, c, 0, 0.22, 0, { seg: 16 }); K.cyl(g, 1.05, 1.05, 0.05, C.water, 0, 0.44, 0, { seg: 16, op: 0.85 }); K.cyl(g, 0.15, 0.2, 0.9, c, 0, 0.8, 0, { seg: 8 }); K.cyl(g, 0.5, 0.3, 0.15, c, 0, 1.25, 0, { seg: 12 }); K.sph(g, 0.18, C.water, 0, 1.45, 0, { op: 0.7, flat: false }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, H * 0.6, W, H * 0.4); g.fillRect(W * 0.44, H * 0.2, W * 0.12, H * 0.4); g.fillRect(W * 0.3, H * 0.18, W * 0.4, H * 0.06); g.fillStyle = C.water; g.fillRect(W * 0.05, H * 0.62, W * 0.9, H * 0.08); g.strokeStyle = C.water; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, H * 0.18); g.quadraticCurveTo(W * 0.2, 0, W * 0.15, H * 0.6); g.moveTo(W / 2, H * 0.18); g.quadraticCurveTo(W * 0.8, 0, W * 0.85, H * 0.6); g.stroke(); } },
  bench: { name: "Bench", cat: "build", size: [1.6, 0.9, 0.6], s2: [1.6, 0.8], b: { solid: {} }, col: C.wood,
    m: (K, g, c) => { K.box(g, 1.6, 0.08, 0.5, c, 0, 0.45, 0); K.box(g, 1.6, 0.35, 0.06, c, 0, 0.75, -0.24); for (const s of [-1, 1]) K.box(g, 0.08, 0.45, 0.45, C.black, s * 0.7, 0.22, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, H * 0.45, W, H * 0.12); g.fillRect(0, H * 0.05, W, H * 0.25); g.fillStyle = "#222"; g.fillRect(W * 0.08, H * 0.55, W * 0.06, H * 0.45); g.fillRect(W * 0.86, H * 0.55, W * 0.06, H * 0.45); } },
  stall: { name: "Market stall", cat: "build", size: [2.4, 2.4, 1.6], s2: [2.4, 2.2], b: { solid: {} }, col: "#e0463c",
    m: (K, g, c) => { K.box(g, 2.2, 0.9, 1.2, C.wood, 0, 0.45, 0); for (const x of [-1.05, 1.05]) K.box(g, 0.08, 2.2, 0.08, C.dkwood, x, 1.1, 0.55); for (let i = 0; i < 6; i++) K.box(g, 0.4, 0.08, 1.6, i % 2 ? C.white : c, -1 + i * 0.4, 2.25, 0.1, { rx: 0.15 }); for (let i = 0; i < 4; i++) K.sph(g, 0.1, [C.red, C.orange, C.gold, C.green][i], -0.6 + i * 0.4, 0.98, 0.2); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.wood; g.fillRect(W * 0.05, H * 0.6, W * 0.9, H * 0.4); g.fillStyle = C.dkwood; g.fillRect(W * 0.06, H * 0.15, W * 0.04, H * 0.5); g.fillRect(W * 0.9, H * 0.15, W * 0.04, H * 0.5); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? "#fff" : c; g.fillRect((i * W) / 6, 0, W / 6, H * 0.18); } for (let i = 0; i < 4; i++) circ(g, W * (0.25 + i * 0.17), H * 0.56, W * 0.05, [C.red, C.orange, C.gold, C.green][i]); } },
  lighthouse: { name: "Lighthouse", cat: "build", size: [2, 7, 2], s2: [2, 6.5], b: { solid: {} }, col: C.white,
    m: (K, g, c) => { for (let i = 0; i < 5; i++) K.cyl(g, 0.9 - i * 0.1, 1 - i * 0.1, 1.1, i % 2 ? C.red : c, 0, 0.55 + i * 1.1, 0, { seg: 12 }); K.cyl(g, 0.55, 0.55, 0.7, "#ffe9a8", 0, 5.85, 0, { seg: 10, e: "#ffd96a", ei: 0.9 }); K.cone(g, 0.7, 0.7, C.red, 0, 6.55, 0, { seg: 10 }); return g; },
    d: (g, W, H, c) => { for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? C.red : c; const w = W * (0.6 - i * 0.05); g.fillRect(W / 2 - w / 2, H * (0.85 - i * 0.14), w, H * 0.15); } g.fillStyle = "#ffe9a8"; g.fillRect(W * 0.32, H * 0.1, W * 0.36, H * 0.1); g.fillStyle = C.red; g.beginPath(); g.moveTo(W * 0.25, H * 0.1); g.lineTo(W / 2, 0); g.lineTo(W * 0.75, H * 0.1); g.fill(); } },
  igloo: { name: "Igloo", cat: "build", size: [3, 1.6, 3], s2: [3, 1.6], b: { solid: {} }, col: "#eef6ff",
    m: (K, g, c) => { const d = K.sph(g, 1.5, c, 0, 0, 0, { seg: 12, seg2: 8 }); d.scale.set(1, 1.05, 1); K.cyl(g, 0.45, 0.45, 0.9, c, 0, 0.45, 1.45, { rx: Math.PI / 2, seg: 10 }); K.cyl(g, 0.34, 0.34, 0.92, "#3a4a5a", 0, 0.38, 1.47, { rx: Math.PI / 2, seg: 10 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.arc(W / 2, H, W * 0.48, Math.PI, 0); g.fill(); g.strokeStyle = "#bcd"; g.lineWidth = 2; for (let i = 1; i < 4; i++) { g.beginPath(); g.arc(W / 2, H, W * 0.48, Math.PI, 0); g.stroke(); g.beginPath(); g.moveTo(0, H - i * H * 0.24); g.lineTo(W, H - i * H * 0.24); g.stroke(); } g.fillStyle = "#3a4a5a"; g.beginPath(); g.arc(W / 2, H, W * 0.12, Math.PI, 0); g.fill(); } },
  beachball: { name: "Beach ball", cat: "sports", size: [0.7, 0.7, 0.7], s2: [0.8, 0.8], b: { ball: { bounce: 0.9, kick: 10 } }, col: C.red,
    m: (K, g, c) => { K.sph(g, 0.35, C.white, 0, 0.35, 0, { flat: false, seg: 16 }); for (const [i, col] of [[0, c], [2, "#3f7fe0"], [4, C.gold]]) { const m = K.sph(g, 0.352, col, 0, 0.35, 0, { flat: false, seg: 16 }); m.geometry.dispose(); m.geometry = new m.geometry.constructor(0.352, 16, 10, (i / 6) * Math.PI * 2, Math.PI / 3); } return g; },
    d: (g, W, H, c) => { const cols = [c, "#fff", "#3f7fe0", "#fff", C.gold, "#fff"]; for (let i = 0; i < 6; i++) { g.fillStyle = cols[i]; g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, W * 0.48, (i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2); g.fill(); } } },
  golfhole: { name: "Golf hole (score zone)", cat: "sports", size: [1, 1.6, 1], s2: [1, 1.6], b: { scorezone: { points: 1 } }, col: C.red,
    m: (K, g, c) => { K.cyl(g, 0.4, 0.4, 0.02, C.black, 0, 0.01, 0, { seg: 16 }); K.cyl(g, 0.02, 0.02, 1.5, C.white, 0, 0.75, 0, { seg: 4 }); K.box(g, 0.5, 0.3, 0.02, c, 0.25, 1.35, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#222"; g.fillRect(W * 0.1, H * 0.94, W * 0.8, H * 0.06); g.fillStyle = "#fff"; g.fillRect(W * 0.46, 0, W * 0.06, H * 0.95); g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.52, 0); g.lineTo(W * 0.95, H * 0.1); g.lineTo(W * 0.52, H * 0.2); g.fill(); } },
  finishline: { name: "Finish line", cat: "sports", size: [6, 3.5, 0.4], s2: [4, 3], b: { goal: {} }, col: C.red,
    m: (K, g, c) => { for (const s of [-1, 1]) K.cyl(g, 0.1, 0.1, 3.4, C.metal, s * 2.9, 1.7, 0, { seg: 6 }); K.box(g, 5.8, 0.6, 0.1, C.white, 0, 3.1, 0); for (let i = 0; i < 12; i++) K.box(g, 0.24, 0.3, 0.12, C.black, -2.75 + i * 0.5, 3.1 + (i % 2 ? 0.15 : -0.15), 0); K.box(g, 6, 0.02, 0.6, C.white, 0, 0.01, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#bbb"; g.fillRect(0, 0, W * 0.05, H); g.fillRect(W * 0.95, 0, W * 0.05, H); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? "#fff" : "#222"; g.fillRect(W * 0.05 + (i * W * 0.9) / 16, j * H * 0.1, (W * 0.9) / 16, H * 0.1); } } },
  truck: { name: "Truck", cat: "vehicles", size: [2, 2, 4.2], s2: [2.6, 1.4], b: { player: { style: "car", speed: 4 } }, col: "#3f7fe0",
    m: (K, g, c) => { K.box(g, 1.9, 1.2, 2.6, C.white, 0, 1.1, -0.7); K.box(g, 1.9, 1.1, 1.4, c, 0, 1.0, 1.35); K.box(g, 1.6, 0.5, 0.05, "#9fd8ff", 0, 1.3, 2.06, { op: 0.9 }); for (const x of [-0.9, 0.9]) for (const z of [-1.5, 0.1, 1.4]) K.cyl(g, 0.38, 0.38, 0.3, C.black, x, 0.38, z, { rz: Math.PI / 2, seg: 12 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#f4f4f4"; g.fillRect(0, H * 0.05, W * 0.64, H * 0.65); g.fillStyle = c; rr(g, W * 0.64, H * 0.25, W * 0.36, H * 0.45, 6); g.fill(); g.fillStyle = "#9fd8ff"; g.fillRect(W * 0.76, H * 0.3, W * 0.18, H * 0.16); for (const x of [0.16, 0.48, 0.82]) circ(g, W * x, H * 0.8, H * 0.18, "#222"); } },
  rocket: { name: "Rocket", cat: "vehicles", size: [1.4, 4, 1.4], s2: [1.2, 3.4], b: { goal: {} }, col: C.white,
    m: (K, g, c) => { K.cyl(g, 0.45, 0.5, 2.6, c, 0, 1.7, 0, { seg: 14 }); K.cone(g, 0.45, 1, C.red, 0, 3.5, 0, { seg: 14 }); K.cyl(g, 0.2, 0.2, 0.05, "#9fd8ff", 0, 2.6, 0.45, { rx: Math.PI / 2, seg: 12 }); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; K.box(g, 0.08, 0.8, 0.5, C.red, Math.sin(a) * 0.55, 0.6, Math.cos(a) * 0.55, { ry: a }); } K.cone(g, 0.3, 0.5, C.orange, 0, 0.15, 0, { rx: Math.PI, e: C.orange, ei: 0.8 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.red; g.beginPath(); g.moveTo(W * 0.1, H * 0.85); g.lineTo(W * 0.3, H * 0.6); g.lineTo(W * 0.7, H * 0.6); g.lineTo(W * 0.9, H * 0.85); g.fill(); g.fillStyle = c; rr(g, W * 0.28, H * 0.2, W * 0.44, H * 0.65, W * 0.2); g.fill(); g.fillStyle = C.red; g.beginPath(); g.moveTo(W * 0.28, H * 0.28); g.lineTo(W / 2, 0); g.lineTo(W * 0.72, H * 0.28); g.fill(); circ(g, W / 2, H * 0.42, W * 0.12, "#9fd8ff"); g.fillStyle = C.orange; g.beginPath(); g.moveTo(W * 0.35, H * 0.85); g.lineTo(W / 2, H); g.lineTo(W * 0.65, H * 0.85); g.fill(); } },
  plane: { name: "Plane", cat: "vehicles", size: [3, 1.2, 3], s2: [2.6, 1.2], b: { mover: { dx: 8, dy: 0, dz: 0, time: 4 } }, col: C.gold, float: 3,
    m: (K, g, c) => { K.cyl(g, 0.3, 0.2, 2.6, c, 0, 0.5, 0, { rx: Math.PI / 2, seg: 10 }); K.box(g, 3, 0.08, 0.6, C.red, 0, 0.5, 0.2); K.box(g, 1, 0.06, 0.35, C.red, 0, 0.6, -1.1); K.box(g, 0.06, 0.5, 0.35, C.red, 0, 0.8, -1.1); K.box(g, 0.08, 0.9, 0.08, C.black, 0, 0.5, 1.35); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; rr(g, W * 0.05, H * 0.4, W * 0.85, H * 0.3, H * 0.15); g.fill(); g.fillStyle = C.red; g.fillRect(W * 0.35, H * 0.2, W * 0.2, H * 0.7); g.beginPath(); g.moveTo(W * 0.05, H * 0.45); g.lineTo(W * 0.05, 0); g.lineTo(W * 0.2, H * 0.45); g.fill(); g.fillStyle = "#222"; g.fillRect(W * 0.9, H * 0.25, W * 0.04, H * 0.6); g.fillStyle = "#9fd8ff"; g.fillRect(W * 0.62, H * 0.44, W * 0.1, H * 0.1); } },
  arrowsign: { name: "Arrow sign", cat: "goals", size: [1.2, 1.4, 0.2], s2: [1.2, 1.2], b: {}, col: C.gold,
    m: (K, g, c) => { K.box(g, 0.1, 1.1, 0.1, C.dkwood, 0, 0.55, 0); K.box(g, 0.8, 0.35, 0.06, c, 0, 1.15, 0.06); K.cone(g, 0.3, 0.35, c, 0.55, 1.15, 0.06, { rz: -Math.PI / 2, seg: 3 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = C.dkwood; g.fillRect(W * 0.45, H * 0.35, W * 0.1, H * 0.65); g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.05, H * 0.1); g.lineTo(W * 0.7, H * 0.1); g.lineTo(W * 0.7, 0); g.lineTo(W * 0.98, H * 0.22); g.lineTo(W * 0.7, H * 0.44); g.lineTo(W * 0.7, H * 0.34); g.lineTo(W * 0.05, H * 0.34); g.fill(); } },
  // ---------------------------------------------------------------- effects (emitters) and logic (v3.0.2)
  campfire: { name: "Campfire", cat: "effects", size: [1.2, 0.5, 1.2], s2: [1.2, 0.6], b: { emitter: { effect: "fire", rate: 1, h: 0.3 }, hazard: {} }, col: C.wood,
    m: (K, g, c) => { for (let i = 0; i < 4; i++) K.cyl(g, 0.08, 0.08, 1, c, 0, 0.12, 0, { rz: Math.PI / 2, ry: (i * Math.PI) / 4, seg: 6 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; K.sph(g, 0.12, C.stone, Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55, { seg: 6 }); } K.sph(g, 0.16, C.orange, 0, 0.25, 0, { e: C.orange, ei: 1 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.1, H * 0.7, W * 0.8, H * 0.14); g.save(); g.translate(W / 2, H * 0.78); g.rotate(0.5); g.fillRect(-W * 0.35, -H * 0.06, W * 0.7, H * 0.12); g.restore(); for (let i = 0; i < 5; i++) circ(g, W * (0.12 + i * 0.19), H * 0.9, W * 0.07, "#8a929c"); circ(g, W / 2, H * 0.6, W * 0.12, C.orange); } },
  torch: { name: "Torch", cat: "effects", size: [0.3, 1.6, 0.3], s2: [0.4, 1.4], b: { emitter: { effect: "fire", rate: 0.5, h: 1.5 } }, col: C.dkwood,
    m: (K, g, c) => { K.cyl(g, 0.05, 0.07, 1.4, c, 0, 0.7, 0, { seg: 6 }); K.cyl(g, 0.11, 0.08, 0.16, C.metal, 0, 1.42, 0, { seg: 8 }); K.sph(g, 0.08, C.orange, 0, 1.52, 0, { e: C.orange, ei: 1 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.4, H * 0.15, W * 0.2, H * 0.85); g.fillStyle = "#b8c2cc"; g.fillRect(W * 0.25, H * 0.1, W * 0.5, H * 0.08); circ(g, W / 2, H * 0.06, W * 0.2, C.orange); } },
  smokevent: { name: "Smoke vent", cat: "effects", size: [0.8, 0.2, 0.8], s2: [1, 0.3], b: { emitter: { effect: "smoke", rate: 1, h: 0.2 }, solid: {} }, col: C.dkstone,
    m: (K, g, c) => { K.box(g, 0.8, 0.2, 0.8, c, 0, 0.1, 0); for (let i = 0; i < 4; i++) K.box(g, 0.6, 0.03, 0.06, C.black, 0, 0.21, -0.24 + i * 0.16); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(0, H * 0.3, W, H * 0.7); g.fillStyle = "#222"; for (let i = 0; i < 4; i++) g.fillRect(W * (0.12 + i * 0.21), H * 0.45, W * 0.12, H * 0.35); } },
  snowcloud: { name: "Snow cloud", cat: "effects", size: [3, 1, 2], s2: [3, 1], b: { emitter: { effect: "snow", rate: 0.4, h: 0 } }, col: "#e6eef8", float: 6,
    m: (K, g, c) => { for (const [x, y, r] of [[-0.9, 0.4, 0.5], [0, 0.55, 0.65], [0.9, 0.4, 0.5]]) K.sph(g, r, c, x, y, 0, { flat: false }); return g; },
    d: (g, W, H, c) => { circ(g, W * 0.25, H * 0.6, H * 0.35, c); circ(g, W * 0.5, H * 0.45, H * 0.45, c); circ(g, W * 0.75, H * 0.6, H * 0.35, c); } },
  raincloud: { name: "Rain cloud", cat: "effects", size: [3, 1, 2], s2: [3, 1], b: { emitter: { effect: "rain", rate: 0.3, h: 0 } }, col: "#8c96a6", float: 6,
    m: (K, g, c) => { for (const [x, y, r] of [[-0.9, 0.4, 0.5], [0, 0.55, 0.65], [0.9, 0.4, 0.5]]) K.sph(g, r, c, x, y, 0, { flat: false }); return g; },
    d: (g, W, H, c) => { circ(g, W * 0.25, H * 0.6, H * 0.35, c); circ(g, W * 0.5, H * 0.45, H * 0.45, c); circ(g, W * 0.75, H * 0.6, H * 0.35, c); } },
  bubblevent: { name: "Bubbles", cat: "effects", size: [0.6, 0.2, 0.6], s2: [0.8, 0.3], b: { emitter: { effect: "bubbles", rate: 1, h: 0.2 } }, col: "#3ea6e8",
    m: (K, g, c) => { K.cyl(g, 0.3, 0.3, 0.15, C.stone, 0, 0.07, 0, { seg: 10 }); for (let i = 0; i < 3; i++) K.sph(g, 0.06 + i * 0.02, "#c8eeff", -0.1 + i * 0.1, 0.25 + i * 0.15, 0, { op: 0.6 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#9aa3ad"; g.fillRect(W * 0.1, H * 0.6, W * 0.8, H * 0.4); circ(g, W * 0.35, H * 0.35, W * 0.1, "#c8eeff"); circ(g, W * 0.6, H * 0.15, W * 0.13, "#c8eeff"); } },
  fireflyjar: { name: "Fireflies", cat: "effects", size: [0.4, 0.6, 0.4], s2: [0.5, 0.7], b: { emitter: { effect: "fireflies", rate: 1, h: 0.5 } }, col: "#fff27a",
    m: (K, g, c) => { K.cyl(g, 0.18, 0.18, 0.45, "#d8f0ff", 0, 0.23, 0, { op: 0.35, seg: 12 }); K.cyl(g, 0.19, 0.19, 0.08, C.wood, 0, 0.5, 0, { seg: 12 }); K.sph(g, 0.05, c, 0, 0.25, 0, { e: c, ei: 1 }); K.sph(g, 0.04, c, 0.07, 0.15, 0.05, { e: c, ei: 1 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#d8f0ff88"; g.fillRect(W * 0.15, H * 0.2, W * 0.7, H * 0.8); g.fillStyle = "#9a6a3c"; g.fillRect(W * 0.12, H * 0.1, W * 0.76, H * 0.12); circ(g, W * 0.4, H * 0.5, W * 0.08, c); circ(g, W * 0.6, H * 0.7, W * 0.07, c); } },
  sparklefountain: { name: "Sparkle fountain", cat: "effects", size: [0.6, 0.5, 0.6], s2: [0.7, 0.6], b: { emitter: { effect: "sparkles", rate: 1, h: 0.7 } }, col: C.gold,
    m: (K, g, c) => { K.cyl(g, 0.3, 0.35, 0.3, C.stone, 0, 0.15, 0, { seg: 10 }); K.cone(g, 0.15, 0.3, c, 0, 0.45, 0, { seg: 5, e: c, ei: 0.4 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#9aa3ad"; g.fillRect(W * 0.1, H * 0.55, W * 0.8, H * 0.45); g.fillStyle = c; g.beginPath(); g.moveTo(W * 0.3, H * 0.55); g.lineTo(W / 2, H * 0.1); g.lineTo(W * 0.7, H * 0.55); g.fill(); } },
  sprayer: { name: "Fountain spray", cat: "effects", size: [0.4, 0.3, 0.4], s2: [0.5, 0.3], b: { emitter: { effect: "fountain", rate: 1, h: 0.3 } }, col: C.metal,
    m: (K, g, c) => { K.cyl(g, 0.15, 0.2, 0.3, c, 0, 0.15, 0, { seg: 10 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.fillRect(W * 0.25, H * 0.2, W * 0.5, H * 0.8); } },
  magicring: { name: "Portal swirl", cat: "effects", size: [2, 2.4, 0.4], s2: [2, 2.4], b: { emitter: { effect: "portal", rate: 1, h: 1.2 } }, col: "#b98cff",
    m: (K, g, c) => { K.tor(g, 0.9, 0.08, c, 0, 1.2, 0, { e: c, ei: 0.6 }); return g; },
    d: (g, W, H, c) => { g.strokeStyle = c; g.lineWidth = W * 0.08; g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.4, H * 0.42, 0, 0, Math.PI * 2); g.stroke(); } },
  teleporter: { name: "Teleporter pad", cat: "logic", size: [1.2, 0.2, 1.2], s2: [1.2, 0.3], b: { teleport: { to: "tele2" }, emitter: { effect: "portal", rate: 0.4, h: 0.4 } }, col: "#7fd3ff",
    m: (K, g, c) => { K.cyl(g, 0.6, 0.6, 0.12, C.dkstone, 0, 0.06, 0, { seg: 16 }); K.cyl(g, 0.45, 0.45, 0.04, c, 0, 0.13, 0, { seg: 16, e: c, ei: 0.8 }); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#6c757f"; g.fillRect(0, H * 0.4, W, H * 0.6); g.fillStyle = c; g.fillRect(W * 0.15, H * 0.3, W * 0.7, H * 0.2); } },
  triggerzone: { name: "Trigger zone (invisible)", cat: "logic", size: [2, 2, 2], s2: [2, 2], b: { invisible: {} }, col: "#ffcc33",
    m: (K, g, c) => { K.box(g, 2, 2, 2, c, 0, 1, 0, { op: 0.18, shadow: false }); return g; },
    d: (g, W, H, c) => { g.fillStyle = c + "33"; g.fillRect(0, 0, W, H); g.strokeStyle = c; g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeRect(2, 2, W - 4, H - 4); } },
  lever: { name: "Lever (switch)", cat: "logic", size: [0.6, 0.8, 0.4], s2: [0.6, 0.8], b: { switch: { target: "gate", action: "hide" } }, col: C.red,
    m: (K, g, c) => { K.box(g, 0.6, 0.2, 0.4, C.dkstone, 0, 0.1, 0); K.cyl(g, 0.04, 0.04, 0.6, C.metal, 0.1, 0.45, 0, { rz: -0.5, seg: 6 }); K.sph(g, 0.09, c, 0.25, 0.72, 0); return g; },
    d: (g, W, H, c) => { g.fillStyle = "#6c757f"; g.fillRect(0, H * 0.7, W, H * 0.3); g.strokeStyle = "#b8c2cc"; g.lineWidth = W * 0.08; g.beginPath(); g.moveTo(W / 2, H * 0.75); g.lineTo(W * 0.8, H * 0.15); g.stroke(); circ(g, W * 0.8, H * 0.15, W * 0.13, c); } },
  sawblade: { name: "Saw blade (hazard)", cat: "logic", size: [1.2, 1.2, 0.2], s2: [1.2, 1.2], b: { hazard: {}, spin: { speed: 2 }, mover: { dx: 3, dy: 0, dz: 0, time: 1.5 } }, col: C.metal,
    m: (K, g, c) => { K.cyl(g, 0.6, 0.6, 0.06, c, 0, 0.6, 0, { rx: Math.PI / 2, seg: 16, m: 0.8, r: 0.3 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; K.cone(g, 0.1, 0.18, c, Math.cos(a) * 0.65, 0.6 + Math.sin(a) * 0.65, 0, { rz: a - Math.PI / 2, seg: 3 }); } K.sph(g, 0.1, C.dkstone, 0, 0.6, 0.04); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? W * 0.38 : W * 0.5; g.lineTo(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r); } g.fill(); circ(g, W / 2, H / 2, W * 0.1, "#6c757f"); } },
  treasure: { name: "Treasure pile", cat: "items", size: [1, 0.6, 0.8], s2: [1, 0.6], b: { collect: { points: 50 } }, col: C.gold, float: 0,
    m: (K, g, c) => { for (let i = 0; i < 14; i++) K.cyl(g, 0.09, 0.09, 0.03, c, Math.sin(i * 12.9898) * 0.4, 0.03 + ((Math.sin(i * 78.233) + 1) / 2) * 0.3 * (1 - Math.abs(Math.sin(i * 12.9898))), Math.sin(i * 39.425) * 0.25, { seg: 10, m: 0.6, r: 0.3 }); K.sph(g, 0.1, "#3ad1a0", 0.1, 0.35, 0); K.sph(g, 0.08, C.red, -0.2, 0.28, 0.1); return g; },
    d: (g, W, H, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(W / 2, H * 0.8, W * 0.48, H * 0.3, 0, Math.PI, 0); g.fill(); circ(g, W * 0.4, H * 0.5, W * 0.08, "#3ad1a0"); circ(g, W * 0.62, H * 0.55, W * 0.07, C.red); } },
  stargate: { name: "Star gate (goal)", cat: "goals", size: [2.4, 2.8, 0.5], s2: [2, 2.4], b: { goal: {} }, col: "#33e0c0",
    m: (K, g, c) => { K.tor(g, 1.1, 0.14, C.dkstone, 0, 1.3, 0, { seg: 24 }); const m = K.cyl(g, 0.98, 0.98, 0.05, c, 0, 1.3, 0, { rx: Math.PI / 2, seg: 24, e: c, ei: 0.7, op: 0.75 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; K.box(g, 0.14, 0.14, 0.32, C.gold, Math.cos(a) * 1.1, 1.3 + Math.sin(a) * 1.1, 0, { e: C.gold, ei: 0.3 }); } K.box(g, 1.6, 0.2, 0.6, C.dkstone, 0, 0.1, 0); return g; },
    d: (g, W, H, c) => { circ(g, W / 2, H * 0.5, W * 0.44, "#6c757f"); circ(g, W / 2, H * 0.5, W * 0.36, c); g.fillStyle = "#ffffff66"; g.beginPath(); g.ellipse(W * 0.42, H * 0.42, W * 0.12, H * 0.2, 0.4, 0, Math.PI * 2); g.fill(); g.fillStyle = "#6c757f"; g.fillRect(W * 0.15, H * 0.92, W * 0.7, H * 0.08); } },
};

export const ASSET_IDS = Object.keys(ASSETS);
export const assetSize = (id, mode) => { const a = ASSETS[id]; if (!a) return mode === "2d" ? [1, 1] : [1, 1, 1]; return mode === "2d" ? (a.s2 || [a.size[0], a.size[1]]) : a.size; };

// a 3D model of a library asset (base on the ground at y = 0, centred), unscaled
export function buildAsset3D(THREE, id, color) {
  const a = ASSETS[id], g = new THREE.Group();
  if (!a) return g;
  const K = kit(THREE); K.THREE = THREE;
  a.m(K, g, color || a.col);
  if (a.rig) autoRig(THREE, g, a.rig);
  return g;
}

// ------------------------------------------------------------------ rigging the built-in characters
// Sorts a character's parts into joints by where they sit, so the game can move them: legs turn at
// the hips, arms at the shoulders (they ride on the upper body), the head at the neck; wings at
// their roots; four-legged animals get four legs. The rig goes in g.userData.jrig for the animator (userData.rig is a Chisel skeleton).
export function autoRig(THREE, g, spec) {
  const kids = g.children.slice(), rig = { spec, legs: [], arms: [], wings: [], upper: null, head: null };
  const pivot = (parent, x, y, z, name) => { const p = new THREE.Group(); p.name = name; p.position.set(x, y, z); parent.add(p); return p; };
  const move = (m, p) => { // re-parent keeping the place in the model
    const wp = m.position.clone(); let q = p; const off = new THREE.Vector3();
    while (q && q !== g) { off.add(q.position); q = q.parent; }
    m.position.copy(wp.sub(off)); p.add(m);
  };
  if (spec.blob || spec.float) { rig.body = pivot(g, 0, 0, 0, "body"); for (const m of kids) move(m, rig.body); g.userData.jrig = rig; return rig; }
  const hip = spec.hip ?? 0.5;
  rig.upper = pivot(g, 0, hip, 0, "upper");
  if (spec.neck != null) rig.head = pivot(rig.upper, 0, spec.neck - hip, spec.neckZ || 0, "head");
  const legP = new Map(), armP = new Map(), wingP = new Map();
  for (const m of kids) {
    const { x, y, z } = m.position;
    if (spec.wingX != null && Math.abs(x) >= spec.wingX && y >= (spec.wingY ?? 0) && (!spec.quad || y > hip)) {
      const sd = Math.sign(x); if (!wingP.has(sd)) { const w = pivot(spec.fly ? g : rig.upper, sd * spec.wingX * 0.6, spec.fly ? y : y - hip, 0, "wing"); w.userData.side = sd; wingP.set(sd, w); rig.wings.push(w); }
      move(m, wingP.get(sd)); continue;
    }
    if (spec.fly) { move(m, rig.upper); continue; }
    if (spec.armX != null && Math.abs(x) >= spec.armX && y >= hip - 0.2 && y < (spec.armTop ?? (spec.neck ?? 9) + 0.2)) {
      const sd = Math.sign(x);
      if (!armP.has(sd)) { const A = pivot(rig.upper, sd * spec.armX * 1.05, spec.shoulder - hip, 0, "arm"); A.userData.side = sd; armP.set(sd, A); rig.arms.push(A); }
      move(m, armP.get(sd)); continue;
    }
    if (y < hip && hip > 0) {
      const sd = Math.abs(x) < 0.02 ? 0 : Math.sign(x), fb = spec.quad ? (z >= 0 ? 1 : -1) : 0;
      if (sd === 0 && !spec.quad) { move(m, rig.upper); continue; }
      const k = sd + "," + fb;
      if (!legP.has(k)) { const L = pivot(g, x, hip, spec.quad ? z : 0, "leg"); L.userData.side = sd; L.userData.front = fb; legP.set(k, L); rig.legs.push(L); }
      move(m, legP.get(k)); continue;
    }
    if (rig.head && y >= spec.neck && (!spec.neckZ || z >= spec.neckZ - 0.1)) { move(m, rig.head); continue; }
    move(m, rig.upper);
  }
  g.userData.jrig = rig;
  return rig;
}

// a 2D sprite as a canvas (64 px a tile), w × h tiles; tiling assets draw one tile per tile
export function drawAsset2D(id, w, h, color, px = 64) {
  const a = ASSETS[id], cv = document.createElement("canvas");
  const tile = a && a.tile, s2 = (a && a.s2) || [1, 1];
  const tw = tile ? Math.max(1, Math.round(s2[0])) : w, th = tile ? Math.max(1, Math.round(s2[1])) : h;
  const W = Math.max(8, Math.min(1024, Math.round((tile ? tw : w) * px))), H = Math.max(8, Math.min(1024, Math.round((tile ? th : h) * px)));
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  if (a && a.d) a.d(g, W, H, color || a.col);
  else { g.fillStyle = color || "#888"; g.fillRect(0, 0, W, H); }
  cv._tile = tile ? [tw, th] : null;
  return cv;
}

// a little picture of an asset for the library (2D drawing; 3D ones are drawn by the studio)
export function iconOf(id, size = 56) {
  const a = ASSETS[id], s2 = (a && a.s2) || [1, 1], k = Math.min(1, 1 / Math.max(s2[0], s2[1]));
  const cv = drawAsset2D(id, s2[0] * k, s2[1] * k, null, size);
  return cv;
}

export const COLORS = C;
