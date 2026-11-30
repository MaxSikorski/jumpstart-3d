import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanLayerscape } from "../src/lsguard.js";

function fixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/ls-${name}.layerscape.json`, import.meta.url), "utf8"));
}

test("the piece list keeps the normal piece and drops the crafted id", () => {
  const result = cleanLayerscape(fixture("xss-proof"));
  assert.deepEqual(result.pieces.map(piece => piece.id), [1]);
  assert.ok(result.pieces.every(piece => Number.isInteger(piece.id)));
  assert.doesNotMatch(JSON.stringify(result), /onerror/i);
});

test("a cleaned project keeps its piece without the external addresses", () => {
  const result = cleanLayerscape(fixture("fetch-proof"));
  assert.equal(result.pieces.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /example\.com/i);
});

test("the oversized project is refused", () => {
  const project = fixture("oversize-refused");
  let result;
  try {
    result = cleanLayerscape(project);
  } catch (error) {
    assert.ok(error instanceof Error);
    return;
  }
  assert.equal(result, null);
});
