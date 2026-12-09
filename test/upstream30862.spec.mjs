// The JumpStart original 3.0.8.22 to 3.0.8.62, one outcome test per feature, on both builds:
// Marble Run pole height (kept through save, reload and the safety cleaner), the eight Marble Run tool guides
// (their checks work before the studio is loaded), JumpStart Academy with Check my work (ticking a step by hand
// does not make it count), Send to Class Quest (a code stream that rebuilds the project, nothing sent), Convert
// mode (answers only its parent and keeps nothing; site build), Fold and Curve (editable bend steps that are
// closed solids of the right size), Autoform, the Beginner Ruler, the shape library (ready-made multicolor
// groups; the picture sheet loads only when shown), and Scan Studio (loads on first open, reads a point file,
// saves an STL, and a .jsscan project comes back the same).
// jumpstart-3d: and the review fixes of the port: Scan Studio asks before closing with work not saved (Escape in a box only leaves
// the box), Simple's More › Shapes and Search tools add a basic shape whatever the strip shows, the Ruler lets a dialog take Escape
// first and reads in inches, Send to Class Quest shows only the newest code, a multicolor kit keeps its colors when resized,
// share links carry Autoform sheets, scans and Multicolor off, the Academy fits a phone, and Convert answers ok:false when a body
// failed or the engine could not start.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { VERSION } from "../src/version.js";
import { body, boot, bodies, buildOf, exportBytes, IDENTITY, loadDoc, newDoc, openMaker, prim, sha256, waitIdle, watchErrors } from "./helpers.mjs";

const translated = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const fixture = (name) => { const j = JSON.parse(readFileSync(new URL(`./projects/${name}.json`, import.meta.url), "utf8")); return j.doc || j; };
const bytesOf = async (download) => { const parts = []; for await (const c of await download.createReadStream()) parts.push(c); return Buffer.concat(parts); };
// every toast the app shows from now on, in order (they go away after a few seconds)
const recordToasts = (page) => page.evaluate(() => { const a = window.__app, show = a.toast; window.__toasts = []; a.toast = (m, ...rest) => { window.__toasts.push(String(m)); return show.call(a, m, ...rest); }; });
const toasts = (page) => page.evaluate(() => window.__toasts.slice());

// a point cloud as a 3D scanner saves it: a ball 40 mm across, with normals (PLY, text)
function ballPly() {
  const n = 1800, ga = Math.PI * (3 - Math.sqrt(5)), rows = [];
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * i + 1) / n, s = Math.sqrt(1 - z * z), a = i * ga, v = [s * Math.cos(a), s * Math.sin(a), z];
    rows.push([v[0] * 20, v[1] * 20, v[2] * 20 + 20, ...v].map((q) => q.toFixed(5)).join(" "));
  }
  return `ply\nformat ascii 1.0\nelement vertex ${n}\n${["x", "y", "z", "nx", "ny", "nz"].map((p) => "property float " + p).join("\n")}\nend_header\n${rows.join("\n")}\n`;
}
async function importScan(page, name, text) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#sc-open").click()]);
  await chooser.setFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(text) });
}

// the page's resource list (the buffer is enlarged before boot, so nothing loaded at startup falls out of it)
const loadedFiles = (page, re) => page.evaluate((src) => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => new RegExp(src).test(n)), re.source);
const SCAN_CHUNK = /\/scanstudio-[^/]+\.js$/, KIT_CHUNK = /\/kitthumbs-[^/]+\.js$/, BEAM_CHUNK = /\/beamcode-[^/]+\.js$/;

// a binary STL's size, volume and open edges (an edge used by other than exactly two triangles)
function stlInfo(bytes) {
  const n = bytes.readUInt32LE(80), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], edges = new Map();
  let vol = 0;
  for (let t = 0; t < n; t++) {
    const o = 84 + t * 50 + 12;
    const P = [0, 1, 2].map((i) => [0, 4, 8].map((d) => bytes.readFloatLE(o + i * 12 + d)));
    for (const p of P) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
    const [a, b, c] = P;
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    const K = P.map((p) => p.map((v) => Math.round(v * 1e4)).join(","));
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const e = K[i] < K[j] ? K[i] + "|" + K[j] : K[j] + "|" + K[i]; edges.set(e, (edges.get(e) || 0) + 1); }
  }
  let open = 0;
  for (const c of edges.values()) if (c !== 2) open++;
  return { triangles: n, min, max, size: max.map((v, k) => v - min[k]), volume: Math.abs(vol), open };
}

// a body's box in the world, from the mesh the scene draws
const worldBox = (page, id) => page.evaluate((id) => {
  const v = window.__app.scene.views.get(id), e = v.group.matrix.elements, V = v.data.vertices;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) {
    const x = V[i], y = V[i + 1], z = V[i + 2];
    const p = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
  }
  return { min, max, size: max.map((m, k) => m - min[k]) };
}, id);

async function field(page, id, value) {
  const input = page.locator("#" + id);
  await input.fill(String(value));
  await input.press("Tab");
}
async function accept(page) {
  await page.locator("#cmd-ok").click();
  await expect(page.locator("#cmd")).toBeHidden();
  await waitIdle(page);
}
const studio = (page) => page.getByRole("dialog", { name: "Marble Run Maker" });
async function openStudio(page) {
  await page.evaluate(() => window.__app.openMarble());
  await expect(studio(page)).toBeVisible();
  await page.waitForFunction(() => window.__app.marble?._ui()?.lay);
}
async function makeProfile(page) {
  await page.locator("#btn-tutorials").click();
  await page.locator("#tut-academy").click();
  await page.locator("#ac-new").click();
  await page.fill("#ac-first", "Maria");
  await page.fill("#ac-last", "Lopez");
  await page.selectOption("#ac-grade", "5");
  await page.locator("#ac-save").click();
  await expect(page.locator("#academy .ac-name")).toHaveText("Maria Lopez");
}

