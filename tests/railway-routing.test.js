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
