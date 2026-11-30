// Check simulation metadata before it becomes UI styles or typed arrays.
export function cleanSimMetadata(js, triangleCounts = [], choices = {}) {
  const ranges = { layer:[0.04,0.4], walls:[1,8], infill:[0,100], topN:[0,100], botN:[0,100], smooth:[0,100], threshold:[0,90], towerW:[0,500], flushMul:[0,10], nozzleT:[0,450], bedT:[0,130], fanP:[0,100], skirt:[0,10], brim:[0,20], retract:[0,20], firstLayer:[0.04,0.4], ironFlow:[0,100], ironSpacing:[0.05,0.4], ironSpeed:[1,1000], brimGap:[0,2], skirtDist:[0,20], skirtH:[1,10], raft:[0,10], supZ:[0,10] };
  const enums = { pattern:['rectilinear','alignedrectilinear','grid','triangles','crosshatch'], supports:['none','normal','tree'], gflavor:['marlin','klipper','prusa','bambu'], speed:['silent','standard','sport','ludicrous'], seam:['aligned','nearest','back','random'], ironing:['no ironing','top','topmost','solid'], brimType:['auto_brim','brim_ears','outer_only','no_brim'], seq:['by layer','by object'], wallGen:['arachne','classic'], topPat:['monotonicline','monotonic','zig-zag','alignedrectilinear','concentric','hilbertcurve','archimedeanchords','octagramspiral'], botPat:['monotonicline','monotonic','zig-zag','alignedrectilinear','concentric','hilbertcurve'], fuzzy:['none','external','all'], plate:['Cool Plate','Engineering Plate','High Temp Plate','Textured PEI Plate'], supStyle:['default'], ...choices };
  const settings = {}, source = js.settings && typeof js.settings === 'object' ? js.settings : {};
  for (const [k, [min, max]] of Object.entries(ranges)) {
    const v = source[k];
    if (v === null && ['nozzleT','bedT','fanP'].includes(k)) settings[k] = null;
    else if ((typeof v === 'number' || typeof v === 'string') && v !== '' && Number.isFinite(Number(v))) settings[k] = Math.max(min, Math.min(max, Number(v)));
  }
  for (const [k, values] of Object.entries(enums)) if (values.includes(source[k])) settings[k] = source[k];
  if (source.gflavor === null) settings.gflavor = null;
  for (const k of ['plateOnly','tower','zhop','spiral','thinWalls','oneWallTop']) if (typeof source[k] === 'boolean') settings[k] = source[k];
  if (source.feat && typeof source.feat === 'object') { settings.feat = {}; for (const k of ['walls','sparse','solid']) if (Number.isInteger(source.feat[k]) && source.feat[k] >= -1 && source.feat[k] < (js.slots?.length || 0)) settings.feat[k] = source.feat[k]; }
  js.settings = settings;
  if (Array.isArray(js.slots)) js.slots = js.slots.map((v) => {
    const q = v && typeof v === 'object' ? v : {};
    const out = { color: typeof q.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(q.color) ? q.color : '#888888', name: (typeof q.name === 'string' ? q.name.replace(/[\r\n]/g, '') : '').slice(0, 60) };
    if (typeof q.dead === 'boolean') out.dead = q.dead;
    if (['C', 'M', 'Y', 'K', 'W'].includes(q.ink)) out.ink = q.ink;
    if (q.mix && Array.isArray(q.mix.of) && Array.isArray(q.mix.w) && q.mix.of.length >= 2 && q.mix.of.length === q.mix.w.length && q.mix.of.every((i) => Number.isInteger(i) && i >= 0 && i < js.slots.length) && q.mix.w.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0) && typeof q.mix.grad === 'boolean') out.mix = { of: q.mix.of.slice(), w: q.mix.w.slice(), grad: q.mix.grad };
    return out;
  });
  const c = js.cmyk, clean = {};
  if (c && typeof c === 'object') {
    for (const k of ['on', 'surf']) if (typeof c[k] === 'boolean') clean[k] = c[k];
    if (Number.isInteger(c.n) && c.n >= 1 && c.n <= 64) clean.n = c.n;
    if (Array.isArray(c.inks) && c.inks.every((i) => Number.isInteger(i) && i >= 0 && i < (js.slots || []).length)) clean.inks = c.inks.slice();
  }
  js.cmyk = clean;
  let budget = 16 * 1024 * 1024; // Cap all decoded masks together, not just each mask.
  js.parts = (Array.isArray(js.parts) ? js.parts : []).map((part, i) => {
    const p = part && typeof part === 'object' && !Array.isArray(part) ? part : {};
    const count = triangleCounts[i] ?? 0, slotCount = (js.slots || []).length;
    const slot = (v) => Number.isInteger(v) && v >= -1 && v < slotCount;
    const vec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    const tri = (v) => Number.isInteger(v) && v >= 0 && v < count;
    const ops = [];
    for (const op of Array.isArray(p.ops) ? p.ops : []) {
      if (!op || !slot(op.s)) continue;
      if (op.k === 'ball' && vec(op.p) && Number.isFinite(op.r) && op.r > 0 && (op.v == null || vec(op.v))) ops.push({ k: op.k, s: op.s, p: op.p.slice(), r: op.r, ...(op.v != null ? { v: op.v.slice() } : {}) });
      else if (op.k === 'band' && vec(op.n) && [op.o, op.z0, op.z1].every(Number.isFinite)) ops.push({ k: op.k, s: op.s, n: op.n.slice(), o: op.o, z0: op.z0, z1: op.z1 });
      else if ((op.k === 'tris' || op.k === 'fill') && Array.isArray(op.t) && op.t.length <= count && op.t.every(tri) && (op.k !== 'fill' || slot(op.keep))) {
        const clean = { k: op.k, s: op.s, t: op.t.slice(), ...(op.k === 'fill' ? { keep: op.keep } : {}) }, triangles = new Set(op.t);
        if (op.k === 'fill' && op.sub != null) {
          if (!Array.isArray(op.sub) || op.sub.length > count) continue;
          clean.sub = []; let valid = true, used = 0;
          for (const v of op.sub) {
            if (!Array.isArray(v) || v.length !== 3 || !tri(v[0]) || !triangles.has(v[0]) || !Number.isInteger(v[1]) || v[1] < 1 || v[1] > 64 || !Array.isArray(v[2])) { valid = false; break; }
            const size = 2 * v[1] * v[1];
            if (v[2].length > size || !v[2].every((q) => Number.isInteger(q) && q >= 0 && q < size) || used + size > budget) { valid = false; break; }
            used += size; clean.sub.push([v[0], v[1], v[2].slice()]);
          }
          if (!valid) continue;
          budget -= used;
        }
        ops.push(clean);
      }
    }
    return { slot: slot(p.slot) && p.slot >= 0 ? p.slot : 0, ops };
  });
  return js;
}

// A dead slot can be reused without consuming a filament code.
export function canAddFilament(slots, litho, cmyk, physicalCount, physicalLimit, maxSlots) {
  return !litho && !cmyk && slots.filter((q) => !q.dead).length < maxSlots && physicalCount < physicalLimit;
}
