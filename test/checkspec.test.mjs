import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { validateSpec, itemTolerance, checkItems, summarize, makeHistory, findHoles } from '../src/checkspec.js';
import { bridge } from './bridgenode.mjs';
const sample=()=>({spec:1,checks:[{id:'size',kind:'size',value:[2,3,4]}]});
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
test('all drawing bench truth specs and the example validate',async()=>{for(const dir of await readdir(new URL('./drawbench/cases/',import.meta.url),{withFileTypes:true}))if(dir.isDirectory())validateSpec(JSON.parse(await readFile(new URL(`./drawbench/cases/${dir.name}/truth.json`,import.meta.url))));validateSpec(JSON.parse(await readFile(new URL('../examples/specs/open-box.json',import.meta.url))));});
test('invalid specs identify the problem',()=>{const bad=[ [{...sample(),spec:2},/spec must be 1/],[{...sample(),units:'in'},/convert lengths/],[{...sample(),extra:1},/unknown key/],[{...sample(),name:'https://example.com'},/address/],[{...sample(),name:'data:image/png'},/picture data/],[{...sample(),name:'/tmp/file'},/path/],[{...sample(),name:'x'.repeat(132000)},/128 KiB/],[{spec:1,checks:Array.from({length:201},(_,i)=>({id:String(i),kind:'solids',value:1}))},/200/],[{spec:1,checks:[{id:'x',kind:'bad'}]},/checks\[0\].*kind/],[{spec:1,checks:[{id:'x',kind:'solids',value:1},{id:'x',kind:'solids',value:1}]},/unique/],[{spec:1,checks:[{id:'h',kind:'holes',dia:3,count:2,axis:'z',through:true,at:[[1,2]]}]},/at must/]];for(const [s,re] of bad)assert.throws(()=>validateSpec(s),re);});
test('tolerance defaults and explicit forms',()=>{const c={kind:'distance',value:100};assert.deepEqual(itemTolerance({source:{kind:'photo'}},{...c,from:'stated'},100),{minus:.1,plus:.1});assert.equal(itemTolerance({source:{kind:'sketch'}},c,100).plus,.25);assert.equal(itemTolerance({source:{kind:'photo'}},c,100).plus,2);assert.equal(itemTolerance({tol:.5},c,100).plus,.5);assert.equal(itemTolerance({}, {...c,tol:'2%'},100).plus,2);assert.deepEqual(itemTolerance({}, {...c,tol:{minus:.2,plus:.3}},100),{minus:.2,plus:.3});});
test('size, volume, solids and unavailable topology produce honest verdicts',()=>{const data={vertices:[0,0,0,2,3,4],triangles:[0,1,0],volume:24,solidCount:1};const s={spec:1,checks:[{id:'size',kind:'size',value:[2,3,4]},{id:'v',kind:'volume',value:25,tol:1},{id:'s',kind:'solids',value:2},{id:'r',kind:'radius',near:[0,0,0],value:1}]};const r=checkItems(s,data,I,null,()=>[]);assert.deepEqual(r.map(x=>x.status),['pass','pass','fail','unverified']);assert.match(r[2].note,/solids/);assert.match(r[3].note,/face list/);assert.deepEqual(summarize(r).counts,{pass:2,fail:1,unverified:1});});
test('history compares with the first named spec and evicts old entries',()=>{const diff=makeHistory(),s={name:'Box',checks:[{id:'size',kind:'size',value:[60,40,25]}]};assert.deepEqual(diff('d',s,'b'),[]);assert.deepEqual(diff('d',{...s,checks:[{...s.checks[0],value:[60,40,24]}]},'b'),['size [60, 40, 25] → [60, 40, 24]']);assert.deepEqual(diff('d',{checks:[]},'b'),[]);for(let i=0;i<50;i++)diff(String(i),s,'b');assert.deepEqual(diff('d',{...s,checks:[{...s.checks[0],value:[1,2,3]}]},'b'),[]);});
test('a half cylinder is not a hole',()=>{const data={vertices:[1,0,0,1,0,1],triangles:[0,1,0],faceGroups:[[0,3]],faceInfo:[{o:[0,0,0]}]};const topo={faces:[{index:0,type:'cylinder',hole:true,axis:[0,0,1],radius:1,area:Math.PI}]};assert.equal(findHoles(data,I,topo).length,0);assert.equal(findHoles(data,I,topo).partial.length,1);});
test('bridge exposes checkSpec and validates before waiting',async()=>{const {api}=bridge();assert.equal(typeof api.checkSpec,'function');await assert.rejects(api.checkSpec({...sample(),spec:2}),/spec must be 1/);assert.equal(api.supports('checkSpec'),true);});
function bore(parts, caps=[]) {
 const data={vertices:[],triangles:[],faceGroups:[],faceInfo:[]},faces=[];
 const add=(pts,tris,info,face)=>{const offset=data.vertices.length/3,start=data.triangles.length;data.vertices.push(...pts.flat());data.triangles.push(...tris.flat().map(i=>i+offset));data.faceGroups.push([start,data.triangles.length-start]);data.faceInfo.push(info);faces.push({index:faces.length,...face});};
 for(const [radius,lo,hi] of parts){const n=48,pts=[];for(let z of [lo,hi])for(let i=0;i<n;i++)pts.push([radius*Math.cos(i*2*Math.PI/n),radius*Math.sin(i*2*Math.PI/n),z]);const tris=[];for(let i=0;i<n;i++){const j=(i+1)%n;tris.push([i,j,n+i],[j,n+j,n+i]);}add(pts,tris,{o:[0,0,0]},{type:'cylinder',hole:true,axis:[0,0,1],radius,area:2*Math.PI*radius*(hi-lo)});}
 for(const [z,tip] of caps){const pts=[[-2,-2,z],[2,-2,z],[0,2,z]];if(tip)pts.forEach(p=>p[2]=z);add(pts,[[0,1,2]],{}, {type:tip?'cone':'plane'});}
 const edges=caps.map((_,i)=>({index:i,faces:[0,parts.length+i]}));for(let i=0;i<caps.length;i++)faces[parts.length+i].edges=[i];return {data,topo:{faces,edges}};
}
test('hole stacks detect through, blind, drill floor, counterbore, split and sealed cavities',()=>{let x=bore([[1,0,4]]);assert.equal(findHoles(x.data,I,x.topo)[0].through,true);x=bore([[1,0,4]],[[0,false]]);let h=findHoles(x.data,I,x.topo)[0];assert.equal(h.through,false);assert.deepEqual(h.open,[0,0,1]);x=bore([[1,0,4]],[[4.4,true]]);assert.equal(findHoles(x.data,I,x.topo)[0].through,false);x=bore([[1,0,3],[2,3,4]]);h=findHoles(x.data,I,x.topo)[0];assert.equal(h.dia,2);assert.equal(h.segments.length,2);x=bore([[1,0,2],[1,2,4]]);assert.equal(findHoles(x.data,I,x.topo).length,1);x=bore([[1,0,4]],[[0,false],[4,false]]);assert.equal(findHoles(x.data,I,x.topo).length,0);});
test('distance and radius checks handle matching and unverified faces',()=>{const data={vertices:[0,0,0,2,0,0,0,2,0,0,0,2,2,0,2,0,2,2],triangles:[0,1,2,3,4,5],faceGroups:[[0,3],[3,3]],faceInfo:[{},{}]};const topo={faces:[{index:0,type:'plane',center:[0,0,0],normal:[0,0,1]},{index:1,type:'plane',center:[0,0,2],normal:[0,0,-1]},{index:2,type:'cylinder',radius:3,axis:[0,0,1],hole:false}]};const select=(_,s)=>({bottom:[0],top:[1],cylinder:[2],none:[]}[s]);const checks=[{id:'d',kind:'distance',a:{face:'bottom'},b:{face:'top'},value:2.1,tol:.1},{id:'r',kind:'radius',faces:'cylinder',value:3,tol:.1},{id:'missing',kind:'radius',faces:'none',value:3},{id:'curved',kind:'distance',a:{face:'bottom'},b:{face:'cylinder'},value:2}];const r=checkItems({checks},data,I,topo,select);assert.deepEqual(r.map(x=>x.status),['pass','pass','unverified','unverified']);assert.match(r[3].note,/flat/);});
test('validation handles paths, selector syntax, empty checks and prototype kinds',()=>{
 for(const text of ['M3/M4/M5 holes','top/bottom/sides','Drawing metadata: none','1/4 in','H7/g6']) validateSpec({...sample(),name:text});
 for(const text of ['drawings/plate.png','/tmp/a','https://example.test','data:image/png']) assert.throws(()=>validateSpec({...sample(),name:text}),/name.*path|name.*address|name.*data/);
 assert.throws(()=>validateSpec(undefined),/spec must be an object/);
 assert.throws(()=>validateSpec({spec:1,checks:[]}),/1 to 200/);
 for(const kind of ['constructor','__proto__'])assert.throws(()=>validateSpec({spec:1,checks:[{id:'x',kind}]}),/kind must/);
 assert.throws(()=>validateSpec({spec:1,checks:[{id:'x',kind:'radius',faces:'not (',value:1}]}));
});
test('effective tolerances and change history',()=>{
 assert.equal(itemTolerance({tol:.1},{kind:'volume',value:100},100).plus,1);
 const d=makeHistory(),s={name:'a',checks:[{id:'T',kind:'distance',value:5}]};d('d',s,'b');
 assert.deepEqual(d('d',{...s,source:{kind:'photo'}},'b'),['T tolerance ±0.1 → ±1']);
 assert.ok(d('d',{...s,checks:[{id:'T',kind:'radius',value:5,tol:.5},{id:'new',kind:'solids',value:1}]},'b').some(x=>x==='T kind "distance" → "radius"'));
 assert.deepEqual(d('d',{...s,checks:[]},'b'),['removed T']);
});
test('mesh volume provenance and near distance limit',()=>{
 const data={vertices:[10,20,30,12,20,30,10,22,30],triangles:[0,1,2],faceGroups:[[0,3]],faceInfo:[{}],volume:100,meshEngine:'manifold'};
 const topo={faces:[{index:0,type:'plane',center:[10,20,30],normal:[0,0,1]}],edges:[]};
 const checks=[{id:'v',kind:'volume',value:100,tol:0},{id:'near',kind:'distance',a:{near:[0,0,5]},b:{face:'top'},value:2}];
 const r=checkItems({checks},data,I,topo,()=>[0]);assert.equal(r[0].method,'mesh');assert.equal(r[0].status,'unverified');assert.equal(r[1].status,'fail');assert.match(r[1].note,/closest is 5 mm away/);
});
test('hole scan uses only shared floors and obeys its work budget',()=>{
 const x=bore([[1,0,4]],[[0,false]]);assert.equal(findHoles(x.data,I,{...x.topo,edges:[]})[0].through,true);
 assert.equal(findHoles(x.data,I,x.topo,0),null);
 const c={id:'h',kind:'holes',dia:2,count:1,axis:'z',through:false};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[],0)[0].status,'unverified');
 const y=bore([[1,0,3],[2,3,4]]);const plain={...c,through:true};assert.match(checkItems({checks:[plain]},y.data,I,y.topo,()=>[])[0].note,/unexpected Ø4 bore/);
});
test('counterbore at a blind hole closed end fails',()=>{
 const x=bore([[2,0,1],[1,1,4]],[[0,false]]);
 const c={id:'h',kind:'holes',dia:2,count:1,axis:'z',through:false,cbore:{dia:4,depth:1}};
 assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'fail');
});
test('a cone sharing a wall edge closes a drill point, but a two-edge chamfer does not',()=>{
 const x=bore([[1,0,4]]), n=24, base=x.data.vertices.length/3, start=x.data.triangles.length;
 for(let i=0;i<n;i++)x.data.vertices.push(Math.cos(i*2*Math.PI/n),Math.sin(i*2*Math.PI/n),0);
 x.data.vertices.push(0,0,-.6);for(let i=0;i<n;i++)x.data.triangles.push(base+i,base+(i+1)%n,base+n);
 x.data.faceGroups.push([start,x.data.triangles.length-start]);x.data.faceInfo.push({});x.topo.faces.push({index:1,type:'cone',edges:[0]});x.topo.edges=[{index:0,faces:[0,1]}];
 assert.equal(findHoles(x.data,I,x.topo)[0].through,false);
 // Replace the point with a second circular edge, forming a chamfer frustum.
 x.data.vertices.splice((base+n)*3,3);x.data.triangles.splice(start);
 for(let i=0;i<n;i++)x.data.vertices.push(1.4*Math.cos(i*2*Math.PI/n),1.4*Math.sin(i*2*Math.PI/n),-.4);
 for(let i=0;i<n;i++){const j=(i+1)%n;x.data.triangles.push(base+i,base+j,base+n+i,base+j,base+n+j,base+n+i);}
 x.data.faceGroups[1]=[start,x.data.triangles.length-start];x.topo.faces[1].edges=[0,1];x.topo.edges.push({index:1,faces:[1]});
 assert.equal(findHoles(x.data,I,x.topo)[0].through,true);
});
test('numeric checks pass at the tolerance edge and fail beyond it',()=>{
 const data={vertices:[0,0,0,2,3,4],triangles:[0,1,0],volume:24};
 const items=[{id:'size',kind:'size',value:[2,3,3.9],tol:.1},{id:'volume',kind:'volume',value:23,tol:1}];
 assert.deepEqual(checkItems({checks:items},data,I,null,()=>[]).map(x=>x.status),['pass','pass']);
 items[0].value[2]=3.899;items[1].value=22.999;
 assert.deepEqual(checkItems({checks:items},data,I,null,()=>[]).map(x=>x.status),['fail','fail']);
});
test('unknown body is rejected and describe lists checkSpec',async()=>{
 const {api}=bridge({kernel:{ready:true,inflight:false,queue:new Map()}});assert.equal(api.describe().calls.find(c=>c.name==='checkSpec')?.since,'1.15');
 await assert.rejects(api.checkSpec({...sample(),body:'missing'}),{message:'no body "missing" in this design. Call JS3D.list() to see the body ids.'});
 await assert.rejects(api.checkSpec({spec:1,checks:[]}),/checks must have 1 to 200 items/);
});

