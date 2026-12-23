// Text outlines on the main thread (for drawing and picking sketch text).
// The kernel builds the exact solid from the same fonts.
import opentype from "opentype.js";
import { fontBytes, hasFont, fontEpoch, fontHooks } from "./fonts.js"; // jumpstart-3d: fontEpoch, fontHooks
import { pointInPoly, polyArea } from "./regions.js";

// jumpstart-3d: a font's data may come after the page first draws text in it (morefonts.js), and a font of your own goes with its design: what was
// read or drawn before the fonts changed is thrown away
let fonts = new Map(), epoch = -1;
function freshFonts() { if (epoch !== fontEpoch()) { epoch = fontEpoch(); fonts = new Map(); cache.clear(); } }
export function getFont(name) {
  freshFonts(); // jumpstart-3d
  if (typeof name === "string" && name && !hasFont(name) && fontHooks.want) fontHooks.want(name); // jumpstart-3d: listed but not here yet: fetch it, Rounded sans meanwhile
  // every font the Text tool offers (before, only the three classic ones were known here, so the
  // sketch showed — and measured — other fonts as the rounded sans)
  const n = hasFont(name) ? name : "sans";
  if (!fonts.has(n)) {
    try {
      const b = fontBytes(n);
      fonts.set(n, opentype.parse(b instanceof Uint8Array ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b));
    } catch (e) { fonts.set(n, n === "sans" ? null : getFont("sans")); }
  }
  return fonts.get(n);
}

// a font file someone loads (TTF, OTF or WOFF): its outlines must be readable, and it must have
// at least the basic letters
export function readFontFile(u8) {
  const f = opentype.parse(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
  const n = [..."AaBb0"].filter((ch) => f.charToGlyph(ch).index > 0).length;
  if (!n) throw new Error("this font has no ordinary letters");
  const nm = f.names || {};
  const pick = (o) => (o && (o.en || Object.values(o)[0])) || "";
  return { font: f, name: (pick(nm.fullName) || pick(nm.fontFamily) || "My font").slice(0, 40) };
}

// jumpstart-3d: a text's size is the height of its capitals. The fonts below size by the capital height they declare, as in every saved design, even where
// that is wrong (Rye's comes out 4 times too tall). Any other font, one of your own too, is measured: some declare a height up to 5 times too small
const BY_DECLARED = new Set("sans serif mono anton bebas archivo montserrat oswald lato fredoka varela nunito baloo robotoslab alfaslab abril cinzel ultra lobster pacifico dancing marker caveat kalam bangers luckiest bungee titan lilita chewy cherry creepster orbitron audiowide russo pixel blackops stencil sairastencil fraktur pirata rye typewriter graduate staatliches".split(" "));
export function capHeight(font, name) {
  const declared = (font.tables.os2 && font.tables.os2.sCapHeight) || font.unitsPerEm * 0.7;
  if (BY_DECLARED.has(name)) return declared;
  for (const ch of "HEIX") {
    if (!(font.charToGlyph(ch).index > 0)) continue;
    const h = -font.getPath(ch, 0, 0, font.unitsPerEm).getBoundingBox().y1;
    if (h > font.unitsPerEm * 0.05 && h < font.unitsPerEm * 5) return h;
  }
  return declared;
}

const cache = new Map();
// Closed polylines (sketch coordinates) for a text spec {str, size, x, y, angle, font}
export function textContours(t) {
  freshFonts(); // jumpstart-3d
  const key = JSON.stringify([t.str, t.size, t.x, t.y, t.angle, t.font]);
  if (cache.has(key)) return cache.get(key);
  const font = getFont(t.font);
  const cap = capHeight(font, font === getFont("sans") ? "sans" : t.font); // jumpstart-3d
  const fontSize = Math.max(0.01, t.size || 10) * font.unitsPerEm / cap;
  const path = font.getPath(String(t.str || ""), 0, 0, fontSize);
  const ang = ((t.angle || 0) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const X = (x, y) => [(t.x || 0) + x * ca - -y * sa, (t.y || 0) + x * sa + -y * ca];
  const contours = [];
  let cur = null, lx = 0, ly = 0;
  for (const c of path.commands) {
    if (c.type === "M") { if (cur && cur.length > 2) contours.push(cur); cur = [X(c.x, c.y)]; lx = c.x; ly = c.y; }
    else if (c.type === "L") { cur.push(X(c.x, c.y)); lx = c.x; ly = c.y; }
    else if (c.type === "Q") {
      for (let i = 1; i <= 6; i++) {
        const s = i / 6, a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, d = s * s;
        cur.push(X(a * lx + b * c.x1 + d * c.x, a * ly + b * c.y1 + d * c.y));
      }
      lx = c.x; ly = c.y;
    } else if (c.type === "C") {
      for (let i = 1; i <= 8; i++) {
        const s = i / 8, a = (1 - s) ** 3, b = 3 * (1 - s) ** 2 * s, e = 3 * (1 - s) * s * s, d = s ** 3;
        cur.push(X(a * lx + b * c.x1 + e * c.x2 + d * c.x, a * ly + b * c.y1 + e * c.y2 + d * c.y));
      }
      lx = c.x; ly = c.y;
    } else if (c.type === "Z") { if (cur && cur.length > 2) contours.push(cur); cur = null; }
  }
  if (cur && cur.length > 2) contours.push(cur);
  cache.set(key, contours);
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return contours;
}

// Group contours into filled shapes with holes (even-odd nesting)
export function textShapes(t) {
  const cs = textContours(t);
  const depth = cs.map((c, i) => cs.reduce((n, o, j) => (j !== i && pointInPoly(c[0], o) ? n + 1 : n), 0));
  const shapes = [];
  cs.forEach((c, i) => { if (depth[i] % 2 === 0) shapes.push({ outer: c, holes: [], d: depth[i] }); });
  cs.forEach((c, i) => {
    if (depth[i] % 2 === 0) return;
    // the innermost outer contour containing this hole
    let best = null;
    for (const s of shapes) if (s.d === depth[i] - 1 && pointInPoly(c[0], s.outer) && (!best || Math.abs(polyArea(s.outer)) < Math.abs(polyArea(best.outer)))) best = s;
    if (best) best.holes.push(c);
  });
  return shapes;
}

export function textBounds(t) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of textContours(t)) for (const p of c) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  if (!isFinite(minX)) { const x = t.x || 0, y = t.y || 0; return { minX: x, minY: y, maxX: x + (t.size || 10), maxY: y + (t.size || 10) }; }
  return { minX, minY, maxX, maxY };
}
