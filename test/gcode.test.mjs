import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGcode } from '../src/gcode.js';
test('numeric G-code settings cannot insert commands', () => {
  const bad = '210\nM112';
  const S = {lh:0.2,nL:0,layerEnd:[],lines:[],lkind:[]};
  const o = {bed:{w:200,d:200,h:200},printerKey:'x1',nozzleTemp:bad,bedTemp:bad,fan:bad,walls:bad,infill:bad,topN:bad,botN:bad};
  const result = makeGcode(S,[],o);
  assert.doesNotMatch(result.text, /^M112$/m);
});
