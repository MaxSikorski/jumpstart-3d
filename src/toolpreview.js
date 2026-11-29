// Tool previews (v2.9.9.9.16; 3 seconds and beside the tool since .17): rest the pointer on a tool (in Beginner, Advanced, Simulate or
// Chisel) for three seconds and a small window plays a quick animation of what the tool does, with
// the tool's own name and description. Moving off, clicking or pressing a key closes it. Quick
// hovers show nothing, so people who know the tools aren't slowed down. Turn it off in the theme
// menu (◐) → Help: Tool previews. On by default; a mouse or pen only (a finger has no hover).
//
// The animations are drawn, not loaded: each tool is matched by its id, name and icon to one of
// about forty little scenes (extrude: a shape rises; fillet: a corner rounds; gears: two gears
// turn…), and anything else shows its own icon at work.
import { ICON } from "./icons.js";

const KEY = "jumpstart3d.toolpreview";
const DELAY = 3000;

// --- which scene a tool gets
const RULES = [
  [/views3d|views to 3d/, "views"],
  [/hinge/, "hinge"],
  [/freehand|sk-fh/, "freehand"],
  [/router|scalpel/, "router"],
  [/puzzl/, "puzzle"],
  [/lattice/, "lattice"],
  [/fillet/, "fillet"],
  [/chamfer/, "chamfer"],
  [/extrude|push|pull|press/, "extrude"],
  [/revolve|lathe|turn(ed)? part/, "revolve"],
  [/sweep|pipe/, "sweep"],
  [/coil|spring|spiral/, "coil"],
  [/loft/, "loft"],
  [/hole|drill|keyhole/, "hole"],
  [/thread|fasten|screw|bolt/, "screw"],
  [/shell|hollow/, "shell"],
  [/smart ?remove/, "smartremove"],
  [/offset/, "offset"],
  [/facepat|pattern on face|texture|decorate|appearance/, "texture"],
  [/emboss|text|letter|sign|neon/, "text"],
  [/pattern|array|copies/, "pattern"],
  [/mirror/, "mirror"],
  [/scale|resize/, "scale"],
  [/rotate|orient/, "rotate"],
  [/move|align|transform|position|place/, "move"],
  [/combine|union|join|bool|intersect|subtract|cut body/, "combine"],
  [/split/, "split"],
  [/measure|dimension|dim\b|ruler/, "measure"],
  [/section/, "section"],
  [/gear/, "gears"],
  [/hinge|joint|drive|motion|pose/, "hinge"],
  [/bin|box|storage|drawer|organi/, "bin"],
  [/flower|tree|wreath/, "flower"],
  [/voxel|brick/, "bricks"],
  [/carve|chisel|sculpt|brush|clay|smooth/, "sculpt"],
  [/stress|strength|analysis/, "stress"],
  [/print|slice|plate|layer/, "print"],
  [/render|photo|picture|screenshot/, "render"],
  [/export|save|download|stl|3mf|step/, "export"],
  [/import|insert|open|upload/, "import"],
  [/sketch|line|rect|circle|arc|polygon|spline|point|trim|constraint|construction/, "sketch"],
  [/plane/, "plane"],
  [/undo|redo/, "undo"],
  [/mechlab|lever|pulley|machine/, "gears"],
  [/notebook|note|present|slide/, "notebook"],
];
export function sceneFor(text) {
  const t = String(text || "").toLowerCase();
  for (const [re, k] of RULES) if (re.test(t)) return k;
  return "icon";
}

// --- drawing helpers: a small isometric world, 0..1 time
const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
const seg = (t, a, b) => ease((t - a) / (b - a));
function iso(x, y, z) { return [120 + (x - y) * 0.87, 96 + (x + y) * 0.5 - z]; }
function poly(g, pts, fill, stroke = "rgba(20,30,50,.55)") {
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
}
// a box from (x,y,z) of size (w,d,h), three visible faces
function box(g, x, y, z, w, d, h, col = [232, 131, 58]) {
  const c = (k) => `rgb(${col.map((v) => Math.round(v * k)).join(",")})`;
  const P = (a, b, cc) => iso(x + a, y + b, z + cc);
  poly(g, [P(0, 0, h), P(w, 0, h), P(w, d, h), P(0, d, h)], c(1.05));
  poly(g, [P(0, d, 0), P(w, d, 0), P(w, d, h), P(0, d, h)], c(0.78));
  poly(g, [P(w, 0, 0), P(w, d, 0), P(w, d, h), P(w, 0, h)], c(0.62));
}
function cyl(g, x, y, z, r, h, col = [63, 127, 217], seg2 = 28) {
  const c = (k) => `rgb(${col.map((v) => Math.round(v * k)).join(",")})`;
  const ring = (zz) => Array.from({ length: seg2 }, (_, i) => { const a = (i / seg2) * Math.PI * 2; return iso(x + r * Math.cos(a), y + r * Math.sin(a), zz); });
  const top = ring(z + h), bot = ring(z);
  for (let i = 0; i < seg2; i++) { const j = (i + 1) % seg2; const a = (i / seg2) * Math.PI * 2; if (Math.sin(a + Math.PI / 4) > -0.2) poly(g, [bot[i], bot[j], top[j], top[i]], c(0.65 + 0.3 * Math.cos(a - 0.8)), null); }
  poly(g, top, c(1.05));
}
function grid(g) {
  g.strokeStyle = "rgba(120,130,150,.22)"; g.lineWidth = 1;
  for (let i = -40; i <= 40; i += 10) { let a = iso(i, -40, 0), b = iso(i, 40, 0); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); a = iso(-40, i, 0); b = iso(40, i, 0); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
}
function cursor(g, x, y) {
  g.fillStyle = "#fff"; g.strokeStyle = "#1b2438"; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + 11, y + 11); g.lineTo(x + 6, y + 11); g.lineTo(x + 8, y + 17); g.lineTo(x + 5, y + 18); g.lineTo(x + 3, y + 12); g.lineTo(x, y + 15); g.closePath(); g.fill(); g.stroke();
}
function gear(g, cx, cy, r, teeth, rot, col) {
  g.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = rot + (i / (teeth * 2)) * Math.PI * 2, a1 = rot + ((i + 1) / (teeth * 2)) * Math.PI * 2, rr = i % 2 ? r : r + 6;
    g.lineTo(cx + rr * Math.cos(a0), cy + rr * Math.sin(a0) * 0.8); g.lineTo(cx + rr * Math.cos(a1), cy + rr * Math.sin(a1) * 0.8);
  }
  g.closePath(); g.fillStyle = col; g.fill(); g.strokeStyle = "rgba(0,0,0,.35)"; g.stroke();
  g.beginPath(); g.ellipse(cx, cy, r * 0.3, r * 0.24, 0, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,.75)"; g.fill();
}
const ORANGE = [232, 131, 58], BLUE = [63, 127, 217], GREEN = [79, 174, 95];

