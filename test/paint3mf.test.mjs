import test from 'node:test';
import assert from 'node:assert/strict';
import { packPaint, unpackPaint } from '../src/paint3mf.js';
test('paint operations and mix slots survive design round trip', () => {
  const mask = new Uint8Array(8); mask[2]=1;
  const st = {slots:[{color:'#123456'}, {color:'#abcdef', mix:{of:[0,0],w:[0.5,0.5],grad:false}}, {color:'#888',dead:true}], slotOf:new Map([['a',0]]), paint:new Map(), ops:new Map([['a',[{k:'fill',s:1,keep:0,t:new Set([3]),sub:new Map([[3,{n:2,mask}]])}]]])};
  const saved = JSON.parse(JSON.stringify(packPaint(st,['a'],()=>1))), out = {};
  unpackPaint(saved,out);
  assert.deepEqual(out.slots,st.slots.map((q)=>({...q,name:''})));
  assert.deepEqual(out.ops.get('a')[0].t,new Set([3]));
  assert.deepEqual(out.ops.get('a')[0].sub.get(3).mask,mask);
});
test('old colour slots load safely and clear prior operations', () => {
  const out = {ops:new Map([['old',[]]])};
  unpackPaint({slots:['#abc','url(https://example.com)'],of:{a:0},faces:{}},out);
  assert.deepEqual(out.slots.map(q=>q.color),['#abc','#888888']); assert.equal(out.ops.size,0);
});
