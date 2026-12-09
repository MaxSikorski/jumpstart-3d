// Built body meshes packed into a project file (and unpacked when it's opened), so a design
// with very slow bodies opens straight away on any computer. Typed arrays become base64, and the
// whole thing is gzipped when the browser can.
// jumpstart-3d: Int16Array (a multicolour group's faceKids, the JumpStart original 3.0.8.5) and Int8Array were missing, so faceKids came back
// as a plain object and the scene threw on it; read through Object.hasOwn, so "$t": "constructor" in a file cannot reach Object
const TYPES = { Float32Array, Uint32Array, Int32Array, Uint16Array, Uint8Array, Int16Array, Int8Array };
const typeOf = (name) => (typeof name === "string" && Object.hasOwn(TYPES, name) ? TYPES[name] : null); // jumpstart-3d
// jumpstart-3d: faceKids (which part each face came from) is written as a plain list of numbers, so the JumpStart original 3.0.8.62 (which
// calls faceKids.forEach and has no Int16Array in its TYPES) can still open our files. Reading gives an Int16Array back from that list, from an
// Int16Array, and from the object older files hold ({ "0": 0, "1": 1, "2": -1 }). Anything else (a number, a string, a key out of order, a
// value that is not a part index) is dropped, so the body shows in one colour instead of stopping the scene.
function readFaceKids(v) {
  if (ArrayBuffer.isView(v)) return v instanceof Int16Array ? v : undefined;
  if (!v || typeof v !== "object") return undefined;
  const keys = Object.keys(v), out = new Int16Array(keys.length);
  for (let i = 0; i < keys.length; i++) {
    const x = v[keys[i]];
    if (keys[i] !== String(i) || !Number.isInteger(x) || x < -1 || x > 32767) return undefined;
    out[i] = x;
  }
  return out;
}
function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(str) {
  const s = atob(str), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function gz(bytes) { // jumpstart-3d: packing only; unpacking reads through gunzipCapped
  const S = globalThis.CompressionStream;
  if (!S) return null;
  const st = new Blob([bytes]).stream().pipeThrough(new S("gzip"));
  return new Uint8Array(await new Response(st).arrayBuffer());
}
// jumpstart-3d: how big a project file's built meshes may grow when they are unpacked. A few kilobytes of gzip can expand to
// gigabytes, so the bytes are counted as they come out and the unpacking stops at the cap: one mesh at most LIMITS.mesh, and all
// the meshes of one Open (or one Class Quest convert request) together at most LIMITS.open (LIMITS.convert). A mesh over the cap is
// skipped and that body is built from its recipe instead, as if the file had no built shape for it.
export const LIMITS = { mesh: 128 * 1048576, open: 512 * 1048576, convert: 256 * 1048576 };
export const TOO_BIG = "A built shape in this file is too big to unpack.";
// jumpstart-3d: one budget per Open or convert request, shared by all its meshes: unpackMesh(str, budget) takes off every byte it
// unpacks, kept or refused (a refused mesh was still expanded up to its cap), and unpacks nothing more once the budget is spent
export const unpackBudget = (kind = "open") => ({ left: Object.hasOwn(LIMITS, kind) ? LIMITS[kind] : LIMITS.open });
async function gunzipCapped(bytes, max, budget) { // jumpstart-3d: budget is charged as the bytes come out
  const S = globalThis.DecompressionStream;
  if (!S) throw new Error("This browser cannot unpack built shapes.");
  const reader = new Blob([bytes]).stream().pipeThrough(new S("gzip")).getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    budget.left -= value.byteLength; // jumpstart-3d: charged before the check, so a refused mesh pays for what it expanded
    if (n > max) { reader.cancel().catch(() => {}); throw new Error(TOO_BIG); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}
export async function packMesh(mesh) {
  const json = JSON.stringify(mesh, (k, v) => {
    if (k === "faceKids" && v instanceof Int16Array) return Array.from(v); // jumpstart-3d: a plain list, see readFaceKids
    if (v && ArrayBuffer.isView(v) && typeOf(v.constructor.name)) return { $t: v.constructor.name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    return v;
  });
  const raw = new TextEncoder().encode(json);
  const z = await gz(raw).catch(() => null);
  return z ? "g:" + b64(z) : "j:" + b64(raw);
}
export async function unpackMesh(str, budget = unpackBudget()) { // jumpstart-3d: budget
  if (!(budget.left > 0)) throw new Error(TOO_BIG); // jumpstart-3d: the request's budget is spent: nothing more is unpacked
  const max = Math.min(LIMITS.mesh, budget.left); // jumpstart-3d
  if (typeof str !== "string" || str.length > (max / 3) * 4 * 1.01 + 64) throw new Error(TOO_BIG); // jumpstart-3d: base64 is 4 characters for 3 bytes (gzip of hard-to-pack data is a little bigger)
  let raw = unb64(str.slice(2));
  if (str.startsWith("g:")) raw = await gunzipCapped(raw, max, budget); // jumpstart-3d: charges the budget itself
  else budget.left -= raw.length; // jumpstart-3d: a plain mesh's bytes, kept or refused
  if (raw.length > max) throw new Error(TOO_BIG); // jumpstart-3d
  return JSON.parse(new TextDecoder().decode(raw), (k, v) => {
    if (v && typeof v === "object" && typeOf(v.$t) && typeof v.d === "string") { // jumpstart-3d: typeOf
      const T = typeOf(v.$t), b = unb64(v.d); // jumpstart-3d
      v = new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); // jumpstart-3d: falls through to the faceKids check
    }
    if (k === "faceKids") return readFaceKids(v); // jumpstart-3d: a list, an old file's object, or a damaged value (dropped)
    return v;
  });
}