// each scene draws one frame at time t (0..1, looping)
const SCENES = {
  extrude(g, t) { grid(g); const h = 34 * seg(t, 0.2, 0.75); poly(g, [iso(-20, -15, 0), iso(20, -15, 0), iso(20, 15, 0), iso(-20, 15, 0)], "rgba(31,79,168,.25)", "#1f4fa8"); if (h > 0.5) box(g, -20, -15, 0, 40, 30, h); const tp = iso(0, 0, h + 8); g.strokeStyle = "#1f4fa8"; g.lineWidth = 2; g.beginPath(); g.moveTo(tp[0], tp[1] + 14); g.lineTo(tp[0], tp[1]); g.stroke(); g.beginPath(); g.moveTo(tp[0] - 5, tp[1] + 6); g.lineTo(tp[0], tp[1]); g.lineTo(tp[0] + 5, tp[1] + 6); g.stroke(); },
  sketch(g, t) { grid(g); const k = seg(t, 0.05, 0.8); const pts = [iso(-25, -15, 0), iso(25, -15, 0), iso(25, 15, 0), iso(-25, 15, 0), iso(-25, -15, 0)]; g.strokeStyle = "#1f4fa8"; g.lineWidth = 2.2; g.beginPath(); g.moveTo(...pts[0]); let p = pts[0]; const total = 4 * k; for (let i = 0; i < 4; i++) { const f = Math.max(0, Math.min(1, total - i)); if (f <= 0) break; p = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; g.lineTo(...p); } g.stroke(); cursor(g, p[0], p[1]); },
  freehand(g, t) { grid(g); const k = seg(t, 0.05, 0.85); g.strokeStyle = "#1f4fa8"; g.lineWidth = 2.4; g.beginPath(); let last; for (let i = 0; i <= 60 * k; i++) { const a = i / 60; const p = iso(-30 + 60 * a, 8 * Math.sin(a * 9) + 4 * Math.sin(a * 23), 0); i ? g.lineTo(...p) : g.moveTo(...p); last = p; } g.stroke(); if (last) { g.save(); g.translate(last[0], last[1]); g.rotate(-0.6); g.fillStyle = "#e8a317"; g.fillRect(0, -3, 26, 6); g.fillStyle = "#333"; g.beginPath(); g.moveTo(0, -3); g.lineTo(-7, 0); g.lineTo(0, 3); g.fill(); g.restore(); } },
  fillet(g, t) { const r = 14 * seg(t, 0.25, 0.75); box(g, -22, -16, 0, 44, 32, 22 - 0.01); const P = (x, y, z) => iso(x, y, z); g.fillStyle = "#eef0f6"; if (r > 0.5) { g.beginPath(); const c = [22 - r, -16 + 0, 22 - r]; g.moveTo(...P(22, -16, 22)); for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; g.lineTo(...P(22 - r + r * Math.sin(a), -16, 22 - r + r * Math.cos(a))); } g.closePath(); g.fill(); g.strokeStyle = "#1f4fa8"; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; const p = P(22 - r + r * Math.sin(a), -16, 22 - r + r * Math.cos(a)); i ? g.lineTo(...p) : g.moveTo(...p); } g.stroke(); } },
  chamfer(g, t) { const c = 12 * seg(t, 0.25, 0.75); box(g, -22, -16, 0, 44, 32, 22); if (c > 0.3) { poly(g, [iso(22, -16, 22), iso(22 - c, -16, 22), iso(22, -16, 22 - c)], "#eef0f6", null); g.strokeStyle = "#1f4fa8"; g.lineWidth = 2; g.beginPath(); g.moveTo(...iso(22 - c, -16, 22)); g.lineTo(...iso(22, -16, 22 - c)); g.stroke(); } },
  hole(g, t) { box(g, -24, -18, 0, 48, 36, 18); const d = seg(t, 0.2, 0.7); const top = iso(0, 0, 18); g.fillStyle = `rgba(30,35,50,${0.75 * d})`; g.beginPath(); g.ellipse(top[0], top[1], 10, 5.6, 0, 0, Math.PI * 2); g.fill(); const y = top[1] - 40 + 34 * d - (t > 0.8 ? (t - 0.8) * 150 : 0); g.fillStyle = "#9aa6b8"; g.fillRect(top[0] - 4, y - 30, 8, 30); g.strokeStyle = "#556"; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(top[0] - 4, y - 28 + k * 5 + ((t * 40) % 5)); g.lineTo(top[0] + 4, y - 25 + k * 5 + ((t * 40) % 5)); g.stroke(); } },
  shell(g, t) { const k = seg(t, 0.2, 0.7); box(g, -22, -16, 0, 44, 32, 26); if (k > 0) { const w = 3; poly(g, [iso(-22 + w, -16 + w, 26), iso(22 - w, -16 + w, 26), iso(22 - w, 16 - w, 26), iso(-22 + w, 16 - w, 26)].map((p) => [p[0], p[1]]), `rgba(60,45,35,${0.85 * k})`); poly(g, [iso(-22 + w, 16 - w, 26), iso(22 - w, 16 - w, 26), iso(22 - w, 16 - w, 26 - 22 * k), iso(-22 + w, 16 - w, 26 - 22 * k)], `rgba(150,90,40,${k})`, null); } },
  smartremove(g, t) { const k = seg(t, 0.35, 0.75); box(g, -24, -18, 0, 48, 36, 14); if (k < 1) { const h = 16 * (1 - k); const a = 1 - k; box(g, -8, -6, 14, 16, 12, h, [217, 83, 79].map((c, i) => Math.round(c * a + [232, 131, 58][i] * (1 - a)))); } if (t < 0.35) { const p = iso(8, 0, 22); g.fillStyle = "#fff"; g.strokeStyle = "#222"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + 4, p[1] + 11); g.lineTo(p[0] + 6, p[1] + 7); g.lineTo(p[0] + 10, p[1] + 9); g.closePath(); g.fill(); g.stroke(); } if (k > 0.2 && k < 1) { g.fillStyle = `rgba(255,214,74,${1 - k})`; for (let i = 0; i < 6; i++) { const q = iso(-6 + i * 3, -4 + (i % 3) * 4, 16 + 10 * k + (i % 2) * 4); g.beginPath(); g.arc(q[0], q[1], 2, 0, 7); g.fill(); } } },
  offset(g, t) { const d = 10 * seg(t, 0.2, 0.7); box(g, -22, -16, 0, 44, 32, 16); if (d > 0.3) { box(g, -22, -16, 16, 44, 32, d, BLUE); } },
  revolve(g, t) { const k = seg(t, 0.1, 0.8); const n = Math.max(1, Math.round(18 * k)); for (let i = n; i >= 0; i--) { const a = (i / 18) * Math.PI * 2 * k; const prof = [[6, 0], [16, 4], [12, 18], [18, 30], [6, 34]]; g.strokeStyle = `rgba(232,131,58,${i === n ? 1 : 0.45})`; g.lineWidth = i === n ? 2.2 : 1; g.beginPath(); prof.forEach(([r, z], j) => { const p = iso(r * Math.cos(a), r * Math.sin(a), z); j ? g.lineTo(...p) : g.moveTo(...p); }); g.stroke(); } g.setLineDash([4, 4]); g.strokeStyle = "#1f4fa8"; g.beginPath(); g.moveTo(...iso(0, 0, -4)); g.lineTo(...iso(0, 0, 44)); g.stroke(); g.setLineDash([]); },
  sweep(g, t) { const k = seg(t, 0.1, 0.85); const path = (a) => [-30 + 60 * a, 12 * Math.sin(a * 5), 6]; for (let i = 0; i <= 40 * k; i++) { const p = path(i / 40); const q = iso(...p); g.fillStyle = `rgb(${63 + i},${127 + i},217)`; g.beginPath(); g.ellipse(q[0], q[1], 7, 9, 0, 0, Math.PI * 2); g.fill(); } g.setLineDash([3, 3]); g.strokeStyle = "#555"; g.beginPath(); for (let i = 0; i <= 40; i++) { const q = iso(...path(i / 40)); i ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); g.setLineDash([]); },
  coil(g, t) { const k = seg(t, 0.05, 0.85); g.strokeStyle = "#e8833a"; g.lineWidth = 4; g.beginPath(); for (let i = 0; i <= 200 * k; i++) { const a = i / 200; const p = iso(16 * Math.cos(a * 30), 16 * Math.sin(a * 30), a * 44 + 2 * Math.sin(t * 6.28)); i ? g.lineTo(...p) : g.moveTo(...p); } g.stroke(); },
  loft(g, t) { const k = seg(t, 0.1, 0.8); for (let i = 0; i <= 10; i++) { const f = i / 10; if (f > k) break; const z = f * 36, r = 18; const n = 24; const pts = []; for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2; const sq = r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const rr = sq * (1 - f) + r * 0.75 * f; pts.push(iso(rr * Math.cos(a), rr * Math.sin(a), z)); } poly(g, pts, i === 10 || f + 0.1 > k ? "rgba(232,131,58,.9)" : null, `rgba(232,131,58,${0.4 + 0.5 * f})`); } },
  screw(g, t) { box(g, -24, -18, 0, 48, 36, 14); const d = seg(t, 0.1, 0.8); const top = iso(0, 0, 14 + 28 - 26 * d); const rot = t * 18; g.fillStyle = "#9aa6b8"; g.fillRect(top[0] - 4, top[1], 8, 30 * (1 - d) + 6); g.fillStyle = "#c4ccd8"; g.beginPath(); g.ellipse(top[0], top[1], 11, 6, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = "#445"; g.lineWidth = 2; g.beginPath(); g.moveTo(top[0] - 7 * Math.cos(rot), top[1] - 3.5 * Math.sin(rot)); g.lineTo(top[0] + 7 * Math.cos(rot), top[1] + 3.5 * Math.sin(rot)); g.stroke(); },
  texture(g, t) { box(g, -24, -18, 0, 48, 36, 18); const k = seg(t, 0.15, 0.75); g.fillStyle = "rgba(31,79,168,.85)"; for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { if ((i + 3 + (j + 2) * 7) / 35 > k) continue; const p = iso(i * 6.5, j * 6.5, 18); g.beginPath(); for (let s = 0; s < 6; s++) { const a = (s / 6) * Math.PI * 2; g.lineTo(p[0] + 3.6 * Math.cos(a), p[1] + 2 * Math.sin(a)); } g.closePath(); g.fill(); } },
  text(g, t) { box(g, -28, -14, 0, 56, 28, 10); const s = "ABC", k = seg(t, 0.1, 0.8); g.font = "bold 30px system-ui, sans-serif"; g.textAlign = "center"; const n = Math.ceil(3 * k); for (let i = 0; i < n; i++) { const p = iso(-14 + i * 14, 0, 10 + 6 * seg(t, 0.2 + i * 0.15, 0.4 + i * 0.15)); g.fillStyle = "rgba(0,0,0,.25)"; g.fillText(s[i], p[0] + 2, p[1] + 10); g.fillStyle = "#1f4fa8"; g.fillText(s[i], p[0], p[1] + 8); } },
  pattern(g, t) { const n = Math.ceil(6 * seg(t, 0.1, 0.75)); for (let i = 0; i < Math.max(1, n); i++) { const a = (i / 6) * Math.PI * 2; cyl(g, 26 * Math.cos(a), 26 * Math.sin(a), 0, 6, 12, i === 0 ? ORANGE : BLUE, 16); } },
  lattice(g, t) { const k = seg(t, 0.1, 0.8); box(g, -26, -18, 0, 52, 36, 14); g.fillStyle = "#eef0f6"; for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { if ((i + 3 + (j + 2) * 7) / 35 > k) continue; const p = iso(i * 7 + (j % 2 ? 3.5 : 0), j * 6.5, 14); g.beginPath(); for (let s = 0; s < 6; s++) { const a = (s / 6) * Math.PI * 2 + Math.PI / 6; g.lineTo(p[0] + 3.8 * Math.cos(a), p[1] + 2.2 * Math.sin(a)); } g.closePath(); g.fill(); } },
  mirror(g, t) { const k = seg(t, 0.25, 0.75); g.setLineDash([5, 4]); g.strokeStyle = "#1f4fa8"; g.beginPath(); g.moveTo(...iso(0, -30, 0)); g.lineTo(...iso(0, 30, 0)); g.stroke(); g.setLineDash([]); box(g, -30, -10, 0, 18, 20, 20); if (k > 0) { g.globalAlpha = k; box(g, 12, -10, 0, 18, 20, 20, BLUE); g.globalAlpha = 1; } },
  move(g, t) { const x = -26 + 40 * seg(t, 0.2, 0.7); grid(g); box(g, x, -10, 0, 18, 20, 18); const p = iso(x + 9, 0, 26); cursor(g, p[0], p[1]); },
  scale(g, t) { const s = 0.5 + 0.6 * seg(t, 0.2, 0.7); grid(g); box(g, -14 * s, -10 * s, 0, 28 * s, 20 * s, 22 * s); },
  rotate(g, t) { const a = (Math.PI / 2) * seg(t, 0.15, 0.75); const c = Math.cos(a), s = Math.sin(a); const P = (x, y, z) => iso(x * c - y * s, x * s + y * c, z); const w = 22, d = 10, h = 16; poly(g, [P(-w, -d, h), P(w, -d, h), P(w, d, h), P(-w, d, h)], "rgb(244,138,61)"); poly(g, [P(-w, d, 0), P(w, d, 0), P(w, d, h), P(-w, d, h)], "rgb(181,102,45)"); poly(g, [P(w, -d, 0), P(w, d, 0), P(w, d, h), P(w, -d, h)], "rgb(144,81,36)"); },
  combine(g, t) { const k = seg(t, 0.2, 0.7); box(g, -24, -14, 0, 30, 28, 20); cyl(g, 10 - 10 * k, 0, 0, 12, 26, k > 0.95 ? ORANGE : BLUE); },
  split(g, t) { const k = seg(t, 0.3, 0.75) * 10; box(g, -24 - k, -16, 0, 24, 32, 22); box(g, 0 + k, -16, 0, 24, 32, 22, BLUE); },
  measure(g, t) { box(g, -24, -14, 0, 48, 28, 16); const k = seg(t, 0.1, 0.7); const a = iso(-24, -14, 0), b = iso(-24 + 48 * k, -14, 0); g.strokeStyle = "#d9480f"; g.lineWidth = 2; g.beginPath(); g.moveTo(a[0], a[1] + 14); g.lineTo(b[0], b[1] + 14); g.stroke(); g.fillStyle = "#d9480f"; g.font = "bold 13px system-ui"; g.textAlign = "center"; if (k > 0.9) g.fillText("48 mm", (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 32); },
  section(g, t) { box(g, -24, -16, 0, 48, 32, 24); const x = -24 + 48 * seg(t, 0.1, 0.8); poly(g, [iso(x, -26, -4), iso(x, 26, -4), iso(x, 26, 34), iso(x, -26, 34)], "rgba(31,79,168,.22)", "#1f4fa8"); },
  gears(g, t) { const a = t * Math.PI * 2; gear(g, 92, 90, 26, 12, a, "#e8833a"); gear(g, 92 + 56, 90, 22, 10, -a * 1.2 + 0.26, "#3f7fd9"); },
  hinge(g, t) { const a = (Math.PI * 0.6) * (0.5 - 0.5 * Math.cos(t * Math.PI * 2)); box(g, -26, -14, 0, 26, 28, 6); const c = Math.cos(a), s = Math.sin(a); const P = (x, y, z) => iso(x * c, y, x * s + z); poly(g, [P(0, -14, 6), P(26, -14, 6), P(26, 14, 6), P(0, 14, 6)], "rgb(80,140,230)"); cyl(g, 0, -14, 6, 2.2, 0.1, [90, 90, 90], 10); },
  bin(g, t) { const k = seg(t, 0.1, 0.6); box(g, -26, -18, 0, 52, 36, 18 * k + 1); if (k > 0.98) { poly(g, [iso(-23, -15, 19), iso(23, -15, 19), iso(23, 15, 19), iso(-23, 15, 19)], "rgba(60,45,35,.8)"); g.strokeStyle = "rgb(232,131,58)"; g.lineWidth = 3; g.beginPath(); g.moveTo(...iso(0, -15, 19)); g.lineTo(...iso(0, 15, 19)); g.moveTo(...iso(-23, 0, 19)); g.lineTo(...iso(23, 0, 19)); g.stroke(); } },
  puzzle(g, t) { const k = seg(t, 0.3, 0.75) * 8; box(g, -24 - k, -16 - k, 0, 24, 16, 20); box(g, 0 + k, -16 - k, 0, 24, 16, 20, BLUE); box(g, -24 - k, 0 + k, 0, 24, 16, 20, GREEN); box(g, 0 + k, 0 + k, 0, 24, 16, 20, [217, 80, 110]); },
  flower(g, t) { const k = seg(t, 0.1, 0.8); const c = [120, 70 + (1 - k) * 20]; g.strokeStyle = "#4fae5f"; g.lineWidth = 3; g.beginPath(); g.moveTo(120, 140); g.lineTo(c[0], c[1]); g.stroke(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + t; g.fillStyle = "#d9506e"; g.beginPath(); g.ellipse(c[0] + 14 * k * Math.cos(a), c[1] + 14 * k * Math.sin(a), 10 * k + 1, 6 * k + 1, a, 0, Math.PI * 2); g.fill(); } g.fillStyle = "#f5c518"; g.beginPath(); g.arc(c[0], c[1], 7, 0, Math.PI * 2); g.fill(); },
  bricks(g, t) { const n = Math.ceil(9 * seg(t, 0.05, 0.8)); let i = 0; for (let z = 0; z < 3; z++) for (let x = 0; x < 3 - z; x++) { if (i++ >= n) break; box(g, -24 + x * 16 + z * 8, -8, z * 10, 16, 16, 10, [[232, 131, 58], [63, 127, 217], [79, 174, 95]][z]); } },
  sculpt(g, t) { const k = t * Math.PI * 2; g.fillStyle = "rgb(200,160,120)"; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; const r = 40 + 6 * Math.sin(a * 3 + k) * Math.max(0, Math.cos(a - k)); g.lineTo(120 + r * Math.cos(a), 92 + r * Math.sin(a) * 0.75); } g.fill(); const p = [120 + 40 * Math.cos(k), 92 + 30 * Math.sin(k)]; g.fillStyle = "#555"; g.beginPath(); g.arc(p[0], p[1], 7, 0, Math.PI * 2); g.fill(); },
  router(g, t) { box(g, -28, -18, 0, 56, 36, 12); const k = seg(t, 0.05, 0.85); g.strokeStyle = "rgba(70,40,20,.9)"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); let last; for (let i = 0; i <= 50 * k; i++) { const a = i / 50; const p = iso(-24 + 48 * a, 9 * Math.sin(a * 7), 12); i ? g.lineTo(...p) : g.moveTo(...p); last = p; } g.stroke(); g.lineCap = "butt"; if (last) { g.fillStyle = "#9aa6b8"; g.fillRect(last[0] - 3, last[1] - 30, 6, 28); } },
  stress(g, t) { const b = 8 * Math.sin(t * Math.PI * 2) ** 2; const pts = []; for (let i = 0; i <= 20; i++) { const x = -30 + 3 * i; pts.push([x, b * Math.sin((i / 20) * Math.PI)]); } for (let i = 0; i < 20; i++) { const a = iso(pts[i][0], -6, 10 - pts[i][1]), c = iso(pts[i + 1][0], -6, 10 - pts[i + 1][1]); const f = Math.sin((i / 20) * Math.PI); g.strokeStyle = `hsl(${200 - 200 * f * (b / 8)},80%,50%)`; g.lineWidth = 10; g.beginPath(); g.moveTo(...a); g.lineTo(...c); g.stroke(); } },
  print(g, t) { const n = Math.floor(14 * seg(t, 0.05, 0.85)); for (let i = 0; i < n; i++) box(g, -18, -12, i * 2.2, 36, 24, 2.2, [232 - i * 3, 131, 58 + i * 4]); const p = iso(-18 + 36 * ((t * 7) % 1), -12, n * 2.2 + 12); g.fillStyle = "#556"; g.fillRect(p[0] - 8, p[1] - 10, 16, 10); g.beginPath(); g.moveTo(p[0] - 3, p[1]); g.lineTo(p[0] + 3, p[1]); g.lineTo(p[0], p[1] + 5); g.fill(); },
  render(g, t) { box(g, -18, -14, 0, 36, 28, 22); const k = seg(t, 0.35, 0.55); g.fillStyle = `rgba(255,255,255,${k * (1 - seg(t, 0.55, 0.8))})`; g.fillRect(0, 0, 240, 180); g.strokeStyle = "#1b2438"; g.lineWidth = 2; g.strokeRect(160, 20, 60, 44); g.beginPath(); g.arc(190, 42, 12, 0, Math.PI * 2); g.stroke(); },
  export(g, t) { const k = seg(t, 0.15, 0.7); box(g, -16 - 0, -12, 30 - 30 * k, 24 * (1 - 0.6 * k), 24 * (1 - 0.6 * k), 18 * (1 - 0.6 * k)); g.fillStyle = "#1f4fa8"; g.fillRect(96, 118, 48, 30); g.fillStyle = "#fff"; g.font = "bold 11px system-ui"; g.textAlign = "center"; g.fillText("3MF", 120, 137); },
  import(g, t) { const k = seg(t, 0.15, 0.7); g.fillStyle = "#1f4fa8"; g.fillRect(96, 20 + 30 * k, 48, 30); g.fillStyle = "#fff"; g.font = "bold 11px system-ui"; g.textAlign = "center"; g.fillText("FILE", 120, 39 + 30 * k); if (k > 0.95) box(g, -12, -12, 0, 24, 24, 18); },
  plane(g, t) { box(g, -20, -14, 0, 40, 28, 20); const z = 20 + 14 * seg(t, 0.2, 0.7); poly(g, [iso(-30, -24, z), iso(30, -24, z), iso(30, 24, z), iso(-30, 24, z)], "rgba(31,79,168,.2)", "#1f4fa8"); },
  views(g, t) { const k = seg(t, 0.15, 0.7); g.strokeStyle = "#1b2438"; g.lineWidth = 1.5; g.strokeRect(14, 22, 54, 44); g.strokeRect(14, 96, 54, 44); g.fillStyle = "rgba(217,72,15,.35)"; g.fillRect(22, 34, 38, 26); g.fillRect(28, 104, 26, 30); if (k > 0) { g.globalAlpha = k; box(g, 0, -8, 0, 30, 20, 26); g.globalAlpha = 1; } },
  undo(g, t) { const a = t * Math.PI * 2; g.strokeStyle = "#1f4fa8"; g.lineWidth = 4; g.beginPath(); g.arc(120, 90, 28, -Math.PI / 2 - a, Math.PI - a, true); g.stroke(); },
  notebook(g, t) { g.fillStyle = "#fff"; g.strokeStyle = "#1b2438"; g.fillRect(60, 24, 120, 132); g.strokeRect(60, 24, 120, 132); const k = seg(t, 0.05, 0.8); g.fillStyle = "#8a93a3"; for (let i = 0; i < 5; i++) if (i / 5 < k) g.fillRect(72, 40 + i * 14, 96 * Math.min(1, (k - i / 5) * 5), 4); if (k > 0.8) { g.fillStyle = "#3f7fd9"; g.fillRect(72, 112, 60, 34); } },
};
function drawIcon(g, t, key) {
  g.fillStyle = "rgba(31,79,168,.08)";
  for (let i = 0; i < 3; i++) { const r = 20 + ((t * 60 + i * 20) % 60); g.strokeStyle = `rgba(31,79,168,${0.35 * (1 - r / 80)})`; g.lineWidth = 2; g.beginPath(); g.arc(120, 90, r, 0, Math.PI * 2); g.stroke(); }
  const img = iconImg(key);
  if (img && img.complete) { const s = 64 + 8 * Math.sin(t * Math.PI * 2); g.drawImage(img, 120 - s / 2, 90 - s / 2, s, s); }
}
const imgCache = new Map();
function iconImg(key) {
  if (!key || !ICON[key]) return null;
  if (imgCache.has(key)) return imgCache.get(key);
  const svg = ICON[key].replace("currentColor", "#1f4fa8").replace(/currentColor/g, "#1f4fa8");
  const i = new Image();
  i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
  imgCache.set(key, i);
  return i;
}