test('path refusal distinguishes drawing prose from paths and URLs',()=>{
 for(const text of ['M3/M4/M5 holes','top/bottom/sides','Drawing metadata: none','1/4 in','H7/g6'])validateSpec({...sample(),name:text});
 for(const text of ['https://x','data:image/png;base64,AA','/Users/a/b.png','./a.png','~/x','C:\\x','drawings/plate.png'])assert.throws(()=>validateSpec({...sample(),name:text}),/name contains a path, web address or picture data/);
});

test('offset hole coordinates map x to y,z and y to x,z',()=>{
 for(const [axis,perm] of [['x',[2,0,1]],['y',[0,2,1]]]){
  const x=bore([[1,0,4]]), shift=[10,20,30];
  const map=p=>perm.map((j,i)=>p[j]+shift[i]);
  for(let i=0;i<x.data.vertices.length;i+=3)x.data.vertices.splice(i,3,...map(x.data.vertices.slice(i,i+3)));
  x.data.vertices.push(...shift); // The part's low corner is independent of the wall.
  x.data.faceInfo[0].o=map([0,0,0]);x.topo.faces[0].axis=perm.map(j=>[0,0,1][j]);
  const c={id:'h',kind:'holes',axis,dia:2,count:1,through:true,at:[[1,1]],tol:{minus:.1,plus:.2}};
  const result=checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0];
  assert.equal(result.status,'pass',axis);assert.deepEqual(result.measured.at,[[1,1]]);
  c.at=[[1.2,1]];assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass');
  c.at=[[1.201,1]];assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'fail');
 }
});

