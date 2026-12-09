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
async function gz(bytes, back) {
  const S = back ? globalThis.DecompressionStream : globalThis.CompressionStream;
  if (!S) return null;
  const st = new Blob([bytes]).stream().pipeThrough(new S("gzip"));
  return new Uint8Array(await new Response(st).arrayBuffer());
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
export async function unpackMesh(str) {
  let raw = unb64(str.slice(2));
  if (str.startsWith("g:")) raw = await gz(raw, true);
  return JSON.parse(new TextDecoder().decode(raw), (k, v) => {
    if (v && typeof v === "object" && typeOf(v.$t) && typeof v.d === "string") { // jumpstart-3d: typeOf
      const T = typeOf(v.$t), b = unb64(v.d); // jumpstart-3d
      v = new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); // jumpstart-3d: falls through to the faceKids check
    }
    if (k === "faceKids") return readFaceKids(v); // jumpstart-3d: a list, an old file's object, or a damaged value (dropped)
    return v;
  });
}