// --- Chisel: a block of clay that each brush or cut really changes. The clay is a height field
// (26 × 16 cells, shaded by its slope) seen from above at an angle; the brush sweeps along a stroke
// and the surface under it is raised, carved, smoothed, flattened, pulled, masked, painted or cut.
const CH_N = 32, CH_M = 20;
const chPath = (s, mirror) => [(mirror ? 0.1 : -0.78) + (mirror ? 0.68 : 1.56) * s, 0.16 * Math.sin(s * 5.5)];
const bumpy = (x, y) => 0.32 * Math.sin(x * 7 + 0.5) * Math.cos(y * 9) + 0.14 * Math.sin(x * 17 + y * 6);
function chField(op, x, y, k) {
  // the stroke so far: distance to it, and how far across it this point sits
  let d = 9, across = 0;
  const strokeOps = !/^(move|movetopo|snake|nudge|twist|hole|lasso|box|slice|xform|union|subtract|intersect|shape|subdivide|remesh|wire|masklasso|sketch|hollow|expand)$/.test(op);
  if (strokeOps && k > 0) {
    const n = 28;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * k;
      for (const mir of op === "sym" ? [false, true] : [false]) {
        let [px, py] = chPath(s, false); if (op === "sym") { px = -0.85 + 0.7 * s; if (mir) px = -px; }
        const dd = Math.hypot(x - px, y - py); if (dd < d) { d = dd; across = y - py; }
      }
    }
  }
  const R = /pen|dam/.test(op) ? 0.13 : /inflate|blob/.test(op) ? 0.34 : 0.26;
  const u = d / R, f = u < 1 ? (1 - u * u) ** 2 : 0, fs = u < 1 ? Math.sqrt(1 - u * u) : 0, sq = Math.max(Math.abs(x), Math.abs(y));
  let h = 0, mask = 0, paint = 0, gone = false, tint = 0;
  switch (op) {
    case "standard": case "sym": h = 0.55 * f; break;
    case "dig": h = -0.5 * f; break;
    case "sketch": { const inR = Math.abs(x) < 0.45 && Math.abs(y) < 0.3, up = seg(k, 0.55, 1); if (inR && up > 0) { h = 0.9 * up; tint = 1 - up; } break; }
    case "hollow": { const inner = Math.abs(x) < 0.78 && Math.abs(y) < 0.42; h = 0.5; if (inner && k > 0.35) h = 0.5 - 1.05 * seg(k, 0.35, 0.9); break; }
    case "expand": { const r = Math.hypot(x * 0.8, y); if (r < 0.55) { const ring = Math.floor(r / 0.11); h = 0.15 + (5 - ring) * 0.17 * k; } break; }
    case "clay": h = 0.42 * Math.min(1, f * 1.8); break;
    case "claybuild": h = 0.5 * Math.min(1, (u < 1 ? 1 - u ** 4 : 0) * 1.6); break;
    case "claytubes": h = 0.4 * Math.min(1, f * 2.2) * (0.75 + 0.25 * Math.cos(across * 18)); break;
    case "inflate": h = 0.5 * f + 0.15 * fs; break;
    case "blob": h = 0.7 * fs; break;
    case "layer": h = u < 1 ? 0.35 * Math.min(1, (1 - u) * 4) : 0; break;
    case "pen": h = 0.45 * (u < 1 ? (1 - u) ** 3 : 0); break;
    case "dam": h = -0.6 * (u < 1 ? (1 - u) ** 1.5 : 0); break;
    case "crease": h = -0.42 * f + 0.08 * (u > 0.6 && u < 1.2 ? 1 : 0); break;
    case "pinch": case "magnify": { const w0 = 0.15, w = w0 * (1 + (op === "pinch" ? -0.55 : 0.9) * k * Math.max(0, 1 - Math.abs(x) * 0.6)); h = 0.6 * Math.exp(-((y / w) ** 2)); break; }
    case "rake": h = -0.32 * f * (0.5 + 0.5 * Math.cos(across * 55)); break;
    case "noise": h = f * 0.45 * (Math.sin(x * 41) * Math.cos(y * 37) + 0.6 * Math.sin(x * 23 + y * 29)); break;
    case "smooth": case "relax": h = bumpy(x, y) * (1 - 0.95 * Math.min(1, f * 1.6)); break;
    case "flatten": case "hpolish": case "planar": { const b = bumpy(x, y), a = Math.min(1, f * 1.8); h = b * (1 - a) + 0.05 * a; break; }
    case "trim": { const b = bumpy(x, y), a = Math.min(1, f * 1.8); h = b > 0.02 ? b * (1 - a) + 0.02 * a : b; break; }
    case "scrape": { const b = bumpy(x, y); h = b > 0 ? b * (1 - Math.min(1, f * 1.8)) : b; break; }
    case "fill": { const b = bumpy(x, y); h = b < 0 ? b * (1 - Math.min(1, f * 1.8)) : b; break; }
    case "move": case "movetopo": { const q = Math.exp(-(((x + 0.1) ** 2) + y * y) / 0.09); h = 0.9 * k * q; if (op === "movetopo" && Math.abs(y) > 0.3) h = 0; break; }
    case "snake": { const cx = 0.15 * k, q = Math.exp(-(((x - cx) ** 2) + y * y) / (0.012 + 0.02 * (1 - k))); h = 1.6 * k * q; break; }
    case "nudge": { const cx = -0.35 + 0.6 * k; h = 0.55 * Math.exp(-(((x - cx) ** 2) + y * y) / 0.05); break; }
    case "twist": { const a = (Math.PI / 2) * k * Math.max(0, 1 - Math.hypot(x, y) / 0.6); const xr = x * Math.cos(a) + y * Math.sin(a), yr = -x * Math.sin(a) + y * Math.cos(a); h = 0.5 * Math.exp(-((yr / 0.1) ** 2)) * Math.exp(-((xr / 0.45) ** 2)); break; }
    case "mask": mask = Math.min(1, f * 2.5); h = bumpy(x, y) * 0.4; break;
    case "masklasso": { const a = Math.atan2(y, x * 0.6), rr = Math.hypot(x * 0.6, y), lim = 0.36 + 0.06 * Math.sin(a * 3); if (k > 0.97 && rr < lim) mask = 1; h = bumpy(x, y) * 0.4; break; }
    case "paint": paint = Math.min(1, f * 2.5); h = bumpy(x, y) * 0.25; break;
    case "hole": if (k > 0.55 && Math.hypot(x, y) < 0.2) gone = true; break;
    case "lasso": { const a = Math.atan2(y, x * 0.6), rr = Math.hypot(x * 0.6, y), lim = 0.34 + 0.07 * Math.sin(a * 3); if (k > 0.97 && rr < lim) gone = true; break; }
    case "box": if (k > 0.97 && Math.abs(x - 0.1) < 0.38 && Math.abs(y) < 0.3) gone = true; break;
    case "slice": if (k > 0.97 && x > 0.25) gone = true; break;
    case "union": case "subtract": case "intersect": case "shape": {
      const q = 0.62 * Math.sqrt(Math.max(0, 1 - (x * x + y * y) / 0.16));
      if (op === "shape") { h = q * k; tint = q > 0 ? 1 : 0; }
      else if (op === "union") { h = q; tint = k < 0.97 && q > 0 ? 1 : 0; }
      else if (op === "subtract") { h = k < 0.97 ? q : -q * 0.9; tint = k < 0.97 && q > 0 ? 1 : 0; }
      else { h = q; tint = k < 0.97 && q > 0 ? 1 : 0; if (k >= 0.97 && q <= 0) gone = true; }
      break;
    }
    default: h = bumpy(x, y) * 0.35;
  }
  return { h, mask, paint, gone, tint };
}
function chisel(g, t, op) {
  const k = seg(t, 0.08, 0.78);
  const X = 62, Y = 40, Z = 17, T = 10; // half-sizes and height scale (iso units)
  const off = op === "xform" ? -14 + 28 * k : 0;
  const P = (x, y, h) => { const q = iso(x * X + off, y * Y, T + h * Z); return [q[0], q[1] + 6]; };
  const H = [];
  for (let i = 0; i <= CH_N; i++) { H[i] = []; for (let j = 0; j <= CH_M; j++) H[i][j] = chField(op, -1 + (2 * i) / CH_N, -0.6 + (1.2 * j) / CH_M, k); }
  // the slab's sides (front and right), under the top
  const side = (pts, sh) => poly(g, pts, `rgb(${Math.round(196 * sh)},${Math.round(146 * sh)},${Math.round(104 * sh)})`, "rgba(60,40,25,.35)");
  if (!(op === "slice" && k > 0.97)) side([P(1, -0.6, -T / Z), P(1, 0.6, -T / Z), P(1, 0.6, H[CH_N][CH_M].h), ...Array.from({ length: CH_M + 1 }, (_, j) => P(1, 0.6 - (1.2 * j) / CH_M, H[CH_N][CH_M - j].h))], 0.62);
  side([P(-1, 0.6, -T / Z), P(1, 0.6, -T / Z), ...Array.from({ length: CH_N + 1 }, (_, i) => P(1 - (2 * i) / CH_N, 0.6, H[CH_N - i][CH_M].h))], 0.78);
  if (op === "slice" && k > 0.97) { const cutI = Math.round(((0.25 + 1) / 2) * CH_N); side([P(0.25, -0.6, -T / Z), P(0.25, 0.6, -T / Z), ...Array.from({ length: CH_M + 1 }, (_, j) => P(-1 + (2 * cutI) / CH_N, 0.6 - (1.2 * j) / CH_M, H[cutI][CH_M - j].h))], 0.55); }
  // the top, back to front
  const cells = [];
  for (let i = 0; i < CH_N; i++) for (let j = 0; j < CH_M; j++) cells.push([i, j]);
  cells.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  const L = [-0.45, -0.55, 0.7], Ln = Math.hypot(...L);
  for (const [i, j] of cells) {
    const a = H[i][j], b = H[i + 1][j], c = H[i + 1][j + 1], d = H[i][j + 1];
    const x0 = -1 + (2 * i) / CH_N, x1 = -1 + (2 * (i + 1)) / CH_N, y0 = -0.6 + (1.2 * j) / CH_M, y1 = -0.6 + (1.2 * (j + 1)) / CH_M;
    if (a.gone || b.gone || c.gone || d.gone) { poly(g, [P(x0, y0, -T / Z), P(x1, y0, -T / Z), P(x1, y1, -T / Z), P(x0, y1, -T / Z)], "rgba(40,30,25,.0)", null); continue; }
    const dx = ((b.h + c.h - a.h - d.h) / 2) * Z / (X * (x1 - x0)), dy = ((d.h + c.h - a.h - b.h) / 2) * Z / (Y * (y1 - y0));
    const n = [-dx, -dy, 1], nl = Math.hypot(...n);
    let sh = 0.5 + 0.62 * Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / (nl * Ln));
    let col = [206, 156, 112];
    const m = (a.mask + b.mask + c.mask + d.mask) / 4, pt = (a.paint + b.paint + c.paint + d.paint) / 4, tn = (a.tint + b.tint + c.tint + d.tint) / 4;
    if (tn > 0) col = col.map((v, q) => v * (1 - tn) + [90, 140, 220][q] * tn);
    if (pt > 0) col = col.map((v, q) => v * (1 - pt) + [190, 60, 50][q] * pt);
    if (m > 0) col = col.map((v) => v * (1 - 0.6 * m) + 30 * m);
    poly(g, [P(x0, y0, a.h), P(x1, y0, b.h), P(x1, y1, c.h), P(x0, y1, d.h)], `rgb(${col.map((v) => Math.round(Math.min(255, v * sh))).join(",")})`, /wire|subdivide|remesh|relax/.test(op) ? null : `rgba(${col.map((v) => Math.round(v * sh)).join(",")},1)`);
  }
  // holes and cuts show the dark inside walls
  if (/hole|lasso|box/.test(op) && k > (op === "hole" ? 0.55 : 0.97)) {
    g.fillStyle = "rgba(45,30,20,.85)";
    for (const [i, j] of cells) { const a = H[i][j]; if (!a.gone) continue; const x0 = -1 + (2 * i) / CH_N, y0 = -0.6 + (1.2 * j) / CH_M; const w = 2 / CH_N, hh = 1.2 / CH_M; poly(g, [P(x0, y0, 0), P(x0 + w, y0, 0), P(x0 + w, y0 + hh, 0), P(x0, y0 + hh, 0)], "rgba(45,30,20,.85)", null); }
  }
  // wireframe tools: the mesh lines (denser after Subdivide, even after Remesh or Relax)
  if (/wire|subdivide|remesh|relax/.test(op)) {
    const step = op === "subdivide" ? (k < 0.5 ? 2 : 1) : 1, jit = op === "remesh" ? (1 - k) * 0.03 : 0;
    g.strokeStyle = op === "wire" ? `rgba(30,40,60,${0.25 + 0.5 * k})` : "rgba(30,40,60,.45)"; g.lineWidth = 0.7;
    for (let i = 0; i <= CH_N; i += step) { g.beginPath(); for (let j = 0; j <= CH_M; j++) { const q = P(-1 + (2 * i) / CH_N + jit * Math.sin(i * 7 + j * 3), -0.6 + (1.2 * j) / CH_M, H[i][j].h); j ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); }
    for (let j = 0; j <= CH_M; j += step) { g.beginPath(); for (let i = 0; i <= CH_N; i++) { const q = P(-1 + (2 * i) / CH_N, -0.6 + (1.2 * j) / CH_M + jit * Math.cos(i * 5 + j * 2), H[i][j].h); i ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); }
  }
  // the tool itself
  const brushAt = (x, y) => { const q = P(x, y, chField(op, x, y, k).h); g.strokeStyle = op === "mask" || op === "masklasso" ? "#2b3a55" : "#1f4fa8"; g.lineWidth = 2; g.beginPath(); g.ellipse(q[0], q[1], 12, 7, 0, 0, Math.PI * 2); g.stroke(); g.fillStyle = "rgba(31,79,168,.12)"; g.fill(); cursor(g, q[0] + 4, q[1] - 2); };
  const loop = (fn, frac) => { g.strokeStyle = "#e8a317"; g.lineWidth = 2; g.setLineDash([4, 3]); g.beginPath(); for (let i = 0; i <= 60 * frac; i++) { const a = (i / 60) * Math.PI * 2; const [x, y] = fn(a); const q = P(x, y, 0.5); i ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); g.setLineDash([]); };
  if (op === "hole") { const q = P(0, 0, 0.6); const y = q[1] - 50 + 40 * Math.min(1, k / 0.55); g.fillStyle = "#9aa6b8"; g.fillRect(q[0] - 7, y - 34, 14, 34); g.strokeStyle = "#5f6b7d"; g.strokeRect(q[0] - 7, y - 34, 14, 34); }
  else if (op === "lasso" || op === "masklasso") { if (k < 0.97) loop((a) => [(0.34 + 0.07 * Math.sin(a * 3)) * Math.cos(a) / 0.6, (0.34 + 0.07 * Math.sin(a * 3)) * Math.sin(a)], k); }
  else if (op === "box") { if (k < 0.97) { const w = 0.38 * k; const c = [P(0.1 - w, -0.3 * k, 0.5), P(0.1 + w, -0.3 * k, 0.5), P(0.1 + w, 0.3 * k, 0.5), P(0.1 - w, 0.3 * k, 0.5)]; g.setLineDash([4, 3]); poly(g, c, "rgba(232,163,23,.15)", "#e8a317"); g.setLineDash([]); } }
  else if (op === "sketch") { if (k < 0.6) { const f = seg(k, 0, 0.55), pts = [[-0.45, -0.3], [0.45, -0.3], [0.45, 0.3], [-0.45, 0.3], [-0.45, -0.3]]; g.strokeStyle = "#1f4fa8"; g.lineWidth = 2.2; g.beginPath(); let q = P(...pts[0], 0); g.moveTo(...q); for (let i = 0; i < 4; i++) { const u = Math.max(0, Math.min(1, f * 4 - i)); if (u <= 0) break; q = P(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u, 0); g.lineTo(...q); } g.stroke(); cursor(g, q[0], q[1]); } }
  else if (op === "slice") { const x = 0.25; poly(g, [P(x, -0.75, -1), P(x, 0.75, -1), P(x, 0.75, 1.6), P(x, -0.75, 1.6)], `rgba(217,72,15,${k < 0.97 ? 0.28 : 0.12})`, "#d9480f"); }
  else if (/union|subtract|intersect|shape|xform|wire|subdivide|remesh/.test(op)) { /* no brush */ }
  else if (/move|movetopo|snake|twist|nudge/.test(op)) { const x = op === "nudge" ? -0.35 + 0.6 * k : op === "snake" ? 0.15 * k : op === "twist" ? 0.28 * Math.cos(k * 1.6) : -0.1; brushAt(x, op === "twist" ? 0.28 * Math.sin(k * 1.6) : 0); }
  else if (k > 0 && k < 1) { const [x, y] = chPath(k); brushAt(op === "sym" ? -0.85 + 0.7 * k : x, op === "sym" ? 0.16 * Math.sin(k * 5.5) * 0 : y); if (op === "sym") { const q = P(0, -0.7, 0.2), q2 = P(0, 0.7, 0.2); g.strokeStyle = "#d9480f"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(...q); g.lineTo(...q2); g.stroke(); g.setLineDash([]); } }
}
const CH_OPS = ["dig", "sketch", "hollow", "expand", "standard", "clay", "claybuild", "claytubes", "inflate", "blob", "layer", "pen", "dam", "crease", "pinch", "magnify", "rake", "noise", "smooth", "relax", "flatten", "planar", "trim", "hpolish", "scrape", "fill", "move", "movetopo", "snake", "nudge", "twist", "mask", "masklasso", "paint", "xform", "hole", "lasso", "box", "slice", "union", "subtract", "intersect", "shape", "sym", "subdivide", "remesh", "wire"];
for (const op of CH_OPS) SCENES["ch:" + op] = (g, t) => chisel(g, t, op);
const CH_EASY = { "e-add": "standard", "e-dig": "dig", "e-smooth": "smooth", "e-flat": "flatten", "e-pull": "move", "e-paint": "paint", "e-move": "xform", "e-sketch": "sketch", "e-combine": "union", "e-hollow": "hollow", "e-expand": "expand" };
const CH_TOOL = { combine: "union" };
const CH_IDS = { symBtn: "sym", subBtn: "subdivide", relaxBtn: "relax", remeshBtn: "remesh", wireBtn: "wire", flatBtn: "smooth" };
function chiselScene(b) {
  const d = b.dataset || {};
  const k = CH_EASY[d.easy] || CH_TOOL[d.tool] || d.tool || d.brush || (d.op && ["union", "subtract", "intersect"].includes(d.op) ? d.op : "") || (d.shape ? "shape" : "") || CH_IDS[b.id] || "";
  return CH_OPS.includes(k) ? "ch:" + k : "";
}