test('near points use an offset box low corner',()=>{
 const data={vertices:[10,20,30,12,20,30,10,22,30,10,20,32,12,20,32,10,22,32],triangles:[0,1,2,3,4,5],faceGroups:[[0,3],[3,3]],faceInfo:[{},{}]};
 const topo={faces:[{index:0,type:'plane',center:[10,20,30],normal:[0,0,1]},{index:1,type:'plane',center:[10,20,32],normal:[0,0,1]}]};
 const c={id:'d',kind:'distance',a:{near:[.2,.2,0]},b:{near:[.2,.2,2]},value:2};
 assert.equal(checkItems({checks:[c]},data,I,topo,()=>[])[0].status,'pass');
});

test('asymmetric tolerance boundaries for size, distance, radius and volume',()=>{
 const data={vertices:[0,0,0,2,3,4,0,0,2,0,0,4,2,0,4,0,2,4],triangles:[0,2,0,3,4,5],volume:4,faceGroups:[[0,3],[3,3]],faceInfo:[{},{}]};
 const topo={faces:[{index:0,type:'plane',center:[0,0,0],normal:[0,0,1]},{index:1,type:'plane',center:[0,0,4],normal:[0,0,1]},{index:2,type:'cylinder',radius:4}]};
 const select=(_,s)=>({a:[0],b:[1],r:[2]})[s];
 for(const base of [{kind:'size',value:[2,3,4]}, {kind:'distance',a:{face:'a'},b:{face:'b'},value:4},{kind:'radius',faces:'r',value:4},{kind:'volume',value:4}]){
  const check=value=>{const c={id:'t',...base,value:base.kind==='size'?[2,3,value]:value,tol:{minus:.25,plus:.5}};return checkItems({checks:[c]},data,I,topo,select)[0].status;};
  for(const value of [3.5,4.25])assert.equal(check(value),'pass',base.kind);
  for(const value of [3.499,4.251])assert.equal(check(value),'fail',base.kind);
 }
});

