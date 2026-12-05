import { test, expect } from "@playwright/test";
import { boot, bodies, body, loadDoc, newDoc, prim, waitIdle, watchErrors } from "./helpers.mjs";

const plane = { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] };
const square = {
  id: "s1", name: "Square", seq: 1, plane, cons: [],
  pts: [[-10, -10], [10, -10], [10, 10], [-10, 10]].map(([x, y], i) => ({ id: "p" + i, x, y })),
  ents: [0, 1, 2, 3].map((i) => ({ id: "e" + i, t: "line", a: "p" + i, b: "p" + ((i + 1) % 4) })),
};

test.beforeEach(async ({ page }, info) => { await boot(page, info); });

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

test("taper and tilt change an extrusion while its distance stays bound to a parameter", async ({ page }) => {
  await loadDoc(page, newDoc("Angled extrusion", "advanced", {
    sketches: [square], seq: 2, params: [{ id: "p_height", name: "rise", expr: "10", value: 10 }],
  }));
  await page.evaluate(() => window.__app.advanced.extrude({ sketch: "s1" }));
  await field(page, "ex-dist", "rise");
  await accept(page);
  const [plain] = await bodies(page);
  expect(plain.error).toBeNull();
  expect(plain.volume).toBeCloseTo(4000, 0);

  await page.evaluate((id) => window.__app.advanced.editBody(id), plain.id);
  await expect(page.locator("#ex-dist")).toHaveValue("rise");
  await expect(page.locator("#ex-angle")).not.toHaveAttribute("open", ""); // folded while the extrusion is plain
  await page.locator("#ex-angle > summary").click();
  await field(page, "ex-taper", 10);
  await field(page, "ex-tilt", 20);
  await page.locator("#ex-tiltdir").getByRole("button", { name: "↑ Y", exact: true }).click();
  await accept(page);

  const readNode = () => page.evaluate(() => window.__store.doc.bodies[0].node);
  expect(await readNode()).toMatchObject({ taper: 10, tilt: 20, tiltDir: 90, dist: 10, exprs: { dist: "rise" } });
  const [angled] = await bodies(page);
  expect(angled.error).toBeNull();
  expect(angled.volume).toBeGreaterThan(0);
  expect(angled.volume).toBeLessThan(plain.volume);
  await page.evaluate(() => window.__store.update((doc) => { doc.params[0].expr = "12"; }, "Raise extrusion"));
  await waitIdle(page);
  expect(await readNode()).toMatchObject({ dist: 12, exprs: { dist: "rise" } });
  const [raised] = await bodies(page);
  expect(raised.error).toBeNull();
  expect(raised.volume).toBeGreaterThan(angled.volume);
});

test("smart fillet rounds a thin box when the requested radius is too large for some edges", async ({ page }) => {
  await loadDoc(page, newDoc("Smart rounding", "advanced", {
    bodies: [body("b1", "Thin box", prim("box", { w: 40, d: 30, h: 4, r: 0, c: 0 }))], seq: 1,
  }));
  await page.evaluate(() => {
    window.__app.select(["b1"]);
    window.__app.advanced.fillet();
  });
  await page.locator("#ed-smart").check();
  await page.locator("#ed-all").click();
  await field(page, "ed-val", 3);
  await accept(page);
  expect(await page.evaluate(() => window.__store.doc.bodies[0].node.mods[0])).toMatchObject({ t: "fillet", smart: true, r: 3 });
  const [rounded] = await bodies(page);
  expect(rounded.error).toBeNull();
  expect(rounded.volume).toBeGreaterThan(0);
  expect(rounded.volume).toBeLessThan(4800);
});

test("a hexagon pipe section builds with the expected volume", async ({ page }) => {
  const pipe = { t: "pipe", section: "circle", size: 10, hollow: false, wall: 1, mods: [],
    edgeSegs: [{ t: "line", a: [0, 0, 0], b: [60, 0, 0] }] };
  await loadDoc(page, newDoc("Hexagon pipe", "advanced", { seq: 1, bodies: [body("b1", "Pipe", pipe)] }));
  await page.evaluate(() => window.__app.advanced.editBody("b1"));
  await page.getByRole("radio", { name: "Hexagon", exact: true }).click();
  await accept(page);
  expect(await page.evaluate(() => window.__store.doc.bodies[0].node.section)).toBe("hexagon");
  const [hex] = await bodies(page);
  expect(hex.error).toBeNull();
  expect(hex.volume).toBeCloseTo(60 * Math.sqrt(3) * 100 / 2, 0);
});

test("More opens Marble Run Maker, and Send to design puts the built run in a folder", async ({ page }, info) => {
  const errors = watchErrors(page);
  const requests = [];
  page.on("request", (request) => { if (/\/marble-[^/]+\.js$/.test(request.url())) requests.push(request.url()); });
  await loadDoc(page, newDoc("Marble run", "beginner"));
  await page.evaluate(() => window.__app.setFace("simple", true));
  await expect(page.locator("#simple-shapes")).not.toContainText("Marble Run Maker");
  expect(await page.evaluate(() => window.__app.marble)).toBeUndefined();
  expect(requests).toHaveLength(0);
  await page.locator("#sr-more").click();
  await page.locator("#simple-more").getByRole("button", { name: "Marble Run Maker", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Marble Run Maker" })).toBeVisible();
  await expect(page.locator("#mr-count")).toContainText("7 pieces");
  const built = await page.evaluate(() => window.__app.marble._ui().lay.items.filter(({ g }) => g.parts.some(({ mesh }) => mesh.I.length > 0)).length);
  expect(built).toBe(7);
  expect(requests).toHaveLength(info.project.name.startsWith("single") ? 0 : 1);

  page.on("dialog", (dialog) => dialog.type() === "confirm" ? dialog.accept() : dialog.dismiss());
  await page.locator("#mr-send").click();
  await page.locator('#mr-send-mode [data-v="advanced"]').click();
  await page.locator("#mr-send-go").click();
  await expect(page.locator("#marble")).toBeHidden();
  await waitIdle(page);
  const saved = await page.evaluate(() => {
    const { bodies, folders, assets, marbleRun } = window.__store.doc;
    return {
      pieces: marbleRun.pieces.length, folders: folders.map((f) => f.name), names: bodies.map((b) => b.name),
      meshesInFolder: bodies.filter((b) => b.folder === folders[0].id && b.node.t === "mesh" && assets[b.node.asset]?.data).length,
      total: bodies.length,
    };
  });
  expect(saved.folders).toEqual(["Marble run"]);
  expect(saved.pieces).toBe(7);
  expect(saved.names).toEqual(expect.arrayContaining(["Start gate 1", "Finish 1", "Grandstand 1", "Winners' podium 1"]));
  expect(saved.meshesInFolder).toBe(saved.total);
  expect(saved.total).toBeGreaterThan(7);
  expect((await bodies(page)).filter((b) => b.error)).toEqual([]);
  expect(errors).toEqual([]);
});