// --- variants: the options inside a tool's panel (Fillet → Constant / Chord / Variable / Freeform,
// Pattern → Rectangular / Circular / Path, Hole → Counterbore…) each get their own little scene.
const CLAY = [232, 131, 58];
const shadeC = (col, k) => `rgb(${col.map((v) => Math.round(Math.min(255, v * k))).join(",")})`;
// a box whose top-right edge (along y) is rounded (or chamfered) by r(s), s = 0..1 along the edge
function edgeBox(g, rTop, rSide = rTop, chamfer = false, col = CLAY) {
  const x0 = -24, x1 = 24, y0 = -18, y1 = 18, h = 24, N = 18;
  const A = (s) => Math.max(0, rTop(s)), B = (s) => Math.max(0, rSide(s));
  const ys = (i) => y0 + ((y1 - y0) * i) / N;
  // right face (x = x1), top face, the rounded strip, then the front face
  poly(g, [iso(x1, y0, 0), iso(x1, y1, 0), ...Array.from({ length: N + 1 }, (_, i) => iso(x1, ys(N - i), h - B(1 - i / N)))], shadeC(col, 0.62));
  poly(g, [iso(x0, y0, h), ...Array.from({ length: N + 1 }, (_, i) => iso(x1 - A(i / N), ys(i), h)), iso(x0, y1, h)], shadeC(col, 1.05));
  const K = chamfer ? 1 : 6;
  const at = (s, k) => { const a = (k / K) * (Math.PI / 2), ra = A(s), rb = B(s); return chamfer ? [x1 - ra * (1 - k), h - rb * k] : [x1 - ra + ra * Math.sin(a), h - rb + rb * Math.cos(a)]; };
  for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) {
    const s0 = i / N, s1 = (i + 1) / N, p = at(s0, k), q = at(s0, k + 1), p2 = at(s1, k), q2 = at(s1, k + 1);
    if (A(s0) + A(s1) < 0.1) continue;
    poly(g, [iso(p[0], ys(i), p[1]), iso(p2[0], ys(i + 1), p2[1]), iso(q2[0], ys(i + 1), q2[1]), iso(q[0], ys(i), q[1])], shadeC(col, 1.02 - 0.38 * ((k + 0.5) / K)), null);
  }
  const prof = []; for (let k = 0; k <= K; k++) prof.push(at(1, k));
  poly(g, [iso(x0, y1, 0), iso(x1, y1, 0), ...prof.slice().reverse().map(([x, z]) => iso(x, y1, z)), iso(x0, y1, h)], shadeC(col, 0.8));
}
// a rounded block drawn as stacked slices (Round all edges, shells)
function roundBlock(g, r, rc, col = CLAY, w = 24, d = 17, h = 24) {
  const N = 26;
  const rr = (W, D, c) => { const pts = []; c = Math.min(c, W - 0.5, D - 0.5); for (let q = 0; q < 4; q++) { const cx = q === 0 || q === 3 ? W - c : -W + c, cy = q < 2 ? D - c : -D + c; for (let i = 0; i <= 5; i++) { const a = (q * Math.PI) / 2 + (i / 5) * (Math.PI / 2); pts.push([cx + c * Math.cos(a), cy + c * Math.sin(a)]); } } return pts; };
  for (let i = 0; i <= N; i++) {
    const z = (h * i) / N, dz = z - (h - r), inset = dz > 0 ? r - Math.sqrt(Math.max(0, r * r - dz * dz)) : 0;
    const pts = rr(w - inset, d - inset, rc + 0.001).map(([x, y]) => iso(x, y, z));
    poly(g, pts, shadeC(col, i === N ? 1.05 : 0.6 + 0.25 * (i / N)), i === N ? "rgba(20,30,50,.35)" : null);
  }
}
function arrowL(g, a, b, col = "#d9480f", text) {
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.6; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  for (const [p, q] of [[a, b], [b, a]]) { const ang = Math.atan2(q[1] - p[1], q[0] - p[0]); g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[0] - 7 * Math.cos(ang - 0.4), q[1] - 7 * Math.sin(ang - 0.4)); g.lineTo(q[0] - 7 * Math.cos(ang + 0.4), q[1] - 7 * Math.sin(ang + 0.4)); g.fill(); }
  if (text) { g.font = "bold 11px system-ui"; g.textAlign = "center"; g.fillText(text, (a[0] + b[0]) / 2 + 12, (a[1] + b[1]) / 2 - 6); }
}
function cyl2(g, x, y, z, r, h, col) { cyl(g, x, y, z, r, h, col, 18); }
// a hole drawn into a block's top: rings for each step, dark inside
function holeTop(g, kind, k, through) {
  box(g, -26, -20, 0, 52, 40, 20);
  const c = iso(0, 0, 20), d = seg(k, 0.1, 0.6);
  const ell = (r, fill, sq = 0.56) => { g.fillStyle = fill; g.beginPath(); g.ellipse(c[0], c[1], r, r * sq, 0, 0, Math.PI * 2); g.fill(); };
  if (d <= 0) return;
  if (kind === "cbore") { ell(15 * d, "rgb(150,82,36)"); ell(14 * d, "rgb(120,66,30)"); g.fillStyle = "rgb(110,60,28)"; g.beginPath(); g.ellipse(c[0], c[1] + 5, 14 * d, 14 * d * 0.56, 0, 0, Math.PI); g.fill(); ell(8 * d, "rgb(40,26,18)"); }
  else if (kind === "csink") { const grad = g.createRadialGradient(c[0], c[1], 7 * d, c[0], c[1], 16 * d); grad.addColorStop(0, "rgb(60,36,20)"); grad.addColorStop(1, "rgb(170,95,42)"); g.fillStyle = grad; g.beginPath(); g.ellipse(c[0], c[1], 16 * d, 16 * d * 0.56, 0, 0, Math.PI * 2); g.fill(); ell(7.5 * d, "rgb(40,26,18)"); }
  else { ell(9 * d, "rgb(40,26,18)"); }
  if (kind === "tapped") { g.strokeStyle = "rgba(220,170,120,.8)"; g.lineWidth = 1; for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(c[0], c[1] + 3 + i * 3, 8.4 * d, 4.3 * d, 0, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); } }
  if (through && d > 0.95) { g.fillStyle = "rgba(230,236,245,.9)"; g.beginPath(); g.ellipse(c[0], c[1] + 12, 5, 2.2, 0, 0, Math.PI * 2); g.fill(); }
}
// a 2D cross-section for shell direction: the original outline dashed, the wall shaded
function shellSection(g, dir, k) {
  const t = 9 * seg(k, 0.15, 0.7), x = 70, y = 40, w = 100, h = 90;
  g.fillStyle = "rgb(232,131,58)";
  const io = dir === "in" ? [0, t] : dir === "out" ? [t, 0] : [t / 2, t / 2];
  g.fillRect(x - io[0], y - io[0], w + 2 * io[0], h + 2 * io[0]);
  g.fillStyle = "#eef1f6"; g.fillRect(x + io[1], y + io[1], w - 2 * io[1], h - 2 * io[1]);
  g.setLineDash([4, 3]); g.strokeStyle = "#1f4fa8"; g.lineWidth = 1.5; g.strokeRect(x, y, w, h); g.setLineDash([]);
  g.fillStyle = "#1b2438"; g.font = "11px system-ui"; g.textAlign = "center"; g.fillText("original surface (dashed)", 120, 158);
}
function copiesAlong(g, k, follow) {
  const path = (u) => [-34 + 68 * u, 18 * Math.sin(u * 3.2) - 4];
  g.setLineDash([3, 3]); g.strokeStyle = "#1f4fa8"; g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i <= 40; i++) { const q = iso(...path(i / 40), 0); i ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); g.setLineDash([]);
  const n = Math.max(1, Math.ceil(5 * seg(k, 0.1, 0.75)));
  for (let i = 0; i < n; i++) { const u = i / 4, [px, py] = path(u), [qx, qy] = path(Math.min(1, u + 0.01)); const a = follow ? Math.atan2(qy - py, qx - px) : 0, c = Math.cos(a), s2 = Math.sin(a); const P = (x, y, z) => iso(px + x * c - y * s2, py + x * s2 + y * c, z); const w = 7, d = 3.5, h = 12; const col = i ? BLUE : CLAY; poly(g, [P(-w, -d, h), P(w, -d, h), P(w, d, h), P(-w, d, h)], shadeC(col, 1.05)); poly(g, [P(-w, d, 0), P(w, d, 0), P(w, d, h), P(-w, d, h)], shadeC(col, 0.78)); poly(g, [P(w, -d, 0), P(w, d, 0), P(w, d, h), P(w, -d, h)], shadeC(col, 0.62)); }
}
const VSCENES = {
  "v:f-const": (g, t) => { const r = 11 * seg(t, 0.2, 0.7); edgeBox(g, () => r); },
  "v:f-chord": (g, t) => { const r = 11 * seg(t, 0.2, 0.7); edgeBox(g, () => r); if (r > 3) arrowL(g, iso(24 - r, 18, 24), iso(24, 18, 24 - r), "#d9480f", "chord"); },
  "v:f-var": (g, t) => { const k = seg(t, 0.2, 0.7); edgeBox(g, (s) => (2 + 14 * s) * k); },
  "v:f-free": (g, t) => { const k = seg(t, 0.2, 0.7); edgeBox(g, (s) => (3 + 10 * Math.abs(Math.sin(s * Math.PI * 1.5))) * k); if (k > 0.9) for (const s of [0, 1 / 3, 2 / 3, 1]) { const q = iso(24, -18 + 36 * s, 24); g.fillStyle = "#d9480f"; g.beginPath(); g.arc(q[0], q[1] - 3, 3.2, 0, Math.PI * 2); g.fill(); } },
  "v:f-all": (g, t) => { const k = seg(t, 0.2, 0.7); roundBlock(g, 9 * k + 0.01, 9 * k + 0.01); },
  "v:f-chain": (g, t) => { const k = seg(t, 0.1, 0.5), r = 9 * seg(t, 0.55, 0.85); if (r > 0.2) roundBlock(g, r, 0.01); else { box(g, -24, -17, 0, 48, 34, 24); const pts = [iso(-24, -17, 24), iso(24, -17, 24), iso(24, 17, 24), iso(-24, 17, 24), iso(-24, -17, 24)]; g.strokeStyle = "#1f6fe0"; g.lineWidth = 3.2; g.beginPath(); g.moveTo(...pts[0]); for (let i = 0; i < 4; i++) { const f = Math.max(0, Math.min(1, k * 4 - i)); if (f <= 0) break; g.lineTo(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f); } g.stroke(); } },
  "v:f-sets": (g, t) => { const k = seg(t, 0.2, 0.7); edgeBox(g, (s) => (s < 0.5 ? 5 : 13) * k); g.fillStyle = "#1f6fe0"; g.font = "bold 11px system-ui"; g.textAlign = "center"; if (k > 0.8) { const a = iso(30, -14, 22), b = iso(30, 12, 18); g.textAlign = "left"; g.fillText("Set 1", a[0] + 4, a[1] - 8); g.fillText("Set 2", b[0] + 6, b[1] + 6); } },
  "v:c-eq": (g, t) => { const c = 11 * seg(t, 0.2, 0.7); edgeBox(g, () => c, () => c, true); },
  "v:c-ang": (g, t) => { const c = 11 * seg(t, 0.2, 0.7); edgeBox(g, () => c, () => c * 0.55, true); if (c > 4) { const q = iso(24, 18, 24 - c * 0.55); g.strokeStyle = "#d9480f"; g.lineWidth = 1.5; g.beginPath(); g.arc(q[0], q[1], 12, -2.2, -1.3); g.stroke(); g.fillStyle = "#d9480f"; g.font = "bold 11px system-ui"; g.fillText("30°", q[0] + 6, q[1] - 14); } },
  "v:c-two": (g, t) => { const c = seg(t, 0.2, 0.7); edgeBox(g, () => 15 * c, () => 6 * c, true); if (c > 0.6) { g.fillStyle = "#d9480f"; g.font = "bold 11px system-ui"; g.textAlign = "center"; const a = iso(24 - 7, -18, 26), b = iso(26, -18, 20); g.fillText("d1", a[0], a[1] - 4); g.fillText("d2", b[0] + 12, b[1]); } },
  "v:p-rect": (g, t) => { const n = Math.ceil(6 * seg(t, 0.1, 0.75)); for (let i = 0; i < Math.max(1, n); i++) cyl2(g, -22 + (i % 3) * 22, -10 + Math.floor(i / 3) * 22, 0, 6, 12, i ? BLUE : CLAY); },
  "v:p-circ": (g, t) => { const n = Math.ceil(6 * seg(t, 0.1, 0.75)); for (let i = 0; i < Math.max(1, n); i++) { const a = (i / 6) * Math.PI * 2; cyl2(g, 26 * Math.cos(a), 26 * Math.sin(a), 0, 6, 12, i ? BLUE : CLAY); } g.fillStyle = "#1f4fa8"; const c = iso(0, 0, 0); g.beginPath(); g.arc(c[0], c[1], 2.5, 0, Math.PI * 2); g.fill(); },
  "v:p-path": (g, t) => copiesAlong(g, t, true),
  "v:p-same": (g, t) => copiesAlong(g, t, false),
  "v:o-faces": (g, t) => { const d = 10 * seg(t, 0.2, 0.7); box(g, -22, -16, 0, 44, 32, 16 + d); if (d > 0.3) poly(g, [iso(-22, -16, 16 + d), iso(22, -16, 16 + d), iso(22, 16, 16 + d), iso(-22, 16, 16 + d)], "rgba(31,111,224,.35)", "#1f6fe0"); },
  "v:o-objects": (g, t) => { const d = 6 * seg(t, 0.2, 0.7); box(g, -20 - d, -14 - d, 0, 40 + 2 * d, 28 + 2 * d, 18 + d); g.setLineDash([3, 3]); poly(g, [iso(-20, -14, 18), iso(20, -14, 18), iso(20, 14, 18), iso(-20, 14, 18)], null, "#1f4fa8"); g.setLineDash([]); },
  "v:o-join": (g, t) => { const d = 10 * seg(t, 0.2, 0.7); box(g, -22, -16, 0, 44, 32, 16 + d); },
  "v:o-new": (g, t) => { const d = 10 * seg(t, 0.2, 0.6), lift = 10 * seg(t, 0.6, 0.85); box(g, -22, -16, 0, 44, 32, 16); if (d > 0.3) box(g, -22, -16, 16 + lift, 44, 32, d, BLUE); },
  "v:e-one": (g, t) => { const h = 26 * seg(t, 0.2, 0.75); poly(g, [iso(-18, -14, 6), iso(18, -14, 6), iso(18, 14, 6), iso(-18, 14, 6)], "rgba(31,79,168,.25)", "#1f4fa8"); if (h > 0.5) box(g, -18, -14, 6, 36, 28, h); },
  "v:e-sym": (g, t) => { const h = 13 * seg(t, 0.2, 0.75); if (h > 0.3) box(g, -18, -14, 18 - h, 36, 28, 2 * h); poly(g, [iso(-24, -20, 18), iso(24, -20, 18), iso(24, 20, 18), iso(-24, 20, 18)], "rgba(31,79,168,.18)", "#1f4fa8"); },
  "v:e-two": (g, t) => { const k = seg(t, 0.2, 0.75); if (k > 0.02) box(g, -18, -14, 18 - 6 * k, 36, 28, 6 * k + 22 * k); poly(g, [iso(-24, -20, 18), iso(24, -20, 18), iso(24, 20, 18), iso(-24, 20, 18)], "rgba(31,79,168,.18)", "#1f4fa8"); },
  "v:b-join": (g, t) => { const k = seg(t, 0.2, 0.7); box(g, -24, -16, 0, 48, 32, 14); if (k > 0.02) box(g, -10, -8, 14, 20, 16, 16 * k); },
  "v:b-cut": (g, t) => { const k = seg(t, 0.2, 0.7); box(g, -24, -16, 0, 48, 32, 18); if (k > 0.02) { poly(g, [iso(-10, -8, 18), iso(10, -8, 18), iso(10, 8, 18), iso(-10, 8, 18)], "rgb(70,40,20)"); poly(g, [iso(-10, 8, 18), iso(10, 8, 18), iso(10, 8, 18 - 12 * k), iso(-10, 8, 18 - 12 * k)], null, null); poly(g, [iso(-10, -8, 18 - 12 * k), iso(10, -8, 18 - 12 * k), iso(10, 8, 18 - 12 * k), iso(-10, 8, 18 - 12 * k)], `rgba(120,66,30,${k})`, null); } },
  "v:b-int": (g, t) => { const k = seg(t, 0.35, 0.75); if (k < 0.5) { g.globalAlpha = 1 - k; box(g, -24, -14, 0, 30, 28, 20); cyl2(g, 8, 0, 0, 14, 26, BLUE); g.globalAlpha = 1; } else { g.globalAlpha = (k - 0.5) * 2; box(g, -6, -12, 0, 12, 24, 20); g.globalAlpha = 1; } },
  "v:h-simple": (g, t) => holeTop(g, "simple", t, false),
  "v:h-cbore": (g, t) => holeTop(g, "cbore", t, false),
  "v:h-csink": (g, t) => holeTop(g, "csink", t, false),
  "v:h-tapped": (g, t) => holeTop(g, "tapped", t, false),
  "v:h-through": (g, t) => holeTop(g, "simple", t, true),
  "v:s-open": (g, t) => { const k = seg(t, 0.2, 0.7); box(g, -22, -16, 0, 44, 32, 26); if (k > 0) { const w = 3.5; poly(g, [iso(-22 + w, -16 + w, 26), iso(22 - w, -16 + w, 26), iso(22 - w, 16 - w, 26), iso(-22 + w, 16 - w, 26)], `rgba(70,45,30,${0.9 * k})`); poly(g, [iso(-22 + w, 16 - w, 26), iso(22 - w, 16 - w, 26), iso(22 - w, 16 - w, 26 - 22 * k), iso(-22 + w, 16 - w, 26 - 22 * k)], `rgba(160,92,42,${k})`, null); } },
  "v:s-hollow": (g, t) => { const k = seg(t, 0.2, 0.7); box(g, -22, -16, 0, 44, 32, 26); if (k > 0) { // a cut-away corner shows the hidden space inside
      poly(g, [iso(0, 16, 0), iso(22, 16, 0), iso(22, 16, 26), iso(0, 16, 26)], `rgba(240,242,246,${k})`, null); poly(g, [iso(3, 16, 3), iso(19, 16, 3), iso(19, 16, 23), iso(3, 16, 23)], `rgba(70,45,30,${k})`, null); } },
  "v:s-in": (g, t) => shellSection(g, "in", t),
  "v:s-out": (g, t) => shellSection(g, "out", t),
  "v:s-both": (g, t) => shellSection(g, "both", t),
};
Object.assign(SCENES, VSCENES);
// [panel title, option label, scene, what it does]
const VARIANTS = [
  [/fillet|chamfer/, /^fillet$/, "fillet", "Round the picked edges into a smooth curve."],
  [/fillet|chamfer/, /^chamfer$/, "chamfer", "Cut the picked edges off at an angle, a flat bevel."],
  [/fillet/, /^constant$/, "v:f-const", "The same radius all along the edge."],
  [/fillet/, /^chord$/, "v:f-chord", "Size the round by its chord: the straight width across the curve."],
  [/fillet/, /^variable$/, "v:f-var", "The radius changes from one end of the edge to the other."],
  [/fillet/, /^freeform$/, "v:f-free", "Put radius points along the edge, each with its own size."],
  [/fillet/, /round all edges/, "v:f-all", "Round every edge of the shape at once."],
  [/fillet/, /tangent chain/, "v:f-chain", "Picking one edge also takes the edges that run smoothly on from it."],
  [/fillet|chamfer/, /add set/, "v:f-sets", "Another group of edges with its own size."],
  [/chamfer|fillet/, /^equal distance$/, "v:c-eq", "The same distance back on both faces."],
  [/chamfer|fillet/, /distance and angle/, "v:c-ang", "A distance on one face and the angle of the cut."],
  [/chamfer|fillet/, /^two distances$/, "v:c-two", "A different distance on each face."],
  [/pattern/, /^rectangular$/, "v:p-rect", "Copies in rows and columns."],
  [/pattern/, /^circular$/, "v:p-circ", "Copies spaced evenly around a centre."],
  [/pattern/, /^path$/, "v:p-path", "Copies spaced along a sketched path."],
  [/pattern/, /^follow path$/, "v:p-path", "Each copy turns to follow the path."],
  [/pattern/, /^same direction$/, "v:p-same", "Every copy keeps the same direction as the first."],
  [/offset/, /^faces$/, "v:o-faces", "Push or pull the picked faces by a distance."],
  [/offset/, /^whole objects$/, "v:o-objects", "Grow or shrink the whole object evenly on every side."],
  [/offset/, /^change the body$/, "v:o-join", "The offset becomes part of the body."],
  [/offset/, /^new body$/, "v:o-new", "The offset becomes a body of its own; the original is left alone."],
  [/extrude/, /^one side$/, "v:e-one", "Extrude one way from the sketch."],
  [/extrude/, /^symmetric$/, "v:e-sym", "Extrude the same distance both ways from the sketch."],
  [/extrude/, /^two sides$/, "v:e-two", "A different distance on each side of the sketch."],
  [/./, /^join$/, "v:b-join", "Add the new shape to the body."],
  [/./, /^cut$/, "v:b-cut", "Take the new shape away from the body."],
  [/./, /^intersect$/, "v:b-int", "Keep only where the shapes overlap."],
  [/hole/, /^simple$/, "v:h-simple", "A plain round hole."],
  [/hole/, /^counterbore$/, "v:h-cbore", "A wider, flat-bottomed step at the top so a screw head sits flush."],
  [/hole/, /^countersink$/, "v:h-csink", "A cone at the top for a flat-head screw."],
  [/hole/, /^tapped$/, "v:h-tapped", "A hole with a screw thread inside."],
  [/hole/, /^through all$/, "v:h-through", "The hole goes right through the body."],
  [/hole/, /^depth$/, "v:h-simple", "The hole stops at the depth you set."],
  [/shell/, /^openings$/, "v:s-open", "Hollow it out and leave the picked faces open, like a cup or box."],
  [/shell/, /^hollow$/, "v:s-hollow", "Closed all round, with a hidden space inside."],
  [/shell/, /^inside$/, "v:s-in", "The wall grows inward from the outside surface."],
  [/shell/, /^outside$/, "v:s-out", "The wall grows outward; the inside stays the same size."],
  [/shell/, /^both$/, "v:s-both", "The wall is centred on the surface."],
];
function variantOf(panelTitle, label) {
  const T = String(panelTitle || "").toLowerCase(), L = String(label || "").toLowerCase().replace(/\s+/g, " ").trim();
  for (const [tr, lr, scene, desc] of VARIANTS) if (tr.test(T) && lr.test(L)) return { scene, desc };
  return null;
}