test('asymmetric depth and counterbore boundaries and opening side',()=>{
 const x=bore([[1,0,3],[2,3,4]],[[0,false]]);
 const base={id:'h',kind:'holes',dia:2,count:1,axis:'z',through:false,depth:4,cbore:{dia:4,depth:1},opens:'+z',tol:{minus:.25,plus:.5}};
 const check=c=>checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status;
 assert.equal(check(base),'pass');
 for(const field of ['depth','dia','cbdepth'])for(const [value,status] of [[field==='cbdepth'?.5:3.5,'pass'],[field==='cbdepth'?1.25:4.25,'pass'],[field==='cbdepth'?.499:3.499,'fail'],[field==='cbdepth'?1.251:4.251,'fail']]){
  const c=structuredClone(base);if(field==='depth')c.depth=value;else c.cbore[field==='dia'?'dia':'depth']=value;
  assert.equal(check(c),status,`${field} ${value}`);
 }
 assert.equal(check({...base,opens:'-z'}),'fail');
});

test('half cylinder coverage must be complete at every depth',()=>{
 function halves(spans){const x=bore(spans.map(([lo,hi])=>[1,lo,hi]));for(let f=0;f<spans.length;f++)for(let layer=0;layer<2;layer++)for(let i=0;i<48;i++){const p=(f*96+layer*48+i)*3,angle=i*Math.PI/47+f*Math.PI;x.data.vertices[p]=Math.cos(angle);x.data.vertices[p+1]=Math.sin(angle);}return x;}
 const same=halves([[0,2],[0,2]]),different=halves([[0,2],[2,4]]);
 assert.equal(findHoles(same.data,I,same.topo).length,1);
 assert.equal(findHoles(different.data,I,different.topo).length,0);
});

test('history records explicit tolerance, additions, removals and actual eviction',()=>{
 const history=makeHistory(),base={name:'n',checks:[{id:'a',kind:'distance',value:10}]};
 history('first',base,'body');
 assert.deepEqual(history('first',{...base,checks:[{...base.checks[0],tol:{minus:.2,plus:.3}},{id:'b',kind:'solids',value:1}]},'body'),['a tolerance ±0.1 → -0.2/+0.3','added b']);
 assert.deepEqual(history('first',{...base,checks:[{id:'a',kind:'radius',value:10}]},'body'),['a kind "distance" → "radius"']);
 assert.deepEqual(history('first',{...base,checks:[]},'body'),['removed a']);
 for(let i=0;i<50;i++)history(`new${i}`,base,'body');
 assert.deepEqual(history('new0',{...base,checks:[]},'body'),['removed a']);
 assert.deepEqual(history('first',{...base,checks:[]},'body'),[]);
});

