// Body pose from a camera picture, for motion capture (Chisel → Puppet Animator, Game Studio).
// MoveNet SinglePose Lightning (Google, Apache-2.0) running on TensorFlow.js, both built into the
// app so it works offline. Nothing is loaded until motion capture is first used.
// detect({ data, width, height }) takes a square RGBA picture (any size; 192 × 192 is best) and
// gives 17 keypoints { x, y, s } (0..1 across / down the picture, s = confidence), in MoveNet's
// order: nose, eyes L/R, ears L/R, shoulders L/R, elbows L/R, wrists L/R, hips L/R, knees L/R, ankles L/R
// ("L" is the person's own left).
import { helperAsset } from "./helperpages.js"; // jumpstart-3d: the pose model (4.6 MB gzipped) and TensorFlow.js load on first use (tools/helper-files.mjs "on-use"); the single file keeps them inline

export const KP = ["nose", "eyeL", "eyeR", "earL", "earR", "shoulderL", "shoulderR", "elbowL", "elbowR", "wristL", "wristR", "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR"];
let loading = null, tf = null, model = null, backend = "";

function b64bytes(s) {
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

export function loadPose(onStatus) {
  if (loading) return loading;
  loading = (async () => {
    onStatus && onStatus("Loading the pose model…");
    // the published web page keeps these two next to it (a size limit); the downloaded app has them inside
    const ext = (t, f) => (t.startsWith("@external") ? fetch(f).then((r) => { if (!r.ok) throw new Error("pose model missing"); return r.text(); }) : Promise.resolve(t));
    const [TFJS, MODEL] = await Promise.all([helperAsset("tfjs_esm.txt"), helperAsset("pose_model.txt")]); // jumpstart-3d: on-use helper files, as the import above
    const [tfText, modelText] = await Promise.all([ext(TFJS, "tfjs_esm.js"), ext(MODEL, "pose_model.json")]);
    const url = URL.createObjectURL(new Blob([tfText], { type: "text/javascript" }));
    tf = await import(/* @vite-ignore */ url);
    URL.revokeObjectURL(url);
    for (const b of ["webgl", "cpu"]) {
      try { if (await tf.setBackend(b)) { await tf.ready(); backend = b; break; } } catch (e) { /* next */ }
    }
    const m = JSON.parse(modelText);
    model = await tf.loadGraphModel(tf.io.fromMemory({ modelTopology: m.modelTopology, format: m.format, signature: m.signature, weightSpecs: m.weightSpecs, weightData: b64bytes(m.weights) }));
    // the first run compiles the shaders: do it now, not during the capture
    const z = tf.zeros([1, 192, 192, 3], "int32"), r = model.execute(z);
    await r.data(); z.dispose(); r.dispose();
    onStatus && onStatus("Ready (" + backend + ")");
    return true;
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

// a square RGBA picture -> 17 keypoints
export async function detectPose(img) {
  await loadPose();
  const { width: w, height: h } = img, src = img.data, n = 192;
  const rgb = new Int32Array(n * n * 3);
  for (let y = 0; y < n; y++) {
    const sy = Math.min(h - 1, Math.floor(((y + 0.5) * h) / n));
    for (let x = 0; x < n; x++) {
      const sx = Math.min(w - 1, Math.floor(((x + 0.5) * w) / n)), i = (sy * w + sx) * 4, o = (y * n + x) * 3;
      rgb[o] = src[i]; rgb[o + 1] = src[i + 1]; rgb[o + 2] = src[i + 2];
    }
  }
  const t = tf.tensor(rgb, [1, n, n, 3], "int32"), r = model.execute(t), d = await r.data();
  t.dispose(); r.dispose();
  const out = [];
  for (let k = 0; k < 17; k++) out.push({ y: d[k * 3], x: d[k * 3 + 1], s: d[k * 3 + 2] });
  return out;
}

export const poseBackend = () => backend;
