// jumpstart-3d: rebuild saved Marble Run data before it can drive geometry or rendering.
import { defaultRun, dims, MARBLES, PIECES } from "./marbleconfig.js";
import { PRINTERS } from "./printers.js";
import { curvePairs, intersect } from "./regions.js";

export const RUN_LIMITS = { pieces: 48, signs: 12, decor: 12 };
const MAX_TRACK_WORK = 120000;
const DIAMETERS = MARBLES.map((m) => m.d);
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const bounded = (value, min, max, fallback) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const integer = (value, min, max, fallback) => Math.round(bounded(value, min, max, fallback));
const color = (value, fallback) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
const validId = (value) => typeof value === "string" && /^[\w-]{1,40}$/.test(value);
const pick = (value, choices, fallback) => choices.includes(value) ? value : fallback;
// a heading in radians, kept between -π and π
const turn = (value) => Number.isFinite(value) && Math.abs(value) < 1e6 ? Math.atan2(Math.sin(value), Math.cos(value)) : 0;

function pieceSettings(piece, defaults) {
  const type = piece.type, p = object(piece.p) ? piece.p : {};
  const lengthRange = {
    straight: [1, 8], sbendL: [2, 4], sbendR: [2, 4], wave: [2, 6], pegs: [2, 5],
  }[type] || [1, 6];
  const ranges = {
    len: lengthRange, r: [1, 2], bank: [0, 1], hills: [1, 4], height: [1, type === "step" ? 4 : 3],
    gap: [1, 2], kick: [1, 2], turns: [1, 3], size: [1, type === "vortex" ? 4 : type === "spiral" ? 3 : 2],
    segs: [1, 8], rows: [1, 3], open: [0, 1],
  };
  const settings = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    if (!Object.hasOwn(p, key)) continue;
    if (key === "mode") settings[key] = pick(p[key], ["alt", "left", "right"], fallback);
    else if (key === "drop") settings[key] = pick(p[key], [0, 1, 2, 3, 4, 7], fallback);
    else if (key === "side") settings[key] = pick(p[key], [-1, 1], fallback);
    else settings[key] = integer(p[key], ...ranges[key], fallback);
  }
  return settings;
}

function picture(value) {
  if (!object(value) || !Array.isArray(value.rings) || value.rings.length > 60) return;
  let points = 0;
  for (const ring of value.rings) {
    if (!Array.isArray(ring) || ring.length < 3 || (points += ring.length) > 2500) return;
    for (const pt of ring) {
      if (!Array.isArray(pt) || pt.length !== 2 || !pt.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) return;
    }
  }
  // Touching or crossing contours cannot be triangulated as separate relief rings.
  const edges = value.rings.flatMap((ring, i) => ring.map((a, j) => ({
    t: "line", a, b: ring[(j + 1) % ring.length], ring: i,
  })));
  let touching = false;
  curvePairs(edges, (i, j) => {
    const a = edges[i], b = edges[j];
    if (!touching && a.ring !== b.ring && intersect(a, b).length) touching = true;
  });
  if (touching) return;
  return { rings: value.rings.map((ring) => ring.map(([x, y]) => [x, y])) };
}