test('round 3 rejects filename variants and non-string kinds',()=>{
 for(const name of ['drawings/01-plate.png','drawings/plate.final.png','drawings\\plate.png']) assert.throws(()=>validateSpec({...sample(),name}),/path/);
 for(const kind of [['size'],{toString:'size'}]) assert.throws(()=>validateSpec({spec:1,checks:[{id:'x',kind}]}),/kind must be a string/);
});
test('round 3 tracks hole centre tolerance changes',()=>{
 const h=makeHistory(),s={name:'photo',source:{kind:'photo'},checks:[{id:'h',kind:'holes',dia:2,count:1,axis:'z',through:true,at:[[100,0]]}]};
 h('d',s,'b');assert.ok(h('d',{...s,tol:1},'b').some(x=>x.includes('h')&&x.includes('2')&&x.includes('1')));
});
test('round 3 charges wall collection to the hole budget',()=>{
 const x=bore([[1,0,4]]);assert.equal(findHoles(x.data,I,x.topo,10),null);
});
test('round 3 chooses the largest counterbore before checking the end',()=>{
 const x=bore([[2,0,1],[1,1,2],[3,2,3],[1,3,4]]);
 const c={id:'h',kind:'holes',dia:2,count:1,axis:'z',through:true,cbore:{dia:4,depth:1}};
 const r=checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0];assert.equal(r.measured.count,1);assert.equal(r.status,'fail');assert.match(r.note,/counterbore/);
});
test('round 3 reports asymmetric size and radius proximity notes',()=>{
 const x=bore([[1,0,4]]), size={id:'s',kind:'size',value:[2,2,3],tol:{minus:.1,plus:.2}}, radius={id:'r',kind:'radius',near:[100,100,100],value:1};
 assert.match(checkItems({checks:[size]},x.data,I,x.topo,()=>[])[0].note,/-0.1.*\+0.2/);
 assert.match(checkItems({checks:[radius]},x.data,I,x.topo,()=>[])[0].note,/radius/);
});
test('round 3 treats manifold B-rep volume as mesh-derived',()=>{
 const data={vertices:[0,0,0,2,3,4],triangles:[0,1,0],volume:24,meshEngine:'manifold-brep'};
 const r=checkItems({checks:[{id:'v',kind:'volume',value:24,tol:0}]},data,I,null,()=>[])[0];assert.equal(r.method,'mesh');assert.equal(r.status,'unverified');
});
test('round 3 refuses same-ID edits while waiting',async()=>{
 const {specCalls}=await import('../src/bridgespec.js');const {store}=bridge();let resolve;const ready=new Promise(r=>resolve=r);
 const pending=specCalls({}, {ready:()=>ready}).checkSpec(sample());store.update(d=>{d.name='changed';});resolve();await assert.rejects(pending,/design changed/);
});
test('round 3 rejects a notch in one axial slice of one cylinder face',()=>{
 const x=bore([[1,0,1],[1,1,2],[1,2,3]]), all=[];
 for(let f=0;f<3;f++){const [start,count]=x.data.faceGroups[f];for(let i=0;i<count;i+=3)if(f!==1||i< count/2)all.push(...x.data.triangles.slice(start+i,start+i+3));}
 x.data.triangles=all;x.data.faceGroups=[[0,all.length]];x.data.faceInfo=[{o:[0,0,0]}];x.topo.faces=[x.topo.faces[0]];
 assert.equal(findHoles(x.data,I,x.topo).length,0);
 const c={id:'h',kind:'holes',dia:2,count:1,axis:'z',through:true};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'unverified');
});
test('round 3 recognizes split cone faces with shared seam edges',()=>{
 const x=bore([[1,0,4]]),n=24;
 for(let part=0;part<2;part++){const base=x.data.vertices.length/3,start=x.data.triangles.length;for(let i=0;i<=n;i++){const a=(part*n+i)*Math.PI/n;x.data.vertices.push(Math.cos(a),Math.sin(a),0);}x.data.vertices.push(0,0,-.6);for(let i=0;i<n;i++)x.data.triangles.push(base+i,base+i+1,base+n+1);x.data.faceGroups.push([start,x.data.triangles.length-start]);x.data.faceInfo.push({});x.topo.faces.push({index:part+1,type:'cone',edges:[part,2]});}
 x.topo.edges=[{index:0,faces:[0,1]},{index:1,faces:[0,2]},{index:2,faces:[1,2]}];assert.equal(findHoles(x.data,I,x.topo)[0].through,false);
});
test('round 3 measures tilted hole centres perpendicular to the axis',()=>{
 const x=bore([[1,0,4]]),a=.49*Math.PI/180,axis=[Math.sin(a),0,Math.cos(a)];
 for(let i=0;i<x.data.vertices.length;i+=3){const [px,y,z]=x.data.vertices.slice(i,i+3);x.data.vertices.splice(i,3,px*Math.cos(a)+z*Math.sin(a),y,-px*Math.sin(a)+z*Math.cos(a));}
 x.topo.faces[0].axis=axis;x.data.vertices.push(-2,-2,0);
 const boxLow=Math.min(...x.data.vertices.filter((_,i)=>i%3===2)),crossing=boxLow*Math.tan(a),c={id:'h',kind:'holes',dia:2,count:1,axis:'z',through:true,at:[[crossing+2+.100001,2]],tol:.1};
 const r=checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0];assert.equal(r.status,'pass');assert.ok(Math.abs(r.measured.at[0][0]-(crossing+2))<1e-9);
});
test('round 3 carries imported mesh provenance into volume verdict',async()=>{
 const {specCalls}=await import('../src/bridgespec.js');const {store}=bridge();store.update(d=>d.bodies.push({id:'b',node:{t:'mesh'},m:I}));
 const data={vertices:[0,0,0,2,3,4],triangles:[0,1,0],volume:24};const result=await specCalls({}, {ready:async()=>{},built:()=>({data})}).checkSpec({spec:1,checks:[{id:'v',kind:'volume',value:24,tol:0}]});
 assert.equal(result.items[0].method,'mesh');assert.equal(result.items[0].status,'unverified');
});
test('round 4 keeps separated diameter segments in one counterbored hole',()=>{
 const x=bore([[3,0,1],[2,1,9],[3,9,10]]),h=findHoles(x.data,I,x.topo);assert.equal(h.length,1);assert.equal(h[0].segments.length,3);
});
function addBore(x,y,shift=10) {
 const offset=x.data.vertices.length/3,tri=x.data.triangles.length,face=x.topo.faces.length;
 for(let i=0;i<y.data.vertices.length;i+=3)y.data.vertices[i]+=shift;
 y.data.faceInfo.forEach(f=>{if(f.o)f.o[0]+=shift;});
 x.data.vertices.push(...y.data.vertices);x.data.triangles.push(...y.data.triangles.map(i=>i+offset));x.data.faceGroups.push(...y.data.faceGroups.map(([a,b])=>[a+tri,b]));x.data.faceInfo.push(...y.data.faceInfo);x.topo.faces.push(...y.topo.faces.map((f,i)=>({...f,index:i+face})));x.topo.edges.push(...y.topo.edges.map(e=>({...e,faces:e.faces.map(i=>i+face)})));
}
function trimmedBore(angle,radius=2) {
 const x=bore([[radius,0,8],[radius,8,10]]);for(let i=0;i<48;i++){const p=(96+48+i)*3;x.data.vertices[p+2]+=x.data.vertices[p]*Math.tan(angle*Math.PI/180);}return x;
}
test('round 5 trimmed exit makes both counts unverified',()=>{
 for(const angle of [15,30]){const x=bore([[2,0,10]]);addBore(x,trimmedBore(angle));const holes=findHoles(x.data,I,x.topo);assert.equal(holes.length,1);assert.equal(holes.partial.length,1);assert.deepEqual(Object.keys(holes.partial[0]).sort(),['axis','dia','diameters','from','point','to']);
 for(const count of [1,2]){const c={id:'h',kind:'holes',dia:4,count,axis:'z',through:true};const r=checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0];assert.equal(r.status,'unverified',angle+" degrees, count "+count);assert.equal(r.note,'a Ø4 bore along z is cut open by another face, so its holes cannot be counted; check it another way');}}
});
test('round 5 a rib crossing past the exit cannot pass a through check',()=>{
 const x=trimmedBore(15);const base=x.data.vertices.length/3,start=x.data.triangles.length;x.data.vertices.push(-3,-1,10.75,3,-1,10.75,0,2,10.75);x.data.triangles.push(base,base+1,base+2);x.data.faceGroups.push([start,3]);x.data.faceInfo.push({});x.topo.faces.push({index:2,type:'plane'});x.topo.edges.push({faces:[1,2]});
 const c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:true};assert.notEqual(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass');
});
test('round 5 an unrelated partial diameter does not block clean holes',()=>{
 const x=bore([[2,0,10]]);addBore(x,bore([[2,0,10]]));addBore(x,trimmedBore(30,3),20);const c={id:'h',kind:'holes',dia:4,count:2,axis:'z',through:true};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass');assert.equal(findHoles(x.data,I,x.topo).partial[0].dia,6);
});
test('round 5 equal counterbores honor both opening sides in either face order',()=>{
 for(const parts of [[[3,0,1],[2,1,9],[3,9,10]],[[3,9,10],[2,1,9],[3,0,1]]]){const x=bore(parts);for(const opens of ['+z','-z']){const c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:true,cbore:{dia:6,depth:1},opens};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass',JSON.stringify(parts)+" "+opens);}}
});
test('round 4 charges apex scans before examining cap triangles',()=>{
 const x=bore([[1,0,4]],[[0,true]]);x.topo.faces[1].edges=[0,1];const [start]=x.data.faceGroups[1];for(let i=0;i<1000;i++)x.data.triangles.push(...x.data.triangles.slice(start,start+3));x.data.faceGroups[1][1]=3003;assert.equal(findHoles(x.data,I,x.topo,400),null);
});
test('round 4 accepts a rounded drill apex at large coordinates',()=>{
 const x=bore([[4,0,4]]),n=24,base=x.data.vertices.length/3,start=x.data.triangles.length;
 for(let i=0;i<n;i++)x.data.vertices.push(1e6+4*Math.cos(i*2*Math.PI/n),4*Math.sin(i*2*Math.PI/n),0);x.data.vertices.push(1e6+.025,0,-2);
 for(let i=0;i<n;i++)x.data.triangles.push(base+i,base+(i+1)%n,base+n);x.data.faceGroups.push([start,x.data.triangles.length-start]);x.data.faceInfo.push({});x.topo.faces.push({index:1,type:'cone',edges:[0,1]});x.topo.edges=[{faces:[0,1]}];
 for(let i=0;i<base;i++)x.data.vertices[3*i]+=1e6;x.data.faceInfo[0].o[0]=1e6;assert.equal(findHoles(x.data,I,x.topo)[0].through,false);
});
test('round 4 history compares bounds and labels targets',()=>{
 const h=makeHistory(),s={name:'n',checks:[{id:'s',kind:'size',value:[2,3,4],tol:{minus:.2,plus:.3}},{id:'h',kind:'holes',dia:2,count:1,axis:'z',through:false,at:[[1,2]],depth:4,cbore:{dia:4,depth:1},tol:{minus:.2,plus:.3}}]};h('d',s,'b');const reordered=structuredClone(s);for(const c of reordered.checks)c.tol={plus:.3,minus:.2};assert.deepEqual(h('d',reordered,'b'),[]);for(const c of reordered.checks)c.tol={minus:.4,plus:.5};const changes=h('d',reordered,'b').join('\n');for(const label of ['size.x','holes.at[0]','holes.depth','holes.cbore.dia'])assert.match(changes,new RegExp(label.replaceAll('.','\\.').replace('[','\\[').replace(']','\\]')));
});
test('round 4 radius note contains coordinates once',()=>{const x=bore([[1,0,4]]),c={id:'r',kind:'radius',near:[100,100,100],value:1};assert.match(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].note,/no radius face near \[100, 100, 100\]/);});
test('round 4 follows snapshot and live mirror mesh provenance',async()=>{
 const {specCalls}=await import('../src/bridgespec.js');for(const node of [{t:'mirror',src:{t:'placed',src:{t:'mesh'}}},{t:'mirror',srcBody:'source'}]){const {store}=bridge();store.update(d=>{d.bodies.push({id:'source',hidden:true,node:{t:'mesh'},m:I},{id:'b',node,m:I});});const data={vertices:[0,0,0,2,3,4],triangles:[0,1,0],volume:24};const r=await specCalls({}, {ready:async()=>{},need:id=>store.doc.bodies.find(b=>b.id===id),built:()=>({data})}).checkSpec({spec:1,body:'b',checks:[{id:'v',kind:'volume',value:24,tol:0}]});assert.equal(r.items[0].method,'mesh');assert.equal(r.items[0].status,'unverified');}
});