test.describe("in the app", () => {
  test.beforeEach(async ({ page }, info) => {
    await page.addInitScript(() => { try { performance.setResourceTimingBufferSize(10_000); } catch {} });
    await boot(page, info);
  });

  test("Marble Run pole height: ▲ ▼ lift the whole run, it survives save and reload, and the safety cleaner bounds it", async ({ page }, info) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Tall poles", "beginner"));
    await openStudio(page);
    const label = page.locator("#mr-height .mr-step span");
    const tallest = () => page.evaluate(() => Math.max(...window.__app.marble._ui().lay.supports.map((c) => c.plan.top)));
    await expect(label).toHaveText("16 mm up");
    await expect(page.locator("#mr-lift-down")).toBeDisabled();
    const low = await tallest();
    await page.locator("#mr-lift-up").click();
    await page.locator("#mr-lift-up").click();
    await page.locator("#mr-lift-down").click();
    await page.locator("#mr-lift-up").click();
    await expect(label).toHaveText("36 mm up");
    expect(await tallest()).toBeCloseTo(low + 20, 0);
    expect(await page.evaluate(() => window.__store.doc.marbleRun.lift)).toBe(20);
    await page.locator("#mr-close").click();
    await expect(studio(page)).toBeHidden();

    // saved, the page opened again: the design keeps it and the studio shows it
    await page.evaluate(() => window.__app.projects.saveNow());
    await boot(page, info);
    expect(await page.evaluate(() => [window.__store.doc.name, window.__store.doc.marbleRun.lift, typeof window.__app.marble])).toEqual(["Tall poles", 20, "undefined"]);
    await openStudio(page);
    await expect(label).toHaveText("36 mm up");
    expect(await page.evaluate(() => window.__app.marble._ui().run.lift)).toBe(20);
    await page.locator("#mr-close").click();

    // a file can say anything: too tall is cut to 400 mm, a word is no lift at all
    for (const [lift, shown, kept] of [[9999, "416 mm up", 400], ["very tall", "16 mm up", 0]]) {
      await page.evaluate((lift) => { window.__store.doc.marbleRun.lift = lift; }, lift);
      await openStudio(page);
      await expect(label).toHaveText(shown);
      expect(await page.evaluate(() => window.__app.marble._ui().run.lift)).toBe(kept);
      await page.locator("#mr-close").click();
      await expect(studio(page)).toBeHidden();
    }
    expect(errors).toEqual([]);
  });

  test("Marble Run tool guides: eight more on the tab; one starts and its checks work before the studio is loaded", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Before the guide", "beginner"));
    await page.locator("#btn-tutorials").click();
    await page.locator("#tut-tab-marble").click();
    await expect(page.locator("#tut-cards .tut-card")).toHaveCount(20);
    await expect(page.locator("#tut-cards .tut-card", { hasText: "Tool guide" })).toHaveCount(8);
    await page.locator("#tut-m-t-move").click();
    await expect(page.locator("#tut-panel")).toBeVisible();
    expect(await page.evaluate(() => [typeof window.__app.marble, window.__app.tutorials.current.id, typeof window.__store.doc.marbleRun])).toEqual(["undefined", "m-t-move", "object"]);

    // the first step ticks itself off with the studio still not loaded
    await page.fill("#tut-last", "Lopez"); await page.fill("#tut-first", "Maria"); await page.fill("#tut-item", "Moving Day");
    await page.click("#tut-name-apply");
    await expect(page.locator("#tut-panel .tut-step.done")).toBeVisible();
    expect(await page.evaluate(() => window.__store.doc.name)).toBe("Lopez, Maria, Moving Day");

    // every tool-guide check answers for any saved run, even a broken one from a file, and never throws
    const thrown = await page.evaluate(() => {
      const { T, list } = window.__app.tutorials, bad = [], saved = window.__store.doc.marbleRun;
      for (const r of [undefined, { pieces: 5, signs: "x", decor: null, marbles: {}, lift: "high" }, { pieces: [null, { type: "constructor" }], lift: {} }, { pieces: [null], signs: [null], decor: [null, { kind: "stand", text: 23 }], marbles: [null], lift: -5 }]) {
        window.__store.doc.marbleRun = r;
        for (const t of list.filter((x) => /^m-t-/.test(x.id))) for (const s of t.steps) {
          if (s.check) try { s.check(T); } catch (e) { bad.push(t.id + ": " + s.title + ": " + e.message); }
        }
      }
      window.__store.doc.marbleRun = saved;
      return bad;
    });
    expect(thrown).toEqual([]);

    // the pole height steps read the run saved in the design, so they work without the studio too
    const poles = (lift) => page.evaluate((lift) => {
      const { T, list } = window.__app.tutorials, steps = list.find((t) => t.id === "m-t-move").steps;
      window.__store.doc.marbleRun = { ...window.__store.doc.marbleRun, lift };
      return ["Taller poles", "Shorter poles"].map((title) => !!steps.find((s) => s.title === title).check(T));
    }, lift);
    expect(await poles(0)).toEqual([false, false]);
    expect(await poles(20)).toEqual([true, false]);
    expect(await poles(10)).toEqual([false, true]);
    expect(await page.evaluate(() => typeof window.__app.marble)).toBe("undefined");
    expect(errors).toEqual([]);
  });

  test("Academy: a profile, lesson 1, and Check my work: a step ticked by hand but not in the design does not count", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Before the Academy", "beginner"));
    await makeProfile(page);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("jumpstart3d.academy.v1")).profiles.map((p) => [p.first, p.last, p.grade]))).toEqual([["Maria", "Lopez", 5]]);

    // lesson 1 of grades 4-5 is the Gem trophy tutorial, with the Check my work button
    await page.locator("#ac-l1 .btn.primary").click();
    await expect(page.locator("#tut-panel")).toBeVisible();
    expect(await page.evaluate(() => window.__app.tutorials.current.id)).toBe("b-t-gem");
    await expect(page.locator("#tut-acheck")).toBeVisible();
    const cylinder = await page.evaluate(() => window.__app.tutorials.list.find((t) => t.id === "b-t-gem").steps[1].title);

    await page.fill("#tut-last", "Lopez"); await page.fill("#tut-first", "Maria"); await page.fill("#tut-item", "Gem Trophy");
    await page.click("#tut-name-apply");
    await page.locator("#tut-next").click();
    await expect(page.locator("#tut-panel h3")).toHaveText(cylinder);
    // "I did this" without making the cylinder
    await page.locator("#tut-check").check();
    await page.locator("#tut-acheck").click();
    const report = page.locator("#academy");
    await expect(report.locator(".ac-verdict.bad")).toContainText("Almost!");
    await expect(report.locator(".ac-check li.bad", { hasText: "2. " + cylinder })).toHaveCount(1);
    await expect(report.locator(".ac-check li.good", { hasText: "1. " })).toHaveCount(1); // the name is right
    expect(await page.evaluate(() => window.__app.academy.profile().mastered)).toEqual({});
    // Go fix it goes back to the first thing that is not right
    await report.locator("#ac-fixfirst").click();
    await expect(report).toBeHidden();
    expect(await page.evaluate(() => window.__app.tutorials.current.step)).toBe(1);

    // now really make the 40 × 40 × 8 cylinder: that step counts, the rest still do not
    await page.evaluate((m) => window.__store.update((d) => {
      d.bodies.push({ id: "stand", name: "Cylinder", seq: 1, color: "#3b82c4", hole: false, hidden: false, m, node: { t: "prim", kind: "cylinder", p: { w: 40, d: 40, h: 8 }, mods: [] } });
    }, "Add cylinder"), IDENTITY);
    await waitIdle(page);
    await page.locator("#tut-acheck").click();
    await expect(report.locator(".ac-check li.good", { hasText: "2. " + cylinder })).toHaveCount(1);
    await expect(report.locator(".ac-check li.bad", { hasText: "2. " + cylinder })).toHaveCount(0);
    await expect(report.locator(".ac-verdict.bad")).toBeVisible();
    expect(await page.evaluate(() => window.__app.academy.profile().mastered)).toEqual({});
    expect(errors).toEqual([]);
  });

  test("Send to Class Quest: the project as a stream of codes that rebuilds it with the student's name, and nothing goes out", async ({ page }, info) => {
    const errors = watchErrors(page);
    const site = buildOf(info) === "site", origin = new URL(info.project.use.baseURL).origin;
    expect(await loadedFiles(page, BEAM_CHUNK)).toEqual([]); // the code library is not part of startup
    await loadDoc(page, newDoc("Lopez, Maria, Name Keychain", "beginner", { bodies: [body("b1", "Tag", prim("box", { w: 40, d: 15, h: 3, r: 0, c: 0 }))] }));
    await makeProfile(page);
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.locator("#ac-send").click();
    await expect(page.locator("#beam-send")).toBeVisible();
    await page.waitForFunction(() => document.querySelector("#beam-send beam-send")?.sender?.enc, null, { timeout: 60_000 });
    await expect(page.locator("#beam-send .bs-note")).toHaveText(/^Ready: .+\.json$/);
    await expect(page.locator('#beam-send .bs-opt[aria-checked="true"]')).toHaveAttribute("data-fmt", "json");
    await expect(page.locator("#beam-send .bs-who")).toContainText("Maria Lopez");

    // read the codes back off the screen, as the teacher's camera would
    const got = await page.evaluate(async () => {
      const s = document.querySelector("#beam-send beam-send").sender, c = s.canvas, x = c.getContext("2d"), dec = new window.Beamcode.engine.Decoder();
      let frames = 0;
      for (; frames < 1500 && !dec.done; frames++) { s.frame(); const r = window.Beamcode.qr.decode(x.getImageData(0, 0, c.width, c.height), { maxSide: 4000, invert: false }); if (r) dec.push(r.bytes); }
      if (!dec.done) return { frames };
      const r = await dec.finish(), want = await window.__app.makeExportFile("json");
      const text = new TextDecoder().decode(r.bytes), wantText = new TextDecoder().decode(want.bytes);
      return { frames, name: r.name, ok: r.ok, details: r.details, sameDoc: JSON.stringify(JSON.parse(text).doc) === JSON.stringify(JSON.parse(wantText).doc), bodies: JSON.parse(text).doc.bodies.map((b) => b.name) };
    });
    expect(got.ok, `decoded in ${got.frames} frames`).toBe(true);
    expect(got.name).toMatch(/\.json$/);
    expect(got.sameDoc).toBe(true);
    expect(got.bodies).toEqual(["Tag"]);
    expect(got.details).toMatchObject({ first: "Maria", last: "Lopez", grade: "5", assignment: "Name Keychain", format: "json" });
    // only this app's own files (the code library's chunk on the site); nothing to any other address
    expect(requests.filter((u) => !(u.startsWith(origin + "/") || /^(data|blob|file):/.test(u)))).toEqual([]);
    if (site) expect(await loadedFiles(page, BEAM_CHUNK)).toHaveLength(1);
    await page.locator("#beam-send .xbtn").click();
    await expect(page.locator("#beam-send")).toHaveCount(0);
    await expect(page.locator("#exp-beam")).toHaveCount(1); // also in Open/Export
    expect(errors).toEqual([]);
  });

  test("Bender: Fold makes an editable bend step; the bent strip is a closed solid of the expected size; Curve 360° makes a ring", async ({ page }) => {
    test.setTimeout(180_000);
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Bends", "beginner", { seq: 2, bodies: [
      body("strip", "Strip", prim("box", { w: 60, d: 20, h: 3, r: 0, c: 0 })),
      body("band", "Band", prim("box", { w: 70, d: 12, h: 2, r: 0, c: 0 }), translated(0, 80, 0)),
    ] }));
    // Fold: a bend line 15 mm from the left end, 90° up
    await page.evaluate(() => window.__app.select(["strip"]));
    await openMaker(page, "bb-bender");
    await expect(page.locator("#bd-angle")).toBeVisible();
    await field(page, "bd-pos", 15);
    await field(page, "bd-angle", 90);
    await accept(page);
    const mods = () => page.evaluate(() => window.__store.doc.bodies.find((b) => b.id === "strip").node.mods);
    const [bend] = await mods();
    expect(bend).toMatchObject({ t: "bend", kind: "fold", angle: 90 });
    expect((await bodies(page)).map((b) => b.error)).toEqual([null, null]);
    const folded = await worldBox(page, "strip");
    expect(folded.min[0]).toBeCloseTo(-30, 0);
    expect(folded.max[0]).toBeGreaterThan(-17); // the long end stands up at the bend line (x = -15)
    expect(folded.max[0]).toBeLessThan(-9);
    expect(folded.max[2]).toBeGreaterThan(40);
    expect(folded.max[2]).toBeLessThan(52);
    expect(folded.size[1]).toBeCloseTo(20, 0);

    // the file is one closed solid with about the strip's volume
    await page.evaluate(() => window.__app.select(["strip"]));
    const stl = stlInfo((await exportBytes(page, "stl")).bytes);
    expect(stl.open).toBe(0);
    expect(stl.volume).toBeGreaterThan(3600 * 0.9);
    expect(stl.volume).toBeLessThan(3600 * 1.1);
    expect(stl.size[2]).toBeCloseTo(folded.size[2], 0);

    // the bend is a step on the shape: edit it to 45°, and a longer strip keeps its bend
    await page.evaluate(() => { window.__app.setMode("advanced"); window.__app.select(["strip"]); });
    const step = page.locator(`.tl-item[data-mod="${bend.id}"]`);
    await expect(step).toHaveAttribute("aria-label", "Bend 90°");
    await step.dblclick();
    await expect(page.locator("#bd-angle")).toHaveValue(/^90/);
    await field(page, "bd-angle", 45);
    await accept(page);
    expect(await mods()).toEqual([expect.objectContaining({ id: bend.id, t: "bend", angle: 45 })]);
    await expect(step).toHaveAttribute("aria-label", "Bend 45°");
    const at45 = await worldBox(page, "strip");
    expect(at45.max[2]).toBeLessThan(folded.max[2] - 5);
    expect(at45.max[0]).toBeGreaterThan(5);
    await page.evaluate(() => window.__store.update((d) => { d.bodies.find((b) => b.id === "strip").node.p.w = 80; }, "Longer strip"));
    await waitIdle(page);
    expect((await bodies(page))[0].error).toBeNull();
    expect((await worldBox(page, "strip")).max[2]).toBeGreaterThan(at45.max[2] + 10);
    await page.evaluate(() => window.__app.setMode("beginner"));

    // Curve: the whole band, 360° up, closes into a ring about 24 mm across
    await page.evaluate(() => window.__app.select(["band"]));
    await openMaker(page, "bb-bender");
    await page.locator("#bd-mode button", { hasText: "Curve" }).click();
    await page.locator("#bd-dir button", { hasText: "Up" }).click();
    await field(page, "bd-curve", 360);
    await accept(page);
    expect(await page.evaluate(() => window.__store.doc.bodies.find((b) => b.id === "band").node.mods)).toEqual([expect.objectContaining({ t: "bend", kind: "curve", angle: 360 })]);
    expect((await bodies(page)).map((b) => b.error)).toEqual([null, null]);
    const ring = await worldBox(page, "band");
    expect(Math.abs(ring.size[0] - 24.3)).toBeLessThan(1.5);
    expect(Math.abs(ring.max[2] - 24.3)).toBeLessThan(1.5);
    expect(ring.size[1]).toBeCloseTo(12, 0);
    expect(errors).toEqual([]);
  });

  test("Autoform: a sheet formed over a dome is a new body just over the mold, and the mold is hidden", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Vacuum form", "beginner", { seq: 1, bodies: [body("dome", "Dome", prim("hemisphere", { w: 30, d: 30, h: 15 }))] }));
    await page.evaluate(() => window.__app.select(["dome"]));
    await openMaker(page, "bb-bender");
    await page.locator("#bd-mode button", { hasText: "Autoform" }).click();
    await field(page, "af-t", 1.5);
    await accept(page);
    const sheet = await page.evaluate(() => {
      const b = window.__store.doc.bodies.find((x) => x.autoform);
      return b && { id: b.id, t: b.node.t, asset: !!window.__store.doc.assets[b.node.asset], autoform: b.autoform, moldHidden: window.__store.doc.bodies.find((x) => x.id === "dome").hidden };
    });
    expect(sheet).toMatchObject({ t: "mesh", asset: true, moldHidden: true, autoform: { t: 1.5 } });
    const formed = (await bodies(page)).find((b) => b.id === sheet.id);
    expect(formed.error).toBeNull();
    expect(formed.volume).toBeGreaterThan(0);
    const box = await worldBox(page, sheet.id);
    expect(box.max[2]).toBeGreaterThan(15 + 1.5 - 0.3);
    expect(box.max[2]).toBeLessThan(15 + 0.3 + 1.5 + 0.4);
    expect(box.size[0]).toBeGreaterThan(30); // the flange reaches past the mold
    expect(errors).toEqual([]);
  });

  test("Ruler: lay it on the workplane, read a shape's distances and sizes, and type new ones", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Measure up", "beginner", { seq: 1, bodies: [body("cube", "Cube", prim("box", { w: 20, d: 20, h: 20, r: 0, c: 0 }), translated(20, 15, 0))] }));
    await openMaker(page, "bb-ruler");
    await expect(page.locator("#bb-ruler")).toHaveAttribute("aria-pressed", "true");
    // frame the ruler's corner and the cube so the click lands on the 3D view, not under a panel
    await page.evaluate(() => { const vp = window.__app.vp, fov = (vp.persp.fov * Math.PI) / 180; vp.animateTo({ target: vp.view.target.clone().set(0, -2.5, 12.5), dist: (63 / Math.sin(fov / 2)) * 1.3 }); });
    await page.waitForTimeout(1000);
    const at = await page.evaluate(() => {
      const vp = window.__app.vp, r = vp.canvas.getBoundingClientRect(), s = vp.project(vp.view.target.clone().set(-30, -30, 0));
      const x = r.left + s[0], y = r.top + s[1], hit = document.elementFromPoint(x, y);
      return { x, y, canvas: hit === vp.canvas, hit: hit ? hit.tagName + "#" + hit.id + "." + hit.className : "nothing" };
    });
    expect(at.canvas, "the ruler's corner point is on the 3D view, found " + at.hit + " at " + Math.round(at.x) + "," + Math.round(at.y)).toBe(true);
    await page.mouse.click(at.x, at.y);
    await page.evaluate(() => window.__app.select(["cube"]));
    const values = () => page.evaluate(() => ["x", "y", "w", "d", "h"].map((k) => document.getElementById("ruler-" + k)?.value).join(","));
    await expect.poll(values).toBe("40,35,20,20,20");
    await page.locator("#ruler-x").fill("50");
    await page.locator("#ruler-x").press("Enter");
    await expect.poll(() => page.evaluate(() => window.__store.doc.bodies[0].m[12])).toBe(30);
    await page.locator("#ruler-h").fill("35");
    await page.locator("#ruler-h").press("Enter");
    await expect.poll(() => page.evaluate(() => window.__store.doc.bodies[0].node.p.h)).toBe(35);
    await waitIdle(page);
    expect((await bodies(page))[0]).toMatchObject({ error: null, volume: 20 * 20 * 35 });
    await expect.poll(values).toBe("50,35,20,20,35");
    await page.locator("#ruler-close").click();
    await expect(page.locator("#bb-ruler")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#ruler-x")).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("shape library: a ready-made object drops in as a multicolor group; its tile pictures load only when the strip shows them", async ({ page }, info) => {
    const errors = watchErrors(page);
    const site = buildOf(info) === "site";
    await loadDoc(page, newDoc("Garage", "beginner"));
    expect(await loadedFiles(page, KIT_CHUNK)).toEqual([]); // not part of startup
    await expect(page.locator("#dock-cat")).toHaveValue("basic");
    const cats = await page.locator("#dock-cat option").allTextContents();
    expect(cats.length).toBeGreaterThanOrEqual(13);
    expect(cats).toEqual(expect.arrayContaining(["Cars & trucks", "Animals & pets"]));
    expect(await loadedFiles(page, KIT_CHUNK)).toEqual([]);

    await page.selectOption("#dock-cat", "vehicles");
    const tiles = page.locator("#dock-track .tile");
    await expect(page.locator('#dock-track .tile[data-kind="race-car"]')).toHaveCount(1);
    expect(await tiles.count()).toBeGreaterThanOrEqual(8);
    // the picture sheet arrives and every tile swaps its drawn picture for its own
    await expect.poll(async () => (await tiles.count()) - (await page.locator("#dock-track .tile .kthumb").count())).toBe(0);
    if (site) expect(await loadedFiles(page, KIT_CHUNK)).toHaveLength(1);

    await page.locator('#dock-track .tile[data-kind="race-car"]').click();
    await expect.poll(() => page.evaluate(() => window.__store.doc.bodies.length)).toBe(1);
    await waitIdle(page);
    const car = await page.evaluate(() => {
      const b = window.__store.doc.bodies[0], v = window.__app.scene.views.get(b.id);
      return { n: window.__store.doc.bodies.length, name: b.name, kit: b.kit, t: b.node.t, multi: b.node.multi, parts: b.node.children.length, colors: new Set(b.node.children.filter((c) => !c.hole).map((c) => c.color)).size, mats: v.mats.length };
    });
    expect(car.name).toMatch(/^Race car( \d+)?$/); // jumpstart-3d: we number new bodies
    expect(car).toMatchObject({ n: 1, kit: "race-car", t: "group", multi: true });
    expect(car.parts).toBeGreaterThan(10);
    expect(car.colors).toBeGreaterThanOrEqual(4);
    expect(car.mats).toBeGreaterThanOrEqual(6); // drawn in its colors, not one
    expect((await bodies(page))[0].error).toBeNull();
    // jumpstart-3d: review fix B5: a ready-made kit offers Multicolor, ticked
    await page.evaluate(() => window.__app.select([window.__store.doc.bodies[0].id]));
    await expect(page.locator("#insp-multi")).toBeChecked();
    await expect(page.locator("#insp-multi-row")).toHaveText("Multicolor (each part keeps its color)");
    expect(errors).toEqual([]);
  });

  test("Scan Studio: loads on first open, reads a point file into a surface, saves an STL, and a .jsscan project comes back the same", async ({ page }, info) => {
    test.setTimeout(180_000);
    const errors = watchErrors(page);
    const site = buildOf(info) === "site";
    await loadDoc(page, newDoc("Scanning", "beginner"));
    expect(await page.evaluate(() => [typeof window.__app.scanStudio.open, window.__app.scanStudio.studio])).toEqual(["function", null]);
    expect(await loadedFiles(page, SCAN_CHUNK)).toEqual([]);

    await openMaker(page, "bb-scan");
    await expect(page.locator("#scanstudio")).toBeVisible();
    if (site) expect(await loadedFiles(page, SCAN_CHUNK)).toHaveLength(1);

    await page.selectOption("#sc-device", "scanner");
    await importScan(page, "ball.ply", ballPly());
    const info1 = page.locator("#sc-info");
    await expect(info1).toBeVisible({ timeout: 90_000 }); // Basic level: the points become a surface straight away
    await expect(page.locator("#sc-busy")).toHaveCount(0);
    const before = await info1.innerText();
    expect(before).toMatch(/triangles/);

    const stlFile = async () => {
      await page.locator('#sc-tab button[data-v="finish"]').click();
      const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#sc-stl").click()]);
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      return { name: dl.suggestedFilename(), bytes: Buffer.concat(chunks) };
    };
    const stl = await stlFile();
    expect(stl.name).toBe("ball.stl");
    const s1 = stlInfo(stl.bytes);
    expect(s1.triangles).toBeGreaterThan(200);
    for (const k of [0, 1, 2]) { expect(s1.size[k]).toBeGreaterThan(34); expect(s1.size[k]).toBeLessThan(46); }

    // save the project, close, open a fresh studio, open the project: the same scan, the same STL
    const [save] = await Promise.all([page.waitForEvent("download"), page.locator("#sc-save").click()]);
    expect(save.suggestedFilename()).toBe("ball.jsscan");
    const parts = [];
    for await (const c of await save.createReadStream()) parts.push(c);
    const project = Buffer.concat(parts);
    expect(project.subarray(0, 10).toString("latin1")).toBe("JS3DSCAN1\n");
    await page.locator("#sc-close").click();
    await expect(page.locator("#scanstudio")).toHaveCount(0);
    await openMaker(page, "bb-scan");
    await expect(page.locator("#scanstudio")).toBeVisible();
    await expect(page.locator("#sc-info")).toHaveCount(0); // nothing open yet
    const [chooser2] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#sc-openproj").click()]);
    await chooser2.setFiles({ name: "ball.jsscan", mimeType: "application/octet-stream", buffer: project });
    await expect(page.locator("#sc-info")).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => page.locator("#sc-info").innerText()).toBe(before);
    const again = await stlFile();
    expect(sha256(again.bytes)).toBe(sha256(stl.bytes));
    await page.locator("#sc-close").click();
    if (site) expect(await loadedFiles(page, SCAN_CHUNK)).toHaveLength(1); // one shared import
    expect(errors).toEqual([]);
  });

  // jumpstart-3d: review fixes S1 and S2 (rf-scan): scans live only in memory, so closing with work not saved asks first
  test("Scan Studio: Escape in a box only leaves the box; closing with a scan not saved asks first; an empty project and a 33rd scan are refused", async ({ page }) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Scanning", "beginner"));
    await recordToasts(page);
    const studio = page.locator("#scanstudio"), leave = page.locator("#sc-leave"), info = page.locator("#sc-info");
    const unsaved = () => page.evaluate(() => window.__app.scanStudio.studio._unsaved());
    await openMaker(page, "bb-scan");
    await expect(studio).toBeVisible();
    await page.selectOption("#sc-device", "scanner");
    await importScan(page, "ball.ply", ballPly());
    await expect(info).toBeVisible({ timeout: 90_000 }); // Basic level: a surface straight away, on the Fix tab
    await expect(page.locator("#sc-busy")).toHaveCount(0);
    const size = await info.innerText();
    expect(await unsaved()).toBe(true);

    // Escape in a number box leaves the box, not the studio
    await page.locator("#sc-cutz").focus();
    await page.keyboard.press("Escape");
    await expect(studio).toBeVisible();
    await expect(leave).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).not.toBe("sc-cutz");

    // Close with the scan not saved: a question; Keep working keeps everything
    await page.locator("#sc-close").click();
    await expect(leave).toBeVisible();
    await expect(leave).toContainText("Close Scan Studio?");
    await expect(leave).toContainText("1 scan is not saved");
    await page.locator("#sc-leave-stay").click();
    await expect(leave).toHaveCount(0);
    await expect(studio).toBeVisible();
    await expect.poll(() => info.innerText()).toBe(size);
    // Escape with the focus on the page asks the same; Escape again answers Keep working
    await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await page.keyboard.press("Escape");
    await expect(leave).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(leave).toHaveCount(0);
    await expect(studio).toBeVisible();

    // Save project from the question: the file is saved, then the studio closes
    await page.locator("#sc-close").click();
    await expect(leave).toBeVisible();
    const [save] = await Promise.all([page.waitForEvent("download"), page.locator("#sc-leave-save").click()]);
    expect(save.suggestedFilename()).toBe("ball.jsscan");
    const project = await bytesOf(save);
    expect(project.subarray(0, 10).toString("latin1")).toBe("JS3DSCAN1\n");
    await expect(studio).toHaveCount(0);

    // opened from that file there is nothing to lose yet
    const openProject = async (name, buffer) => {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#sc-openproj").click()]);
      await chooser.setFiles({ name, mimeType: "application/octet-stream", buffer });
    };
    await openMaker(page, "bb-scan");
    await expect(studio).toBeVisible();
    await openProject("ball.jsscan", project);
    await expect(info).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => info.innerText()).toBe(size);
    expect(await unsaved()).toBe(false);
    // a project file with no scans or pictures is refused, and what is open stays as it was
    await openProject("empty.jsscan", Buffer.concat([Buffer.from("JS3DSCAN1\n", "latin1"), Buffer.from([2, 0, 0, 0]), Buffer.from("{}")]));
    await expect.poll(async () => (await toasts(page)).filter((t) => /no scans or pictures/.test(t))).toHaveLength(1);
    expect(await page.evaluate(() => window.__app.scanStudio.studio._ui().scans.length)).toBe(1);
    await expect.poll(() => info.innerText()).toBe(size);
    expect(await unsaved()).toBe(false);
    // a change makes it unsaved again; Save project makes it saved, and then Close closes at once
    await page.locator("#sc-smoothall").click();
    await expect.poll(unsaved).toBe(true);
    await expect(page.locator("#sc-busy")).toHaveCount(0);
    await page.locator("#sc-close").click();
    await expect(leave).toBeVisible();
    await page.locator("#sc-leave-stay").click();
    const [save2] = await Promise.all([page.waitForEvent("download"), page.locator("#sc-save").click()]);
    expect(save2.suggestedFilename()).toBe("ball.jsscan");
    expect(await unsaved()).toBe(false);
    await page.locator("#sc-close").click();
    await expect(studio).toHaveCount(0);

    // 32 scans at most: the 33rd is refused before its file is read
    await openMaker(page, "bb-scan");
    await expect(studio).toBeVisible();
    const added = await page.evaluate(() => {
      const s = window.__app.scanStudio.studio, scan = (name) => ({ name, P: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]) });
      let n = 0;
      for (let i = 0; i < 32; i++) if (s._addScan(scan("s" + i))) n++;
      return { n, more: s._addScan(scan("one more")), count: s._ui().scans.length };
    });
    expect(added).toEqual({ n: 32, more: false, count: 32 });
    const before = (await toasts(page)).length;
    await page.selectOption("#sc-device", "scanner");
    await importScan(page, "ball.ply", ballPly());
    await expect.poll(async () => (await toasts(page)).slice(before)).toEqual([expect.stringContaining("There are already 32 scans")]);
    await expect(page.locator("#sc-busy")).toHaveCount(0);
    expect(await page.evaluate(() => window.__app.scanStudio.studio._ui().scans.length)).toBe(32);
    await page.locator("#sc-close").click();
    await expect(leave).toContainText("32 scans are not saved");
    await page.locator("#sc-leave-discard").click();
    await expect(studio).toHaveCount(0);
    // the refused project is reported on the console by the studio's progress box; nothing else is
    expect(errors.filter((e) => !/no scans or pictures/.test(e))).toEqual([]);
  });

  // jumpstart-3d: review fix B1 (rf-beginner): More › Shapes lists Beginner's basic shapes, not whatever the strip shows
  test("Simple: More › Shapes adds a box while the strip shows ready-made objects, and lists the basic shapes after a reload", async ({ page }, info) => {
    const errors = watchErrors(page);
    const kinds = () => page.evaluate(() => window.__store.doc.bodies.map((b) => b.node.t + ":" + b.node.kind));
    await loadDoc(page, newDoc("Simple shapes", "beginner"));
    await page.selectOption("#dock-cat", "characters");
    await expect(page.locator('#dock-track .tile[data-kind="box"]')).toHaveCount(0);
    await page.evaluate(() => window.__app.setFace("simple", true));
    await page.click("#sr-more");
    await page.fill("#simple-find", "box");
    await page.locator('#simple-more button[data-shape="box"]').click();
    await expect.poll(kinds).toEqual(["prim:box"]);
    await expect(page.locator("#dock-cat")).toHaveValue("basic");
    await expect(page.locator('#dock-track .tile[data-kind="box"]')).toHaveCount(1);
    await waitIdle(page);

    // opened again with a ready-made category saved: the list is still the basic shapes, and a click adds one
    await page.evaluate(() => localStorage.setItem("jumpstart.dockCat", JSON.stringify({ objects: "characters", holes: "basic" })));
    await boot(page, info);
    await loadDoc(page, newDoc("After a reload", "beginner"));
    await expect(page.locator("#dock-cat")).toHaveValue("characters");
    await page.evaluate(() => window.__app.setFace("simple", true));
    await page.click("#sr-more");
    await page.fill("#simple-find", "cyl");
    const cylinder = page.locator('#simple-more button[data-shape="cylinder"]');
    await expect(cylinder).toBeVisible();
    await expect(cylinder).toHaveText("Cylinder");
    await expect(page.locator('#simple-more [data-for^="dock-shape-"]:not([data-shape])')).toHaveCount(0); // no ready-made objects from the strip
    await cylinder.click();
    await expect.poll(kinds).toEqual(["prim:cylinder"]);
    await waitIdle(page);
    expect(errors).toEqual([]);
  });

  // jumpstart-3d: review fix B2 (rf-beginner): a "Beginner › Shapes" result draws the Basic shapes before it adds one
  test("Search tools: Box adds a box while the strip shows More shapes", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Search a shape", "beginner"));
    await recordToasts(page);
    await page.selectOption("#dock-cat", "more");
    await expect(page.locator('#dock-track .tile[data-kind="box"]')).toHaveCount(0);
    await page.click("#btn-toolsearch");
    await page.fill("#ts-input", "Box");
    const item = page.locator("#ts-list .ts-item").filter({ has: page.locator(".ts-g", { hasText: "Beginner › Shapes" }) }).filter({ has: page.locator(".ts-l", { hasText: /^Box$/ }) });
    await item.first().click();
    await expect.poll(() => page.evaluate(() => window.__store.doc.bodies.map((b) => b.node.kind)), { timeout: 5000 }).toEqual(["box"]);
    expect((await toasts(page)).filter((t) => /Couldn't find/.test(t))).toEqual([]);
    await waitIdle(page);
    expect(errors).toEqual([]);
  });

  // jumpstart-3d: review fixes B3 and B4 (rf-beginner)
  test("Ruler: Escape closes a dialog first and only the next one puts the ruler away; the scale reads in inches too", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Ruler and dialogs", "beginner"));
    const ruler = page.locator("#bb-ruler");
    await openMaker(page, "bb-ruler");
    await expect(ruler).toHaveAttribute("aria-pressed", "true");
    await page.click("#btn-tutorials");
    const tutorials = page.locator(".modal-back", { has: page.locator("#tut-tab-marble") });
    await expect(tutorials).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tutorials).toBeHidden();
    await expect(ruler).toHaveAttribute("aria-pressed", "true"); // still waiting to be laid down
    await page.keyboard.press("Escape");
    await expect(ruler).toHaveAttribute("aria-pressed", "false");

    // laid at the origin with nothing selected, each arm is 100 mm: a number every 50 mm, or every inch
    await page.evaluate(() => window.__app.beginner.ruler.place(0, 0));
    const numbers = () => page.evaluate(() => [...document.querySelectorAll(".ruler-num")].filter((l) => !l.hidden).map((l) => l.textContent));
    await expect.poll(numbers).toEqual(["50 mm", "100", "50 mm", "100"]);
    await page.click("#unit-toggle"); // inches
    await expect.poll(numbers).toEqual(["1 in", "2", "3", "1 in", "2", "3"]);
    await page.click("#unit-toggle"); // millimetres again
    await expect.poll(numbers).toEqual(["50 mm", "100", "50 mm", "100"]);
    expect(errors).toEqual([]);
  });

  // jumpstart-3d: review fix H1 (rf-shell): overlapping loads (a password typed, a slow format click) show only the newest code
  test("Send to Class Quest: a password just typed takes the code down at once, and a slow format click never replaces a newer one", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("Lopez, Maria, Keychain", "beginner", { bodies: [body("b1", "Tag", prim("box", { w: 40, d: 15, h: 3, r: 0, c: 0 }))] }));
    // the STL takes 1.5 s longer to make; the project file comes at once
    await page.evaluate(() => { const a = window.__app, make = a.makeExportFile; a.makeExportFile = async (f) => { const r = await make(f); if (f === "stl") await new Promise((ok) => setTimeout(ok, 1500)); return r; }; });
    await page.evaluate(() => { window.__app.beamSend.open("json"); });
    const note = page.locator("#beam-send .bs-note");
    await expect(note).toHaveText(/^Ready: .+\.json$/, { timeout: 60_000 });
    const state = () => page.evaluate(() => {
      const el = document.querySelector("#beam-send beam-send"), r = el.shadowRoot, i = el.sender.info();
      return { code: !!el.sender.enc, name: i && i.name, encrypted: i ? i.encrypted : null, goOff: r.getElementById("go").disabled, startOff: r.getElementById("start").disabled, file: r.getElementById("fsub").textContent };
    });
    await expect.poll(state).toMatchObject({ code: true, encrypted: false, goOff: false });

    // the box is hidden in the simple layout, so it is typed into by script: the unprotected code goes in the same moment,
    // before the 450 ms wait for more typing
    const typed = await page.evaluate(() => {
      const el = document.querySelector("#beam-send beam-send"), r = el.shadowRoot, pw = r.getElementById("pw");
      pw.value = "owl"; pw.dispatchEvent(new Event("input"));
      return { code: !!el.sender.enc, goOff: r.getElementById("go").disabled, startOff: r.getElementById("start").disabled, file: r.getElementById("fsub").textContent };
    });
    expect(typed).toEqual({ code: false, goOff: true, startOff: true, file: "Preparing…" });
    await expect.poll(state, { timeout: 30_000 }).toMatchObject({ code: true, encrypted: true, name: "design.json", goOff: false });

    // STL, then the project straight after: when the slow STL is made, the project's code stays
    await page.locator('#beam-send .bs-opt[data-fmt="stl"]').click();
    await page.locator('#beam-send .bs-opt[data-fmt="json"]').click();
    await page.waitForTimeout(3000);
    await expect(note).toHaveText(/^Ready: .+\.json$/);
    await expect.poll(state).toMatchObject({ code: true, encrypted: true, name: "design.json", goOff: false });
    await expect(page.locator('#beam-send .bs-opt[aria-checked="true"]')).toHaveAttribute("data-fmt", "json");
    await page.locator("#beam-send .xbtn").click();
    await expect(page.locator("#beam-send")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  // jumpstart-3d: review fixes G1, G3 and G4 (rf-geometry, rf-beginner)
  test("Multicolor: a resized kit keeps its parts' colors; one color turns Multicolor off (page API and Advanced); a group with an imported mesh has no Multicolor box", async ({ page }) => {
    const errors = watchErrors(page);
    const part = (x, size, color) => ({ node: prim("box", { w: size, d: size, h: size, r: 0, c: 0 }), m: translated(x, 0, 0), hole: false, color });
    // a 10 mm red cube and a 4 mm blue one beside it: 27 mm wide
    await loadDoc(page, newDoc("Two-color kit", "beginner", { seq: 1, bodies: [body("kit", "Kit", { t: "group", multi: true, mods: [], children: [part(0, 10, "#ff0000"), part(20, 4, "#0000ff")] })] }));
    const look = () => page.evaluate(() => {
      const b = window.__store.doc.bodies.find((x) => x.id === "kit"), v = window.__app.scene.views.get("kit");
      return { multi: b.node.multi, color: b.color, parts: [...new Set(v.data.faceKids || [])].sort((p, q) => p - q), faceColors: v.mats.slice(3).map((m) => "#" + m.color.getHexString()).sort() };
    });
    const twoColors = { multi: true, parts: [0, 1], faceColors: ["#0000ff", "#ff0000"] };
    await expect.poll(look).toMatchObject(twoColors);
    await page.evaluate(() => window.__app.select(["kit"]));
    await expect(page.locator("#insp-multi")).toBeChecked();

    // twice as wide through the Width box: still every face its part's color
    await expect(page.locator("#insp-s0")).toHaveValue("27");
    await page.locator("#insp-s0").fill("54");
    await page.keyboard.press("Enter");
    await waitIdle(page);
    expect(await page.evaluate(() => window.__store.doc.bodies[0].node.mods.map((m) => [m.t, m.k]))).toEqual([["scale", [2, 1, 1]]]);
    expect((await bodies(page))[0].error).toBeNull();
    expect((await worldBox(page, "kit")).size[0]).toBeCloseTo(54, 0);
    await expect.poll(look).toMatchObject(twoColors);

    // one color from the page API (MCP's set_color): Multicolor goes off and the color shows; one undo brings both back
    await page.evaluate(() => window.JS3D.setColor(["kit"], "#00ff00"));
    await waitIdle(page);
    await expect.poll(look).toMatchObject({ multi: false, color: "#00ff00", faceColors: [] });
    await page.evaluate(() => window.__app.undo());
    await waitIdle(page);
    await expect.poll(look).toMatchObject(twoColors);
    // the same from Advanced's Properties color
    await page.evaluate(() => { window.__app.setMode("advanced"); window.__app.select(["kit"]); });
    await page.waitForSelector("#prop-color", { state: "attached" });
    await page.evaluate(() => { const c = document.getElementById("prop-color"); c.value = "#ff00ff"; c.dispatchEvent(new Event("change")); });
    await waitIdle(page);
    await expect.poll(look).toMatchObject({ multi: false, color: "#ff00ff", faceColors: [] });
    await page.evaluate(() => window.__app.setMode("beginner"));

    // an imported mesh in a group: it builds on the mesh engine, which keeps no parts, so no Multicolor box is offered
    const stl = fixture("import-stl-mesh");
    await loadDoc(page, newDoc("Mesh and box", "beginner", { seq: 1, assets: stl.assets, bodies: [
      body("mixed", "Mixed", { t: "group", multi: false, mods: [], children: [{ node: stl.bodies[0].node, m: IDENTITY, hole: false, color: "#ff0000" }, part(30, 10, "#0000ff")] }),
    ] }));
    expect((await bodies(page))[0].error).toBeNull();
    expect(await page.evaluate(() => window.__app.scene.views.get("mixed").data.noMulticolor)).toBe(true);
    await page.evaluate(() => window.__app.select(["mixed"]));
    await expect(page.locator("#insp-s0")).toBeVisible(); // the inspector is up
    await expect(page.locator("#insp-multi")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  // jumpstart-3d: review fixes H2 and H3 (rf-shell): body.autoform, body.scan and multi:false were refused as damaged
  test("Share link: a design with an Autoform sheet, a scan and a group with Multicolor off opens on another computer", async ({ page, browser }, info) => {
    const errors = watchErrors(page);
    const stl = fixture("import-stl-mesh");
    const part = (x, color) => ({ node: prim("box", { w: 10, d: 10, h: 10, r: 0, c: 0 }), m: translated(x, 0, 0), hole: false, color });
    const sheet = { t: 1, gap: 0.3, margin: 5 };
    const doc = newDoc("Formed, scanned and painted", "beginner", { seq: 3, assets: stl.assets, bodies: [
      { ...stl.bodies[0], id: "sheet", name: "Sheet", autoform: sheet },
      { ...stl.bodies[0], id: "scan", name: "Scan", m: translated(30, 0, 0), scan: { tris: 12 } },
      body("kit", "Kit", { t: "group", multi: false, mods: [], children: [part(0, "#ff0000"), part(20, "#0000ff")] }, translated(0, 40, 0)),
    ] });
    await loadDoc(page, doc);
    expect((await bodies(page)).filter((b) => b.error)).toEqual([]);
    await page.click("#btn-export");
    await page.click("#btn-share-link");
    await expect(page.locator("#share-dialog")).toBeVisible();
    await expect(page.locator("#share-copy")).toBeEnabled();
    const link = await page.inputValue("#share-url");
    await page.keyboard.press("Escape");
    const frag = link.slice(link.indexOf("#") + 1);
    expect(frag).toMatch(/^js3d=v1\./);

    // a browser that has never seen the app, given the link and nothing else
    const context = await browser.newContext({ serviceWorkers: "block" });
    try {
      const friend = await context.newPage();
      const friendErrors = watchErrors(friend);
      await friend.addInitScript(() => { try { localStorage.setItem("jumpstart.chisel.intro", "1"); if (localStorage.getItem("jumpstart.face") === null) localStorage.setItem("jumpstart.face", "original"); } catch (e) {} });
      await friend.goto(info.project.use.baseURL + "#" + frag);
      await friend.waitForFunction(() => window.__app && window.__app.kernel && window.__app.kernel.ready, null, { timeout: 90_000 });
      await friend.waitForSelector("#loading", { state: "hidden", timeout: 20_000 });
      await friend.waitForFunction(() => window.__app.projects.started === true, null, { timeout: 20_000 });
      await expect(friend.locator("#share-offer")).toBeVisible();
      await friend.click("#share-accept");
      await expect(friend.locator("#share-offer")).toHaveCount(0);
      await waitIdle(friend);
      const got = await friend.evaluate(() => ({ name: window.__store.doc.name, bodies: window.__store.doc.bodies.map((b) => ({ name: b.name, autoform: b.autoform, scan: b.scan, multi: b.node.multi })), lastError: window.__app.lastError || null }));
      expect(got).toEqual({ name: doc.name, lastError: null, bodies: [
        { name: "Sheet", autoform: sheet, scan: undefined, multi: undefined },
        { name: "Scan", autoform: undefined, scan: { tris: 12 }, multi: undefined },
        { name: "Kit", autoform: undefined, scan: undefined, multi: false },
      ] });
      expect((await bodies(friend)).filter((b) => b.error)).toEqual([]);
      expect(friendErrors).toEqual([]);
    } finally { await context.close(); }
    expect(errors).toEqual([]);
  });

  // jumpstart-3d: review fix H6 (rf-shell): the units' columns were at least 300 px wide
  // jumpstart-3d: the form focused First name 50 ms after opening, which on a slow machine pulled typing out of Last name (CI, 2026-12-09)
  test("Academy: a new profile form leaves the focus where the user put it", async ({ page }) => {
    await page.locator("#btn-tutorials").click();
    await page.locator("#tut-academy").click();
    await page.locator("#ac-new").click();
    await page.locator("#ac-last").focus();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe("ac-last");
    await page.keyboard.type("Lopez");
    await expect(page.locator("#ac-last")).toHaveValue("Lopez");
    await expect(page.locator("#ac-first")).toHaveValue("");
  });

  test("Academy: the units fit a 360 px phone", async ({ page }) => {
    const errors = watchErrors(page);
    await loadDoc(page, newDoc("On a phone", "beginner"));
    await makeProfile(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await expect.poll(() => page.evaluate(() => {
      const u = document.querySelector("#academy .ac-units"), cards = u ? [...u.querySelectorAll(".ac-unit")] : [];
      return { units: cards.length > 0, fits: !!u && u.scrollWidth <= u.clientWidth, cardsFit: cards.every((c) => c.getBoundingClientRect().width <= innerWidth) };
    })).toEqual({ units: true, fits: true, cardsFit: true });
    expect(errors).toEqual([]);
  });

  test("About lists what the JumpStart original 3.0.8.22 to 3.0.8.62 added", async ({ page }) => {
    await page.click("#btn-about");
    const about = page.locator(".modal", { hasText: "Based on the JumpStart original" });
    for (const v of ["3.0.8.62", "3.0.8.61", "3.0.8.6", "3.0.8.5", "3.0.8.4", "3.0.8.3", "3.0.8.23", "3.0.8.22"]) await expect(about).toContainText("New in version " + v);
    await page.keyboard.press("Escape");
    await expect(about).toBeHidden();
  });
});

// Convert mode: Class Quest frames the app with #js3d-convert and posts project files to it. Site build only, like embed.spec
// (a made-up host page cannot frame a file:// page). The host is 127.0.0.1 and the app localhost, so they are two sites.
async function convertHost(page, info) {
  const port = new URL(info.project.use.baseURL).port, app = `http://localhost:${port}`, host = `http://127.0.0.1:${port}`;
  if (page.context().browser()?.browserType().name() === "chromium") await page.context().grantPermissions(["local-network-access"], { origin: host });
  await page.route(`${host}/__convert-host.html`, (route) => route.fulfill({ contentType: "text/html", body: `<script>
      window.got = []; addEventListener("message", (e) => got.push({ data: e.data, fromApp: e.source === frames[0] }));
    </script><iframe id="app" src="${app}/#js3d-convert" style="width:800px;height:600px"></iframe><iframe id="other" srcdoc="<p>another frame</p>"></iframe>` }));
  await page.goto(`${host}/__convert-host.html`);
  // what the frame said, files left out
  const said = (type, id) => page.evaluate(([type, id]) => window.got.filter((m) => m.data && m.data.js3d === type && (id == null || m.data.id === id)).map((m) => ({ ...m.data, files: undefined, fromApp: m.fromApp })), [type, id]);
  const send = (m) => page.evaluate((m) => document.getElementById("app").contentWindow.postMessage(m, "*"), m); // from the parent
  return { app, said, send };
}
const projectText = (doc) => JSON.stringify({ app: "jumpstart-3d", version: 1, doc });
const blockProject = projectText(newDoc("Lopez, Maria, Block", "beginner", { seq: 1, bodies: [body("b1", "Block", prim("box", { w: 20, d: 30, h: 10, r: 0, c: 0 }))] }));

test("Convert mode: hello, ready and the STL and 3MF for a project from its parent; messages from other windows get nothing; a body that fails gets ok:false; nothing is stored", async ({ page }, info) => {
  test.skip(buildOf(info) !== "site", "a host page cannot frame the single file");
  test.setTimeout(240_000);
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const { app, said, send } = await convertHost(page, info);
  // a page from the app's own address, framed by the same host later: it sees the same (partitioned) storage the convert frame had
  await page.route(`${app}/__probe.html`, (route) => route.fulfill({ contentType: "text/html", body: "<p>probe</p>" }));
  await expect.poll(() => said("hello"), { timeout: 30_000 }).toEqual([expect.objectContaining({ version: VERSION, fromApp: true })]);
  await expect.poll(() => said("ready"), { timeout: 120_000 }).toHaveLength(1);

  const convert = (id) => ({ js3d: "convert", id, text: blockProject, formats: ["stl", "3mf"] });
  // not from the parent: the frame itself, and a sibling frame of the same host
  const app3d = page.frames().find((f) => f.url().startsWith(app));
  await app3d.evaluate((m) => window.postMessage(m, "*"), convert("from-itself"));
  await page.frameLocator("#other").locator("p").evaluate((p, m) => p.ownerDocument.defaultView.parent.frames[0].postMessage(m, "*"), convert("from-sibling"));
  // from the parent: converted (one at a time, in order, so anything accepted before it would have answered first)
  await send(convert("real"));
  await expect.poll(() => said("result", "real"), { timeout: 120_000 }).toHaveLength(1);
  await page.waitForTimeout(1000); // room for a late answer to the others, if they were taken
  const result = await page.evaluate(() => {
    const m = window.got.find((x) => x.data && x.data.js3d === "result" && x.data.id === "real").data;
    const files = m.files.map((f) => {
      const b = f.bytes, dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = { fmt: f.fmt, name: f.name, size: b.length };
      if (f.fmt === "stl") {
        const n = dv.getUint32(80, true), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const q = dv.getFloat32(84 + t * 50 + 12 + v * 12 + k * 4, true); min[k] = Math.min(min[k], q); max[k] = Math.max(max[k], q); }
        Object.assign(out, { triangles: n, size: max.map((x, k) => Math.round((x - min[k]) * 100) / 100) });
      } else out.zip = b[0] === 0x50 && b[1] === 0x4b;
      return out;
    });
    return { ok: m.ok, bodies: m.bodies, errors: m.errors, error: m.error, files };
  });
  expect(result).toMatchObject({ ok: true, bodies: 1, errors: [], error: null });
  expect(result.files).toEqual([
    expect.objectContaining({ fmt: "stl", name: expect.stringMatching(/\.stl$/), triangles: 12, size: [20, 30, 10] }),
    expect.objectContaining({ fmt: "3mf", name: expect.stringMatching(/\.3mf$/), zip: true }),
  ]);
  const answers = await page.evaluate(() => window.got.filter((m) => m.data && m.data.js3d && m.data.js3d !== "hello" && m.data.js3d !== "ready").map((m) => [m.data.js3d, m.data.id, m.fromApp]));
  expect(answers).toEqual([["result", "real", true]]);

  // jumpstart-3d: review fix C1 (rf-convert): a body the engine cannot build (a fillet far bigger than the box) means no files and
  // ok:false naming it, since a print without it would look complete. Its id is the last design's, whose error must not carry over.
  const edge = { a: [-10, -10, 0], b: [10, -10, 0], m: [0, -10, 0], t: "LINE" };
  await send({ js3d: "convert", id: "broken", formats: ["stl", "3mf"], text: projectText(newDoc("Lopez, Maria, Box and lid", "beginner", { seq: 2, bodies: [
    body("b1", "Box", prim("box", { w: 20, d: 30, h: 10, r: 0, c: 0 })),
    body("b2", "Lid", prim("box", { w: 20, d: 20, h: 20, r: 0, c: 0 }, [{ id: "f1", seq: 2, t: "fillet", edges: [edge], r: 500 }])),
  ] })) });
  await expect.poll(() => said("result", "broken"), { timeout: 120_000 }).toHaveLength(1);
  expect((await said("result", "broken"))[0]).toMatchObject({ ok: false, bodies: 2, errors: ["Lid"], error: expect.stringMatching(/could not be built: Lid\b/), fromApp: true });
  expect(await page.evaluate(() => window.got.find((m) => m.data && m.data.id === "broken").data.files)).toEqual([]);

  // the convert frame kept nothing: a page of the app's address in the same place finds empty storage
  await page.evaluate((src) => new Promise((res) => { const f = document.createElement("iframe"); f.id = "probe"; f.onload = res; f.src = src; document.body.append(f); }), `${app}/__probe.html`);
  const probe = page.frames().find((f) => f.url() === `${app}/__probe.html`);
  const stored = await probe.evaluate(async () => {
    const out = { local: Object.keys(localStorage), session: Object.keys(sessionStorage) };
    try { out.idb = (await indexedDB.databases()).map((d) => d.name); } catch (e) { out.idb = "error: " + e.message; }
    try { const root = await navigator.storage.getDirectory(), names = []; for await (const k of root.keys()) names.push(k); out.opfs = names; } catch (e) { out.opfs = []; }
    try { out.caches = await caches.keys(); } catch (e) { out.caches = []; }
    return out;
  });
  expect(stored).toEqual({ local: [], session: [], idb: [], opfs: [], caches: [] });
  expect(pageErrors).toEqual([]);
});

// jumpstart-3d: review fix C2 (rf-convert): the engine never starting left every request waiting forever
test("Convert mode: when the geometry engine cannot start, every request is answered ok:false with the reason, and ready never comes", async ({ page }, info) => {
  test.skip(buildOf(info) !== "site", "a host page cannot frame the single file");
  test.setTimeout(120_000);
  await page.route("**/occt-gz.wasm", (route) => route.fulfill({ status: 404, body: "" })); // the engine's download fails
  const { said, send } = await convertHost(page, info);
  await expect.poll(() => said("hello"), { timeout: 30_000 }).toHaveLength(1);
  for (const id of ["first", "second"]) await send({ js3d: "convert", id, text: blockProject, formats: ["stl"] });
  await expect.poll(async () => (await said("result")).map((r) => r.id).sort(), { timeout: 60_000 }).toEqual(["first", "second"]);
  for (const r of await said("result")) expect(r).toMatchObject({ ok: false, fromApp: true, error: expect.stringMatching(/geometry engine could not start/) });
  expect(await page.evaluate(() => window.got.filter((m) => m.data && m.data.js3d === "result").map((m) => m.data.files))).toEqual([[], []]);
  expect(await said("ready")).toEqual([]);
});
