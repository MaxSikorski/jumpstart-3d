// Check simulation metadata before it becomes UI styles or typed arrays.
export function cleanSimMetadata(js) {
  if (Array.isArray(js.slots)) js.slots = js.slots.map((v) => {
    const q = v && typeof v === 'object' ? v : {};
    const out = { color: typeof q.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(q.color) ? q.color : '#888888', name: String(q.name || '').slice(0, 60) };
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
  for (const p of js.parts) for (const op of Array.isArray(p?.ops) ? p.ops : []) if (op && op.sub) {
    op.sub = Array.isArray(op.sub) ? op.sub.filter((v) => Array.isArray(v) && Number.isInteger(v[1]) && v[1] >= 1 && v[1] <= 4096 && Array.isArray(v[2])) : [];
  }
  return js;
}