test('round 4 sweeps only triangles spanning each slice',()=>{const x=bore(Array.from({length:60},(_,i)=>[1,i,i+1]));x.data.faceGroups=[[0,x.data.triangles.length]];x.data.faceInfo=[x.data.faceInfo[0]];x.topo.faces=[x.topo.faces[0]];assert.equal(findHoles(x.data,I,x.topo,30000)?.length,1);});

test('round 6 Neon 3 noisy axes retain a split hole',()=>{
 const x=bore([[2,10,15],[2,15,20]]),a=Math.asin(.0001);for(let i=0;i<x.data.vertices.length;i+=3){const [px,y,z]=x.data.vertices.slice(i,i+3);x.data.vertices.splice(i,3,px*Math.cos(a)+z*Math.sin(a),y,-px*Math.sin(a)+z*Math.cos(a));}x.topo.faces[0].axis=[-.0001,0,Math.sqrt(1-1e-8)];x.topo.faces[1].axis=[.0001,0,Math.sqrt(1-1e-8)];
 assert.equal(findHoles(x.data,I,x.topo).length,1);const y=bore([[2,10,15],[2,15,20]]);y.topo.faces[0].axis=[.0001,0,Math.sqrt(1-1e-8)];y.topo.faces[1].axis=[-.0001,0,Math.sqrt(1-1e-8)];const h=findHoles(y.data,I,y.topo);assert.equal(h.length+h.partial.length,1);
});
test('round 6 Neon 4 spherical bottom closes a ball end bore',()=>{
 const x=bore([[2,0,10]],[[-2,false]]);x.topo.faces[1].type='sphere';
 const c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:false};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass');
});
test('round 6 Neon 5 out of order faces merge counterbore transitively',()=>{
 const c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:true,cbore:{dia:6,depth:3}};for(const parts of [[[2,3,10],[3,0,1],[3,2,3],[3,1,2]],[[2,3,10],[3,1,2],[3,2,3],[3,0,1]]]){const x=bore(parts);assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass');}
});
test('round 6 Neon 6 radius reports failing face',()=>{
 const x=bore([[4.8,0,1],[5.5,0,1]]),c={id:'r',kind:'radius',faces:'both',value:5,tol:{minus:.1,plus:1}};
 const r=checkItems({checks:[c]},x.data,I,x.topo,()=>[0,1])[0];assert.equal(r.status,'fail');assert.equal(r.measured,4.8);assert.match(r.note,/4.8/);
});
test('round 6 S1 partial counterbore blocks each stack diameter',()=>{
 const x=bore([[2,0,10]]),y=bore([[2,0,8],[3,8,10]]);for(let i=0;i<48;i++){const p=(96+48+i)*3;y.data.vertices[p+2]+=y.data.vertices[p]*Math.tan(Math.PI/6);}addBore(x,y);
 for(const dia of [4,6])for(const count of [1,2]){const r=checkItems({checks:[{id:'h',kind:'holes',dia,count,axis:'z',through:true}]},x.data,I,x.topo,()=>[])[0];assert.equal(r.status,'unverified',`${dia} ${count}`);}
});
test('round 6 S2 tied counterbores match depth in either face order',()=>{
 for(const parts of [[[3,0,1],[2,1,8],[3,8,10]],[[3,8,10],[2,1,8],[3,0,1]]]){const x=bore(parts),c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:true,cbore:{dia:6,depth:1}};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass');}
});
test('round 6 S2 tilted axis maps counterbore opening sides',()=>{
 const x=bore([[3,0,1],[2,1,9],[3,9,10]]),a=-.2*Math.PI/180;for(let i=0;i<x.data.vertices.length;i+=3){const [px,y,z]=x.data.vertices.slice(i,i+3);x.data.vertices.splice(i,3,px*Math.cos(a)+z*Math.sin(a),y,-px*Math.sin(a)+z*Math.cos(a));}for(const f of x.topo.faces)f.axis=[Math.sin(a),0,Math.cos(a)];
 for(const opens of ['+z','-z']){const c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:true,cbore:{dia:6,depth:1},opens};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass',opens);}
});
test('round 6 Cursor C1 absent adjacency is unverified while empty edges remain through',()=>{
 const x=bore([[2,0,10]]),c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:true};const noEdges={...x.topo};delete noEdges.edges;
 assert.equal(checkItems({checks:[c]},x.data,I,noEdges,()=>[])[0].status,'unverified');assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,'pass');
});
test('round 7 plane distance rejects wedges and uses precise centroids',()=>{
 const angle=.2*Math.PI/180, z=1e6, data={vertices:[-100,0,z,100,0,z,0,100,z,-100,0,z+7.02,100,0,z+7.02,0,100,z+7.02],triangles:[0,1,2,3,4,5],faceGroups:[[0,3],[3,3]],faceInfo:[{},{}]};
 const topo={faces:[{index:0,type:'plane',center:[0,0,z],normal:[0,0,1]},{index:1,type:'plane',center:[0,0,z+7.02],normal:[Math.sin(angle),0,Math.cos(angle)]}]};
 const c={id:'d',kind:'distance',a:{face:'a'},b:{face:'b'},value:7.02,tol:1e-6},select=(_,s)=>s==='a'?[0]:[1];
 let r=checkItems({checks:[c]},data,I,topo,select)[0];assert.equal(r.status,'unverified');assert.match(r.note,/not parallel enough/);
 // A wide tolerance does not hide the wedge: one end is 0.35 mm off the centre reading.
 r=checkItems({checks:[{...c,value:7.3,tol:.4}]},data,I,topo,select)[0];assert.equal(r.status,'unverified');
 r=checkItems({checks:[{...c,value:7.02,tol:.5}]},data,I,topo,select)[0];assert.equal(r.status,'pass');
 // A tiny tilt still counts when the tolerance is tighter than the spread.
 {const t2=5e-7,d2=structuredClone(data),p2=structuredClone(topo);p2.faces[1].normal=[Math.sin(t2),0,Math.cos(t2)];r=checkItems({checks:[{...c,value:7.02,tol:2e-5}]},d2,I,p2,select)[0];assert.equal(r.status,'unverified');}
 topo.faces[1].normal=[0,0,1];data.vertices=new Float32Array(data.vertices);r=checkItems({checks:[c]},data,I,topo,select)[0];assert.equal(r.status,'pass');assert.ok(Math.abs(r.measured-7.02)<1e-6);
});
test('round 6 Cursor C3 missing solid count is unverified',()=>{
 const data={vertices:[0,0,0,2,3,4],triangles:[0,1,0]},r=checkItems({checks:[{id:'s',kind:'solids',value:1}]},data,I,null,()=>[])[0];assert.equal(r.status,'unverified');assert.match(r.note,/solid/i);
});

