import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CROSS_SHARDS, buildReport, crossSummary, failingSpecs, shouldReplace } from "../tools/nightly-issue.mjs";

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

test("crossSummary: all 24 named shards must report real results; failing specs are listed per project, and a missing, empty, setup-failed or interrupted shard is red", () => {
  assert.equal(CROSS_SHARDS.length, 24);
  const fresh = () => mkdtempSync(join(tmpdir(), "cross-"));
  const put = (dir, name, body) => { mkdirSync(join(dir, name), { recursive: true }); writeFileSync(join(dir, name, "pw-report.json"), typeof body === "string" ? body : JSON.stringify(body)); };
  const pass = { suites: [{ specs: [{ file: "a.spec.mjs", title: "ok", tests: [{ projectName: "site-firefox", status: "expected", results: [{ status: "passed" }] }] }] }] };
  const fail = { suites: [{ specs: [{ file: "b.spec.mjs", title: "t", tests: [{ projectName: "site-firefox", status: "unexpected", results: [{ status: "failed" }] }] }] }] };
  const full = () => { const d = fresh(); for (const n of CROSS_SHARDS) put(d, n, pass); return d; };
  // control: a complete set with an ordinary assertion failure is listed and stays green
  let d = full(); put(d, CROSS_SHARDS[0], fail);
  let r = crossSummary(d);
  assert.equal(r.ok, true, r.text);
  assert.match(r.text, /24 of 24 shard reports/);
  assert.match(r.text, /### site-firefox \(1\)\n- b\.spec\.mjs › t/);
  // each defect alone turns it red and names the shard
  for (const [why, body, expect] of [
    ["missing", null, /results-cross-webkit-single-6: missing/],
    ["unreadable", "<html>", /results-cross-webkit-single-6: unreadable/],
    ["empty", {}, /results-cross-webkit-single-6: no tests ran/],
    ["setup error", { errors: [{ message: "webServer failed" }], suites: [] }, /results-cross-webkit-single-6: setup error: webServer failed/],
    ["interrupted", { suites: [{ specs: [{ file: "c.spec.mjs", title: "x", tests: [{ projectName: "single-webkit", status: "skipped", results: [{ status: "interrupted" }] }] }] }] }, /results-cross-webkit-single-6: interrupted/],
  ]) {
    d = full();
    rmSync(join(d, "results-cross-webkit-single-6"), { recursive: true });
    if (body !== null) put(d, "results-cross-webkit-single-6", body);
    r = crossSummary(d);
    assert.equal(r.ok, false, why);
    assert.match(r.text, expect, why);
  }
  // an artifact that is not one of the 24 does not stand in for a missing one
  d = full(); rmSync(join(d, "results-cross-firefox-site-6"), { recursive: true }); put(d, "results-cross-firefox-site-7", pass);
  r = crossSummary(d);
  assert.equal(r.ok, false);
  assert.match(r.text, /results-cross-firefox-site-6: missing/);
  assert.match(r.text, /not one of the 24: results-cross-firefox-site-7/);
  // download-artifact puts a single matching artifact straight into the folder: its failures still show, and 23 are missing
  d = fresh(); writeFileSync(join(d, "pw-report.json"), JSON.stringify(fail));
  r = crossSummary(d);
  assert.equal(r.ok, false);
  assert.match(r.text, /b\.spec\.mjs › t/);
  assert.match(r.text, /MISSING: 24 of 24/);
  // more than 40 failures in a project says how many more
  d = full(); put(d, CROSS_SHARDS[1], { suites: [{ specs: Array.from({ length: 45 }, (_, i) => ({ file: "m.spec.mjs", title: "t" + i, tests: [{ projectName: "site-firefox", status: "unexpected", results: [{ status: "failed" }] }] })) }] });
  assert.match(crossSummary(d).text, /- \.\.\. and 5 more/);
});

test("advisory status unknown (the job list could not be read) is said in the report, never 'nothing failed'", () => {
  const needs = { playwright: { result: "success" }, judge: { result: "success" } };
  const r = buildReport({ needs, jobs: null, reports: {}, runUrl: "U", ref: "main" });
  assert.equal(r.unknown, true);
  assert.match(r.body, /Advisory status unknown/);
  assert.equal(r.open, false, "an API blip alone does not open the issue (the report job goes red instead)");
  const chat = buildReport({ needs: { ...needs, "chat-judge": { result: "success" } }, jobs: [{ name: "chat judge", conclusion: "failure" }], reports: {}, runUrl: "U", ref: "main" });
  assert.equal(chat.open, true);
  assert.match(chat.body, /\*\*chat-judge\*\*: failure/);
});

test("shouldReplace: an older run never overwrites the issue a newer run wrote", () => {
  const body = "Latest failing run: https://github.com/o/r/actions/runs/500 (branch `main`).";
  assert.equal(shouldReplace(body, "600"), true);
  assert.equal(shouldReplace(body, "400"), false);
  assert.equal(shouldReplace("no link", "400"), true);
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
