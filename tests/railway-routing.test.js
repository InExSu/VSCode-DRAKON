'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),diagram=require('../media/railway-programming-diagram');
test('shared executable railway reduces crossing pairs without changing graph identity',()=>{
 const ids=['start','inspect','manual','route','north','east','west','south','accept','hold','review'];
 const arcs=[[0,1],[1,2],[1,3],[2,8],[3,4],[3,5],[3,6],[3,7],[4,8],[5,9],[7,9],[6,10],[6,9]];
 const model={initial:ids[0],stations:ids.map(id=>({id,label:id})),tracks:arcs.map(([a,b],i)=>({id:'edge'+i,from:ids[a],to:ids[b],on:'event'+i}))};
 const before=diagram.buildGeometry(model,{optimize:false}),after=diagram.buildGeometry(model),a=diagram.measureGeometry(before),b=diagram.measureGeometry(after);
 assert.ok(a.crossings>=5);assert.equal(b.crossings,0);assert.ok(b.intrusions<=a.intrusions);assert.ok(b.overlaps<=a.overlaps);assert.deepEqual(after,diagram.buildGeometry(model));
 assert.deepEqual(after.stations.map(s=>s.id),before.stations.map(s=>s.id));assert.deepEqual(after.tracks.map(t=>[t.id,t.from,t.to]),before.tracks.map(t=>[t.id,t.from,t.to]));
 const loop={...model,tracks:[...model.tracks,{id:'loop',from:'route',to:'route',on:'again'}]};assert.deepEqual(diagram.buildGeometry(loop),diagram.buildGeometry(loop,{optimize:false}));
});

test('localized event metadata is validated and does not alter runtime evidence',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseRailway}=require('../media/railway-programming-engine');
 const original=parseRailway(fs.readFileSync(path.join(__dirname,'../examples/order.railway'),'utf8'));
 for(const suffix of ['ru','en']){
  const labeled=parseRailway(fs.readFileSync(path.join(__dirname,'../examples/order-labeled.'+suffix+'.railway'),'utf8'));
  assert.deepEqual(labeled.replay(['reserve','paid','finish']),original.replay(['reserve','paid','finish']));assert.deepEqual(labeled.check(),original.check());assert.deepEqual(labeled.signals(labeled.initial()),original.signals(original.initial()));
  assert.notEqual(diagram.displayEvent(labeled.model,'reserve'),'reserve');assert.equal(diagram.displayEvent(original.model,'reserve'),'reserve');
 }
 assert.throws(()=>parseRailway(JSON.stringify({...original.model,eventLabels:{bogus:'Bad'}})),/Invalid event label/);
 assert.throws(()=>parseRailway(JSON.stringify({...original.model,eventLabels:{reserve:123}})),/Invalid event label/);
 const schema=require('../schemas/railway.schema.json');assert.ok(schema.properties.eventLabels);assert.equal(schema.properties.eventLabels.additionalProperties.maxLength,128);
});

test('shared houses and rail locomotives are presentation-only and preserve executable identity',()=>{
 const {compactGlyphParts,polyline,H}=require('../media/railway-layout');
 const engine=require('../media/railway-programming-engine'),fs=require('node:fs');
 const source=fs.readFileSync(require('node:path').join(__dirname,'../examples/order.railway'),'utf8'),r=engine.parseRailway(source);
 const g=diagram.buildGeometry(r.model),f=diagram.frameFromTrace(r.initial(),[],0,r.signals(r.initial())),tree=diagram.scene(g,f);
 const elements=tree.children.filter(n=>n.attrs['data-station']);
 assert.equal(elements.length,r.model.stations.length);
 for(const s of elements){const symbols=s.children.filter(n=>n.attrs['data-symbol']);assert.equal(symbols.length,1);assert.equal(symbols[0].attrs['data-symbol'],'station');assert.equal(symbols[0].attrs.d,compactGlyphParts('station',52,H/2)[0].attrs.d);}
 assert.deepEqual(g.tracks.map(t=>[t.id,t.from,t.to]),r.model.tracks.map(t=>[t.id,t.from,t.to]));
 assert.ok(g.tracks.some(t=>t.train));assert.equal(g.tracks.find(t=>t.id==='cancelNew').train,undefined);
 assert.ok(g.tracks.find(t=>t.id==='cancelReserved').action.includes('releaseStock'));
 for(const t of g.tracks){
   const path=polyline(t.d),a=g.stations.find(s=>s.id===t.from),b=g.stations.find(s=>s.id===t.to);
   for(const [p,s] of [[path[0],a],[path.at(-1),b]]){assert.ok(p[0]>=s.x+32-0.01&&p[0]<=s.x+72+0.01);assert.ok(p[1]>=s.y-0.01&&p[1]<=s.y+26+0.01);}
 }
 const svg=diagram.serialize(tree);assert.match(svg,/data-guarded="true"/);assert.match(svg,/data-symbol="function"/);assert.doesNotMatch(svg,/data-symbol="(guard|decision|terminal|depot|action)"/);
 assert.deepEqual(r.replay(['reserve','paid','finish']),engine.parseRailway(source).replay(['reserve','paid','finish']));
});

test('cyclic and parallel transitions retain distinct paths and original IDs',()=>{
 const model={initial:'a',stations:[{id:'a',label:'A'},{id:'b',label:'B'}],tracks:[{id:'one',from:'a',to:'b',on:'one'},{id:'two',from:'a',to:'b',on:'two'},{id:'back',from:'b',to:'a',on:'return'},{id:'loop',from:'b',to:'b',on:'loop'}]};
 const g=diagram.buildGeometry(model);assert.equal(g.tracks.length,4);assert.equal(new Set(g.tracks.map(t=>t.d)).size,4);
 assert.deepEqual(g.tracks.map(t=>t.id),model.tracks.map(t=>t.id));assert.ok(g.tracks.find(t=>t.id==='back').arrow);assert.ok(g.tracks.find(t=>t.id==='loop').arrow);
});
