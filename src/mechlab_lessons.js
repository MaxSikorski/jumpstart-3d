// MechLab principles (v2.9.9.9.16): the 25 basic mechanical principles for grades 7–10, each an
// interactive simulator. A principle is { id, level, title, idea, formula, examples, params, calc,
// draw, steps, quiz, build?, model? }:
//   params  sliders (and toggles) the student moves; their values are in S
//   calc(S) the numbers the simulator shows (R), worked out from S
//   draw(g, S, R, t) the picture, on a 900 × 520 canvas, t = seconds (for motion)
//   steps   the tutorial: "do this" with a check on S and R, in order
//   quiz    one question to show the idea is understood
//   build   a Build-tab set-up that shows the same idea with real parts (gears, belts…)
//   model   bodies to bring into JumpStart (simple shapes standing for the machine)
// Forces are in newtons (N), lengths in cm or mm as labelled, speeds in turns a minute (rpm).

export const LEVELS = [
  ["easy", "Easy", "The six simple machines: the lever family (levers and moments, wheel and axle, pulleys) and the inclined plane family (ramps and wedges)"],
  ["proficient", "Proficient", "Screws and TPI, block and tackle, gear ratios, simple and compound gear trains, belts and chains"],
  ["advanced", "Advanced", "IMA, AMA and efficiency, torque, and motion conversion: rack and pinion, bevel gears, cams, cranks"],
  ["expert", "Expert", "Worm and wheel, linkages, planetary gears, ratchets, motion conversion and compound machines"],
];

