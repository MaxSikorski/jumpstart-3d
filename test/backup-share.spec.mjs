import { test, expect } from "@playwright/test";
import { boot, loadDoc, newDoc, buildOf } from "./helpers.mjs";

test("Back up shares one file containing every design", async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: ({ files }) => !!files?.length });
    Object.defineProperty(navigator, "share", { configurable: true, value: async ({ files }) => { window.sharedBackup = await files[0].text(); } });
  });
  await boot(page, info);
  await loadDoc(page, newDoc("Share Alpha", "beginner"));
  await page.evaluate(() => window.__app.projects.saveNow());
  await loadDoc(page, newDoc("Share Beta", "beginner"));
  await page.evaluate(() => window.__app.projects.saveNow());
  await page.click("#btn-projects");
  const ids = await page.evaluate(async () => (await window.__app.projects._store.list()).map(e => e.id).sort());
  await page.click("#btn-backup-share");
  await page.waitForFunction(() => window.sharedBackup);
  const backup = JSON.parse(await page.evaluate(() => window.sharedBackup));
  expect(backup.backup).toBe(1);
  expect(backup.designs.map(d => d.entry.id).sort()).toEqual(ids);
  expect(backup.designs.map(d => d.doc.name)).toEqual(expect.arrayContaining(["Share Alpha", "Share Beta"]));
});

test("single-file reminder stays off after dismissal", async ({ page }, info) => {
  test.skip(buildOf(info) !== "single", "Reminder is only in the single file");
  await page.addInitScript(() => { localStorage.setItem("jumpstart.backupnudge.test", "1"); });
  await boot(page, info);
  await page.evaluate(() => window.__app.projects.saveNow());
  await page.evaluate(() => window.__app.backupNudge.check());
  await expect(page.locator("#backup-nudge")).toBeVisible();
  await page.click("#nudge-never");
  await boot(page, info);
  await page.evaluate(() => window.__app.backupNudge.check());
  await expect(page.locator("#backup-nudge")).toHaveCount(0);
  await page.click("#btn-projects");
  await expect(page.locator("#btn-nudge-on")).toBeVisible();
});

test("share button is hidden when file sharing is unavailable", async ({ page }, info) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false }); });
  await boot(page, info);
  await page.click("#btn-projects");
  await expect(page.locator("#btn-backup-share")).toHaveCount(0);
  await expect(page.locator("#btn-backup")).toBeVisible();
});
