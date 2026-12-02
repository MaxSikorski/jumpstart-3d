import { test, expect } from "@playwright/test";
import { boot } from "./helpers.mjs";

test.use({ viewport: { width: 375, height: 812 }, screen: { width: 375, height: 812 }, isMobile: true, hasTouch: true }); // a touch phone in every project, so the site and single builds run it too

test("without a lesson the design name is hidden and the top bar stays compact", async ({ page }, info) => {
  await boot(page, info);
  await expect(page.locator("#docname")).toBeHidden();
  const bar = await page.locator(".topbar").boundingBox();
  expect(bar.height).toBeLessThanOrEqual(80);
});

for (const id of ["a-birdhouse", "a-phone", "a-rook"]) {
  test(`${id}: design name is on screen on the first step`, async ({ page }, info) => {
    await boot(page, info);
    await page.locator("#btn-export").tap();
    await page.locator("#btn-tutorials-menu").tap();
    await page.locator("#tut-tab-advanced").tap();
    await page.locator(`#tut-${id}`).tap();
    await expect(page.locator("#tut-panel .tut-stepno")).toHaveText(/Step 1 of/);
    const name = page.locator("#docname");
    await expect(name).toBeVisible();
    const box = await name.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(812);
    await page.locator("#tut-next").tap();
    await expect(name).toBeHidden();
    await page.locator("#tut-back").tap();
    await expect(name).toBeVisible();
    await page.locator("#tut-close").tap();
    await expect(name).toBeHidden();
  });
}
