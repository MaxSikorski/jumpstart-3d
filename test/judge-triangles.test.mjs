import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCrossings, nativeVerdict } from '../tools/judge-exports.mjs';
import { triangleCrossingLength } from '../tools/judge-triangles.mjs';

const base = [[0, 0, 0], [2, 0, 0], [0, 2, 0]];
const crossing = [[0.5, -0.5, -1], [0.5, 1.5, 1], [0.5, 1.5, -1]];
const reported = (a, b) => ({ mesh: 0, component: 0, count: 1, finite: true, longest_mm: 0.15, pairs: [{ facets: [5, 7], triangles: [a, b] }] });
const verdict = (a, b) => nativeVerdict({ ok: true, details: { crossings: [reported(a, b)] } }, true);

test('a real crossing of the reported facets still fails', () => {
  assert.ok(triangleCrossingLength(base, crossing) > 0.01);
  assert.match(verdict(base, crossing).failures[0], /longer than 0.01 mm/);
});

test('near-coplanar separated facets that round to the same float32 plane warn', () => {
  const a = base.map(([x, y]) => [x, y, 1]);
  const b = [[0.2, 0.2, 1 + 1e-8], [1.2, 0.2, 1 + 1e-8], [0.2, 1.2, 1 + 1e-8]];
  assert.equal(Math.fround(b[0][2]), Math.fround(a[0][2]));
  const result = verdict(a, b);
  assert.deepEqual(result.failures, []);
  assert.match(result.warnings[0], /FreeCAD single-precision false positive, disproved in double precision/);
});

test('touching at an edge, coplanar or angled, does not fail', () => {
  for (const b of [[[0, 0, 0], [2, 0, 0], [1, -1, 0]], [[0, 0, 0], [2, 0, 0], [1, 0, 1]]]) {
    assert.equal(triangleCrossingLength(base, b), 0);
    assert.deepEqual(verdict(base, b).failures, []);
  }
});

test('coplanar area overlap fails, while disjoint facets pass', () => {
  assert.match(verdict(base, [[0.1, 0.1, 0], [1, 0.1, 0], [0.1, 1, 0]]).failures[0], /longer than/);
  assert.equal(triangleCrossingLength(base, [[3, 0, 0], [4, 0, 0], [3, 1, 0]]), 0);
});

test('missing and malformed pairs cannot be cleared by the recheck', () => {
  for (const pairs of [undefined, [], [{ facets: [0, 1], triangles: [base, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]] }]]) {
    assert.match(classifyCrossings([{ ...reported(base, crossing), pairs }], true).failures[0], /without a usable double-precision recheck/);
  }
});

test('the cutoff still applies to confirmed crossings', () => {
  const tri = length => [[0.5, -length, -1], [0.5, length, 1], [0.5, length, -1]];
  const short = verdict(base, tri(0.005));
  assert.equal(short.failures.length, 0);
  assert.match(short.warnings[0], /confirmed, at most 0.005000 mm/);
  assert.equal(verdict(base, tri(0.05)).failures.length, 1);
});

const permutations = t => [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]].map(p => p.map(i => t[i]));
test('an edge through a facet interior is measured', () => {
  const b = [[0.5,0.25,0],[0.5,1.25,0],[0.5,0.25,1]];
  assert.ok(Math.abs(triangleCrossingLength(base, b) - 1) < 1e-12);
  assert.equal(verdict(base, b).failures.length, 1);
});

test('coplanar projection uses the largest normal component', () => {
  const map = points => points.map(([x,y]) => [x/512, y/512, (y + x*2**-45)/512]);
  const a = map([[-27,166],[-61,-8],[-84,-183]]), b = map([[-52,21],[35,-69],[44,182]]);
  assert.ok(Math.abs(triangleCrossingLength(a, b) - 0.011708) < 0.000001);
  assert.equal(verdict(a, b).failures.length, 1);
});

test('long sections preserve a short crossing in every vertex order', () => {
  const a = [[0,0,0],[0,1e16,0],[2,0,0]], b = [[1,0.025,-1],[1,0.05,1],[1,0.075,-1]];
  for (const x of permutations(a)) for (const y of permutations(b)) for (const [p,q] of [[x,y],[y,x]]) {
    assert.ok(Math.abs(triangleCrossingLength(p,q) - 0.025) < 1e-12);
    assert.equal(verdict(p,q).failures.length, 1);
  }
});

test('seeded random pairs have the same verdict under every ordering', () => {
  let state = 123456789;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2**32) * 4 - 2;
  for (let i = 0; i < 100; i++) {
    const a = Array.from({length: 3}, () => Array.from({length: 3}, random));
    const b = Array.from({length: 3}, () => Array.from({length: 3}, random));
    const expected = verdict(a,b).failures.length;
    for (const x of permutations(a)) for (const y of permutations(b)) for (const [p,q] of [[x,y],[y,x]]) assert.equal(verdict(p,q).failures.length, expected);
  }
});
