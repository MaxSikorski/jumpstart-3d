// Printable markers for Scan Studio, drawn in real millimetres (print at 100% / "actual size"):
//  - Scan mat: 14 QR codes round a 190 × 250 mm sheet (Letter or A4). Each code says where it is on
//    the mat and how big it is printed (JSM:k:32 = code k, 32 mm), so every picture of the mat
//    tells the scanner where the camera was and how big things are. White paper for colorful
//    objects, a green mat for white or grey ones.
//  - Scale tags: loose QR codes that say their own size (JST:id:size, 15 to 60 mm). Put them on or
//    near an object: Scan Studio measures them, and the distances between them, in any picture.
//    Bigger tags have more squares across, so their size can be told apart at a glance too.
//  - Marker dots: round targets (6 and 10 mm) to stick on shiny or plain objects for scanners that
//    track dots (most hand-held 3D scanners), or to give photos more detail to lock onto.
import { qrEncode } from "./qr.js";
import { MAT } from "./scanvision.js";

// a QR code as SVG squares (mm), top-left at (x, y), `s` mm across (no quiet zone)
function qrSVG(text, x, y, s) {
  const q = qrEncode(text), n = q.size, m = s / n;
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!q.get(c, r)) { c++; continue; }
      let e = c; while (e < n && q.get(e, r)) e++;
      d += `M${(x + c * m).toFixed(3)} ${(y + r * m).toFixed(3)}h${((e - c) * m).toFixed(3)}v${m.toFixed(3)}h${(-(e - c) * m).toFixed(3)}z`;
      c = e;
    }
  }
  return `<path d="${d}" fill="#000"/>`;
}
const page = (title, w, h, body) => `<section class="pg" style="width:${w}mm;height:${h}mm"><svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">${body}</svg></section>`;

// the mat: mat coordinates (centre 0, y away from you) → page mm (top-left 0, y down)
export function matSheet(green = false) {
  const W = MAT.w, H = MAT.h, cx = W / 2, cy = H / 2, S = MAT.code;
  const P = (x, y) => [cx + x, cy - y];
  let b = `<rect x="0" y="0" width="${W}" height="${H}" fill="${green ? "#9fd9a8" : "#fff"}"/>`;
  // a white square behind each code (codes read best black on white)
  MAT.codes.forEach(([x, y], k) => { const [px, py] = P(x - S / 2, y + S / 2); b += `<rect x="${px - 2}" y="${py - 2}" width="${S + 4}" height="${S + 4}" fill="#fff"/>` + qrSVG(MAT.text(k), px, py, S); });
  // the place for the object, turning marks every 15°, and the front
  const [ox, oy] = P(0, 0), r = MAT.area;
  b += `<circle cx="${ox}" cy="${oy}" r="${r}" fill="none" stroke="${green ? "#7cc08a" : "#e3e6ea"}" stroke-width="0.6"/>`;
  for (let a = 0; a < 360; a += 15) { const t = (a * Math.PI) / 180, l = a % 90 === 0 ? 6 : 3; b += `<line x1="${ox + Math.cos(t) * (r - l)}" y1="${oy - Math.sin(t) * (r - l)}" x2="${ox + Math.cos(t) * r}" y2="${oy - Math.sin(t) * r}" stroke="${green ? "#6aa877" : "#cfd4da"}" stroke-width="0.6"/>`; }
  b += `<text x="${ox}" y="${oy + r - 9}" font-family="sans-serif" font-size="4" text-anchor="middle" fill="${green ? "#4f8a5b" : "#b9c0c8"}">FRONT</text>`;
  return page("Scan mat", W, H, b);
}
export function matHelp() {
  return `<section class="pg note"><h2>JumpStart 3D Scan Mat</h2>
  <ol><li>Print at <b>100% / Actual size</b> (not "Fit to page"). Check: the bar below must measure exactly 100 mm.</li>
  <li>Lay the mat flat on a table in good, even light. Put the object in the middle circle.</li>
  <li>Open <b>Makers › Scan Studio</b>, pick the camera, and slowly turn the mat (or walk round it) while it takes pictures. Keep most of the codes in view.</li>
  <li>Colorful objects scan best on the white mat; white or grey objects on the green one.</li></ol>
  <svg width="104mm" height="10mm" viewBox="0 0 104 10"><rect x="2" y="3" width="100" height="3" fill="#000"/><text x="52" y="9.6" font-size="3" text-anchor="middle" font-family="sans-serif">100 mm</text></svg></section>`;
}
// scale tags: sizes in mm, how many of each
export function tagSheet(sizes = [[15, 12], [25, 8], [40, 4], [60, 2]]) {
  const W = 190, H = 260;
  let x = 6, y = 8, row = 0, id = 1, b = "";
  for (const [s, n] of sizes) {
    for (let i = 0; i < n; i++) {
      if (x + s + 6 > W) { x = 6; y += row + 12; row = 0; }
      if (y + s + 10 > H) break;
      b += `<rect x="${x - 2}" y="${y - 2}" width="${s + 4}" height="${s + 9}" fill="none" stroke="#bbb" stroke-width="0.25" stroke-dasharray="1 1"/>`;
      b += qrSVG(`JST:${id}:${s}`, x, y, s);
      b += `<text x="${x + s / 2}" y="${y + s + 5}" font-family="sans-serif" font-size="${Math.min(3.2, s / 6)}" text-anchor="middle">Tag ${id} · ${s} mm</text>`;
      x += s + 10; row = Math.max(row, s); id++;
    }
  }
  return page("Scale tags", W, H, b);
}
export function dotSheet() {
  const W = 190, H = 260;
  let b = "";
  const dot = (x, y, d) => `<circle cx="${x}" cy="${y}" r="${d / 2 + 1.2}" fill="#000"/><circle cx="${x}" cy="${y}" r="${d / 2}" fill="#fff"/>`;
  let y = 10;
  for (const d of [6, 10]) {
    const step = d + 6;
    for (let r = 0; r < (d === 6 ? 7 : 5); r++, y += step) for (let x = 10; x + d / 2 < W - 4; x += step) b += dot(x, y, d);
    y += 8;
  }
  b += `<text x="${W / 2}" y="${H - 4}" font-family="sans-serif" font-size="3" text-anchor="middle">Marker dots (6 mm and 10 mm): cut out and stick on or round the object, spread out unevenly.</text>`;
  return page("Marker dots", W, H, b);
}
// a print window (or an overlay with a frame that prints, if new windows are blocked)
export function printSheets(kind, opts = {}) {
  const parts = kind === "mat" ? [matSheet(!!opts.green), matHelp()] : kind === "tags" ? [tagSheet()] : [dotSheet()];
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>JumpStart 3D Scan Studio · ${kind === "mat" ? "Scan mat" : kind === "tags" ? "Scale tags" : "Marker dots"}</title>
<style>@page { size: auto; margin: 8mm; } body { margin: 0; font-family: sans-serif; } .pg { page-break-after: always; break-after: page; margin: 0 auto; } .pg:last-child { page-break-after: auto; } .note { width: 180mm; font-size: 12pt; padding-top: 4mm; } .note h2 { font-size: 15pt; } .tip { font: 13px sans-serif; background: #fff6d6; padding: 8px 12px; margin: 8px; border-radius: 8px; } @media print { .tip { display: none; } }</style></head>
<body><div class="tip">Print at <b>100%</b> (Actual size), not "Fit to page", so the sizes are right. <button onclick="print()">Print</button></div>${parts.join("")}</body></html>`;
  return html;
}
