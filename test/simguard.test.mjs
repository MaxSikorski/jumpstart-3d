import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSimMetadata } from '../src/simguard.js';
test('guards colours, CMYK and mask allocations while keeping valid mixes', () => {
  const js = { slots: [{color:'url(https://example.com/x)', name:'x'.repeat(80)}, {color:'#123', mix:{of:[0,1],w:[0.5,0.5],grad:false}}], cmyk:{on:'yes', surf:true, n:Infinity, inks:[0], extra:'x'}, parts:[{ops:[{sub:[[0, 999999, []], [1, 4, [1]]]}]}] };
  cleanSimMetadata(js);
  assert.equal(js.slots[0].color, '#888888'); assert.equal(js.slots[0].name.length,60); assert.deepEqual(js.slots[1].mix,{of:[0,1],w:[0.5,0.5],grad:false});
  assert.deepEqual(js.cmyk,{surf:true,inks:[0]}); assert.deepEqual(js.parts[0].ops[0].sub,[[1,4,[1]]]);
});
