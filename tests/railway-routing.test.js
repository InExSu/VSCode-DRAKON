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