test('round 7 tilted stepped bore verdict is invariant under translation',()=>{
 const c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through:true};
 for(const shift of [0,20]){const x=bore([[2,0,8],[3,8,10]]),a=.2*Math.PI/180;
  for(let i=0;i<x.data.vertices.length;i+=3){const [px,y,z]=x.data.vertices.slice(i,i+3);x.data.vertices.splice(i,3,px*Math.cos(a)+z*Math.sin(a)+shift,y,-px*Math.sin(a)+z*Math.cos(a));}
  x.data.faceInfo.forEach(f=>f.o=[shift,0,0]);x.topo.faces[1].axis=[Math.sin(a),0,Math.cos(a)];
  const r=checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0];assert.equal(r.status,'fail',String(shift));assert.match(r.note,/unexpected Ø6 bore/);
 }
});
test('round 7 raw smooth edge closes a ball end bore',()=>{
 const x=bore([[2,0,10]],[[-2,false]]);x.topo.faces[1].type='sphere';x.topo.faces[1].edges=[];x.topo.edges=[];x.data.faceEdges=[[0],[0]];x.data.edgeInfo=[{}];
 for(const through of [true,false]){const c={id:'h',kind:'holes',dia:4,count:1,axis:'z',through};assert.equal(checkItems({checks:[c]},x.data,I,x.topo,()=>[])[0].status,through?'fail':'pass');}
});
