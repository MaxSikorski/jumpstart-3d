import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildReport, crossSummary, failingSpecs } from "../tools/nightly-issue.mjs";

const report = {
  suites: [{ specs: [{ file: "a.spec.mjs", title: "ok", tests: [{ projectName: "site", status: "expected" }] }], suites: [
    { specs: [{ file: "a.spec.mjs", title: "bad", tests: [{ projectName: "site", status: "unexpected" }, { projectName: "single", status: "expected" }] }] },
  ] }],
};

test("failingSpecs lists only unexpected results, nested suites included", () => {
  assert.deepEqual(failingSpecs(report), ["a.spec.mjs › bad [site]"]);
});

test("a blocking failure opens the issue and names its specs", () => {
  const r = buildReport({ needs: { playwright: { result: "failure" }, judge: { result: "success" } }, reports: { playwright: ["x [site]"] }, runUrl: "U", ref: "main" });
  assert.equal(r.open, true);
  assert.match(r.body, /\*\*playwright\*\*: failure\n- x \[site\]/);
});

test("advisory jobs (export judge, chat judge, fuzz) run with continue-on-error: their failure, read from the job conclusions, is listed and opens the issue, apart from the gate", () => {
  // continue-on-error makes needs.<job>.result "success"; the run's job list still says failure
  const needs = { playwright: { result: "success" }, golden: { result: "success" }, judge: { result: "success" }, fuzz: { result: "success" } };
  const jobs = [{ name: "playwright (1/8)", conclusion: "success" }, { name: "export judge", conclusion: "failure" }, { name: "fuzz", conclusion: "success" }];
  const r = buildReport({ needs, jobs, reports: {}, runUrl: "U", ref: "main" });
  assert.equal(r.open, true);
  assert.match(r.body, /## Advisory \(not blocking\)\n\*\*judge\*\*: failure/);
  assert.doesNotMatch(r.body, /## Failing/);
  assert.equal(buildReport({ needs, jobs: jobs.map((j) => ({ ...j, conclusion: "success" })), reports: {}, runUrl: "U", ref: "main" }).open, false);
});

test("crossSummary: failing specs per project; a missing or unreadable shard report fails closed", () => {
  const dir = mkdtempSync(join(tmpdir(), "cross-"));
  const put = (name, body) => { mkdirSync(join(dir, name), { recursive: true }); writeFileSync(join(dir, name, "pw-report.json"), body); };
  const bad = { suites: [{ specs: [{ file: "b.spec.mjs", title: "t", tests: [{ projectName: "site-firefox", status: "unexpected" }] }] }] };
  put("results-cross-firefox-site-1", JSON.stringify(bad));
  put("results-cross-firefox-site-2", JSON.stringify(report));
  let r = crossSummary(dir, 2);
  assert.equal(r.ok, true);
  assert.match(r.text, /2 of 2 shard reports/);
  assert.match(r.text, /### site-firefox \(1\)\n- b\.spec\.mjs › t/);
  r = crossSummary(dir, 3);
  assert.equal(r.ok, false, "a missing report is never zero failures");
  assert.match(r.text, /MISSING: 1 of 3 shard reports/);
  put("results-cross-webkit-single-1", "<html>");
  r = crossSummary(dir, 3);
  assert.equal(r.ok, false);
  assert.match(r.text, /unreadable: results-cross-webkit-single-1/);
});

test("a skipped job is not a failure; a cancelled one is", () => {
  assert.equal(buildReport({ needs: { fuzz: { result: "skipped" } }, reports: {}, runUrl: "U", ref: "main" }).open, false);
  assert.equal(buildReport({ needs: { fuzz: { result: "cancelled" } }, reports: {}, runUrl: "U", ref: "main" }).open, true);
});

test("a failing lighthouse job does not open the issue while the check only reports", () => {
  const r = buildReport({ needs: { lighthouse: { result: "failure" }, playwright: { result: "success" } }, reports: {}, runUrl: "U", ref: "main" });
  assert.equal(r.open, false);
  assert.equal(buildReport({ needs: { lighthouse: { result: "failure" }, playwright: { result: "failure" } }, reports: {}, runUrl: "U", ref: "main" }).open, true);
});