export function cleanMarbleRun(raw, defaults = defaultRun(), pieces = PIECES, printers = PRINTERS, diameters = DIAMETERS) {
  if (!object(raw) || raw.v !== 1 || !Array.isArray(raw.pieces) || raw.pieces.length > RUN_LIMITS.pieces) return null;
  const ids = new Set();
  const track = [];
  for (const pc of raw.pieces) {
    if (!object(pc) || !validId(pc.id) || ids.has(pc.id) || typeof pc.type !== "string" || !Object.hasOwn(pieces, pc.type)) continue;
    ids.add(pc.id);
    track.push({
      id: pc.id, type: pc.type, p: pieceSettings(pc, pieces[pc.type].p),
      parent: validId(pc.parent) && pc.parent !== pc.id ? pc.parent : null, port: integer(pc.port, 0, 1, 0),
      x: bounded(pc.x, -10000, 10000, 0), y: bounded(pc.y, -10000, 10000, 0),
      h: bounded(pc.h, -2 * Math.PI, 2 * Math.PI, 0), z: bounded(pc.z, -400, 400, 0),
    });
  }
  const marble = pick(raw.marble, diameters, defaults.marble);
  const lanes = track.some((pc) => pieces[pc.type].one) ? 1 : integer(raw.lanes, 1, 6, defaults.lanes);
  const printer = typeof raw.printer === "string" && Object.hasOwn(printers, raw.printer) ? raw.printer : defaults.printer;
  const requestedLen = bounded(raw.maxLen, 0, 1000, 0);
  const maxLen = requestedLen >= 40 ? requestedLen : 0;
  const { C } = dims({ marble, lanes });
  const bed = printers[printer];
  const cutLength = Math.min(maxLen || Infinity, bed?.w || Infinity, bed?.d || Infinity);
  // Mesh sampling grows with lane length. Short print sections also repeat geometry and fit checks.
  let work = 0;
  for (const pc of track) {
    const settings = pieces[pc.type].p;
    const cells = pc.p.len ?? settings.len ?? (pc.p.r ?? settings.r ?? 1) * 3;
    const length = cells * C;
    work += length * lanes * Math.min(3, Math.max(1, length / cutLength));
    if (work > MAX_TRACK_WORK) return null;
  }
  // An ornament stands beside its piece, or (once dragged or nudged, 3.0.8.21) at its own spot on the floor.
  const ornaments = (items, limit, clean) => {
    const out = [];
    for (const item of Array.isArray(items) ? items.slice(0, limit) : []) {
      if (!object(item) || !validId(item.id) || ids.has(item.id)) continue;
      const onPiece = track.some((pc) => pc.id === item.piece);
      const free = Number.isFinite(item.x) && Number.isFinite(item.y);
      if (!onPiece && !free) continue;
      ids.add(item.id);
      out.push({
        id: item.id, piece: onPiece ? item.piece : null, side: item.side === -1 ? -1 : 1, at: bounded(item.at, 0, 1, 0.5),
        ...(free && { x: bounded(item.x, -10000, 10000, 0), y: bounded(item.y, -10000, 10000, 0), h: turn(item.h) }),
        ...clean(item),
      });
    }
    return out;
  };
  const marbles = Array.isArray(raw.marbles) ? raw.marbles.slice(0, 6).filter(object).map((m) => ({ color: color(m.color, defaults.marbles[0].color) })) : [];
  return {
    v: 1, pieces: track, marble, lanes, printer, maxLen,
    lift: bounded(raw.lift, 0, 400, 0), trackColor: color(raw.trackColor, defaults.trackColor), poleColor: color(raw.poleColor, defaults.poleColor),
    marbles: marbles.length ? marbles : defaults.marbles,
    signs: ornaments(raw.signs, RUN_LIMITS.signs, (sign) => {
      const pic = picture(sign.pic);
      return {
        text: typeof sign.text === "string" ? sign.text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").slice(0, 60) : "",
        size: integer(sign.size, 1, 4, 2), postH: bounded(sign.postH, 30, 250, 80),
        font: pick(sign.font, ["sans", "serif", "mono"], "sans"), ...(pic && { pic }),
      };
    }),
    decor: ornaments(raw.decor, RUN_LIMITS.decor, (d) => d.kind === "podium"
      ? { kind: "podium", size: integer(d.size, 1, 3, 1) }
      : {
        kind: "stand", rows: integer(d.rows, 1, 4, 3), seats: integer(d.seats, 2, 12, 6), crowd: integer(d.crowd, 0, 2, 2),
        text: typeof d.text === "string" ? d.text.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 30) : "",
      }),
  };
}