// ------------------------------------------------------------------ drawing kit
const C = { ink: "#1d2430", soft: "#5b6575", grid: "rgba(120,130,150,.18)", wood: "#c8925a", woodD: "#8f5f33", steel: "#9aa6b8", steelD: "#5f6b7d", load: "#e8833a", loadD: "#a8551f", effort: "#1f6fe0", rope: "#6b4a2a", good: "#2f9e5b", bad: "#d9480f", gear1: "#e8a03a", gear2: "#4f86d9", gear3: "#59b36a", gear4: "#c96bd9" };
export const COLORS = C;
const f1 = (v) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
const f2 = (v) => Math.round(v * 100) / 100;
function bg(g) {
  g.fillStyle = "#f7f9fc"; g.fillRect(0, 0, 900, 520);
  g.strokeStyle = C.grid; g.lineWidth = 1;
  for (let x = 0; x <= 900; x += 30) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 520); g.stroke(); }
  for (let y = 0; y <= 520; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(900, y); g.stroke(); }
}
function ground(g, y = 450) { g.fillStyle = "#d9dee8"; g.fillRect(0, y, 900, 520 - y); g.strokeStyle = C.soft; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(900, y); g.stroke(); }
// text with subscripts: "F_E", "d_R", "ω_in", "GR_total" draw the part after _ small and low
export function richSegs(text) {
  const out = [], re = /([A-Za-zτωΣ])_([A-Za-z0-9]+)/g; let last = 0, m;
  while ((m = re.exec(text))) { out.push({ t: text.slice(last, m.index + 1) }); out.push({ t: m[2], sub: true }); last = re.lastIndex; }
  out.push({ t: text.slice(last) });
  return out.filter((s) => s.t);
}
function label(g, text, x, y, opt = {}) {
  text = String(text);
  const size = opt.size || 15, fam = 'system-ui, -apple-system, "Segoe UI", sans-serif', wt = opt.bold ? "bold " : "";
  const segs = richSegs(text), fontOf = (s) => `${wt}${s.sub ? Math.round(size * 0.72) : size}px ${fam}`;
  let w = 0; for (const s of segs) { g.font = fontOf(s); s.w = g.measureText(s.t).width; w += s.w; }
  const align = opt.align || "center";
  let x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  if (opt.bg) { g.fillStyle = opt.bg; g.fillRect(x0 - 5, y - 11, w + 10, 22); }
  g.textAlign = "left"; g.textBaseline = opt.base || "middle"; g.fillStyle = opt.color || C.ink;
  for (const s of segs) { g.font = fontOf(s); g.fillText(s.t, x0, s.sub ? y + size * 0.28 : y); x0 += s.w; }
  g.textBaseline = "alphabetic";
}
function arrow(g, x1, y1, x2, y2, col, w = 4, text) {
  const a = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 2) return;
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w; g.lineCap = "round";
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - Math.cos(a) * 10, y2 - Math.sin(a) * 10); g.stroke();
  g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - Math.cos(a - 0.45) * 16, y2 - Math.sin(a - 0.45) * 16); g.lineTo(x2 - Math.cos(a + 0.45) * 16, y2 - Math.sin(a + 0.45) * 16); g.closePath(); g.fill();
  g.lineCap = "butt";
  if (text) label(g, text, (x1 + x2) / 2 + (Math.abs(x2 - x1) < 5 ? 34 : 0), (y1 + y2) / 2 + (Math.abs(y2 - y1) < 5 ? -16 : 0), { color: col, bold: true, size: 14, bg: "rgba(255,255,255,.85)" });
}
function block(g, x, y, w, h, text, col = C.load, colD = C.loadD) {
  g.fillStyle = col; g.fillRect(x - w / 2, y - h, w, h); g.strokeStyle = colD; g.lineWidth = 2; g.strokeRect(x - w / 2, y - h, w, h);
  if (text) label(g, text, x, y - h / 2, { color: "#fff", bold: true, size: 14 });
}
function fulcrum(g, x, y, s = 34) { g.fillStyle = C.steel; g.strokeStyle = C.steelD; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x - s * 0.7, y + s); g.lineTo(x + s * 0.7, y + s); g.closePath(); g.fill(); g.stroke(); }
function beam(g, x1, y1, x2, y2, th = 12) {
  const a = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(a) * th / 2, ny = Math.cos(a) * th / 2;
  g.fillStyle = C.wood; g.strokeStyle = C.woodD; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x1 + nx, y1 + ny); g.lineTo(x2 + nx, y2 + ny); g.lineTo(x2 - nx, y2 - ny); g.lineTo(x1 - nx, y1 - ny); g.closePath(); g.fill(); g.stroke();
}
function wheel(g, x, y, r, ang, col = C.steel, colD = C.steelD, spokes = 4) {
  g.fillStyle = col; g.strokeStyle = colD; g.lineWidth = 2;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = colD; g.lineWidth = 2;
  for (let i = 0; i < spokes; i++) { const a = ang + (i * Math.PI * 2) / spokes; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); g.stroke(); }
  g.fillStyle = colD; g.beginPath(); g.arc(x, y, Math.max(3, r * 0.12), 0, Math.PI * 2); g.fill();
}
export function gearShape(g, x, y, r, teeth, ang, col, opt = {}) {
  const m = Math.max(2.5, (2 * r) / teeth), ro = r + m, ri = r - m * 1.2;
  g.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = ang + (i * Math.PI * 2) / teeth, s = Math.PI / teeth;
    const pts = [[ri, a - s * 0.95], [ri, a - s * 0.55], [ro, a - s * 0.32], [ro, a + s * 0.32], [ri, a + s * 0.55], [ri, a + s * 0.95]];
    pts.forEach(([rr, aa], k) => { const px = x + rr * Math.cos(aa), py = y + rr * Math.sin(aa); i === 0 && k === 0 ? g.moveTo(px, py) : g.lineTo(px, py); });
  }
  g.closePath();
  g.globalAlpha = opt.alpha ?? 1;
  g.fillStyle = col; g.fill(); g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1.5; g.stroke();
  g.globalAlpha = 1;
  // a mark so turning shows, and the axle
  g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(x, y, Math.max(4, r * 0.18), 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.cos(ang) * r * 0.25, y + Math.sin(ang) * r * 0.25); g.lineTo(x + Math.cos(ang) * (ri - 3), y + Math.sin(ang) * (ri - 3)); g.stroke();
  g.fillStyle = "#333"; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
}
export function spinArrow(g, x, y, r, dir, col = C.effort) {
  if (!dir) return;
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 3;
  const a0 = -Math.PI * 0.85, a1 = -Math.PI * 0.25;
  g.beginPath(); g.arc(x, y, r, dir > 0 ? a0 : a1, dir > 0 ? a1 : a0, dir < 0); g.stroke();
  const ae = dir > 0 ? a1 : a0, tx = x + Math.cos(ae) * r, ty = y + Math.sin(ae) * r, ta = ae + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  g.beginPath(); g.moveTo(tx + Math.cos(ta) * 9, ty + Math.sin(ta) * 9); g.lineTo(tx + Math.cos(ta + 2.5) * 9, ty + Math.sin(ta + 2.5) * 9); g.lineTo(tx + Math.cos(ta - 2.5) * 9, ty + Math.sin(ta - 2.5) * 9); g.closePath(); g.fill();
}
function rope(g, pts) { g.strokeStyle = C.rope; g.lineWidth = 3; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
function belt(g, x1, y1, r1, x2, y2, r2, crossed, phase = 0, col = "#333") {
  const d = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1);
  g.strokeStyle = col; g.lineWidth = 4;
  if (!crossed) {
    const b = Math.acos(Math.max(-1, Math.min(1, (r1 - r2) / d)));
    for (const s of [1, -1]) { g.beginPath(); g.moveTo(x1 + r1 * Math.cos(a + s * b), y1 + r1 * Math.sin(a + s * b)); g.lineTo(x2 + r2 * Math.cos(a + s * b), y2 + r2 * Math.sin(a + s * b)); g.stroke(); }
    g.beginPath(); g.arc(x1, y1, r1, a + b, a - b + Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(x2, y2, r2, a - b, a + b); g.stroke();
  } else {
    const b = Math.acos(Math.max(-1, Math.min(1, (r1 + r2) / d)));
    for (const s of [1, -1]) { g.beginPath(); g.moveTo(x1 + r1 * Math.cos(a + s * b), y1 + r1 * Math.sin(a + s * b)); g.lineTo(x2 - r2 * Math.cos(a + s * b), y2 - r2 * Math.sin(a + s * b)); g.stroke(); }
    g.beginPath(); g.arc(x1, y1, r1, a + b, a - b + Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(x2, y2, r2, a + b + Math.PI, a - b + Math.PI); g.stroke();
  }
  // a mark travelling along the belt
  g.fillStyle = "#ffd66b"; const mx = x1 + r1 * Math.cos(phase), my = y1 + r1 * Math.sin(phase); g.beginPath(); g.arc(mx, my, 4, 0, Math.PI * 2); g.fill();
}
function panel(g, rows, x = 640, y = 24, w = 240) {
  const h = 16 + rows.length * 24;
  g.fillStyle = "rgba(255,255,255,.93)"; g.strokeStyle = "#d4dae4"; g.lineWidth = 1;
  g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h);
  rows.forEach(([k, v, col], i) => { label(g, k, x + 10, y + 20 + i * 24, { align: "left", size: 13.5, color: C.soft }); label(g, String(v), x + w - 10, y + 20 + i * 24, { align: "right", size: 14, bold: true, color: col || C.ink }); });
}
const rpmPhase = (rpm, t) => (rpm / 60) * t * Math.PI * 2;

// ------------------------------------------------------------------ the principles
const P = [];
const def = (o) => P.push(o);

// 1 · lever, first class
def({ id: "lever1", level: "easy", family: "lever", title: "Lever: first class", tag: "Fulcrum between effort and resistance",
  idea: "A lever is a rigid bar that turns on a pivot called the fulcrum. Its class is set by where the Fulcrum, the Effort (F_E) and the Resistance (F_R) sit. In a first-class lever the fulcrum is between them. Each force makes a moment (a turning effect): moment = distance × force (τ = d × F). The lever balances (static equilibrium) when the counterclockwise moments equal the clockwise moments: d_E × F_E = d_R × F_R.",
  formula: "τ = d × F   ·   ΣCCW = ΣCW:  d_R × F_R = d_E × F_E   ·   IMA = d_E ÷ d_R   ·   AMA = F_R ÷ F_E",
  examples: "See-saws, crowbars, scissors, pliers, a claw hammer pulling a nail.",
  params: [{ k: "fr", label: "Resistance force F_R", min: 20, max: 300, step: 10, unit: "N", def: 120 }, { k: "dr", label: "Resistance distance d_R (to the fulcrum)", min: 10, max: 100, step: 5, unit: "cm", def: 50 }, { k: "de", label: "Effort distance d_E (to the fulcrum)", min: 10, max: 150, step: 5, unit: "cm", def: 50 }, { k: "fe", label: "Effort force F_E (your push)", min: 0, max: 300, step: 5, unit: "N", def: 60 }, { k: "loss", label: "Friction at the fulcrum", min: 0, max: 30, step: 5, unit: "%", def: 0 }],
  calc: (S) => { const need = (S.fr * S.dr) / S.de / (1 - S.loss / 100); const ima = S.de / S.dr, ama = S.fr / need; const bal = Math.abs(S.fe - need) <= 1.5; return { need, ima, ama, eff: ama / ima, ccw: (S.dr / 100) * S.fr, cw: (S.de / 100) * S.fe, bal, lifts: S.fe >= need - 1e-9 }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const k = 2.6, fx = 120 + S.dr * k, fy = 360;
    const tilt = R.bal ? 0 : R.lifts ? 0.16 : -0.16;
    const lx = fx - S.dr * k * Math.cos(tilt), ly = fy + S.dr * k * Math.sin(tilt) * -1, ex = fx + S.de * k * Math.cos(tilt), ey = fy + S.de * k * Math.sin(tilt);
    fulcrum(g, fx, fy + 6, 84);
    beam(g, lx - 14, ly + 14 * Math.sin(tilt), ex + 10, ey + 10 * Math.sin(tilt));
    block(g, lx, ly - 6, 64, 54, "F_R " + S.fr + " N");
    arrow(g, ex, ey - 120, ex, ey - 12, C.effort, 5, "F_E " + S.fe + " N");
    label(g, `d_R = ${S.dr} cm`, (lx + fx) / 2, fy + 34, { color: C.soft, size: 13 });
    label(g, `d_E = ${S.de} cm`, (fx + ex) / 2, fy + 34, { color: C.soft, size: 13 });
    label(g, "↺ CCW", lx + 20, ly - 90, { color: C.load, bold: true, size: 13 }); label(g, "CW ↻", ex - 20, ey - 140, { color: C.effort, bold: true, size: 13 });
    panel(g, [["CCW moment d_R × F_R", f2(R.ccw) + " N·m", C.load], ["CW moment d_E × F_E", f2(R.cw) + " N·m", C.effort], ["F_E needed", f1(R.need) + " N"], ["IMA = d_E ÷ d_R", f2(R.ima)], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"], ["Result", R.bal ? "Balanced" : R.lifts ? "Load lifts" : "Load side drops", R.bal || R.lifts ? C.good : C.bad]], 600, 24, 280);
  },
  steps: [
    { do: "Set F_R = 120 N and F_E = 60 N (no friction). Move d_E and d_R until the moments balance: CW = CCW.", check: (S, R) => S.fr === 120 && S.fe === 60 && S.loss === 0 && R.bal },
    { do: "Make the IMA exactly 4 (d_E four times d_R).", check: (S, R) => Math.abs(R.ima - 4) < 0.01 },
    { do: "Add 20 % friction at the fulcrum, then raise F_E until the load lifts. AMA is now less than IMA: what is the efficiency?", check: (S, R) => S.loss >= 20 && R.lifts },
    { do: "Make a lever with an IMA less than 1 (more effort than resistance, but the resistance moves farther).", check: (S, R) => R.ima < 1 },
  ],
  quiz: [
    { q: "F_R = 200 N sits 0.5 m from the fulcrum. The effort is 2 m from the fulcrum. What F_E balances it?", a: ["50 N", "100 N", "400 N"], ok: 0, why: "d_E × F_E = d_R × F_R, so F_E = (0.5 × 200) ÷ 2 = 50 N." },
    { q: "You move the fulcrum closer to the resistance. What happens to the effort you need?", a: ["It gets bigger", "It gets smaller", "It stays the same"], ok: 1, why: "A shorter d_R and a longer d_E means a bigger IMA, so less effort (but your hand moves farther)." },
  ],
  model: "lever1",
});
// 2 · lever, second class
def({ id: "lever2", level: "easy", family: "lever", title: "Lever: second class", tag: "Resistance in the middle",
  idea: "In a second-class lever the resistance sits between the fulcrum and the effort, like a wheelbarrow (the wheel is the fulcrum). d_E is always longer than d_R, so the IMA is always more than 1: it always multiplies force. The moments still balance: d_E × F_E = d_R × F_R.",
  formula: "Order: Fulcrum · Resistance · Effort   ·   d_E × F_E = d_R × F_R   ·   IMA = d_E ÷ d_R  (always > 1)",
  examples: "Wheelbarrows, bottle openers, nutcrackers, a door on its hinges.",
  params: [{ k: "fr", label: "Resistance F_R (load in the barrow)", min: 50, max: 600, step: 10, unit: "N", def: 300 }, { k: "dr", label: "d_R (wheel to load)", min: 10, max: 120, step: 5, unit: "cm", def: 50 }, { k: "de", label: "d_E (wheel to hands)", min: 60, max: 180, step: 5, unit: "cm", def: 120 }, { k: "loss", label: "Friction", min: 0, max: 30, step: 5, unit: "%", def: 0 }],
  calc: (S) => { const dr = Math.min(S.dr, S.de - 5); const need = (S.fr * dr) / S.de / (1 - S.loss / 100); const ima = S.de / dr, ama = S.fr / need; return { need, ima, ama, eff: ama / ima, dr, mR: (dr / 100) * S.fr }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const wx = 170, wy = 410, k = 3.4, hx = wx + S.de * k, hy = 300;
    const a = Math.atan2(hy - wy, hx - wx);
    wheel(g, wx, wy, 40, -t * 1.5, "#555", "#222", 6);
    beam(g, wx, wy, hx, hy, 14);
    const lx = wx + R.dr * k * Math.cos(a), ly = wy + R.dr * k * Math.sin(a);
    block(g, lx, ly - 4, 90, 60, "F_R " + S.fr + " N");
    arrow(g, hx + 10, hy + 110, hx + 10, hy + 8, C.effort, 5, "F_E " + f1(R.need) + " N");
    label(g, "fulcrum (wheel)", wx, wy + 60, { color: C.soft, size: 13 });
    panel(g, [["Moment d_R × F_R", f2(R.mR) + " N·m"], ["F_E needed", f1(R.need) + " N"], ["IMA = d_E ÷ d_R", f2(R.ima)], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"]], 610, 24, 270);
  },
  steps: [
    { do: "Put 300 N in the barrow. Lift it with an F_E of 100 N or less (no friction).", check: (S, R) => S.fr === 300 && S.loss === 0 && R.need <= 100 },
    { do: "Try to make F_E bigger than F_R. (Can you?) Then make the IMA at least 3.", check: (S, R) => R.ima >= 3 },
    { do: "Add 10 % friction. Notice AMA drops below IMA while the IMA stays the same.", check: (S) => S.loss >= 10 },
  ],
  quiz: [
    { q: "In a second-class lever, the order along the bar is…", a: ["Fulcrum, Resistance, Effort", "Resistance, Fulcrum, Effort", "Fulcrum, Effort, Resistance"], ok: 0, why: "The resistance is in the middle: fulcrum (wheel), load, then your hands." },
    { q: "Why does a second-class lever always make lifting easier?", a: ["d_E is always longer than d_R", "The wheel pushes the load up", "d_E is always shorter than d_R"], ok: 0, why: "Your hands are always farther from the fulcrum than the load, so IMA = d_E ÷ d_R is always more than 1." },
  ],
  model: "lever2",
});
// 3 · lever, third class
def({ id: "lever3", level: "easy", family: "lever", title: "Lever: third class", tag: "Effort in the middle",
  idea: "In a third-class lever the effort is between the fulcrum and the resistance. d_E is shorter than d_R, so the IMA is less than 1: you push harder than the resistance, but the resistance moves farther and faster than your hand. That's how we throw, swing and sweep.",
  formula: "Order: Fulcrum · Effort · Resistance   ·   d_E × F_E = d_R × F_R   ·   IMA = d_E ÷ d_R  (< 1)   ·   speed gain = d_R ÷ d_E",
  examples: "Your forearm, tweezers, a fishing rod, a broom, a baseball bat.",
  params: [{ k: "fr", label: "Resistance F_R at the end", min: 5, max: 100, step: 5, unit: "N", def: 20 }, { k: "de", label: "d_E (fulcrum to effort)", min: 5, max: 60, step: 1, unit: "cm", def: 15 }, { k: "dr", label: "d_R (fulcrum to resistance)", min: 40, max: 150, step: 5, unit: "cm", def: 60 }, { k: "loss", label: "Friction", min: 0, max: 30, step: 5, unit: "%", def: 0 }],
  calc: (S) => { const de = Math.min(S.de, S.dr - 5); const need = (S.fr * S.dr) / de / (1 - S.loss / 100); const ima = de / S.dr, ama = S.fr / need; return { de, need, ima, ama, eff: ama / ima, gain: S.dr / de }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const fx = 140, fy = 330, k = 4.4, sw = 0.35 * Math.sin(t * 2.2);
    const ex = fx + R.de * k * Math.cos(sw), ey = fy - R.de * k * Math.sin(sw), lx = fx + S.dr * k * Math.cos(sw), ly = fy - S.dr * k * Math.sin(sw);
    g.fillStyle = C.steelD; g.beginPath(); g.arc(fx, fy, 12, 0, Math.PI * 2); g.fill();
    beam(g, fx, fy, lx, ly, 12);
    block(g, lx, ly - 4, 60, 40, "F_R " + S.fr);
    arrow(g, ex, ey + 110, ex, ey + 10, C.effort, 5, "F_E " + f1(R.need) + " N");
    g.strokeStyle = "rgba(31,111,224,.35)"; g.lineWidth = 2; g.setLineDash([5, 5]);
    g.beginPath(); g.arc(fx, fy, R.de * k, -0.35, 0.35); g.stroke();
    g.strokeStyle = "rgba(232,131,58,.45)"; g.beginPath(); g.arc(fx, fy, S.dr * k, -0.35, 0.35); g.stroke(); g.setLineDash([]);
    panel(g, [["F_E needed", f1(R.need) + " N"], ["IMA = d_E ÷ d_R", f2(R.ima)], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"], ["Resistance moves", f2(R.gain) + "× as far"]], 610, 24, 270);
  },
  steps: [
    { do: "Make the end of the lever move 4 times as far as your hand.", check: (S, R) => Math.abs(R.gain - 4) < 0.05 },
    { do: "Now make it easier to hold: get F_E under 3 times F_R.", check: (S, R) => R.need < 3 * S.fr },
  ],
  quiz: [
    { q: "In a third-class lever, the order along the bar is…", a: ["Fulcrum, Effort, Resistance", "Effort, Fulcrum, Resistance", "Fulcrum, Resistance, Effort"], ok: 0, why: "The effort is in the middle, like your biceps pulling your forearm between the elbow and the hand." },
    { q: "A third-class lever needs more effort than the resistance. Why use one?", a: ["The resistance moves farther and faster", "It is lighter", "It changes the direction of the force"], ok: 0, why: "You trade force for distance and speed: IMA < 1, but a small movement near the fulcrum becomes a big, fast one at the end." },
  ],
  model: "lever3",
});
// 4 · inclined plane
def({ id: "incline", level: "easy", family: "incline", title: "Inclined plane (ramp)", tag: "Trade a longer distance for less force",
  idea: "A ramp lets you raise a resistance with a smaller effort by pushing it a longer distance (L) instead of lifting it straight up the height (H). The IMA is L ÷ H. Friction makes the real effort bigger, so the AMA (F_R ÷ F_E) is less than the IMA.",
  formula: "IMA = L ÷ H   ·   AMA = F_R ÷ F_E   ·   Efficiency = AMA ÷ IMA × 100 %",
  examples: "Wheelchair ramps, loading ramps, roads up a hill, a slide.",
  params: [{ k: "w", label: "Resistance F_R (crate weight)", min: 100, max: 1000, step: 50, unit: "N", def: 500 }, { k: "h", label: "Height H", min: 0.2, max: 2, step: 0.1, unit: "m", def: 1 }, { k: "l", label: "Ramp length L", min: 0.5, max: 6, step: 0.1, unit: "m", def: 2 }, { k: "mu", label: "Friction (coefficient)", min: 0, max: 0.5, step: 0.05, unit: "", def: 0 }, { k: "push", label: "Effort F_E (your push)", min: 0, max: 1000, step: 10, unit: "N", def: 200 }],
  calc: (S) => { const l = Math.max(S.l, S.h + 0.01), sin = S.h / l, cos = Math.sqrt(1 - sin * sin); const need = S.w * sin + S.mu * S.w * cos; const ima = l / S.h, ama = S.w / need; return { l, need, ima, ama, ok: S.push >= need - 1e-9, ang: (Math.asin(sin) * 180) / Math.PI, eff: ama / ima }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const k = Math.min(110, 560 / R.l), x0 = 120, y0 = 450, x1 = x0 + Math.sqrt(R.l * R.l - S.h * S.h) * k, y1 = y0 - S.h * k;
    g.fillStyle = "#cbb595"; g.strokeStyle = C.woodD; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x1, y0); g.closePath(); g.fill(); g.stroke();
    const f = R.ok ? (t * 0.25) % 1 : 0.08, cx = x0 + (x1 - x0) * f, cy = y0 + (y1 - y0) * f;
    const a = Math.atan2(y1 - y0, x1 - x0);
    g.save(); g.translate(cx, cy); g.rotate(a); block(g, 0, 0, 60, 46, S.w + " N"); g.restore();
    arrow(g, cx - Math.cos(a) * 110, cy - Math.sin(a) * 110 - 22, cx - Math.cos(a) * 34, cy - Math.sin(a) * 34 - 22, C.effort, 5, "F_E " + S.push + " N");
    label(g, `H = ${S.h} m`, x1 + 50, (y0 + y1) / 2, { color: C.soft, size: 13 });
    label(g, `L = ${f2(R.l)} m · ${f1(R.ang)}°`, (x0 + x1) / 2 - 30, (y0 + y1) / 2 - 30, { color: C.soft, size: 13 });
    panel(g, [["F_E needed", f1(R.need) + " N"], ["IMA = L ÷ H", f2(R.ima)], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"], ["Result", R.ok ? "It moves up" : "Too weak", R.ok ? C.good : C.bad]], 610, 24, 270);
  },
  steps: [
    { do: "Push the 500 N crate up H = 1 m with only 150 N (no friction).", check: (S, R) => S.w === 500 && S.h === 1 && S.mu === 0 && R.ok && S.push <= 150 },
    { do: "Add friction of 0.2. The IMA stays the same but the AMA drops. Get the crate moving again.", check: (S, R) => S.mu >= 0.2 && R.ok },
    { do: "Make a ramp that is at least 80 % efficient with friction 0.1.", check: (S, R) => Math.abs(S.mu - 0.1) < 1e-6 && R.eff >= 0.8 },
  ],
  quiz: [
    { q: "A ramp is 6 m long and rises 1.5 m. What is its IMA?", a: ["4", "9", "0.25"], ok: 0, why: "IMA = L ÷ H = 6 ÷ 1.5 = 4." },
    { q: "A ramp halves the push you need. What do you give up?", a: ["Nothing", "You push twice as far", "The crate gets lighter"], ok: 1, why: "Work = force × distance stays (about) the same: half the force means twice the distance along the ramp." },
  ],
  model: "incline",
});
// 5 · wedge
def({ id: "wedge", level: "easy", family: "incline", title: "Wedge", tag: "Two inclined planes back to back",
  idea: "A wedge is two inclined planes back to back that move. Driving it in pushes the sides apart to split or separate things. A long, thin wedge has a bigger IMA than a short, fat one. Friction is high in a wedge (it rubs on both sides), so its efficiency is often low.",
  formula: "IMA = L ÷ T (length ÷ thickness)   ·   AMA = F_R ÷ F_E   ·   Efficiency = AMA ÷ IMA",
  examples: "Axes, knives, chisels, door stops, nails, your front teeth.",
  params: [{ k: "len", label: "Length L", min: 4, max: 30, step: 1, unit: "cm", def: 15 }, { k: "th", label: "Thickness T at the back", min: 1, max: 15, step: 0.5, unit: "cm", def: 5 }, { k: "push", label: "Effort F_E (hammer push)", min: 50, max: 500, step: 10, unit: "N", def: 100 }, { k: "mu", label: "Friction (coefficient)", min: 0, max: 0.6, step: 0.05, unit: "", def: 0.3 }],
  calc: (S) => { const ima = S.len / S.th, eff = 1 / (1 + 2 * S.mu * ima); const ama = ima * eff; return { ima, ama, eff, split: S.push * ama }; },
  draw(g, S, R, t) {
    bg(g);
    const cx = 430, cy = 270, k = 12, d = 8 * Math.abs(Math.sin(t * 1.6));
    const L = S.len * k, T = S.th * k;
    g.fillStyle = C.wood; g.strokeStyle = C.woodD; g.lineWidth = 2;
    g.fillRect(cx - 20, cy - 200 - d, 340, 190); g.strokeRect(cx - 20, cy - 200 - d, 340, 190);
    g.fillRect(cx - 20, cy + 10 + d, 340, 190); g.strokeRect(cx - 20, cy + 10 + d, 340, 190);
    const tip = cx + L * 0.6 + d * 2;
    g.fillStyle = C.steel; g.strokeStyle = C.steelD; g.beginPath(); g.moveTo(tip, cy); g.lineTo(tip - L, cy - T / 2); g.lineTo(tip - L, cy + T / 2); g.closePath(); g.fill(); g.stroke();
    arrow(g, tip - L - 140, cy, tip - L - 8, cy, C.effort, 6, "F_E " + S.push + " N");
    arrow(g, cx + 160, cy - 30, cx + 160, cy - 130, C.load, 5); arrow(g, cx + 160, cy + 30, cx + 160, cy + 130, C.load, 5);
    label(g, "F_R " + f1(R.split) + " N each way", cx + 250, cy - 80, { color: C.load, bold: true });
    panel(g, [["IMA = L ÷ T", f2(R.ima)], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %", R.eff < 0.5 ? C.bad : C.ink]], 600, 410, 280);
  },
  steps: [
    { do: "With no friction (0), get a splitting force of at least 1000 N from a 100 N push.", check: (S, R) => S.mu === 0 && S.push === 100 && R.split >= 1000 },
    { do: "Keep the length the same and make the wedge fatter. Make the IMA less than 2.", check: (S, R) => R.ima < 2 },
    { do: "Set friction to 0.3 (a steel wedge in wood) with an IMA of 5 or more. How low does the efficiency fall? Get it under 30 %.", check: (S, R) => S.mu >= 0.3 && R.ima >= 5 && R.eff < 0.3 },
  ],
  quiz: [
    { q: "Which axe head splits wood more easily with the same swing?", a: ["Short and thick", "Long and thin", "It makes no difference"], ok: 1, why: "IMA = L ÷ T: a long, thin wedge turns your push into a bigger sideways force." },
    { q: "Why is a wedge's efficiency usually low?", a: ["It rubs on both faces, so friction is high", "It is made of steel", "Its IMA is always 1"], ok: 0, why: "Both faces slide against the material, so much of the work becomes heat." },
  ],
  model: "wedge",
});
// 6 · wheel and axle
def({ id: "wheelaxle", level: "easy", family: "lever", title: "Wheel and axle", tag: "A lever that turns all the way round",
  idea: "A wheel and axle is a lever that rotates 360° around a centre fulcrum. Put the effort on the wheel and you gain force (a door knob, a steering wheel). Put the effort on the axle and you gain speed and distance at the wheel's rim (a car's driven wheels, a bike's back wheel).",
  formula: "Effort on the wheel: IMA = d_wheel ÷ d_axle (> 1, force)   ·   Effort on the axle: IMA = d_axle ÷ d_wheel (< 1, speed)",
  examples: "Door knobs, screwdrivers, steering wheels, a well's winch, car and bike wheels.",
  params: [{ k: "on", label: "Effort applied to", type: "choice", options: [["wheel", "the wheel (force)"], ["axle", "the axle (speed)"]], def: "wheel" }, { k: "R", label: "Wheel radius", min: 5, max: 60, step: 1, unit: "cm", def: 40 }, { k: "r", label: "Axle radius", min: 2, max: 20, step: 1, unit: "cm", def: 5 }, { k: "load", label: "Resistance F_R", min: 20, max: 400, step: 10, unit: "N", def: 200 }, { k: "loss", label: "Friction", min: 0, max: 30, step: 5, unit: "%", def: 0 }],
  calc: (S) => { const onW = S.on !== "axle"; const ima = onW ? S.R / S.r : S.r / S.R; const need = S.load / ima / (1 - S.loss / 100); const ama = S.load / need; return { onW, ima, need, ama, eff: ama / ima, travel: onW ? S.r / S.R : S.R / S.r }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const cx = 330, cy = 170, kR = 2.6, ang = t * 1.2;
    wheel(g, cx, cy, S.R * kR, ang, "#cfd6e2", C.steelD, 6);
    wheel(g, cx, cy, S.r * kR, ang, C.woodD, "#5a3b1f", 3);
    const loadR = (R.onW ? S.r : S.R) * kR, effR = (R.onW ? S.R : S.r) * kR;
    const bx = cx - loadR, by = cy + 150 - ((t * 10 * (R.onW ? 1 : 3)) % 60);
    rope(g, [[bx, cy], [bx, by]]);
    block(g, bx, by + 50, 70, 50, "F_R " + S.load);
    arrow(g, cx + effR, cy - 4, cx + effR, cy + 90, C.effort, 5, "F_E " + f1(R.need) + " N");
    label(g, R.onW ? "effort on the wheel, load on the axle" : "effort on the axle, load on the wheel", cx, 30, { color: C.soft, size: 14 });
    panel(g, [["F_E needed", f1(R.need) + " N"], [R.onW ? "IMA = d_wheel ÷ d_axle" : "IMA = d_axle ÷ d_wheel", f2(R.ima)], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"], ["Resistance moves", f2(R.travel) + "× the effort"]], 610, 24, 270);
  },
  steps: [
    { do: "Effort on the wheel: lift the 200 N bucket with 25 N or less (no friction).", check: (S, R) => R.onW && S.load === 200 && S.loss === 0 && R.need <= 25 },
    { do: "Make a wheel and axle with an IMA of exactly 5.", check: (S, R) => R.onW && Math.abs(R.ima - 5) < 1e-6 },
    { do: "Now put the effort on the axle. The IMA drops below 1, but the wheel's rim moves faster: get a speed gain of at least 4×.", check: (S, R) => !R.onW && R.travel >= 4 },
  ],
  quiz: [
    { q: "Why is a screwdriver with a fat handle easier to turn?", a: ["The handle is a bigger wheel on the same axle", "It is heavier", "It grips the screw better"], ok: 0, why: "The handle is the wheel and the blade is the axle: effort on a bigger wheel means a bigger IMA." },
    { q: "Effort applied to the axle of a wheel and axle gives you…", a: ["More force at the wheel", "More speed and distance at the wheel", "No change"], ok: 1, why: "IMA = d_axle ÷ d_wheel < 1: you push harder, but the rim moves farther and faster." },
  ],
  model: "wheelaxle",
});
// 7 · fixed pulley
def({ id: "pulleyFixed", level: "easy", family: "lever", title: "Fixed pulley", tag: "Changes the direction (IMA = 1)",
  idea: "A fixed pulley is a wheel on a fixed axle with a rope over it. Only one rope strand holds the load, so it doesn't reduce the force (IMA = 1), but you can pull DOWN to lift UP, using your weight. Friction in the pulley makes the AMA a little less than 1.",
  formula: "IMA = number of supporting strands = 1   ·   AMA = F_R ÷ F_E   ·   D_E = D_R",
  examples: "Flagpoles, window blinds, a well bucket, curtains on stage.",
  params: [{ k: "load", label: "Resistance F_R", min: 20, max: 400, step: 10, unit: "N", def: 150 }, { k: "pull", label: "Rope you pull D_E", min: 0, max: 3, step: 0.1, unit: "m", def: 1 }, { k: "loss", label: "Friction in the pulley", min: 0, max: 20, step: 5, unit: "%", def: 0 }],
  calc: (S) => { const need = S.load / (1 - S.loss / 100); const ama = S.load / need; return { need, ima: 1, ama, eff: ama, lift: S.pull }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    g.fillStyle = C.steelD; g.fillRect(250, 30, 420, 16);
    const cx = 460, cy = 100, r = 40, k = 90;
    g.strokeStyle = C.steelD; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, 46); g.lineTo(cx, cy); g.stroke();
    wheel(g, cx, cy, r, t * 2, "#cfd6e2", C.steelD, 5);
    const ly = 400 - R.lift * k, py = 260 + R.lift * k;
    rope(g, [[cx - r, cy], [cx - r, ly - 50]]); rope(g, [[cx + r, cy], [cx + r, py]]);
    block(g, cx - r, ly, 70, 50, "F_R " + S.load);
    arrow(g, cx + r, py - 10, cx + r, py + 80, C.effort, 5, "F_E " + f1(R.need) + " N");
    label(g, "1 supporting strand", cx - r - 90, ly - 80, { color: C.soft, size: 13 });
    panel(g, [["F_E needed", f1(R.need) + " N"], ["IMA (strands)", "1"], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"], ["D_R (load rises)", f2(R.lift) + " m"]], 610, 24, 270);
  },
  steps: [
    { do: "Pull 2 m of rope (D_E). How high does the load go (D_R)?", check: (S) => Math.abs(S.pull - 2) < 1e-6 },
    { do: "Add 10 % friction. F_E is now bigger than F_R, so the AMA drops below the IMA of 1.", check: (S) => S.loss >= 10 },
  ],
  quiz: { q: "What does a single fixed pulley do for you?", a: ["Halves the force", "Changes the direction of the force (IMA = 1)", "Doubles the speed"], ok: 1, why: "One supporting strand: same force, but pulling down to lift up is easier." },
  model: "pulleyFixed",
});
// 8 · movable pulley
def({ id: "pulleyMove", level: "easy", family: "lever", title: "Movable pulley", tag: "Two strands halve the force",
  idea: "A movable pulley hangs on the rope and moves with the load. Two rope strands support it, so each carries half: IMA = 2. You pull with (about) half the force, but you pull twice as much rope (D_E = 2 × D_R).",
  formula: "IMA = number of supporting strands = 2   ·   IMA = D_E ÷ D_R   ·   AMA = F_R ÷ F_E",
  examples: "Cranes, sailing boats, gym machines, zip lines.",
  params: [{ k: "load", label: "Resistance F_R", min: 20, max: 600, step: 10, unit: "N", def: 200 }, { k: "lift", label: "Lift the load by D_R", min: 0, max: 1.5, step: 0.1, unit: "m", def: 0.5 }, { k: "loss", label: "Friction", min: 0, max: 20, step: 5, unit: "%", def: 0 }],
  calc: (S) => { const need = S.load / 2 / (1 - S.loss / 100); const ama = S.load / need; return { need, ima: 2, ama, eff: ama / 2, pull: S.lift * 2 }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    g.fillStyle = C.steelD; g.fillRect(200, 30, 520, 16);
    const k = 120, py = 300 - S.lift * k, r = 40, cx = 420;
    wheel(g, cx, py, r, -t, "#cfd6e2", C.steelD, 5);
    rope(g, [[cx - r, 46], [cx - r, py]]); rope(g, [[cx + r, py], [cx + r, 46]]);
    g.fillStyle = C.steelD; g.beginPath(); g.arc(cx + r + 60, 66, 26, 0, Math.PI * 2); g.fill();
    rope(g, [[cx + r, 46], [cx + r + 86, 66], [cx + r + 86, 250 + R.pull * k * 0.5]]);
    g.strokeStyle = C.steelD; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, py); g.lineTo(cx, py + 50); g.stroke();
    block(g, cx, py + 100, 80, 50, "F_R " + S.load);
    arrow(g, cx + r + 86, 250 + R.pull * k * 0.5, cx + r + 86, 340 + R.pull * k * 0.5, C.effort, 5, "F_E " + f1(R.need) + " N");
    label(g, "2 supporting strands", cx - r - 100, py - 40, { color: C.soft, size: 13 });
    panel(g, [["F_E needed", f1(R.need) + " N"], ["IMA = D_E ÷ D_R", "2"], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"], ["D_E (rope pulled)", f2(R.pull) + " m"]], 610, 24, 270);
  },
  steps: [
    { do: "Lift a 400 N load. What effort do you need?", check: (S) => S.load === 400 },
    { do: "Lift the load 1.5 m (D_R). How much rope did you pull (D_E)?", check: (S) => Math.abs(S.lift - 1.5) < 1e-6 },
    { do: "Add 10 % friction and compare AMA with IMA.", check: (S) => S.loss >= 10 },
  ],
  quiz: { q: "With a movable pulley, you lift a load 1 m. How much rope do you pull?", a: ["0.5 m", "1 m", "2 m"], ok: 2, why: "Both supporting strands must shorten by 1 m, so D_E = 2 m: IMA = D_E ÷ D_R = 2." },
  model: "pulleyMove",
});
// 9 · screw
def({ id: "screw", level: "proficient", family: "incline", title: "Screw", tag: "An inclined plane wrapped round a cylinder",
  idea: "A screw is an inclined plane wrapped around a cylinder. The pitch is the distance between threads: one full turn moves the screw forward by one pitch. Threads are often counted in threads per inch (TPI), so pitch = 1 ÷ TPI (a 20 TPI screw has a pitch of 1/20 in = 0.05 in). The effort travels round a circle of circumference C = π × d, so the IMA is huge.",
  formula: "pitch = 1 ÷ TPI   ·   C = π d   ·   IMA = C ÷ pitch   ·   AMA = F_R ÷ F_E",
  examples: "Car jacks, vices, bottle caps, bolts, a screw-top jar, an office chair.",
  params: [{ k: "load", label: "Resistance F_R (car on the jack)", min: 1000, max: 15000, step: 500, unit: "N", def: 10000 }, { k: "tpi", label: "Threads per inch (TPI)", min: 4, max: 40, step: 1, unit: "", def: 10 }, { k: "d", label: "Effort circle diameter d (handle)", min: 1, max: 24, step: 0.5, unit: "in", def: 8 }, { k: "eff", label: "Efficiency (friction)", min: 0.2, max: 1, step: 0.05, unit: "", def: 1 }],
  calc: (S) => { const pitch = 1 / S.tpi, C = Math.PI * S.d, ima = C / pitch; const need = S.load / ima / S.eff; return { pitch, C, ima, need, ama: S.load / need }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const cx = 420, base = 450, h = 250, ang = t * 1.5, lift = ((t * 12 / S.tpi) % 40);
    g.fillStyle = C.steelD; g.fillRect(cx - 70, base - 30, 140, 30);
    const top = base - h - lift;
    g.fillStyle = C.steel; g.fillRect(cx - 22, top, 44, h + lift - 30);
    g.strokeStyle = C.steelD; g.lineWidth = 2;
    const pitchPx = Math.max(5, 160 / S.tpi);
    for (let y = top + ((ang / (Math.PI * 2)) * pitchPx) % pitchPx; y < base - 30; y += pitchPx) { g.beginPath(); g.moveTo(cx - 22, y); g.lineTo(cx + 22, y + pitchPx / 2); g.stroke(); }
    g.fillStyle = "#4f5868"; g.fillRect(cx - 120, top - 18, 240, 18);
    label(g, "F_R " + S.load + " N", cx, top - 40, { bold: true });
    const hl = S.d * 9 * Math.cos(ang);
    g.strokeStyle = C.woodD; g.lineWidth = 8; g.beginPath(); g.moveTo(cx, top + 60); g.lineTo(cx + hl, top + 60); g.stroke();
    arrow(g, cx + hl, top + 60, cx + hl, top + 60 + (Math.sin(ang) > 0 ? 50 : -50), C.effort, 4);
    panel(g, [["pitch = 1 ÷ TPI", "1/" + S.tpi + " = " + (Math.round(R.pitch * 10000) / 10000) + " in"], ["C = π d", f2(R.C) + " in"], ["IMA = C ÷ pitch", f1(R.ima)], ["F_E needed", f1(R.need) + " N"], ["AMA = F_R ÷ F_E", f1(R.ama)], ["Efficiency", Math.round(S.eff * 100) + " %"], ["Turns to rise 1 in", String(S.tpi)]], 590, 24, 290);
  },
  steps: [
    { do: "Set a 20 TPI screw. Its pitch is 1/20 in = 0.05 in.", check: (S) => S.tpi === 20 },
    { do: "Lift the 10 000 N car with F_E of 25 N or less (efficiency 1).", check: (S, R) => S.load === 10000 && S.eff === 1 && R.need <= 25 },
    { do: "Real screws lose a lot to friction: set the efficiency to 0.3 or less and keep F_E under 75 N.", check: (S, R) => S.eff <= 0.3 + 1e-9 && R.need <= 75 },
    { do: "Make the car rise 1 inch in just 8 turns.", check: (S) => S.tpi === 8 },
  ],
  quiz: [
    { q: "A 16 TPI screw is turned on a 6 in diameter circle. Its IMA is about…", a: ["302", "96", "19"], ok: 0, why: "pitch = 1/16 in, C = π × 6 ≈ 18.85 in, IMA = C ÷ pitch = 18.85 × 16 ≈ 302." },
    { q: "You switch to a screw with more threads per inch. What happens?", a: ["Easier to turn, but more turns", "Harder to turn, fewer turns", "No change"], ok: 0, why: "More TPI means a smaller pitch (a gentler ramp): a bigger IMA, but each turn moves it less." },
  ],
  model: "screw",
});
// 10 · block and tackle
def({ id: "tackle", level: "proficient", family: "lever", title: "Block and tackle", tag: "More strands, less force",
  idea: "Put several pulleys together in two blocks and the rope runs back and forth. Each rope strand between the blocks supports part of the load, so the IMA equals the number of supporting strands. Each pulley adds a little friction, so the AMA is less than the IMA.",
  formula: "IMA = number of supporting strands = D_E ÷ D_R   ·   AMA = F_R ÷ F_E   ·   Efficiency = AMA ÷ IMA",
  examples: "Cranes, sailing boats, theatre rigging, tow trucks, engine hoists.",
  params: [{ k: "load", label: "Resistance F_R", min: 100, max: 2000, step: 50, unit: "N", def: 600 }, { k: "n", label: "Supporting strands", min: 1, max: 6, step: 1, unit: "", def: 2 }, { k: "e", label: "Efficiency of each pulley", min: 0.8, max: 1, step: 0.01, unit: "", def: 1 }],
  calc: (S) => { const eff = Math.pow(S.e, S.n); const need = S.load / S.n / eff; return { ima: S.n, need, ama: S.load / need, pull1: S.n, eff }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    g.fillStyle = C.steelD; g.fillRect(250, 26, 400, 14);
    const top = 80, bot = 270 + 20 * Math.sin(t), cx = 450, n = S.n;
    const tw = Math.ceil(n / 2), bw = Math.floor(n / 2);
    for (let i = 0; i < Math.max(1, tw); i++) wheel(g, cx - 40 + i * 38, top, 20, t, "#cfd6e2", C.steelD, 4);
    for (let i = 0; i < bw; i++) wheel(g, cx - 40 + i * 38, bot, 20, -t, "#cfd6e2", C.steelD, 4);
    for (let i = 0; i < n; i++) { const x = cx - 60 + i * 19; rope(g, [[x, top], [x, n === 1 ? 380 : bot]]); }
    const ly = (n === 1 ? 380 : bot) + 40;
    g.strokeStyle = C.steelD; g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 20, n === 1 ? 380 : bot); g.lineTo(cx - 20, ly); g.stroke();
    block(g, cx - 20, ly + 60, 90, 60, "F_R " + S.load);
    rope(g, [[cx + 60, top], [cx + 160, top + 140]]);
    arrow(g, cx + 160, top + 140, cx + 200, top + 210, C.effort, 5, "F_E " + f1(R.need) + " N");
    label(g, `${n} supporting strand${n === 1 ? "" : "s"}`, cx - 230, (top + bot) / 2, { color: C.soft, size: 14 });
    panel(g, [["IMA (strands)", String(R.ima)], ["F_E needed", f1(R.need) + " N"], ["AMA = F_R ÷ F_E", f2(R.ama)], ["Efficiency", Math.round(R.eff * 100) + " %"], ["D_E per 1 m of D_R", R.pull1 + " m"]], 610, 24, 270);
  },
  steps: [
    { do: "Lift 600 N with 150 N (perfect pulleys).", check: (S, R) => S.load === 600 && S.e === 1 && Math.abs(R.need - 150) < 0.5 },
    { do: "Make each pulley 90 % efficient. Use enough strands to keep F_E under 200 N for 600 N.", check: (S, R) => S.e <= 0.9 + 1e-9 && S.load === 600 && R.need < 200 },
  ],
  quiz: [
    { q: "A block and tackle has 4 supporting strands. To lift the load 1 m you pull…", a: ["1 m of rope", "2 m of rope", "4 m of rope"], ok: 2, why: "Each of the 4 strands must shorten by 1 m: D_E = 4 m (IMA 4)." },
    { q: "A pulley system has an IMA of 4. You measure F_R = 600 N and F_E = 200 N. Its efficiency is…", a: ["75 %", "33 %", "133 %"], ok: 0, why: "AMA = 600 ÷ 200 = 3; efficiency = AMA ÷ IMA = 3 ÷ 4 = 75 %." },
  ],
  model: "tackle",
});
// 11 · gear ratio
def({ id: "gears", level: "proficient", title: "Gear ratio", tag: "Speed vs. torque",
  idea: "Two meshing spur gears turn opposite ways. The gear ratio (GR) compares the driven (output) gear with the driver (input) gear, and it is the same whether you count teeth (n), measure diameters (d), angular velocity (ω) or torque (τ). A small driver turning a big driven gear (GR > 1) reduces speed and multiplies torque; a big driver turning a small gear (GR < 1) increases speed and reduces torque.",
  formula: "GR = n_out ÷ n_in = d_out ÷ d_in = ω_in ÷ ω_out = τ_out ÷ τ_in",
  examples: "Bicycles, clocks, mixers, cars, windmills, drills, VEX and robot drive trains.",
  params: [{ k: "z1", label: "Driver (input) teeth n_in", min: 8, max: 60, step: 1, unit: "", def: 12 }, { k: "z2", label: "Driven (output) teeth n_out", min: 8, max: 60, step: 1, unit: "", def: 36 }, { k: "rpm", label: "Input speed ω_in", min: 10, max: 120, step: 5, unit: "rpm", def: 60 }, { k: "tin", label: "Input torque τ_in", min: 0.5, max: 5, step: 0.5, unit: "N·m", def: 1 }],
  calc: (S) => { const gr = S.z2 / S.z1; return { ratio: gr, out: S.rpm / gr, tout: S.tin * gr }; },
  draw(g, S, R, t) {
    bg(g);
    const m = 5, r1 = (S.z1 * m) / 2, r2 = (S.z2 * m) / 2, cy = 290, x1 = Math.max(70, 300 - r2 * 0.6), x2 = x1 + r1 + r2;
    const a1 = rpmPhase(S.rpm, t) * 0.25, a2 = -a1 * S.z1 / S.z2 + Math.PI / S.z2;
    gearShape(g, x1, cy, r1, S.z1, a1, C.gear1); gearShape(g, x2, cy, r2, S.z2, a2, C.gear2);
    spinArrow(g, x1, cy, r1 + 20, 1, C.gear1); spinArrow(g, x2, cy, r2 + 20, -1, C.gear2);
    label(g, "driver (input) " + S.z1 + "T", x1, cy + r1 + 40, { bold: true, color: "#a3681a" }); label(g, "driven (output) " + S.z2 + "T", x2, cy + r2 + 40, { bold: true, color: "#2c5aa0" });
    panel(g, [["GR = n_out ÷ n_in", S.z2 + " ÷ " + S.z1 + " = " + f2(R.ratio)], ["= d_out ÷ d_in", 2 * S.z2 + " ÷ " + 2 * S.z1 + " mm"], ["= ω_in ÷ ω_out", S.rpm + " ÷ " + f1(R.out) + " rpm"], ["= τ_out ÷ τ_in", f2(R.tout) + " ÷ " + S.tin + " N·m"], ["Direction", "reversed"], ["Trade-off", R.ratio > 1 ? "slower, more torque" : R.ratio < 1 ? "faster, less torque" : "same speed"]], 560, 20, 320);
  },
  steps: [
    { do: "Make GR = 3: the output turns 3 times slower than the input.", check: (S, R) => Math.abs(R.ratio - 3) < 1e-6 },
    { do: "Now make GR less than 1: a speed-up. What happens to the output torque?", check: (S, R) => R.ratio < 1 },
    { do: "Get exactly 20 rpm out of 60 rpm using gears with 15 teeth or more.", check: (S, R) => S.rpm === 60 && Math.abs(R.out - 20) < 1e-6 && S.z1 >= 15 },
    { do: "Get τ_out = 6 N·m from τ_in = 2 N·m.", check: (S, R) => S.tin === 2 && Math.abs(R.tout - 6) < 1e-6 },
  ],
  quiz: [
    { q: "A 10-tooth gear drives a 40-tooth gear. The output turns…", a: ["4 times faster", "4 times slower, with 4 times the torque", "at the same speed"], ok: 1, why: "GR = 40 ÷ 10 = 4: ω_out = ω_in ÷ 4 and τ_out = τ_in × 4." },
    { q: "A gear pair has GR = 0.5. The output…", a: ["turns twice as fast with half the torque", "turns half as fast with twice the torque", "turns at the same speed"], ok: 0, why: "GR = ω_in ÷ ω_out = 0.5, so ω_out = 2 × ω_in; GR = τ_out ÷ τ_in, so τ_out = τ_in ÷ 2." },
  ],
  build: "pair",
  model: "gears",
});
// 12 · idler gear
def({ id: "idler", level: "proficient", title: "Simple gear train: idler gears", tag: "Same way round",
  idea: "In a simple gear train every gear is on its own shaft. Any gear between the first and the last is an idler gear: it reverses the direction of rotation but does not change the overall gear ratio. Only the first and last gears count: GR = n_last ÷ n_first.",
  formula: "Simple train: GR = n_out ÷ n_in (idlers cancel out)   ·   each idler flips the direction",
  examples: "Printers, toy cars, gearboxes' reverse gear, conveyor belts.",
  params: [{ k: "z1", label: "Input gear teeth", min: 8, max: 40, step: 1, unit: "", def: 16 }, { k: "zi", label: "Idler gear teeth", min: 8, max: 50, step: 1, unit: "", def: 24 }, { k: "z2", label: "Output gear teeth", min: 8, max: 40, step: 1, unit: "", def: 32 }, { k: "idlers", label: "Idler gears", min: 0, max: 2, step: 1, unit: "", def: 1 }],
  calc: (S) => ({ out: (60 * S.z1) / S.z2, gr: S.z2 / S.z1, dir: S.idlers % 2 === 1 ? "same as input" : "reversed" }),
  draw(g, S, R, t) {
    bg(g);
    const m = 4.2, cy = 270, a = t * 1.2;
    let x = 140, prevR = (S.z1 * m) / 2, ang = a, prevZ = S.z1;
    const r1 = prevR;
    gearShape(g, x, cy, r1, S.z1, ang, C.gear1); spinArrow(g, x, cy, r1 + 18, 1, C.gear1);
    let dir = 1;
    for (let i = 0; i < S.idlers; i++) {
      const ri = (S.zi * m) / 2; x += prevR + ri; ang = -ang * prevZ / S.zi + Math.PI / S.zi; dir = -dir;
      gearShape(g, x, cy, ri, S.zi, ang, C.gear3); spinArrow(g, x, cy, ri + 18, dir, C.gear3); label(g, "idler", x, cy + ri + 30, { color: C.soft, size: 13 }); prevR = ri; prevZ = S.zi;
    }
    const r2 = (S.z2 * m) / 2; x += prevR + r2; ang = -ang * prevZ / S.z2 + Math.PI / S.z2; dir = -dir;
    gearShape(g, x, cy, r2, S.z2, ang, C.gear2); spinArrow(g, x, cy, r2 + 18, dir, C.gear2);
    panel(g, [["Input", "60 rpm"], ["GR = n_out ÷ n_in", f2(R.gr)], ["Output", f1(R.out) + " rpm"], ["Output turns", R.dir, R.dir.startsWith("same") ? C.good : C.bad]], 620, 390, 260);
    S._seenIdler = S._seenIdler || new Set(); S._seenIdler.add(S.zi);
  },
  steps: [
    { do: "With one idler, change the idler's teeth at least 3 times. Does the output speed change?", check: (S) => S.idlers === 1 && S._seenIdler && S._seenIdler.size >= 4 },
    { do: "Use idler gears so the output turns the opposite way to the input.", check: (S) => S.idlers % 2 === 0 },
    { do: "Make the output turn the same way as the input at 30 rpm.", check: (S, R) => S.idlers % 2 === 1 && Math.abs(R.out - 30) < 1e-6 },
  ],
  quiz: { q: "What does an idler gear change?", a: ["The gear ratio", "The direction of the output", "The number of teeth on the output"], ok: 1, why: "An idler only flips the direction. Its teeth cancel out: GR depends only on the first and last gears." },
  build: "idler",
  model: "idler",
});
// 13 · compound gear train
def({ id: "train", level: "proficient", title: "Compound gear train", tag: "Ratios multiply",
  idea: "In a compound train, two gears are locked onto the same axle, so they rotate at exactly the same angular speed ω. Each meshing pair has its own ratio, and the total ratio is the ratios MULTIPLIED. That gives huge gear ratios in a compact space: clocks, gearboxes and robot drives.",
  formula: "GR_total = GR_1 × GR_2 = (n_B ÷ n_A) × (n_D ÷ n_C)   ·   ω_B = ω_C (same shaft)",
  examples: "Clocks, winches, electric screwdrivers, car gearboxes, wind-up toys, VEX arms.",
  params: [{ k: "a", label: "A: driver teeth", min: 8, max: 40, step: 1, unit: "", def: 10 }, { k: "b", label: "B: big gear on the middle shaft", min: 10, max: 60, step: 1, unit: "", def: 30 }, { k: "c", label: "C: small gear on the middle shaft", min: 8, max: 40, step: 1, unit: "", def: 10 }, { k: "d", label: "D: output teeth", min: 10, max: 60, step: 1, unit: "", def: 30 }, { k: "rpm", label: "Input speed", min: 30, max: 300, step: 10, unit: "rpm", def: 90 }],
  calc: (S) => { const r1 = S.b / S.a, r2 = S.d / S.c; return { r1, r2, total: r1 * r2, mid: S.rpm / r1, out: S.rpm / (r1 * r2) }; },
  draw(g, S, R, t) {
    bg(g);
    const m = 3.6, cy = 280, A = (S.a * m) / 2, B = (S.b * m) / 2, Cc = (S.c * m) / 2, D = (S.d * m) / 2;
    const xa = 120, xb = xa + A + B, xd = xb + Cc + D;
    const wa = t * 1.6, wb = -wa / R.r1, wd = -wb / R.r2;
    gearShape(g, xb, cy, B, S.b, wb + Math.PI / S.b, C.gear2);
    gearShape(g, xa, cy, A, S.a, wa, C.gear1);
    gearShape(g, xd, cy, D, S.d, wd + Math.PI / S.d, C.gear4, { alpha: 0.95 });
    gearShape(g, xb, cy, Cc, S.c, wb, C.gear3);
    label(g, "A", xa, cy - A - 22, { bold: true }); label(g, "B (back)", xb, cy - B - 22, { bold: true }); label(g, "C (front, same shaft as B)", xb, cy + B + 26, { size: 13 }); label(g, "D", xd, cy - D - 22, { bold: true });
    panel(g, [["GR_1 = n_B ÷ n_A", f2(R.r1)], ["GR_2 = n_D ÷ n_C", f2(R.r2)], ["GR_total = GR_1 × GR_2", f2(R.total) + " : 1"], ["ω_B = ω_C", f1(R.mid) + " rpm"], ["Output ω_D", f2(R.out) + " rpm"]], 590, 24, 290);
  },
  steps: [
    { do: "Make a total ratio of 9 : 1 (the output turns 9 times slower).", check: (S, R) => Math.abs(R.total - 9) < 1e-6 },
    { do: "Turn a 300 rpm input into 10 rpm.", check: (S, R) => S.rpm === 300 && Math.abs(R.out - 10) < 1e-6 },
    { do: "Get a total ratio of at least 20 : 1 with no gear over 50 teeth.", check: (S, R) => R.total >= 20 && Math.max(S.a, S.b, S.c, S.d) <= 50 },
  ],
  quiz: [
    { q: "Two gear pairs each have a 3 : 1 ratio. The total ratio is…", a: ["6 : 1", "9 : 1", "3 : 1"], ok: 1, why: "GR_total = GR_1 × GR_2 = 3 × 3 = 9." },
    { q: "In a compound train, two gears locked on the same shaft…", a: ["turn at the same angular speed ω", "turn opposite ways", "the bigger one turns faster"], ok: 0, why: "They are fixed together, so they share one ω (but the bigger one's teeth move faster)." },
  ],
  build: "train",
  model: "train",
});
// 14 · belts and pulleys
def({ id: "belt", level: "proficient", title: "Belt and pulley drive", tag: "Friction drive that can slip",
  idea: "A belt carries rotation from one pulley to another, even far apart. Like gears, a small pulley turns faster than a big one. An open belt keeps the direction; crossing it reverses the direction. Belts rely on friction, run quietly, and intentionally slip under overload, which protects the motor.",
  formula: "GR = d_out ÷ d_in = ω_in ÷ ω_out   ·   slips when the load torque is more than the belt's grip",
  examples: "Car engines (fan belt), washing machines, sewing machines, treadmills, 3D printers.",
  params: [{ k: "d1", label: "Driver pulley d_in", min: 20, max: 160, step: 5, unit: "mm", def: 60 }, { k: "d2", label: "Driven pulley d_out", min: 20, max: 160, step: 5, unit: "mm", def: 120 }, { k: "rpm", label: "Motor speed ω_in", min: 100, max: 3000, step: 100, unit: "rpm", def: 1200 }, { k: "load", label: "Load torque on the output", min: 0, max: 12, step: 0.5, unit: "N·m", def: 2 }, { k: "crossed", label: "Crossed belt", type: "toggle", def: 0 }],
  calc: (S) => { const gr = S.d2 / S.d1, grip = 0.06 * S.d2; const slip = S.load > grip; return { gr, grip, slip, out: slip ? (S.rpm / gr) * 0.25 : S.rpm / gr, dir: S.crossed ? "reversed" : "same way" }; },
  draw(g, S, R, t) {
    bg(g);
    const k = 1.3, r1 = (S.d1 / 2) * k, r2 = (S.d2 / 2) * k, x1 = 220, x2 = 600, cy = 260;
    const a1 = t * 2, a2 = (S.crossed ? -1 : 1) * a1 * (S.d1 / S.d2) * (R.slip ? 0.25 : 1);
    belt(g, x1, cy, r1 + 3, x2, cy, r2 + 3, !!S.crossed, a1);
    wheel(g, x1, cy, r1, a1, "#cfd6e2", C.steelD, 4); wheel(g, x2, cy, r2, a2, R.slip ? "#f3d2c4" : "#cfd6e2", C.steelD, 5);
    spinArrow(g, x1, cy, r1 + 22, 1); spinArrow(g, x2, cy, r2 + 22, S.crossed ? -1 : 1, C.gear2);
    if (R.slip) label(g, "SLIPPING: overloaded, so the belt slips and the motor is protected", 450, 450, { bold: true, color: C.bad, size: 16 });
    panel(g, [["GR = d_out ÷ d_in", f2(R.gr)], ["Output speed", f1(R.out) + " rpm", R.slip ? C.bad : C.ink], ["Belt grip", f1(R.grip) + " N·m"], ["Direction", R.dir]], 620, 24, 260);
  },
  steps: [
    { do: "Make the driven pulley turn at 600 rpm from a 1200 rpm motor.", check: (S, R) => S.rpm === 1200 && !R.slip && Math.abs(R.out - 600) < 1e-6 },
    { do: "Make the output turn the opposite way to the motor.", check: (S) => !!S.crossed },
    { do: "Overload it: raise the load torque until the belt slips.", check: (S, R) => R.slip },
    { do: "Speed it up: get 3000 rpm out of a 1000 rpm motor (without slipping).", check: (S, R) => S.rpm === 1000 && !R.slip && Math.abs(R.out - 3000) < 1e-6 },
  ],
  quiz: { q: "Why might a machine use a belt instead of gears?", a: ["Belts never wear out", "To connect shafts far apart, quietly, and slip instead of breaking under overload", "Belts are always faster"], ok: 1, why: "Belts span distances, run quietly and slip under a jam, protecting the motor." },
  build: "belt",
  model: "belt",
});
// 15 · chain and sprocket
def({ id: "chain", level: "proficient", title: "Chain and sprocket", tag: "Teeth that can't slip",
  idea: "A chain runs on toothed wheels called sprockets. The teeth stop it slipping, and the driver and driven sprockets turn the SAME direction (two spur gears meshed directly turn opposite ways). On a bicycle, a big front chainring and a small rear sprocket give a high gear (fast, hard); the opposite gives a low gear (slow, easy uphill).",
  formula: "GR = n_out ÷ n_in   ·   wheel rpm = pedal rpm ÷ GR   ·   speed = wheel rpm × π d",
  examples: "Bicycles, motorcycles, chainsaws, escalators, robot drive trains.",
  params: [{ k: "drive", label: "Join them with", type: "choice", options: [["chain", "a chain"], ["gears", "direct meshing"]], def: "chain" }, { k: "front", label: "Front (driver) teeth n_in", min: 22, max: 53, step: 1, unit: "", def: 42 }, { k: "rear", label: "Rear (driven) teeth n_out", min: 11, max: 36, step: 1, unit: "", def: 21 }, { k: "cad", label: "Pedalling speed", min: 30, max: 110, step: 5, unit: "rpm", def: 70 }, { k: "wheel", label: "Wheel diameter", min: 500, max: 720, step: 10, unit: "mm", def: 680 }],
  calc: (S) => { const w = (S.cad * S.front) / S.rear; return { wheelRpm: w, kmh: (w * Math.PI * S.wheel * 60) / 1e6, gr: S.rear / S.front, ratio: S.front / S.rear, dir: S.drive === "gears" ? "opposite" : "same" }; },
  draw(g, S, R, t) {
    bg(g); ground(g, 470);
    const k = 2.2, rf = S.front * k, rr = S.rear * k, cy = 300;
    const af = rpmPhase(S.cad, t) * 0.5, ar = af * S.front / S.rear;
    if (S.drive === "gears") {
      const xf = 260, xr = xf + rf + rr;
      gearShape(g, xf, cy, rf, S.front, af, "#9aa6b8"); gearShape(g, xr, cy, rr, S.rear, -ar + Math.PI / S.rear, "#c9a35a");
      spinArrow(g, xf, cy, rf + 18, 1); spinArrow(g, xr, cy, rr + 18, -1, C.gear2);
    } else {
      const xf = 300, xr = 560;
      belt(g, xf, cy, rf, xr, cy, rr, false, af, "#444");
      gearShape(g, xf, cy, rf, S.front, af, "#9aa6b8"); gearShape(g, xr, cy, rr, S.rear, ar, "#9aa6b8");
      spinArrow(g, xf, cy, rf + 18, 1); spinArrow(g, xr, cy, rr + 18, 1, C.gear2);
      g.strokeStyle = "#333"; g.lineWidth = 5; g.beginPath(); g.arc(xr, cy, S.wheel * 0.18, 0, Math.PI * 2); g.stroke();
    }
    panel(g, [["GR = n_out ÷ n_in", f2(R.gr)], ["Wheel speed", f1(R.wheelRpm) + " rpm"], ["Bike speed", f1(R.kmh) + " km/h"], ["Output turns", R.dir === "same" ? "same way" : "opposite way", R.dir === "same" ? C.good : C.bad]], 620, 24, 260);
  },
  steps: [
    { do: "Ride at 25 km/h or faster while pedalling at 70 rpm.", check: (S, R) => S.cad === 70 && R.kmh >= 25 },
    { do: "Pick the easiest gear for a steep hill: the lowest gear you can make.", check: (S, R) => R.ratio <= 22 / 36 + 1e-9 },
    { do: "Switch to direct meshing. Which way does the driven gear turn now?", check: (S) => S.drive === "gears" },
  ],
  quiz: [
    { q: "Climbing a steep hill, you should use…", a: ["A big front ring and a small rear sprocket", "A small front ring and a big rear sprocket", "Any gear, it's the same"], ok: 1, why: "A small driver and a big driven sprocket (GR > 1) multiply torque, so each pedal turn is easier." },
    { q: "Two sprockets joined by a chain turn…", a: ["the same direction", "opposite directions", "it depends on their size"], ok: 0, why: "The chain wraps both sprockets the same way, so they turn together. Directly meshed spur gears turn opposite ways." },
  ],
  build: "chain",
  model: "chain",
});
// 16 · rack and pinion
def({ id: "rack", motion: "Rotary → linear", level: "advanced", title: "Rack and pinion", tag: "Turning into sliding",
  idea: "A pinion (a round gear) meshes with a rack (a straight row of teeth). Turning the pinion slides the rack in a straight line, or sliding the rack turns the pinion. Each turn moves the rack by the pinion's pitch circumference.",
  formula: "Rack moves π × module × teeth per turn   ·   speed = that × rpm",
  examples: "Car steering, train rack railways, sliding gates, camera focusing, drill presses, VEX linear slides.",
  params: [{ k: "z", label: "Pinion teeth", min: 8, max: 40, step: 1, unit: "", def: 16 }, { k: "m", label: "Module (tooth size)", min: 1, max: 4, step: 0.5, unit: "mm", def: 2 }, { k: "rpm", label: "Pinion speed", min: 5, max: 120, step: 5, unit: "rpm", def: 30 }],
  calc: (S) => { const per = Math.PI * S.m * S.z; return { per, speed: (per * S.rpm) / 60 }; },
  draw(g, S, R, t) {
    bg(g);
    const k = 3.2, rp = (S.m * S.z * k) / 2, cx = 450, cy = 220, a = rpmPhase(S.rpm, t) * 0.4;
    gearShape(g, cx, cy, rp, S.z, a, C.gear1);
    const p = Math.PI * S.m * k, ry = cy + rp, off = (a * rp) % p;
    g.fillStyle = C.gear2; g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1.5;
    g.fillRect(40, ry + S.m * k * 1.25, 820, 40); g.strokeRect(40, ry + S.m * k * 1.25, 820, 40);
    for (let x = 40 - p + off; x < 860; x += p) { g.beginPath(); g.moveTo(x, ry + S.m * k * 1.25); g.lineTo(x + p * 0.22, ry - S.m * k); g.lineTo(x + p * 0.5, ry - S.m * k); g.lineTo(x + p * 0.72, ry + S.m * k * 1.25); g.closePath(); g.fill(); g.stroke(); }
    arrow(g, 360, ry + 90, 540, ry + 90, C.gear2, 5, "rack slides");
    spinArrow(g, cx, cy, rp + 20, -1, C.gear1);
    panel(g, [["Rack moves per turn", f1(R.per) + " mm"], ["Rack speed", f1(R.speed) + " mm/s"]], 620, 24);
  },
  steps: [
    { do: "Make the rack move about 100 mm for each turn (within 2 mm).", check: (S, R) => Math.abs(R.per - 100) <= 2 },
    { do: "Move the rack at 50 mm/s or faster with a pinion of 20 teeth or fewer.", check: (S, R) => S.z <= 20 && R.speed >= 50 },
  ],
  quiz: { q: "In car steering, the steering wheel turns the pinion. What does the rack do?", a: ["Spins the wheels", "Slides sideways and turns the wheels left or right", "Brakes the car"], ok: 1, why: "The rack slides left or right, pushing the front wheels to steer." },
  build: "rack",
  model: "rack",
});
// bevel gears
def({ id: "bevel", level: "advanced", title: "Bevel gears", tag: "Turn the corner at 90°", motion: "Rotary → rotary, turned 90°",
  idea: "Bevel gears are cone-shaped gears mounted at 90° to carry rotation between two shafts that meet (intersect). The gear ratio works just like spur gears. Two bevel gears with the same number of teeth (miter gears) just turn the corner without changing speed.",
  formula: "GR = n_out ÷ n_in   ·   shafts at 90°, meeting at the cones' tip",
  examples: "Hand drills, car differentials, kitchen whisks, lawn mowers, VEX right-angle drives.",
  params: [{ k: "z1", label: "Input (horizontal) teeth n_in", min: 10, max: 40, step: 1, unit: "", def: 15 }, { k: "z2", label: "Output (vertical) teeth n_out", min: 10, max: 60, step: 1, unit: "", def: 30 }, { k: "rpm", label: "Input speed", min: 10, max: 120, step: 5, unit: "rpm", def: 60 }],
  calc: (S) => ({ gr: S.z2 / S.z1, out: (S.rpm * S.z1) / S.z2 }),
  draw(g, S, R, t) {
    bg(g);
    const cx = 430, cy = 330, Lc = 230, th1 = Math.atan(S.z1 / S.z2), th2 = Math.PI / 2 - th1, fw = 0.35;
    const a1 = rpmPhase(S.rpm, t) * 0.25, a2 = a1 / R.gr;
    // the input gear: axis along −x from the tip
    const ax1o = Lc * Math.cos(th1), r1o = Lc * Math.sin(th1), ax1i = ax1o * (1 - fw), r1i = r1o * (1 - fw);
    const ax2o = Lc * Math.cos(th2), r2o = Lc * Math.sin(th2), ax2i = ax2o * (1 - fw), r2i = r2o * (1 - fw);
    g.strokeStyle = C.steelD; g.lineWidth = 10; g.beginPath(); g.moveTo(cx - ax1o - 150, cy); g.lineTo(cx - ax1i, cy); g.moveTo(cx, cy - ax2o - 120); g.lineTo(cx, cy - ax2i); g.stroke();
    const frust = (pts, col) => { g.fillStyle = col; g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 1.5; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); };
    frust([[cx - ax1o, cy - r1o], [cx - ax1i, cy - r1i], [cx - ax1i, cy + r1i], [cx - ax1o, cy + r1o]], C.gear1);
    frust([[cx - r2o, cy - ax2o], [cx - r2i, cy - ax2i], [cx + r2i, cy - ax2i], [cx + r2o, cy - ax2o]], C.gear2);
    g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 2;
    for (let i = 0; i < S.z1; i++) { const p = a1 + (i * 2 * Math.PI) / S.z1; if (Math.cos(p) < 0) continue; g.beginPath(); g.moveTo(cx - ax1o, cy + r1o * Math.sin(p)); g.lineTo(cx - ax1i, cy + r1i * Math.sin(p)); g.stroke(); }
    for (let i = 0; i < S.z2; i++) { const p = a2 + (i * 2 * Math.PI) / S.z2; if (Math.cos(p) < 0) continue; g.beginPath(); g.moveTo(cx + r2o * Math.sin(p), cy - ax2o); g.lineTo(cx + r2i * Math.sin(p), cy - ax2i); g.stroke(); }
    label(g, "input shaft", cx - ax1o - 90, cy + 26, { color: C.soft, size: 13 }); label(g, "output shaft (90°)", cx + 80, cy - ax2o - 90, { color: C.soft, size: 13 });
    panel(g, [["GR = n_out ÷ n_in", f2(R.gr)], ["Output speed", f1(R.out) + " rpm"], ["Shaft angle", "90°"]], 620, 24, 260);
  },
  steps: [
    { do: "Make GR = 2: the vertical shaft turns at half the speed.", check: (S, R) => Math.abs(R.gr - 2) < 1e-6 },
    { do: "Make miter gears: equal teeth, GR = 1, just turning the corner.", check: (S) => S.z1 === S.z2 },
    { do: "Speed up: make the output turn twice as fast as the input.", check: (S, R) => Math.abs(R.gr - 0.5) < 1e-6 },
  ],
  quiz: { q: "Bevel gears are used to…", a: ["carry rotation between shafts at 90° that meet", "turn rotation into sliding", "stop a load turning back"], ok: 0, why: "Their cone shapes let two intersecting, perpendicular shafts mesh." },
  model: "bevel",
});
// 17 · torque and speed
def({ id: "torque", level: "advanced", title: "Torque and speed", tag: "Trading speed for strength",
  idea: "Torque is turning force: force × radius. A motor has a fixed power, so gearing it down (a bigger ratio) gives more torque but less speed. To lift something heavy with a small motor, you gear it down.",
  formula: "Torque = force × radius   ·   output torque = motor torque × ratio × efficiency   ·   output rpm = motor rpm ÷ ratio",
  examples: "A winch, an electric drill's low gear, a car in first gear, a crane.",
  params: [{ k: "mass", label: "Load to lift", min: 5, max: 200, step: 5, unit: "kg", def: 50 }, { k: "ratio", label: "Gear ratio", min: 1, max: 100, step: 1, unit: ": 1", def: 10 }, { k: "drum", label: "Winch drum radius", min: 1, max: 10, step: 0.5, unit: "cm", def: 2 }, { k: "eff", label: "Gearbox efficiency", min: 0.5, max: 1, step: 0.05, unit: "", def: 0.9 }],
  calc: (S) => { const motorT = 0.5, motorRpm = 3000; const outT = motorT * S.ratio * S.eff; const needT = S.mass * 9.81 * (S.drum / 100); const rpm = motorRpm / S.ratio; return { motorT, outT, needT, lifts: outT >= needT, rpm, speed: (rpm * 2 * Math.PI * S.drum) / 60 }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const cx = 450, cy = 130, rd = S.drum * 10, a = R.lifts ? t * R.rpm / 300 : 0;
    g.fillStyle = "#4f5868"; g.fillRect(120, cy - 40, 120, 80); label(g, "motor 0.5 N·m", 180, cy + 60, { size: 13 });
    g.fillStyle = "#8fa0b8"; g.fillRect(260, cy - 50, 110, 100); label(g, "gearbox " + S.ratio + ":1", 315, cy + 70, { size: 13 });
    g.strokeStyle = C.steelD; g.lineWidth = 8; g.beginPath(); g.moveTo(240, cy); g.lineTo(260, cy); g.moveTo(370, cy); g.lineTo(cx, cy); g.stroke();
    wheel(g, cx, cy, Math.max(12, rd * 1.2), a, C.wood, C.woodD, 4);
    const ly = 380 - (R.lifts ? ((t * R.speed * 2) % 200) : 0);
    rope(g, [[cx + Math.max(12, rd * 1.2), cy], [cx + Math.max(12, rd * 1.2), ly - 60]]);
    block(g, cx + Math.max(12, rd * 1.2), ly, 90, 60, S.mass + " kg");
    const bw = 170;
    const bar = (y, lab, v, max, col) => { g.fillStyle = "#e3e8f0"; g.fillRect(640, y, bw, 16); g.fillStyle = col; g.fillRect(640, y, Math.min(bw, (bw * v) / max), 16); label(g, lab, 640, y - 10, { align: "left", size: 13, color: C.soft }); };
    const mx = Math.max(R.outT, R.needT) * 1.1;
    bar(300, `Torque out ${f1(R.outT)} N·m`, R.outT, mx, R.lifts ? C.good : C.bad); bar(350, `Torque needed ${f1(R.needT)} N·m`, R.needT, mx, C.load);
    panel(g, [["Output speed", f1(R.rpm) + " rpm"], ["Load rises", f1(R.speed) + " cm/s"], ["Result", R.lifts ? "It lifts!" : "Motor stalls", R.lifts ? C.good : C.bad]], 640, 24);
  },
  steps: [
    { do: "Lift the 50 kg load with the small motor: find the smallest gear ratio that works.", check: (S, R) => S.mass === 50 && R.lifts && !(S.ratio > 1 && (0.5 * (S.ratio - 1) * S.eff) >= R.needT) },
    { do: "Now lift it faster: use a smaller drum, so a smaller ratio works. Lift 50 kg at more than 10 cm/s.", check: (S, R) => S.mass === 50 && R.lifts && R.speed > 10 },
  ],
  quiz: { q: "You double the gear ratio. The output…", a: ["Doubles in speed and torque", "Doubles in torque, halves in speed", "Stays the same"], ok: 1, why: "Power stays (about) the same: twice the torque at half the speed." },
  build: "winch",
  model: "torque",
});
// 18 · work, energy and efficiency
def({ id: "efficiency", level: "advanced", title: "IMA, AMA and efficiency", tag: "Ideal vs. actual",
  idea: "Every mechanism test compares the ideal with the real. The Ideal Mechanical Advantage (IMA) comes from geometry alone: distance the effort moves ÷ distance the resistance moves, with no friction. The Actual Mechanical Advantage (AMA) is measured with force sensors or spring scales: resistance force ÷ effort force. Efficiency = AMA ÷ IMA: how much input work becomes useful output work. It is always less than 100 %, because some work turns into heat.",
  formula: "IMA = D_E ÷ D_R   ·   AMA = F_R ÷ F_E   ·   Efficiency = (AMA ÷ IMA) × 100 %   ·   Work = F × D",
  examples: "Every machine: pulleys, levers, ramps, gearboxes, bikes, engines. Oiling a machine raises its efficiency.",
  params: [{ k: "w", label: "Resistance F_R (measured)", min: 100, max: 1000, step: 50, unit: "N", def: 400 }, { k: "h", label: "Resistance distance D_R", min: 0.5, max: 3, step: 0.1, unit: "m", def: 1.5 }, { k: "ma", label: "Supporting strands (sets IMA)", min: 1, max: 8, step: 1, unit: "", def: 4 }, { k: "fr", label: "Friction loss", min: 0, max: 60, step: 5, unit: "%", def: 20 }],
  calc: (S) => { const eff = 1 - S.fr / 100; const dIn = S.h * S.ma; const fIn = S.w / S.ma / eff; const wOut = S.w * S.h, wIn = fIn * dIn; const ama = S.w / fIn; return { eff, dIn, fIn, wOut, wIn, heat: wIn - wOut, ima: S.ma, ama }; },
  draw(g, S, R, t) {
    bg(g);
    const x = 100, y = 400, k = 260 / Math.max(R.wIn, 1);
    const barH = (v) => v * k;
    g.fillStyle = C.effort; g.fillRect(x, y - barH(R.wIn), 110, barH(R.wIn)); label(g, "Work in = F_E × D_E", x + 55, y + 24, { bold: true, size: 13 });
    label(g, f1(R.wIn) + " J", x + 55, y - barH(R.wIn) - 16, { bold: true, color: C.effort });
    g.fillStyle = C.good; g.fillRect(x + 200, y - barH(R.wOut), 110, barH(R.wOut)); label(g, "Work out = F_R × D_R", x + 255, y + 24, { bold: true, size: 13 });
    label(g, f1(R.wOut) + " J", x + 255, y - barH(R.wOut) - 16, { bold: true, color: C.good });
    g.fillStyle = C.bad; g.fillRect(x + 200, y - barH(R.wIn), 110, barH(R.heat)); if (R.heat > 1) label(g, "heat " + f1(R.heat) + " J", x + 255, y - barH(R.wIn) + Math.max(12, barH(R.heat) / 2), { color: "#fff", size: 13 });
    for (let i = 0; i < Math.round(R.heat / 40); i++) { const fx = x + 210 + ((i * 37 + t * 60) % 90), fy = y - barH(R.wIn) - 20 - ((t * 30 + i * 13) % 30); g.fillStyle = "rgba(217,72,15,.5)"; g.beginPath(); g.arc(fx, fy, 3, 0, Math.PI * 2); g.fill(); }
    panel(g, [["F_E (spring scale)", f1(R.fIn) + " N"], ["D_E (rope pulled)", f2(R.dIn) + " m"], ["IMA = D_E ÷ D_R", f2(R.dIn) + " ÷ " + S.h + " = " + R.ima], ["AMA = F_R ÷ F_E", S.w + " ÷ " + f1(R.fIn) + " = " + f2(R.ama)], ["Efficiency = AMA ÷ IMA", Math.round(R.eff * 100) + " %"]], 520, 24, 360);
  },
  steps: [
    { do: "Set IMA = 4 and a 25 % friction loss. Check that AMA = 3 and efficiency = 75 %.", check: (S) => S.ma === 4 && S.fr === 25 },
    { do: "Make a machine that wastes less than 50 J as heat while lifting 400 N by 1.5 m.", check: (S, R) => S.w === 400 && Math.abs(S.h - 1.5) < 1e-6 && R.heat < 50 },
    { do: "Keep friction at 20 % and change only the IMA: try 2 and 8. Does the efficiency change?", check: (S) => S.fr === 20 && (S._seenMA = (S._seenMA || new Set()).add(S.ma)) && S._seenMA.has(2) && S._seenMA.has(8) },
  ],
  quiz: [
    { q: "A machine has IMA = 4. You measure AMA = 3. Its efficiency is…", a: ["75 %", "133 %", "12 %"], ok: 0, why: "Efficiency = AMA ÷ IMA × 100 % = 3 ÷ 4 = 75 %." },
    { q: "Which one is measured with a force sensor or spring scale?", a: ["IMA", "AMA", "Both"], ok: 1, why: "AMA = F_R ÷ F_E uses measured forces. IMA comes from distances (geometry) alone." },
    { q: "Why is efficiency always less than 100 %?", a: ["Friction turns some input work into heat", "The IMA is too small", "Machines make energy"], ok: 0, why: "Work out = work in − losses; no real machine is frictionless." },
  ],
  model: "efficiency",
});
// 19 · cam and follower
def({ id: "cam", motion: "Rotary → reciprocating", level: "advanced", title: "Cam and follower", tag: "Turning into up and down",
  idea: "A cam is a shaped wheel. As it turns, a follower resting on it rises and falls. The cam's shape decides the motion: an off-centre circle gives smooth up-and-down, a pear shape gives a pause then a lift, a snail cam lifts slowly then drops suddenly.",
  formula: "Lift = the cam's longest radius − its shortest radius   ·   one rise and fall per turn (per lobe)",
  examples: "Car engines (opening valves), toys, sewing machines, music boxes, automata.",
  params: [{ k: "shape", label: "Cam shape", type: "choice", options: [["circle", "Off-centre"], ["pear", "Pear"], ["snail", "Snail"], ["heart", "Heart"]], def: "circle" }, { k: "lift", label: "Lift", min: 5, max: 40, step: 1, unit: "mm", def: 20 }, { k: "rpm", label: "Speed", min: 5, max: 60, step: 5, unit: "rpm", def: 20 }],
  calc: (S) => ({ lift: S.lift }),
  draw(g, S, R, t) {
    bg(g);
    const cx = 300, cy = 340, base = 70, k = 3, a = rpmPhase(S.rpm, t) * 0.5, L = S.lift * k;
    const rad = (th) => {
      const u = ((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (S.shape === "circle") return base + L / 2 + (L / 2) * Math.cos(u);
      if (S.shape === "pear") return base + (u < Math.PI * 0.6 || u > Math.PI * 1.4 ? 0 : L * Math.sin(((u - Math.PI * 0.6) / (Math.PI * 0.8)) * Math.PI));
      if (S.shape === "snail") return base + (L * u) / (2 * Math.PI);
      return base + L * (1 - Math.abs(u - Math.PI) / Math.PI);
    };
    g.fillStyle = C.gear2; g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 120; i++) { const th = (i / 120) * Math.PI * 2; const r = rad(th); const px = cx + r * Math.cos(th + a), py = cy + r * Math.sin(th + a); i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#333"; g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.fill();
    // the follower touches the top (angle -π/2 in screen terms)
    const touch = rad(-Math.PI / 2 - a);
    const fy = cy - touch;
    g.fillStyle = C.steel; g.strokeStyle = C.steelD; g.fillRect(cx - 10, fy - 160, 20, 160); g.strokeRect(cx - 10, fy - 160, 20, 160);
    g.fillStyle = "#ccc"; g.fillRect(cx - 40, 40, 80, 14); g.fillRect(cx - 40, 120, 80, 10);
    // the graph of lift against angle
    const gx = 500, gy = 330, gw = 360, gh = 140;
    g.strokeStyle = C.soft; g.lineWidth = 1; g.strokeRect(gx, gy - gh, gw, gh);
    g.strokeStyle = C.effort; g.lineWidth = 2.5; g.beginPath();
    for (let i = 0; i <= 120; i++) { const th = (i / 120) * Math.PI * 2; const v = rad(-Math.PI / 2 - th) - base; const px = gx + (i / 120) * gw, py = gy - (v / Math.max(1, L)) * (gh - 10); i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
    const cur = ((a % (2 * Math.PI)) / (2 * Math.PI)) * gw; g.fillStyle = C.bad; g.beginPath(); g.arc(gx + cur, gy - ((touch - base) / Math.max(1, L)) * (gh - 10), 5, 0, Math.PI * 2); g.fill();
    label(g, "follower lift over one turn", gx + gw / 2, gy + 20, { size: 13, color: C.soft });
    panel(g, [["Lift", S.lift + " mm"], ["Rises per turn", "1"]], 640, 24);
  },
  steps: [
    { do: "Pick the snail cam. Watch the graph: the follower rises slowly, then drops suddenly.", check: (S) => S.shape === "snail" },
    { do: "Make a smooth up-and-down of exactly 30 mm.", check: (S) => S.shape === "circle" && S.lift === 30 },
    { do: "Pick the cam that waits (stays still) for part of the turn.", check: (S) => S.shape === "pear" },
  ],
  quiz: { q: "What does a cam do?", a: ["Changes turning into a back-and-forth (reciprocating) motion", "Makes the shaft turn faster", "Stores energy like a spring"], ok: 0, why: "The follower rides the cam's edge, turning rotation into up-and-down motion shaped by the cam's outline." },
  model: "cam",
});
// 20 · crank and slider
def({ id: "crank", motion: "Rotary ↔ reciprocating", level: "advanced", title: "Crank and slider", tag: "Piston motion",
  idea: "A crank turns in a circle and a connecting rod joins it to a slider (a piston). The slider moves back and forth. The stroke (how far it slides) is twice the crank radius. It works both ways: in an engine, the piston pushes the crank round.",
  formula: "Stroke = 2 × crank radius   ·   the rod must be longer than the crank",
  examples: "Car engines, steam trains, sewing machines, pumps, jigsaws.",
  params: [{ k: "r", label: "Crank radius", min: 10, max: 60, step: 1, unit: "mm", def: 30 }, { k: "l", label: "Connecting rod length", min: 20, max: 200, step: 5, unit: "mm", def: 100 }, { k: "rpm", label: "Speed", min: 10, max: 120, step: 5, unit: "rpm", def: 30 }],
  calc: (S) => ({ stroke: 2 * S.r, ok: S.l > S.r * 1.2 }),
  draw(g, S, R, t) {
    bg(g);
    const k = 2.4, cx = 220, cy = 270, r = S.r * k, l = S.l * k, a = rpmPhase(S.rpm, t) * 0.5;
    const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a);
    const ok = R.ok;
    const sx = ok ? px + Math.sqrt(Math.max(0, l * l - (py - cy) ** 2)) : px + l;
    g.strokeStyle = "#c9d1de"; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    g.fillStyle = "#dde3ec"; g.fillRect(cx + l - r - 40, cy - 46, 2 * r + 160, 92); g.strokeStyle = C.steelD; g.strokeRect(cx + l - r - 40, cy - 46, 2 * r + 160, 92);
    beam(g, cx, cy, px, py, 16);
    if (ok) { beam(g, px, py, sx, cy, 12); block(g, sx + 40, cy + 36, 80, 72, "piston", C.gear2, "#2c5aa0"); }
    else label(g, "The rod is too short: it jams!", 560, 120, { color: C.bad, bold: true, size: 18 });
    g.fillStyle = "#333"; g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(px, py, 5, 0, Math.PI * 2); g.fill();
    panel(g, [["Stroke", R.stroke + " mm"], ["Works?", ok ? "yes" : "no, rod too short", ok ? C.good : C.bad]], 640, 400);
  },
  steps: [
    { do: "Make a stroke of exactly 60 mm.", check: (S, R) => R.stroke === 60 && R.ok },
    { do: "Make the rod too short and see it jam. Then fix it.", check: (S, R) => (S._jammed = S._jammed || !R.ok) && R.ok },
  ],
  quiz: { q: "A crank has a 25 mm radius. How far does the piston travel each stroke?", a: ["25 mm", "50 mm", "12.5 mm"], ok: 1, why: "The crank pin goes from one side of the circle to the other: 2 × 25 = 50 mm." },
  model: "crank",
});
// 21 · worm gear
def({ id: "worm", motion: "Rotary → slow rotary at 90°", level: "expert", title: "Worm and wheel", tag: "Huge reduction, holds itself",
  idea: "A worm is a screw that meshes with a gear (the worm wheel). Each turn of a single-start worm moves the wheel just ONE tooth, so a 40-tooth wheel gives 40 : 1 in one step. The wheel usually can't turn the worm back: it is self-locking, which holds loads safely.",
  formula: "Ratio = wheel teeth ÷ worm starts   ·   usually self-locking",
  examples: "Guitar tuning pegs, gates, lifts, conveyor drives, steering boxes.",
  params: [{ k: "starts", label: "Worm starts (threads)", min: 1, max: 4, step: 1, unit: "", def: 1 }, { k: "teeth", label: "Worm wheel teeth", min: 10, max: 80, step: 1, unit: "", def: 40 }, { k: "rpm", label: "Worm speed", min: 100, max: 3000, step: 100, unit: "rpm", def: 1200 }, { k: "back", label: "Try to turn the wheel by hand", type: "toggle", def: 0 }],
  calc: (S) => ({ ratio: S.teeth / S.starts, out: (S.rpm * S.starts) / S.teeth, locks: S.starts <= 2 }),
  draw(g, S, R, t) {
    bg(g);
    const cx = 450, cy = 210, rw = Math.min(150, S.teeth * 2.6), a = S.back ? 0 : t * 0.4 * (R.out / 30);
    gearShape(g, cx, cy, rw, S.teeth, a, C.gear2);
    const wy = cy + rw + 40, wa = S.back ? 0 : t * 6;
    g.fillStyle = C.steel; g.strokeStyle = C.steelD; g.lineWidth = 2; g.fillRect(cx - 170, wy - 24, 340, 48); g.strokeRect(cx - 170, wy - 24, 340, 48);
    const pitch = 26;
    for (let s = 0; s < S.starts; s++) for (let x = cx - 170 + ((wa * pitch) / (2 * Math.PI) + (s * pitch) / S.starts) % pitch; x < cx + 170; x += pitch) { g.beginPath(); g.moveTo(x, wy - 24); g.lineTo(x + 12, wy + 24); g.stroke(); }
    if (S.back) {
      arrow(g, cx + rw + 40, cy - 60, cx + rw + 40, cy + 40, C.bad, 5, "push");
      label(g, R.locks ? "It won't budge: self-locking" : "It turns the worm back (not self-locking)", cx, 40, { bold: true, color: R.locks ? C.good : C.bad, size: 17 });
    }
    panel(g, [["Ratio", R.ratio + " : 1"], ["Wheel speed", f2(R.out) + " rpm"], ["Self-locking", R.locks ? "yes" : "no"]], 640, 380);
  },
  steps: [
    { do: "Make a 40 : 1 reduction.", check: (S, R) => Math.abs(R.ratio - 40) < 1e-6 },
    { do: "Turn the wheel by hand (the toggle). Can the wheel drive the worm?", check: (S) => !!S.back },
    { do: "Get the wheel to 20 rpm from a 1200 rpm motor.", check: (S, R) => S.rpm === 1200 && Math.abs(R.out - 20) < 1e-6 && !S.back },
  ],
  quiz: { q: "Why are worm gears used in lifts and gates?", a: ["They are the fastest gears", "They give a big reduction and hold the load without a brake", "They are made of plastic"], ok: 1, why: "A big ratio in one step, and the wheel can't drive the worm back, so the load stays put." },
  model: "worm",
});
// 22 · four-bar linkage
def({ id: "linkage", motion: "Rotary → oscillating", level: "expert", title: "Four-bar linkage", tag: "Making shaped motion",
  idea: "Four bars joined in a loop, one fixed, make a linkage. If the shortest bar (the crank) can go all the way round, it drives the opposite bar (the rocker) back and forth. Grashof's rule: shortest + longest ≤ the other two for a full-turning crank. A point on the middle bar traces a curve used in wipers, pumps and walking machines.",
  formula: "Grashof: s + l ≤ p + q  →  the shortest link can turn fully",
  examples: "Windscreen wipers, bike suspension, pump jacks, folding chairs, robot legs.",
  params: [{ k: "a", label: "Crank (driven bar)", min: 10, max: 120, step: 5, unit: "mm", def: 40 }, { k: "b", label: "Coupler (middle bar)", min: 40, max: 200, step: 5, unit: "mm", def: 120 }, { k: "c", label: "Rocker", min: 40, max: 200, step: 5, unit: "mm", def: 100 }, { k: "d", label: "Ground (fixed)", min: 40, max: 200, step: 5, unit: "mm", def: 140 }, { k: "trace", label: "Draw the coupler point's path", type: "toggle", def: 1 }],
  calc: (S) => { const L = [S.a, S.b, S.c, S.d].sort((x, y) => x - y); const gr = L[0] + L[3] <= L[1] + L[2]; return { grashof: gr, crankRocker: gr && S.a === L[0] }; },
  draw(g, S, R, t) {
    bg(g);
    const k = 1.9, ox = 260, oy = 330, A = [ox, oy], D = [ox + S.d * k, oy];
    const solve = (th) => {
      const B = [A[0] + S.a * k * Math.cos(th), A[1] - S.a * k * Math.sin(th)];
      const dx = D[0] - B[0], dy = D[1] - B[1], dd = Math.hypot(dx, dy), b = S.b * k, c = S.c * k;
      if (dd > b + c || dd < Math.abs(b - c)) return null;
      const x = (b * b - c * c + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, b * b - x * x));
      const Cp = [B[0] + (dx * x) / dd - (dy * h) / dd, B[1] + (dy * x) / dd + (dx * h) / dd];
      return { B, C: Cp, P: [(B[0] + Cp[0]) / 2 - (Cp[1] - B[1]) * 0.3, (B[1] + Cp[1]) / 2 + (Cp[0] - B[0]) * 0.3] };
    };
    if (S.trace) { g.strokeStyle = "rgba(201,107,217,.7)"; g.lineWidth = 2; g.beginPath(); let st = false; for (let i = 0; i <= 180; i++) { const s = solve((i / 180) * Math.PI * 2); if (!s) { st = false; continue; } st ? g.lineTo(...s.P) : g.moveTo(...s.P); st = true; } g.stroke(); }
    // the crank turns while it can; otherwise rocks between its limits
    let th = t * 1.2, s = solve(th);
    if (!s) { const ok = []; for (let i = 0; i < 360; i++) if (solve((i * Math.PI) / 180)) ok.push(i); if (ok.length) { const lo = ok[0], hi = ok[ok.length - 1]; const u = (Math.sin(t * 1.2) + 1) / 2; th = ((lo + (hi - lo) * u) * Math.PI) / 180; s = solve(th); } }
    g.fillStyle = "#c9d1de"; g.fillRect(A[0] - 20, A[1] + 10, D[0] - A[0] + 40, 12);
    if (s) { beam(g, A[0], A[1], s.B[0], s.B[1], 12); beam(g, s.B[0], s.B[1], s.C[0], s.C[1], 12); beam(g, D[0], D[1], s.C[0], s.C[1], 12); g.fillStyle = C.gear4; g.beginPath(); g.arc(s.P[0], s.P[1], 7, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.gear4; g.lineWidth = 2; g.beginPath(); g.moveTo(s.B[0], s.B[1]); g.lineTo(...s.P); g.lineTo(s.C[0], s.C[1]); g.stroke(); }
    else label(g, "These bars can't join up: change the lengths", 450, 120, { bold: true, color: C.bad });
    for (const p of [A, D]) { fulcrum(g, p[0], p[1], 26); }
    panel(g, [["Grashof (full-turning link)", R.grashof ? "yes" : "no", R.grashof ? C.good : C.bad], ["Type", R.crankRocker ? "crank-rocker" : R.grashof ? "other Grashof" : "triple rocker"]], 600, 24, 280);
  },
  steps: [
    { do: "Make a crank-rocker: the crank (driven bar) must be the shortest and turn all the way round.", check: (S, R) => R.crankRocker },
    { do: "Break Grashof's rule so no bar can turn fully (a triple rocker).", check: (S, R) => !R.grashof },
    { do: "Make a crank-rocker again with the ground bar at 160 mm or more.", check: (S, R) => R.crankRocker && S.d >= 160 },
  ],
  quiz: { q: "Bars of 30, 90, 100 and 110 mm. Can the 30 mm bar turn all the way round (when it's the crank)?", a: ["Yes: 30 + 110 ≤ 90 + 100", "No: 30 + 110 is more than 90 + 100", "Only if it's the ground"], ok: 0, why: "Shortest + longest = 140; the other two = 190. 140 ≤ 190, so it's Grashof, and the shortest bar as the crank turns fully." },
  model: "linkage",
});
// 23 · planetary gears
def({ id: "planetary", level: "expert", title: "Planetary gear set", tag: "Sun, planets and ring",
  idea: "A sun gear in the middle, planet gears round it on a carrier, and a ring gear outside. Hold one part still, drive another, and the third is the output. Different choices give different ratios, all in a compact, strong package.",
  formula: "Ring = sun + 2 × planet teeth   ·   ring held: carrier ratio = 1 + ring ÷ sun",
  examples: "Automatic car gearboxes, electric screwdrivers, bike hub gears, robot joints, wind turbines.",
  params: [{ k: "zs", label: "Sun teeth", min: 10, max: 40, step: 2, unit: "", def: 20 }, { k: "zp", label: "Planet teeth", min: 10, max: 40, step: 2, unit: "", def: 20 }, { k: "hold", label: "Held still", type: "choice", options: [["ring", "Ring"], ["carrier", "Carrier"], ["sun", "Sun"]], def: "ring" }],
  calc: (S) => {
    const zr = S.zs + 2 * S.zp;
    // input: sun (or ring when the sun is held); output: the third member
    let ratio, out, input;
    if (S.hold === "ring") { input = "sun"; out = "carrier"; ratio = 1 + zr / S.zs; }
    else if (S.hold === "carrier") { input = "sun"; out = "ring (backwards)"; ratio = -zr / S.zs; }
    else { input = "ring"; out = "carrier"; ratio = 1 + S.zs / zr; }
    return { zr, ratio, out, input };
  },
  draw(g, S, R, t) {
    bg(g);
    const m = 3.2, cx = 330, cy = 270, rs = (S.zs * m) / 2, rp = (S.zp * m) / 2, rr = (R.zr * m) / 2;
    const w = t * 0.8; // the input's angle
    let as = 0, ac = 0, ar = 0;
    if (S.hold === "ring") { as = w; ac = w / R.ratio; }
    else if (S.hold === "carrier") { as = w; ar = w / R.ratio; }
    else { ar = w; ac = w / R.ratio; }
    // the planets turn on the carrier: their own angle from the sun and ring
    const ap = (as - ac) * (-S.zs / S.zp) + ac;
    g.fillStyle = "#cfd6e2"; g.beginPath(); g.arc(cx, cy, rr + 30, 0, Math.PI * 2); g.fill();
    gearShape(g, cx, cy, rr + 10, R.zr, ar, "#e9edf3");
    g.fillStyle = "#f7f9fc"; g.beginPath(); g.arc(cx, cy, rr - 2, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 3; k++) { const a = ac + (k * Math.PI * 2) / 3; gearShape(g, cx + (rs + rp) * Math.cos(a), cy + (rs + rp) * Math.sin(a), rp, S.zp, ap + Math.PI / S.zp, C.gear3); }
    g.strokeStyle = "rgba(201,107,217,.85)"; g.lineWidth = 8; for (let k = 0; k < 3; k++) { const a = ac + (k * Math.PI * 2) / 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + (rs + rp) * Math.cos(a), cy + (rs + rp) * Math.sin(a)); g.stroke(); }
    gearShape(g, cx, cy, rs, S.zs, as, C.gear1);
    label(g, "held: " + S.hold, cx, cy + rr + 50, { bold: true, color: C.bad });
    panel(g, [["Ring teeth", String(R.zr)], ["Input", R.input], ["Output", R.out], ["Ratio", f2(Math.abs(R.ratio)) + " : 1"]], 620, 24, 260);
  },
  steps: [
    { do: "Hold the ring. Make a ratio of exactly 4 : 1 (sun in, carrier out).", check: (S, R) => S.hold === "ring" && Math.abs(R.ratio - 4) < 1e-6 },
    { do: "Hold the carrier. Which way does the ring turn compared with the sun?", check: (S) => S.hold === "carrier" },
    { do: "Hold the sun and drive the ring: get a ratio between 1 and 1.5.", check: (S, R) => S.hold === "sun" && R.ratio > 1 && R.ratio < 1.5 },
  ],
  quiz: { q: "Sun 20 teeth, ring 60 teeth, ring held. Sun in, carrier out: the ratio is…", a: ["3 : 1", "4 : 1", "2 : 1"], ok: 1, why: "1 + ring ÷ sun = 1 + 60 ÷ 20 = 4." },
  build: "planet",
  model: "planetary",
});
// 24 · ratchet and pawl
def({ id: "ratchet", motion: "Rotary → one way only", level: "expert", title: "Ratchet and pawl", tag: "One way only",
  idea: "A ratchet is a gear with slanted teeth. A pawl (a hinged catch, pushed by a spring) slides over the teeth one way and catches them the other way. So the wheel can turn forward but not back. More teeth means smaller steps (finer holding).",
  formula: "Step = 360° ÷ teeth   ·   it turns one way only",
  examples: "Socket wrenches, cable ties, winches, bike freewheels, clocks, roller coaster lifts.",
  params: [{ k: "teeth", label: "Ratchet teeth", min: 6, max: 40, step: 1, unit: "", def: 12 }, { k: "dir", label: "Turn", type: "choice", options: [["fwd", "Forward"], ["back", "Backward"]], def: "fwd" }, { k: "spring", label: "Pawl spring", type: "toggle", def: 1 }],
  calc: (S) => ({ step: 360 / S.teeth, blocked: S.dir === "back" && !!S.spring }),
  draw(g, S, R, t) {
    bg(g);
    const cx = 380, cy = 280, r = 140, n = S.teeth;
    let a;
    if (S.dir === "fwd") a = t * 0.9;
    else if (!S.spring) a = -t * 0.9;
    else a = -((Math.PI * 2) / n) * 0.15 * Math.abs(Math.sin(t * 4)); // tries, and stops
    g.fillStyle = C.gear1; g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i < n; i++) { const a0 = a + (i * Math.PI * 2) / n, a1 = a + ((i + 1) * Math.PI * 2) / n; g.lineTo(cx + (r - 26) * Math.cos(a0), cy + (r - 26) * Math.sin(a0)); g.lineTo(cx + r * Math.cos(a1 - 0.02), cy + r * Math.sin(a1 - 0.02)); g.lineTo(cx + (r - 26) * Math.cos(a1), cy + (r - 26) * Math.sin(a1)); }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#333"; g.beginPath(); g.arc(cx, cy, 10, 0, Math.PI * 2); g.fill();
    // the pawl, at the top right, bumping as teeth pass
    const step = (Math.PI * 2) / n, ph = (((a % step) + step) % step) / step;
    const bump = S.spring ? (S.dir === "fwd" ? ph * 20 : 0) : 30;
    const px = cx + r + 70, py = cy - r + 10;
    g.strokeStyle = C.steelD; g.lineWidth = 12; g.lineCap = "round"; g.beginPath(); g.moveTo(px, py - 60); g.lineTo(cx + r * 0.72 + bump * 0.4, cy - r * 0.7 - bump); g.stroke(); g.lineCap = "butt";
    g.fillStyle = "#333"; g.beginPath(); g.arc(px, py - 60, 7, 0, Math.PI * 2); g.fill();
    if (S.spring) { g.strokeStyle = C.good; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(px + 30 + (i % 2 ? 8 : -8), py - 100 + i * 5); g.stroke(); }
    label(g, R.blocked ? "Blocked: the pawl catches a tooth" : S.dir === "back" ? "No spring: the pawl lifts and it slips back!" : "Clicks forward, one tooth at a time", 450, 40, { bold: true, size: 17, color: R.blocked ? C.good : S.dir === "back" ? C.bad : C.ink });
    panel(g, [["Step per click", f1(R.step) + "°"], ["Clicks per turn", String(S.teeth)]], 640, 420);
  },
  steps: [
    { do: "Try turning it backwards. What stops it?", check: (S, R) => R.blocked },
    { do: "Take the spring off and turn backwards. Why is the spring important?", check: (S) => !S.spring && S.dir === "back" },
    { do: "Make a ratchet that clicks every 10°.", check: (S, R) => Math.abs(R.step - 10) < 1e-6 && S.spring },
  ],
  quiz: { q: "A socket wrench has a 72-tooth ratchet. Each click turns the bolt…", a: ["5°", "10°", "72°"], ok: 0, why: "360° ÷ 72 = 5°: lots of teeth let you work in a tight space with small swings." },
  model: "ratchet",
});
// motion conversion
def({ id: "motion", level: "expert", title: "Motion conversion", tag: "Rotary, linear, reciprocating, oscillating",
  idea: "Machines often link sub-assemblies to change one type of motion into another. Rotary motion turns round and round; linear motion goes one way in a straight line; reciprocating motion goes back and forth in a straight line; oscillating motion swings back and forth along an arc. Pick each mechanism and see what it turns rotary motion into.",
  formula: "Rack and pinion: rotary → linear   ·   Bevel: rotary → rotary at 90°   ·   Worm: rotary → slow rotary at 90°, self-locking   ·   Cam: rotary → reciprocating   ·   Crank and slider: rotary ↔ reciprocating   ·   Four-bar: rotary → oscillating",
  examples: "Car steering, engine valves, pistons, windscreen wipers, VEX linear slides, lifts.",
  params: [{ k: "mech", label: "Mechanism", type: "choice", options: [["rack", "Rack and pinion"], ["bevel", "Bevel gears"], ["worm", "Worm and wheel"], ["cam", "Cam and follower"], ["crank", "Crank and slider"], ["linkage", "Four-bar linkage"]], def: "rack" }],
  calc: (S) => ({ ...(MOTION_TYPES[S.mech] || {}) }),
  draw(g, S, R, t) {
    const sub = P.find((q) => q.id === S.mech);
    if (!sub) return;
    const SS = (S._sub && S._sub.id === sub.id) ? S._sub.S : (S._sub = { id: sub.id, S: freshState(sub) }).S;
    g.save(); g.translate(45, 0); g.scale(0.9, 0.86); sub.draw(g, SS, sub.calc(SS), t); g.restore();
    g.fillStyle = "#f7f9fc"; g.fillRect(0, 447, 900, 73); g.fillStyle = "#1b232d"; g.fillRect(0, 447, 900, 73);
    label(g, "Input: " + R.in, 230, 483, { bold: true, size: 20, color: "#ffd66b" });
    label(g, "→", 450, 483, { bold: true, size: 26, color: "#fff" });
    label(g, "Output: " + R.out, 670, 483, { bold: true, size: 20, color: "#7fd1a0" });
  },
  steps: [
    { do: "Find a mechanism that turns rotary motion into linear motion (like car steering or a linear slide).", check: (S) => S.mech === "rack" },
    { do: "Find one that makes programmed reciprocating motion, shaped by its outline (like an engine valve).", check: (S) => S.mech === "cam" },
    { do: "Find one that makes oscillating motion (rocking along an arc, like a wiper).", check: (S) => S.mech === "linkage" },
    { do: "Turn rotation through 90° with a huge reduction that holds its load (self-locking).", check: (S) => S.mech === "worm" },
    { do: "Turn a piston's back-and-forth into continuous rotation (an engine).", check: (S) => S.mech === "crank" },
  ],
  quiz: [
    { q: "A windscreen wiper rocks back and forth, driven by a motor that turns all the way round. Which mechanism?", a: ["Four-bar linkage (crank-rocker)", "Rack and pinion", "Bevel gears"], ok: 0, why: "A crank-rocker turns full rotation into oscillation." },
    { q: "Which mechanism converts rotary motion into linear motion?", a: ["Rack and pinion", "Worm and wheel", "Bevel gears"], ok: 0, why: "Turning the pinion slides the rack in a straight line." },
  ],
});
// 25 · compound machine
def({ id: "compound", level: "expert", title: "Compound machine", tag: "Machines working together",
  idea: "Most real machines are several simple machines in a row. Their mechanical advantages MULTIPLY. A hand crank (a wheel and axle) drives a gear train, which turns a winch drum, which pulls a rope through a pulley block. A small hand can lift a car.",
  formula: "Total MA = MA₁ × MA₂ × MA₃ × …   ·   effort = load ÷ total MA ÷ efficiency",
  examples: "Cranes, bicycles, cars, clocks, can openers, printers: almost every machine.",
  params: [{ k: "crank", label: "Crank handle radius", min: 10, max: 40, step: 1, unit: "cm", def: 20 }, { k: "drum", label: "Winch drum radius", min: 2, max: 10, step: 1, unit: "cm", def: 5 }, { k: "gear", label: "Gear ratio", min: 1, max: 20, step: 1, unit: ": 1", def: 5 }, { k: "ropes", label: "Pulley ropes", min: 1, max: 4, step: 1, unit: "", def: 2 }, { k: "load", label: "Load", min: 500, max: 10000, step: 500, unit: "N", def: 2000 }, { k: "eff", label: "Overall efficiency", min: 0.5, max: 1, step: 0.05, unit: "", def: 0.8 }],
  calc: (S) => { const ma1 = S.crank / S.drum, ma = ma1 * S.gear * S.ropes; return { ma1, ma, need: S.load / ma / S.eff }; },
  draw(g, S, R, t) {
    bg(g); ground(g);
    const a = t * 1.5;
    // crank
    wheel(g, 120, 140, S.crank * 2.2, a, "#e9edf3", C.steelD, 1);
    g.strokeStyle = C.woodD; g.lineWidth = 8; g.beginPath(); g.moveTo(120, 140); g.lineTo(120 + Math.cos(a) * S.crank * 2.2, 140 + Math.sin(a) * S.crank * 2.2); g.stroke();
    // gears
    const r1 = 26, r2 = 26 * Math.min(S.gear, 6);
    gearShape(g, 230, 140, r1, 10, a, C.gear1); gearShape(g, 230 + r1 + r2, 140, r2, Math.round(10 * Math.min(S.gear, 6)), -a / S.gear, C.gear2);
    // drum and rope down to the pulley block
    const dx = 230 + r1 + r2 + r2 + 60;
    wheel(g, dx, 140, Math.max(10, S.drum * 4), -a / S.gear, C.wood, C.woodD, 3);
    const py = 330 + 15 * Math.sin(t * 0.5);
    for (let i = 0; i < S.ropes; i++) rope(g, [[dx + 30 + i * 14, i === 0 ? 140 : 40], [dx + 30 + i * 14, py]]);
    block(g, dx + 30 + (S.ropes - 1) * 7, py + 70, 110, 60, S.load + " N");
    label(g, "crank", 120, 230, { color: C.soft }); label(g, "gears", 230 + r1, 230 + (r2 > 60 ? r2 - 60 : 0), { color: C.soft }); label(g, "winch", dx, 200, { color: C.soft });
    panel(g, [["Crank ÷ drum MA", f2(R.ma1)], ["Gear MA", String(S.gear)], ["Pulley MA", String(S.ropes)], ["Total MA", f1(R.ma)], ["Effort on the crank", f1(R.need) + " N"]], 640, 24);
  },
  steps: [
    { do: "Lift 2000 N with 20 N or less on the crank (efficiency 0.8).", check: (S, R) => S.load === 2000 && Math.abs(S.eff - 0.8) < 1e-6 && R.need <= 20 },
    { do: "Lift a 10 000 N car with 25 N or less, using no more than 2 pulley ropes.", check: (S, R) => S.load === 10000 && S.ropes <= 2 && R.need <= 25 },
  ],
  quiz: { q: "A machine is a 4 : 1 lever followed by a 5 : 1 gear train. The total MA is…", a: ["9", "20", "1.25"], ok: 1, why: "Mechanical advantages multiply: 4 × 5 = 20." },
  build: "winch",
  model: "compound",
});

export const MOTION_TYPES = { rack: { in: "rotary", out: "linear" }, bevel: { in: "rotary", out: "rotary, turned 90°" }, worm: { in: "rotary", out: "slow rotary at 90° (self-locking)" }, cam: { in: "rotary", out: "reciprocating" }, crank: { in: "rotary", out: "reciprocating (and back)" }, linkage: { in: "rotary", out: "oscillating" } };
export const FAMILIES = { lever: "Lever family", incline: "Inclined plane family" };
export const PRINCIPLES = P;
export const byId = (id) => P.find((p) => p.id === id);
export function freshState(p) { const S = {}; for (const q of p.params) S[q.k] = q.def; return S; }

// ------------------------------------------------------------------ practice tutorials
// Each reuses a principle's simulator (base) with new goals: { id, level, base, title, tag, idea, set?, steps, quiz }
export const PRACTICE = [
  // Easy
  { id: "x-lever-lab", level: "easy", base: "lever1", title: "Lever lab: balance the moments", tag: "Static equilibrium practice",
    idea: "A balanced lever is in static equilibrium: the clockwise and counterclockwise moments are equal (d_E × F_E = d_R × F_R). Work out each answer on paper first, then check it in the simulator.",
    set: { fr: 200, dr: 30, de: 50, fe: 60, loss: 0 },
    steps: [
      { do: "F_R = 200 N at d_R = 30 cm, F_E = 60 N. Find d_E that balances it.", check: (S, R) => S.fr === 200 && S.dr === 30 && S.fe === 60 && S.loss === 0 && R.bal },
      { do: "Balance it with d_E = d_R. What must F_E be?", check: (S, R) => S.de === S.dr && S.loss === 0 && R.bal },
      { do: "F_R = 300 N at d_R = 20 cm and d_E = 120 cm. Set the F_E that balances it.", check: (S, R) => S.fr === 300 && S.dr === 20 && S.de === 120 && S.loss === 0 && R.bal },
    ],
    quiz: { q: "A moment of 30 N·m comes from a 60 N force at what distance?", a: ["0.5 m", "2 m", "1800 m"], ok: 0, why: "τ = d × F, so d = τ ÷ F = 30 ÷ 60 = 0.5 m." } },
  { id: "x-pulley-compare", level: "easy", base: "tackle", title: "Pulley systems compared", tag: "Count the supporting strands",
    idea: "Fixed pulley, movable pulley, block and tackle: the IMA of each is the number of rope strands that hold up the load. Build each one and compare the effort.",
    set: { load: 800, n: 1, e: 1 },
    steps: [
      { do: "A single fixed pulley: 1 supporting strand. Lift 800 N.", check: (S) => S.n === 1 && S.load === 800 },
      { do: "Two strands (a movable pulley): F_E should be 400 N.", check: (S, R) => S.n === 2 && S.load === 800 && Math.abs(R.need - 400) < 0.5 },
      { do: "Lift the 800 N load with exactly 200 N (perfect pulleys).", check: (S, R) => S.load === 800 && S.e === 1 && Math.abs(R.need - 200) < 0.5 },
    ],
    quiz: { q: "A pulley system has 3 supporting strands. Its IMA is…", a: ["3", "6", "1.5"], ok: 0, why: "IMA = number of supporting strands." } },
  { id: "x-ramp-design", level: "easy", base: "incline", title: "Design a wheelchair ramp", tag: "A gentle 1 : 12 slope",
    idea: "Accessible ramps are gentle: about 1 unit of rise for every 12 units of length, so the IMA is about 12. Design one and work out the push a helper needs.",
    set: { w: 800, h: 0.5, l: 2, mu: 0, push: 100 },
    steps: [
      { do: "A 0.5 m rise: make the ramp long enough for an IMA of 12.", check: (S, R) => S.h === 0.5 && Math.abs(R.ima - 12) < 0.05 },
      { do: "Add rolling friction of 0.05. Push the 800 N chair up with the smallest push that works (to the nearest 10 N).", check: (S, R) => S.w === 800 && Math.abs(S.mu - 0.05) < 1e-6 && Math.abs(R.ima - 12) < 0.05 && R.ok && S.push < R.need + 10 },
    ],
    quiz: { q: "A ramp rises 0.75 m. For an IMA of 12, how long must it be?", a: ["9 m", "16 m", "0.06 m"], ok: 0, why: "IMA = L ÷ H, so L = 12 × 0.75 = 9 m." } },
  { id: "x-wheel-steer", level: "easy", base: "wheelaxle", title: "Steering wheel vs. car wheel", tag: "Force or speed",
    idea: "A steering wheel puts your effort on the wheel to gain force. A car's driven wheel gets its effort at the axle to gain speed. Set up each one.",
    set: { on: "wheel", R: 20, r: 5, load: 200, loss: 0 },
    steps: [
      { do: "Steering wheel: effort on the wheel, IMA of 10.", check: (S, R) => R.onW && Math.abs(R.ima - 10) < 1e-6 },
      { do: "Car wheel: effort on the axle, and the rim moves 10 times as far as the axle's surface.", check: (S, R) => !R.onW && Math.abs(R.travel - 10) < 1e-6 },
    ],
    quiz: { q: "A wheel has a 30 cm diameter on a 3 cm axle. Effort on the wheel: IMA =", a: ["10", "0.1", "90"], ok: 0, why: "IMA = d_wheel ÷ d_axle = 30 ÷ 3 = 10." } },
  { id: "x-wedge-tools", level: "easy", base: "wedge", title: "Knife, axe and splitting maul", tag: "Choosing a wedge",
    idea: "A knife is a long, thin wedge (big IMA, cuts easily). A splitting maul is short and fat (small IMA) but strong and pushes the wood far apart. Model each tool.",
    set: { len: 10, th: 5, push: 100, mu: 0.3 },
    steps: [
      { do: "A knife: make the IMA 10 or more.", check: (S, R) => R.ima >= 10 },
      { do: "A splitting maul: thickness 8 cm or more, length 15 cm or less.", check: (S) => S.th >= 8 && S.len <= 15 },
      { do: "Make the knife sharp AND slippery: IMA 10 or more with an efficiency over 50 %.", check: (S, R) => R.ima >= 10 && R.eff > 0.5 },
    ],
    quiz: { q: "Sharpening a knife makes its edge thinner. Its IMA…", a: ["goes up", "goes down", "stays the same"], ok: 0, why: "IMA = L ÷ T: a thinner T means a bigger IMA." } },
  // Proficient
  { id: "x-screw-vise", level: "proficient", base: "screw", title: "Design a bench vise", tag: "TPI, C and IMA",
    idea: "A bench vise is a screw turned by a handle. Choose the thread and handle so a student can clamp hard with a gentle push, even with lots of friction.",
    set: { load: 10000, tpi: 8, d: 6, eff: 1 },
    steps: [
      { do: "Use an 8 TPI thread (pitch 1/8 in = 0.125 in) and a 10 in handle circle. Note the IMA.", check: (S) => S.tpi === 8 && S.d === 10 },
      { do: "Friction is high in a vise: efficiency 0.25. Clamp with 10 000 N using F_E of 160 N or less.", check: (S, R) => S.eff <= 0.25 + 1e-9 && S.load === 10000 && R.need <= 160 },
    ],
    quiz: { q: "What is the pitch of an 8 TPI screw?", a: ["0.125 in", "8 in", "0.8 in"], ok: 0, why: "pitch = 1 ÷ TPI = 1/8 in = 0.125 in." } },
  { id: "x-gear-robot", level: "proficient", base: "gears", title: "Robot drive: speed or torque?", tag: "Gearing a robot",
    idea: "A robot arm needs torque to lift; a drive base for a race needs speed. Gear each one using GR = n_out ÷ n_in.",
    set: { z1: 12, z2: 12, rpm: 100, tin: 1 },
    steps: [
      { do: "Arm: get τ_out = 5 N·m from τ_in = 1 N·m.", check: (S, R) => S.tin === 1 && Math.abs(R.tout - 5) < 1e-6 },
      { do: "Racer: make the output turn twice as fast as the motor.", check: (S, R) => Math.abs(R.ratio - 0.5) < 1e-6 },
      { do: "Direct drive: GR = 1 with 24-tooth gears.", check: (S) => S.z1 === 24 && S.z2 === 24 },
    ],
    quiz: { q: "Your robot arm can't lift its load. What gear change helps?", a: ["A bigger GR (small driver, big driven gear)", "A smaller GR", "Swap the motor's direction"], ok: 0, why: "GR = τ_out ÷ τ_in: a bigger GR multiplies torque (and lowers speed)." } },
  { id: "x-train-clock", level: "proficient", base: "train", title: "Clock gear train", tag: "Big ratios, small space",
    idea: "A clock's hour hand turns 12 times slower than its minute hand. A compound train makes that ratio with small gears.",
    set: { a: 10, b: 30, c: 10, d: 30, rpm: 60 },
    steps: [
      { do: "Make GR_total = 12 (minute hand to hour hand).", check: (S, R) => Math.abs(R.total - 12) < 1e-6 },
      { do: "Make GR_total = 36 with gears of 10 teeth or more.", check: (S, R) => Math.abs(R.total - 36) < 1e-6 && Math.min(S.a, S.b, S.c, S.d) >= 10 },
    ],
    quiz: { q: "Pairs of 10 : 30 and 10 : 40 teeth make a total GR of…", a: ["12", "7", "70"], ok: 0, why: "GR_total = (30 ÷ 10) × (40 ÷ 10) = 3 × 4 = 12." } },
  { id: "x-bike-gears", level: "proficient", base: "chain", title: "Bike gearing lab", tag: "Cadence, gear and speed",
    idea: "Riders keep their pedalling speed (cadence) steady and change gear instead. Find gears for racing and for climbing.",
    set: { drive: "chain", front: 34, rear: 28, cad: 70, wheel: 680 },
    steps: [
      { do: "Race: reach 40 km/h or faster at a 90 rpm cadence.", check: (S, R) => S.drive === "chain" && S.cad === 90 && R.kmh >= 40 },
      { do: "Make GR exactly 1: the wheel turns at the pedals' speed.", check: (S) => S.drive === "chain" && S.front === S.rear },
    ],
    quiz: { q: "Front 44 teeth, rear 22 teeth. GR = n_out ÷ n_in =", a: ["0.5 (the wheel turns twice per pedal turn)", "2 (the wheel turns half as fast)", "1"], ok: 0, why: "GR = 22 ÷ 44 = 0.5: a speed-up, so each pedal turn spins the wheel twice." } },
  // Advanced
  { id: "x-rack-steer", level: "advanced", base: "rack", title: "Steering rack design", tag: "Rotary to linear",
    idea: "In car steering, a turn of the steering wheel turns the pinion and slides the rack. Size the pinion for the right feel.",
    set: { z: 12, m: 2, rpm: 30 },
    steps: [
      { do: "Make the rack move 150 mm per turn (within 3 mm).", check: (S, R) => Math.abs(R.per - 150) <= 3 },
      { do: "Make it quick: 100 mm/s or more with a pinion of 16 teeth or fewer.", check: (S, R) => S.z <= 16 && R.speed >= 100 },
    ],
    quiz: { q: "Rack travel per pinion turn equals…", a: ["the pinion's pitch circumference (π × d)", "the pinion's radius", "the number of teeth"], ok: 0, why: "Each turn rolls the pinion's pitch circle along the rack: π × d = π × m × n." } },
  { id: "x-cam-design", level: "advanced", base: "cam", title: "Cam designer", tag: "Programmed motion",
    idea: "The cam's outline is the follower's 'program'. Make the motion each machine needs.",
    set: { shape: "circle", lift: 20, rpm: 20 },
    steps: [
      { do: "A steady rise and fall at constant speed: the heart cam, 25 mm lift.", check: (S) => S.shape === "heart" && S.lift === 25 },
      { do: "An engine valve that stays shut most of the turn then opens 12 mm.", check: (S) => S.shape === "pear" && S.lift === 12 },
      { do: "A slow rise then a sudden drop of 40 mm (a hammer).", check: (S) => S.shape === "snail" && S.lift === 40 },
    ],
    quiz: { q: "Which cam makes the follower rise and fall at a constant speed?", a: ["Heart", "Pear", "Snail"], ok: 0, why: "A heart cam's radius changes evenly with angle, so the follower moves at a steady speed." } },
  { id: "x-crank-engine", level: "advanced", base: "crank", title: "Engine stroke", tag: "Crank and slider sizing",
    idea: "An engine's stroke is set by its crank radius. Long connecting rods (3 × the crank or more) run smoothly.",
    set: { r: 30, l: 100, rpm: 30 },
    steps: [
      { do: "Make an 80 mm stroke.", check: (S, R) => R.stroke === 80 && R.ok },
      { do: "Keep the 80 mm stroke with a rod at least 3 times the crank radius.", check: (S, R) => R.stroke === 80 && S.l >= 3 * S.r },
    ],
    quiz: { q: "An engine has a 70 mm stroke. Its crank radius is…", a: ["35 mm", "70 mm", "140 mm"], ok: 0, why: "Stroke = 2 × crank radius." } },
  { id: "x-torque-winch", level: "advanced", base: "torque", title: "Winch lab", tag: "Gear down to lift more",
    idea: "The small motor makes just 0.5 N·m. Gear it so the winch can lift heavier and heavier loads.",
    set: { mass: 100, ratio: 10, drum: 2, eff: 0.9 },
    steps: [
      { do: "Lift 100 kg.", check: (S, R) => S.mass === 100 && R.lifts },
      { do: "Lift 200 kg with a gearbox at least 80 % efficient.", check: (S, R) => S.mass === 200 && S.eff >= 0.8 && R.lifts },
    ],
    quiz: { q: "Doubling the drum radius makes the torque needed…", a: ["double", "half", "the same"], ok: 0, why: "Torque = force × radius: twice the radius needs twice the torque." } },
  // Expert
  { id: "x-worm-gate", level: "expert", base: "worm", title: "Gate opener", tag: "Worm and wheel",
    idea: "An automatic gate must open slowly and stay shut by itself. A worm and wheel does both.",
    set: { starts: 1, teeth: 30, rpm: 1200, back: 0 },
    steps: [
      { do: "A 60 : 1 reduction with a single-start worm.", check: (S, R) => S.starts === 1 && Math.abs(R.ratio - 60) < 1e-6 },
      { do: "A 2-start worm with a 20 : 1 ratio, still self-locking.", check: (S, R) => S.starts === 2 && Math.abs(R.ratio - 20) < 1e-6 && R.locks },
    ],
    quiz: { q: "A 3-start worm drives a 45-tooth wheel. The ratio is…", a: ["15 : 1", "45 : 1", "135 : 1"], ok: 0, why: "Ratio = wheel teeth ÷ worm starts = 45 ÷ 3 = 15." } },
  { id: "x-planet-box", level: "expert", base: "planetary", title: "Planetary gearbox", tag: "Pick what's held",
    idea: "One planetary set gives different ratios depending on which part is held. Set up a 3 : 1 reducer and a reverse gear.",
    set: { zs: 20, zp: 20, hold: "ring" },
    steps: [
      { do: "Ring held: make a ratio of exactly 3 : 1.", check: (S, R) => S.hold === "ring" && Math.abs(R.ratio - 3) < 1e-6 },
      { do: "Carrier held: make the ring turn backwards at half the sun's speed.", check: (S, R) => S.hold === "carrier" && Math.abs(R.ratio + 2) < 1e-6 },
    ],
    quiz: { q: "Sun 30 teeth, ring 90, ring held. Ratio?", a: ["4 : 1", "3 : 1", "2 : 1"], ok: 0, why: "1 + ring ÷ sun = 1 + 90 ÷ 30 = 4." } },
  { id: "x-wiper", level: "expert", base: "linkage", title: "Wiper linkage", tag: "Rotary to oscillating",
    idea: "A wiper motor turns all the way round; the wiper only swings. A crank-rocker four-bar linkage does it. Use Grashof's rule: s + l ≤ p + q.",
    set: { a: 60, b: 120, c: 100, d: 140, trace: 1 },
    steps: [
      { do: "Make a crank-rocker with a 30 mm crank and a ground bar of 150 mm or more.", check: (S, R) => S.a === 30 && S.d >= 150 && R.crankRocker },
      { do: "Make a double crank (drag link): Grashof, with the ground bar the shortest.", check: (S, R) => R.grashof && S.d < Math.min(S.a, S.b, S.c) },
    ],
    quiz: { q: "Bars 40, 120, 100 and 150 mm: is it Grashof?", a: ["Yes: 40 + 150 ≤ 120 + 100", "No: 40 + 150 > 120 + 100"], ok: 0, why: "190 ≤ 220, so the shortest link can turn fully." } },
];
