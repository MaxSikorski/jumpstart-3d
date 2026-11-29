import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSimMetadata } from '../src/simguard.js';
test('guards settings, colours and paint masks', () => {
  const js = { settings:{nozzleT:'210\nM112', bedT:'500', fanP:'40', pattern:'bad\nM112', speed:'sport'}, slots: [{color:'url(https://example.com/x)', name:'x'.repeat(80)}, {color:'#123', mix:{of:[0,1],w:[0.5,0.5],grad:false}}], cmyk:{on:'yes', surf:true, n:Infinity, inks:[0]}, parts:[{slot:0,ops:[{k:'fill',s:1,keep:0,t:[0,1],sub:[[0,65,[]],[1,4,[1]],[0,4,[32]]]}, {k:'tris',s:1,t:[99]}, {k:'ball',s:0,p:null,r:2}]}] };
  cleanSimMetadata(js,[2]);
  assert.deepEqual(js.settings,{bedT:130,fanP:40,speed:'sport'});
  assert.equal(js.slots[0].color, '#888888'); assert.equal(js.slots[0].name.length,60); assert.deepEqual(js.slots[1].mix,{of:[0,1],w:[0.5,0.5],grad:false});
  assert.deepEqual(js.cmyk,{surf:true,inks:[0]}); assert.equal(js.parts[0].ops.length,1); assert.deepEqual(js.parts[0].ops[0].sub,[[1,4,[1]]]);
});
test('limits total mask allocation', () => {
  const sub = Array.from({length:2100}, () => [0,64,[0]]);
  const js = {slots:[{color:'#123'}],parts:[{ops:[{k:'fill',s:0,keep:0,t:[0],sub}]}]};
  cleanSimMetadata(js,[1]);
  assert.equal(js.parts[0].ops[0].sub.length,2048);
});
test('filament gate allows imports and reuses dead slots but excludes lithophanes', async () => {
  const { canAddFilament } = await import('../src/simguard.js');
  const slots = Array.from({length:15}, (_, i) => ({dead:i === 3}));
  assert.equal(canAddFilament(slots,false,false,4,8,15),true);
  assert.equal(canAddFilament(slots,true,false,4,8,15),false);
  slots[3].dead = false;
  assert.equal(canAddFilament(slots,false,false,4,20,15),false);
});