// --- the window
export function initToolPreview(app) {
  let on = true;
  try { on = localStorage.getItem(KEY) !== "off"; } catch (e) {}
  let timer = null, pop = null, raf = 0, over = null, lastPointer = "mouse";
  const api = {
    get on() { return on; },
    set(v) { on = !!v; try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (e) {} hide(); if (!on) restoreTitles(); },
    attach,
    show: (elm, rect) => show(elm, rect, document, { left: 0, top: 0 }),
    hide: () => hide(),
    sceneFor,
  };
  function infoOf(b) {
    const cmd = b.closest && b.closest("#cmd");
    if (cmd) {
      const title = cmd.querySelector("header h4")?.textContent.trim() || "";
      const label = (b.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
      const v = variantOf(title, label);
      const own = (b.getAttribute("title") || b.dataset.tpTitle || b.querySelector("input")?.getAttribute("title") || b.querySelector("input")?.dataset.tpTitle || "").trim();
      return { label: title ? `${title} · ${label}` : label, title: own || (v ? v.desc : ""), iconKey: b.dataset.icon || "", scene: v ? v.scene : sceneFor(`${title} ${label}`) };
    }
    const label = (b.getAttribute("aria-label") || b.querySelector(".lbl")?.textContent || b.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
    const title = (b.dataset.tip || b.getAttribute("data-title") || b.getAttribute("title") || b.dataset.tpTitle || b._title || "").trim();
    const iconKey = b.dataset.icon || "";
    return { label, title, iconKey, scene: chiselScene(b) || sceneFor(`${b.id} ${label} ${iconKey} ${title.slice(0, 60)}`) };
  }
  // which things are tools: buttons in the ribbon (every mode), its dropdowns, the Beginner bar,
  // the Chisel level switch, and inside the Chisel frame any button with a description
  function toolOf(target, inFrame) {
    const lab = !inFrame && target && target.closest && target.closest("#cmd .body label");
    if (lab && lab.querySelector("input[type=checkbox]")) return lab;
    const b = target && target.closest && target.closest("button, [role=menuitem], [role=button]");
    if (!b || b.disabled) return null;
    if (!inFrame && b.closest("#cmd .body") && !b.classList.contains("xbtn") && (b.textContent || "").trim()) return b;
    if (inFrame) return b.getAttribute("title") || b.dataset.tpTitle || b.dataset.tip ? b : null;
    if (b.closest("#ribbon, #ribbon-menu, .rmenu:not(.ctxmenu), #chisel-level, .bbar, .bb-menu, .tool-rail")) return b;
    return null;
  }
  // the browser's own hover text would cover the preview, so while the pointer rests on a tool its
  // title is put aside (the preview shows the same words) and put back when the pointer leaves
  const stashed = new Set();
  function stashTitle(b) {
    for (const x of [b, ...b.querySelectorAll("[title]")]) {
      const t = x.getAttribute && x.getAttribute("title");
      if (t) { x.dataset.tpTitle = t; x.removeAttribute("title"); stashed.add(x); }
    }
  }
  function restoreTitles() {
    for (const x of stashed) { if (x.dataset.tpTitle != null && !x.hasAttribute("title")) x.setAttribute("title", x.dataset.tpTitle); delete x.dataset.tpTitle; }
    stashed.clear();
  }
  function attach(doc, frame) {
    doc.addEventListener("pointerover", (e) => {
      lastPointer = e.pointerType || "mouse";
      if (!on || lastPointer === "touch") return;
      const b = toolOf(e.target, !!frame);
      if (!b || b === over) return;
      restoreTitles();
      over = b;
      clearTimeout(timer); hide();
      stashTitle(b);
      // the native tooltip would cover the preview: keep the words, show them ourselves
      timer = setTimeout(() => {
        if (over !== b || !b.isConnected) return;
        const r = b.getBoundingClientRect();
        const fr = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 };
        show(b, { left: r.left + fr.left, top: r.top + fr.top, right: r.right + fr.left, bottom: r.bottom + fr.top, width: r.width, height: r.height }, doc, fr);
      }, DELAY);
    }, true);
    doc.addEventListener("pointerout", (e) => {
      const b = toolOf(e.target, !!frame);
      if (b && b === over && !(e.relatedTarget && b.contains(e.relatedTarget))) { over = null; clearTimeout(timer); hide(); restoreTitles(); }
    }, true);
    const stop = () => { over = null; clearTimeout(timer); hide(); restoreTitles(); };
    doc.addEventListener("pointerdown", stop, true);
    doc.addEventListener("keydown", stop, true);
    doc.addEventListener("wheel", stop, { capture: true, passive: true });
  }
  // open menus and dropdowns the preview must not cover
  const MENUS = ".rmenu, #ribbon-menu, .bb-menu, [role=menu], .menu:not([hidden]), .lib-grid, .dropdown";
  function obstacles(doc, fr) {
    const out = [];
    try { doc.querySelectorAll(MENUS).forEach((m) => { if (m.hidden || m.closest("[hidden]")) return; const q = m.getBoundingClientRect(); if (q.width > 2 && q.height > 2 && getComputedStyle(m).visibility !== "hidden" && getComputedStyle(m).display !== "none") out.push({ left: q.left + fr.left, top: q.top + fr.top, right: q.right + fr.left, bottom: q.bottom + fr.top }); }); } catch (e) {}
    return out;
  }
  function show(b, r, doc = document, fr = { left: 0, top: 0 }) {
    hide();
    const info = infoOf(b);
    pop = document.createElement("div");
    pop.className = "tool-preview";
    pop.id = "tool-preview";
    pop.setAttribute("role", "tooltip");
    const cv = document.createElement("canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 240 * dpr; cv.height = 180 * dpr; cv.style.width = "240px"; cv.style.height = "180px";
    const h = document.createElement("div"); h.className = "tp-name"; h.textContent = info.label || "Tool";
    const p = document.createElement("div"); p.className = "tp-desc"; p.textContent = info.title && info.title !== info.label ? info.title : "";
    const f = document.createElement("div"); f.className = "tp-foot"; f.textContent = "Tool previews: turn off in ◐ → Help";
    pop.append(cv, h, p, f);
    document.body.append(pop);
    // always to the side: right of the tool and of any open menu (or left of them if there is
    // no room on the right), level with the tool, kept on screen
    const W = pop.offsetWidth || 260, Hh = pop.offsetHeight || 260;
    const U = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    for (const o of obstacles(doc, fr)) if (o.bottom > r.top - 4 && o.top < r.bottom + Hh) { U.left = Math.min(U.left, o.left); U.right = Math.max(U.right, o.right); }
    const cp = b.closest && b.closest("#cmd");
    if (cp) { const q = cp.getBoundingClientRect(); U.left = Math.min(U.left, q.left); U.right = Math.max(U.right, q.right); }
    let x = U.right + 10;
    if (x + W > innerWidth - 6) x = U.left - W - 10;
    if (x < 6) x = Math.max(6, Math.min(innerWidth - W - 6, r.right + 10));
    let y = Math.max(6, Math.min(innerHeight - Hh - 6, r.top - 8));
    pop.style.left = x + "px"; pop.style.top = y + "px";
    const g = cv.getContext("2d");
    g.scale(dpr, dpr);
    const scene = SCENES[info.scene];
    const t0 = performance.now(), LOOP = 2200;
    const frame = (now) => {
      if (!pop) return;
      const t = ((now - t0) % LOOP) / LOOP;
      g.clearRect(0, 0, 240, 180);
      const bg = g.createLinearGradient(0, 0, 0, 180); bg.addColorStop(0, "#f4f6fb"); bg.addColorStop(1, "#e3e8f2"); g.fillStyle = bg; g.fillRect(0, 0, 240, 180);
      try { if (scene) scene(g, t); else drawIcon(g, t, info.iconKey || iconFromLabel(info.label)); } catch (e) { drawIcon(g, t, info.iconKey); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    app.onToolPreview && app.onToolPreview(info);
  }
  function iconFromLabel(l) { const k = String(l || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); return ICON[k] ? k : "box"; }
  function hide() { if (raf) cancelAnimationFrame(raf); raf = 0; if (pop) { pop.remove(); pop = null; } }
  attach(document, null);
  return api;
}
// one frame of a scene (for tutorials and tests): g is a 240×180 canvas context, t in 0..1
export function drawScene(g, key, t) {
  const bg = g.createLinearGradient(0, 0, 0, 180); bg.addColorStop(0, "#f4f6fb"); bg.addColorStop(1, "#e3e8f2"); g.fillStyle = bg; g.fillRect(0, 0, 240, 180);
  (SCENES[key] || ((gg, tt) => drawIcon(gg, tt, "box")))(g, t);
}
export const SCENE_NAMES = Object.keys(SCENES);
