// Face patterns (Pattern on face tool): the 2D shapes of each pattern, shared by the geometry
// engine (which raises or cuts them) and the tool's little previews.
export const FACEPAT = {
  hex: { name: "Hexagons", gap: "Gap", size: 8, g: 1.2 },
  diamond: { name: "Diamond plate", gap: "Bar width", size: 8, g: 2 },
  mesh: { name: "Screen mesh", gap: "Wire width", size: 4, g: 1 },
  circles: { name: "Circles", gap: "Gap", size: 6, g: 1.5 },
  triangles: { name: "Triangles", gap: "Gap", size: 8, g: 1.2 },
  knurl: { name: "Knurl", gap: "Gap", size: 3, g: 0.4 },
  slots: { name: "Ribs", gap: "Gap", size: 4, g: 2 },
  // v2.9.9.9.21 (per: how far the pattern repeats, in sizes, across and up)
  squares: { name: "Squares", gap: "Gap", size: 6, g: 1.2, per: [1, 1] },
  checker: { name: "Checkerboard", gap: "Gap", size: 6, g: 0.4, per: [2, 2] },
  bricks: { name: "Bricks", gap: "Mortar", size: 6, g: 1, per: [2, 2] },
  basket: { name: "Basket weave", gap: "Gap", size: 8, g: 0.8, per: [2, 2] },
  octagons: { name: "Octagons", gap: "Gap", size: 8, g: 1.2, per: [1, 1] },
  stars: { name: "Stars", gap: "Gap", size: 10, g: 1.5, per: [1, Math.sqrt(3)] },
  crosses: { name: "Crosses", gap: "Gap", size: 8, g: 1.2, per: [1, 1] },
  chevrons: { name: "Chevrons", gap: "Gap", size: 8, g: 1.5, per: [1, 1] },
  waves: { name: "Waves", gap: "Gap", size: 6, g: 2.5, per: [2, 1] },
  pills: { name: "Pills (rounded slots)", gap: "Gap", size: 6, g: 1.5, per: [2, 2] },
  dotgrid: { name: "Dots (in rows)", gap: "Gap", size: 5, g: 1.5, per: [1, 1] },
};
// the shapes of a pattern (2D polygons, or circles {c, r}) covering a box
export function facePatCells(m, box, accept = () => true) {
  const s = Math.max(0.5, +m.size || 6), kind = m.kind || "hex";
  // the space between shapes never reaches 0, so neighbors never touch (diamond plate: the bar width)
  const g = Math.max(kind === "diamond" ? 0 : 0.1, Math.min(s * 0.9, +m.gap || 0));
  const [x0, y0, x1, y1] = box;
  const out = [];
  // jumpstart-3d: bound retained cells after the kernel's face/border filter.
  const tooMany = () => { throw new Error("Pattern: that would be more than 2500 shapes. Make the pattern size bigger (or pick a smaller face)."); };
  const room = () => { if (out.length >= 2500) tooMany(); };
  const add = (cell) => { if (accept(cell)) { room(); out.push(cell); } };
  // jumpstart-3d: reject only grid indices whose next increment cannot advance.
  const next = (v) => { const n = v + 1; if (n === v) throw new Error("Pattern: the grid coordinates are too large."); return n; };
  const poly = (cx, cy, pts) => add({ c: [cx, cy], pts: pts.map(([x, y]) => [cx + x, cy + y]) });
  const rotP = (pts, a) => { const c = Math.cos(a), sn = Math.sin(a); return pts.map(([x, y]) => [x * c - y * sn, x * sn + y * c]); };
  if (kind === "hex") {
    const R0 = (s - g) / Math.sqrt(3), dy = (s * Math.sqrt(3)) / 2, hex = [];
    for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; hex.push([R0 * Math.cos(a), R0 * Math.sin(a)]); }
    const j0 = Math.floor(y0 / dy) - 1, j1 = Math.ceil(y1 / dy) + 1;
    for (let j = j0; j <= j1; j = next(j)) { const off = (j & 1) * s / 2; for (let i = Math.floor((x0 - off) / s) - 1; i <= Math.ceil((x1 - off) / s) + 1; i = next(i)) poly(i * s + off, j * dy, hex); }
  } else if (kind === "diamond") {
    // tread plate: pointed lugs at right angles to each other in a checkerboard, the whole grid
    // turned 45°, so the end of each lug points at the middle of its neighbors
    const W = Math.max(0.3, Math.min(s * 0.35, g > 0 ? g : s * 0.24)), L = s * 1.5 - W;
    const bar = [[-L / 2, 0], [-L / 2 + W / 2, W / 2], [L / 2 - W / 2, W / 2], [L / 2, 0], [L / 2 - W / 2, -W / 2], [-L / 2 + W / 2, -W / 2]];
    const H = bar, V = rotP(bar, Math.PI / 2), c45 = Math.SQRT1_2;
    const Rr = Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(y0), Math.abs(y1))) + s * 2, n = Math.ceil(Rr / s);
    // jumpstart-3d: clip before looping, padding for roundoff; distant faces must not scan from the origin.
    const pitch = s * c45;
    const j0 = Math.max(-n, Math.ceil((y0 - x1 - 2 * s) / (2 * pitch)) - 1);
    const j1 = Math.min(n, Math.floor((y1 - x0 + 2 * s) / (2 * pitch)) + 1);
    for (let j = j0; j <= j1; j = next(j)) {
      const i0 = Math.max(-n, Math.ceil(Math.max(j + (x0 - s) / pitch, -j + (y0 - s) / pitch)) - 1);
      const i1 = Math.min(n, Math.floor(Math.min(j + (x1 + s) / pitch, -j + (y1 + s) / pitch)) + 1);
      for (let i = i0; i <= i1; i = next(i)) {
        const u = i * s, v = j * s, cx = (u - v) * c45, cy = (u + v) * c45;
        if (cx < x0 - s || cx > x1 + s || cy < y0 - s || cy > y1 + s) continue;
        poly(cx, cy, rotP((i + j) & 1 ? V : H, Math.PI / 4));
      }
    }
  } else if (kind === "mesh") {
    const h = (s - g) / 2, sq = [[-h, -h], [h, -h], [h, h], [-h, h]];
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j = next(j)) for (let i = Math.floor(x0 / s) - 1; i <= Math.ceil(x1 / s) + 1; i = next(i)) poly((i + 0.5) * s, (j + 0.5) * s, sq);
  } else if (kind === "knurl") {
    // diamonds (squares turned 45°) on a diagonal grid
    const h = Math.max(0.2, (s / Math.SQRT2 - g) / 2 * Math.SQRT2), d = [[0, -h], [h, 0], [0, h], [-h, 0]];
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j = next(j)) for (let i = Math.floor(x0 / s) - 1; i <= Math.ceil(x1 / s) + 1; i = next(i)) { poly(i * s, j * s, d); poly((i + 0.5) * s, (j + 0.5) * s, d); }
  } else if (kind === "circles") {
    const r = Math.max(0.15, (s - g) / 2), dy = (s * Math.sqrt(3)) / 2;
    for (let j = Math.floor(y0 / dy) - 1; j <= Math.ceil(y1 / dy) + 1; j = next(j)) { const off = (j & 1) * s / 2; for (let i = Math.floor((x0 - off) / s) - 1; i <= Math.ceil((x1 - off) / s) + 1; i = next(i)) { const cx = i * s + off, cy = j * dy; const pts = []; for (let k = 0; k < 16; k++) pts.push([cx + r * Math.cos((k * Math.PI) / 8), cy + r * Math.sin((k * Math.PI) / 8)]); add({ c: [cx, cy], r, pts }); } }
  } else if (kind === "triangles") {
    const hgt = (s * Math.sqrt(3)) / 2, rin = s / (2 * Math.sqrt(3)), k = Math.max(0.05, (rin - g / 2) / rin);
    const up = [[-s / 2, -hgt / 3], [s / 2, -hgt / 3], [0, (2 * hgt) / 3]].map(([x, y]) => [x * k, y * k]);
    const dn = up.map(([x, y]) => [x, -y]);
    for (let j = Math.floor(y0 / hgt) - 1; j <= Math.ceil(y1 / hgt) + 1; j = next(j)) for (let i = Math.floor(x0 / s) - 1; i <= Math.ceil(x1 / s) + 1; i = next(i)) {
      const ox = (j & 1) * s / 2, by = j * hgt;
      poly(i * s + ox, by + hgt / 3, up);
      poly(i * s + ox + s / 2, by + (2 * hgt) / 3, dn);
    }
  } else if (kind === "squares" || kind === "checker" || kind === "octagons" || kind === "crosses" || kind === "dotgrid") {
    const a = Math.max(0.2, s - g) / 2, k8 = a * (Math.SQRT2 - 1);
    const shape = kind === "octagons" ? [[-a, -k8], [-k8, -a], [k8, -a], [a, -k8], [a, k8], [k8, a], [-k8, a], [-a, k8]]
      : kind === "crosses" ? (() => { const w = a * 0.36; return [[-w, -a], [w, -a], [w, -w], [a, -w], [a, w], [w, w], [w, a], [-w, a], [-w, w], [-a, w], [-a, -w], [-w, -w]]; })()
      : [[-a, -a], [a, -a], [a, a], [-a, a]];
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j++) for (let i = Math.floor(x0 / s) - 1; i <= Math.ceil(x1 / s) + 1; i++) {
      if (kind === "checker" && ((i + j) & 1)) continue;
      const cx = (i + 0.5) * s, cy = (j + 0.5) * s;
      if (kind === "dotgrid") { const pts = []; for (let q = 0; q < 16; q++) pts.push([cx + a * Math.cos((q * Math.PI) / 8), cy + a * Math.sin((q * Math.PI) / 8)]); out.push({ c: [cx, cy], r: a, pts }); }
      else poly(cx, cy, kind === "checker" ? [[-s / 2 + g / 2, -s / 2 + g / 2], [s / 2 - g / 2, -s / 2 + g / 2], [s / 2 - g / 2, s / 2 - g / 2], [-s / 2 + g / 2, s / 2 - g / 2]] : shape);
    }
  } else if (kind === "bricks") {
    // running bond: bricks twice as long as they are tall, each row moved half a brick
    const bw = Math.max(0.3, 2 * s - g) / 2, bh = Math.max(0.2, s - g) / 2;
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j++) { const off = (j & 1) * s; for (let i = Math.floor((x0 - off) / (2 * s)) - 1; i <= Math.ceil((x1 - off) / (2 * s)) + 1; i++) poly(i * 2 * s + off + s, (j + 0.5) * s, [[-bw, -bh], [bw, -bh], [bw, bh], [-bw, bh]]); }
  } else if (kind === "basket") {
    // each square holds two bars, across in one square and up in the next
    const L = Math.max(0.3, s - g) / 2, T = Math.max(0.15, s / 2 - g) / 2;
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j++) for (let i = Math.floor(x0 / s) - 1; i <= Math.ceil(x1 / s) + 1; i++) {
      const cx = (i + 0.5) * s, cy = (j + 0.5) * s, across = !((i + j) & 1);
      for (const o of [-s / 4, s / 4]) poly(across ? cx : cx + o, across ? cy + o : cy, across ? [[-L, -T], [L, -T], [L, T], [-L, T]] : [[-T, -L], [T, -L], [T, L], [-T, L]]);
    }
  } else if (kind === "stars") {
    const R = Math.max(0.3, s - g) / 2, r = R * 0.45, dy = (s * Math.sqrt(3)) / 2, star = [];
    for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + (k * Math.PI) / 5, q = k & 1 ? r : R; star.push([q * Math.cos(a), q * Math.sin(a)]); }
    for (let j = Math.floor(y0 / dy) - 1; j <= Math.ceil(y1 / dy) + 1; j++) { const off = (j & 1) * s / 2; for (let i = Math.floor((x0 - off) / s) - 1; i <= Math.ceil((x1 - off) / s) + 1; i++) poly(i * s + off, j * dy, star); }
  } else if (kind === "chevrons") {
    // rows of V shapes pointing up, nested like arrows
    const a = Math.max(0.3, s - g) / 2, t = Math.max(0.15, (s - g) * 0.3), v = [[-a, -a * 0.2], [0, a * 0.8], [a, -a * 0.2], [a, -a * 0.2 - t], [0, a * 0.8 - t], [-a, -a * 0.2 - t]];
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j++) for (let i = Math.floor(x0 / s) - 1; i <= Math.ceil(x1 / s) + 1; i++) poly((i + 0.5) * s, (j + 0.5) * s, v);
  } else if (kind === "waves") {
    // wavy ribs across the face
    const w = Math.max(0.2, s - g), amp = s * 0.3, step = s / 6;
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j++) {
      const cy = (j + 0.5) * s, top = [], bot = [];
      for (let x = Math.floor((x0 - 2 * s) / step) * step; x <= x1 + 2 * s; x += step) { const yy = cy + amp * Math.sin((Math.PI * x) / s); top.push([x, yy + w / 2]); bot.push([x, yy - w / 2]); }
      out.push({ c: [(x0 + x1) / 2, cy], strip: true, pts: [...bot, ...top.reverse()] });
    }
  } else if (kind === "pills") {
    // rounded slots in staggered rows (vents, grips)
    const L = Math.max(0.3, 2 * s - g) / 2, rr = Math.max(0.15, (s - g) * 0.3), pill = [];
    const hx = Math.max(0, L - rr);
    for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 8; pill.push([hx + rr * Math.cos(a), rr * Math.sin(a)]); }
    for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 + (k * Math.PI) / 8; pill.push([-hx + rr * Math.cos(a), rr * Math.sin(a)]); }
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j++) { const off = (j & 1) * s; for (let i = Math.floor((x0 - off) / (2 * s)) - 1; i <= Math.ceil((x1 - off) / (2 * s)) + 1; i++) poly(i * 2 * s + off + s, (j + 0.5) * s, pill); }
  } else if (kind === "slots") {
    // long straight ribs (or grooves) across the face
    const w = Math.max(0.2, s - g);
    for (let j = Math.floor(y0 / s) - 1; j <= Math.ceil(y1 / s) + 1; j = next(j)) { const cy = (j + 0.5) * s; add({ c: [(x0 + x1) / 2, cy], strip: true, pts: [[x0 - s, cy - w / 2], [x1 + s, cy - w / 2], [x1 + s, cy + w / 2], [x0 - s, cy + w / 2]] }); }
  }
  return out;
}
