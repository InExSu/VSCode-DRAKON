'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {parse}=require('../src/railway-graph'),{layout,route,W,H}=require('../media/railway-layout');
const graph=name=>parse(fs.readFileSync(path.join(__dirname,'fixtures',/^(order|fulfillment|payment|stock)$/.test(name)?'hierarchy/'+name+'.dsl':name+'.dsl'),'utf8'),'.dsl');
test('long fixture fills downward at actual width, alternating direction and preserving every ID',()=>{
 const g=graph('long-route');assert.ok(g.nodes.length>30);const original=JSON.stringify(g);
 const straight=layout(g,970,false),wide=layout(g,970,true),narrow=layout(g,480,true);
 assert.equal(straight.bands,1);assert.ok(wide.bands>1);assert.ok(narrow.bands>wide.bands);assert.ok(wide.extent.w<=970);assert.ok(narrow.extent.w<=480);
 assert.equal(wide.positions.size,g.nodes.length);assert.equal(narrow.positions.size,g.nodes.length);assert.equal(JSON.stringify(g),original);
 for(const l of [wide,narrow]){
  const nodes=[...l.positions.values()].sort((a,b)=>a.rank-b.rank);
  for(let i=1;i<nodes.length;i++){const a=nodes[i-1],b=nodes[i];if(a.band===b.band)assert.equal(Math.sign(b.x-a.x),a.dir);else {assert.ok(b.y>a.y);assert.equal(b.dir,-a.dir);assert.equal(b.x,a.x);}}
  for(const [i,e] of g.edges.entries()){const a=l.positions.get(e.from),b=l.positions.get(e.to),r=route(a,b,i,l,true);assert.ok(r.d.startsWith('M')&&!r.d.includes('NaN'));if(b.band>a.band)assert.match(r.d,/ H\d+(?:\.\d+)? V\d+(?:\.\d+)? H/); }
 }
});
test('native hierarchy branch and cycle preserve exact source and target ports',()=>{
 for(const f of ['order','payment']){
  const g=graph(f),original=JSON.stringify(g),l=layout(g,480,true);
  for(const [i,e] of g.edges.entries()){const a=l.positions.get(e.from),b=l.positions.get(e.to),r=route(a,b,i,l,true);assert.ok(r&&Number.isFinite(r.labelX)&&Number.isFinite(r.labelY));assert.ok(!r.d.includes('NaN'));
   // Parse all coordinates from valid SVG path grammar; endpoint must touch
   // corresponding target side or top/bottom, never a fabricated node.
   const tokens=r.d.match(/[MCHV]|-?\d+(?:\.\d+)?/g);let cursor=[0,0],cmd;
   for(let k=0;k<tokens.length;){cmd=tokens[k++];if(cmd==='M')cursor=[+tokens[k++],+tokens[k++]];else if(cmd==='H')cursor[0]=+tokens[k++];else if(cmd==='V')cursor[1]=+tokens[k++];else if(cmd==='C'){k+=4;cursor=[+tokens[k++],+tokens[k++]];}else assert.fail(cmd);}
   const [x,y]=cursor;assert.ok((y===b.y+H/2&&(x===b.x||x===b.x+W))||(x===b.x+W/2&&(y===b.y||y===b.y+H)),e.from+'→'+e.to+' '+r.d);
  }assert.equal(JSON.stringify(g),original);
 }
});
test('one-column narrow wrap and repeated toggles are deterministic',()=>{
 const g=graph('long-route'),a=layout(g,220,true),b=layout(g,220,false),c=layout(g,220,true);
 assert.equal(a.columns,1);assert.ok(a.bands>1);assert.equal(b.bands,1);assert.deepEqual(a,c);
});

test('first three row-end rails alternate right, left, right on four-row snake',()=>{
 const g=graph('long-route'),l=layout(g,970,true),cross=[];
 for(const [i,e] of g.edges.entries()){
  const a=l.positions.get(e.from),b=l.positions.get(e.to);
  if(b.band===a.band+1&&b.rank===a.rank+1)cross.push({a,b,e,r:route(a,b,i,l,true)});
 }
 assert.ok(cross.length>=3);
 const first=cross.sort((x,y)=>x.a.band-y.a.band).slice(0,3);
 assert.deepEqual(first.map(({a,b})=>[a.band,b.band,a.dir]),[[0,1,1],[1,2,-1],[2,3,1]]);
 const gutters=[];for(const {a,b,r,e} of first){
  assert.equal(a.x,b.x);assert.ok(b.y>a.y);assert.ok(g.edges.some(x=>x===e));
  const m=/^M([\d.]+) ([\d.]+) H([\d.]+) V([\d.]+) H([\d.]+)$/.exec(r.d);assert.ok(m,r.d);
  const [sx,ay,gx,by,ex]=m.slice(1).map(Number);gutters.push(gx);
  assert.equal(ay,a.y+H/2);assert.equal(by,b.y+H/2);assert.equal(by-ay,122,'compact row spacing');
  if(a.dir===1){assert.equal(sx,a.x+W);assert.equal(ex,b.x+W);assert.ok(gx>l.right);}
  else{assert.equal(sx,a.x);assert.equal(ex,b.x);assert.ok(gx<b.x);}
 }
 assert.equal(gutters[0],gutters[2],'right-hand boundary is aligned exactly');
});

test('real native fulfillment improves 2→0 without changing source, ports or obstacle counts',()=>{
 const {optimize,measure}=require('../media/railway-layout');
 const g=graph('fulfillment'),original=JSON.stringify(g),baseline=layout(g,970,false),r=optimize(g,970,false);
 assert.equal(r.reason,'improved');assert.equal(r.before.crossings,2);assert.equal(r.after.crossings,0);
 assert.deepEqual(r.before,measure(g,baseline,false));assert.deepEqual(r.after,measure(g,r.geometry,false));
 assert.ok(r.after.overlap<=r.before.overlap&&r.after.stations<=r.before.stations&&r.after.labels<=r.before.labels);
 assert.deepEqual(r,optimize(g,970,false));assert.deepEqual(layout(g,970,false),baseline);assert.equal(JSON.stringify(g),original);
 const native=parse(fs.readFileSync(path.join(__dirname,'fixtures','hierarchy','fulfillment.drakon'),'utf8'),'.drakon');
 native.entry=g.entry;assert.equal(optimize(native,970,false).after.crossings,0);
 for(const [i,e] of g.edges.entries()){const a=r.geometry.positions.get(e.from),b=r.geometry.positions.get(e.to);assert.equal(a.rank,baseline.positions.get(e.from).rank);assert.equal(b.rank,baseline.positions.get(e.to).rank);assert.ok(route(a,b,i,r.geometry,false).d);}
});
test('snake optimizer recomputes at each width and never worsens overlaps, cards or labels',()=>{
 const {optimize}=require('../media/railway-layout');
 for(const name of ['fulfillment','payment','silhouette','long-route'])for(const width of [220,480,970]){
  const g=graph(name),before=JSON.stringify(g),base=layout(g,width,true),r=optimize(g,width,true);
  assert.equal(r.geometry.columns,base.columns);assert.equal(r.geometry.bands,base.bands);
  assert.ok(r.after.crossings<=r.before.crossings&&r.after.overlap<=r.before.overlap&&r.after.stations<=r.before.stations&&r.after.labels<=r.before.labels);
  if(r.reason==='improved')assert.ok(r.after.crossings<r.before.crossings);else assert.deepEqual(r.geometry,base);
  assert.equal(JSON.stringify(g),before);
 }
});
test('parallel guards are not a crossing reduction disguised as coincident rails; bounded skip',()=>{
 const {optimize}=require('../media/railway-layout'),g=parse('# Choice\n  ? Ready?\n    да:\n    нет:\n  Continue\n','.dsl'),before=JSON.stringify(g);
 const r=optimize(g,970,false);assert.ok(r.before.overlap>0);assert.deepEqual(r.geometry,layout(g,970,false));assert.equal(r.reason,'unchanged');assert.equal(JSON.stringify(g),before);
 const big={nodes:Array.from({length:101},(_,i)=>({id:String(i)})),entry:['0'],edges:[]};
 assert.equal(optimize(big,970,false).reason,'limit');
});

test('neutral branching topology removes six same-column detours; parallel vertical gutter lanes are distinct',()=>{
 const {measure,polyline,LANE_GAP}=require('../media/railway-layout');
 const g=parse(fs.readFileSync(path.join(__dirname,'fixtures','snake-branches.drakon'),'utf8'),'.drakon'),original=JSON.stringify(g);
 for(const [width,oldCross,oldLength] of [[600,13,7355],[970,17,9056],[1200,32,11738]]){
  const l=layout(g,width,true),m=measure(g,l,true),vertical=[];
  let direct=0;
  for(const [i,e] of g.edges.entries()){
   const a=l.positions.get(e.from),b=l.positions.get(e.to),r=route(a,b,i,l,true),p=polyline(r.d);
   if(a.rank===b.rank&&Math.abs(a.row-b.row)===1){direct++;assert.equal(p.length,2);assert.equal(p[0][0],p[1][0]);assert.equal(Math.abs(p[1][1]-p[0][1]),130-H);}
   if(l.wrapOffsets.has(i))for(let k=1;k<p.length;k++)if(p[k][0]===p[k-1][0]&&(p[k][0]<l.left||p[k][0]>l.right))vertical.push({i,x:p[k][0],lo:Math.min(p[k][1],p[k-1][1]),hi:Math.max(p[k][1],p[k-1][1])});
  }
  assert.equal(direct,6);assert.ok(m.crossings<oldCross&&m.length<oldLength&&m.stations===0);
  let compared=0;
  for(const a of vertical)for(const b of vertical)if(a.i<b.i&&(a.x<l.left)===(b.x<l.left)&&a.lo<b.hi&&b.lo<a.hi){assert.ok(Math.abs(a.x-b.x)>=LANE_GAP);compared++;}
  assert.ok(compared>0,'actual overlapping vertical gutter intervals');assert.equal(LANE_GAP,18);
  assert.equal(JSON.stringify(g),original);
 }
});
test('opposite or parallel links do not collapse into one direct vertical track',()=>{
 const g={nodes:['s','a','b'].map(id=>({id,label:id})),entry:['s'],edges:[{from:'s',to:'a',label:''},{from:'s',to:'b',label:''},{from:'a',to:'b',label:''},{from:'b',to:'a',label:''}]};
 const l=layout(g,970,true),r=g.edges.slice(2).map((e,i)=>route(l.positions.get(e.from),l.positions.get(e.to),i+2,l,true).d);
 assert.notEqual(r[0],r[1]);assert.ok(r.every(d=>d.includes('H')));
});

test('manual column capacity is width-independent, bounded by real ranks, and ignored when straight',()=>{
 const g=graph('long-route'),before=JSON.stringify(g),max=layout(g,980,false).maxColumns;
 const layouts=[2,3,4].map(n=>layout(g,480,true,null,n));
 assert.deepEqual(layouts.map(x=>x.columns),[2,3,4]);assert.ok(layouts[0].bands>layouts[1].bands&&layouts[1].bands>layouts[2].bands);
 for(const [i,l] of layouts.entries()){
  assert.deepEqual(l,layout(g,1750,true,null,i+2),'manual width is independent of viewport');
  assert.deepEqual([...l.positions].map(([id,p])=>[id,p.rank]),[...layouts[0].positions].map(([id,p])=>[id,p.rank]));
 }
 assert.equal(layout(g,0,true,null,-10).columns,1);assert.equal(layout(g,970,true,null,1000000).columns,max);
 assert.deepEqual(layout(g,970,false,null,2),layout(g,970,false));
 assert.ok(layout(g,480,true).columns<layout(g,970,true).columns);
 assert.equal(JSON.stringify(g),before);
});
test('manual capacity is preserved by optimizer; vertical gutter lanes keep 18px spacing',()=>{
 const {optimize,polyline,LANE_GAP}=require('../media/railway-layout');
 const g=graph('fulfillment'),orig=JSON.stringify(g);
 const a=optimize(g,480,true,2),b=optimize(g,970,true,3);
 assert.equal(a.geometry.columns,2);assert.equal(a.before.crossings,2);assert.equal(a.after.crossings,1);
 assert.equal(b.geometry.columns,3);assert.equal(b.before.crossings,1);assert.equal(b.after.crossings,0);
 assert.equal(JSON.stringify(g),orig);
 const branching=parse(fs.readFileSync(path.join(__dirname,'fixtures','snake-branches.drakon'),'utf8'),'.drakon');
 for(const width of [220,970])for(const columns of [1,2,3,4]){
  const l=layout(branching,width,true,null,columns),vertical=[];
  for(const [i,e] of branching.edges.entries())if(l.wrapOffsets.has(i)){
   const pts=polyline(route(l.positions.get(e.from),l.positions.get(e.to),i,l,true).d);
   for(let k=1;k<pts.length;k++)if(pts[k][0]===pts[k-1][0]&&(pts[k][0]<l.left||pts[k][0]>l.right))vertical.push({i,x:pts[k][0],lo:Math.min(pts[k][1],pts[k-1][1]),hi:Math.max(pts[k][1],pts[k-1][1])});
  }
  for(const a of vertical)for(const b of vertical)if(a.i<b.i&&(a.x<l.left)===(b.x<l.left)&&a.lo<b.hi&&b.lo<a.hi)assert.ok(Math.abs(a.x-b.x)>=LANE_GAP);
 }
});

test('direction cues use declared ranks, not Snake geometry or optimization row ordering',()=>{
 const {needsArrow,arrowPath,polyline,optimize}=require('../media/railway-layout');
 const g={nodes:['s','a','b','c','d','x','y'].map(id=>({id,label:id})),entry:['s'],edges:[['s','a'],['s','b'],['a','c'],['c','d'],['d','a'],['a','b'],['b','a'],['c','c'],['x','y']].map(([from,to])=>({from,to,label:''}))};
 const original=JSON.stringify(g),expected=[false,false,false,false,true,true,true,true,false];
 for(const wrapped of [false,true])for(const cols of [1,2,3]){
  for(const l of [layout(g,970,wrapped,null,cols),optimize(g,970,wrapped,cols).geometry]){
   assert.deepEqual(g.edges.map(e=>needsArrow(e,l)),expected);
   for(const [i,e] of g.edges.entries()){
    if(!expected[i])continue;
    const r=route(l.positions.get(e.from),l.positions.get(e.to),i,l,wrapped),p=polyline(r.d),a=polyline(arrowPath(r.d));
    assert.equal(a.length,3);const end=p.at(-1),prev=p.at(-2),tip=a[1],mid=[(a[0][0]+a[2][0])/2,(a[0][1]+a[2][1])/2];
    assert.ok(Math.abs(Math.hypot(end[0]-tip[0],end[1]-tip[1])-5)<.002);
    assert.ok((end[0]-prev[0])*(tip[0]-mid[0])+(end[1]-prev[1])*(tip[1]-mid[1])>0);
   }
  }
 }
 assert.equal(JSON.stringify(g),original);
 assert.ok(g.edges.every(e=>!needsArrow(e,layout({...g,entry:[]},970,true))));
});
test('complete forward route, even on reversed rows, needs no chevrons',()=>{
 const {needsArrow}=require('../media/railway-layout'),g=graph('long-route'),l=layout(g,970,true,null,3);
 assert.ok([...l.positions.values()].some(p=>p.dir===-1));
 assert.ok(g.edges.every(e=>!needsArrow(e,l)));
});

test('straight converging DAG reserves separate virtual lanes without modifying its states or transitions',()=>{
 const {optimize,measure,polyline}=require('../media/railway-layout');
 const g=parse(fs.readFileSync(path.join(__dirname,'fixtures','converging-flow.drakon'),'utf8'),'.drakon'),source=JSON.stringify(g);
 const base=layout(g,1300,false),r=optimize(g,1300,false);
 assert.equal(r.reason,'improved');assert.equal(r.before.crossings,40);assert.equal(r.after.crossings,0);
 assert.equal(r.after.overlap,0);assert.equal(r.after.stations,0);assert.ok(r.after.labels<=r.before.labels&&r.after.length<r.before.length);
 assert.deepEqual(r.after,measure(g,r.geometry,false));assert.deepEqual(optimize(g,1300,false),r);
 assert.deepEqual(r.geometry.declaredRanks,base.declaredRanks,'direction remains based on original declared ranks');
 assert.equal(r.geometry.positions.size,g.nodes.length);assert.equal(r.geometry.routes.length,g.edges.length);
 const parallel=g.edges.map((e,i)=>[e,i]).filter(([e])=>e.from==='22'&&e.to==='10');assert.equal(parallel.length,2);
 assert.notEqual(r.geometry.routes[parallel[0][1]].d,r.geometry.routes[parallel[1][1]].d);
 for(const [i,e] of g.edges.entries()){
  const a=r.geometry.positions.get(e.from),b=r.geometry.positions.get(e.to),points=polyline(route(a,b,i,r.geometry,false).d);
  assert.ok(b.rank>a.rank);
  assert.equal(points[0][0],a.x+W);assert.equal(points.at(-1)[0],b.x);
  assert.ok(points[0][1]>a.y&&points[0][1]<a.y+H&&points.at(-1)[1]>b.y&&points.at(-1)[1]<b.y+H);
 }
 assert.equal(JSON.stringify(g),source);assert.deepEqual(layout(g,1300,false),base);
 const wrap=optimize(g,970,true,3);assert.equal(wrap.geometry.columns,3);assert.equal(wrap.geometry.routes,undefined);
});

test('action tracks preserve every original edge and action in order, with reversible projection only',()=>{
 const {projectActions,railText}=require('../media/railway-layout');
 const g=parse('# Multi action chain\n  First operation\n  Second operation\n  ? Eligible?\n    да:\n      Third operation\n      Fourth operation\n    нет:\n      Fifth operation\n  Shared operation\n  Final operation\n','.dsl');
 const original=JSON.stringify(g),p=projectActions(g);assert.ok(p.count>=5);
 const sourceIndices=p.graph.edges.flatMap(e=>e.sourceIndices).sort((a,b)=>a-b);
 assert.deepEqual(sourceIndices,g.edges.map((_,i)=>i),'every original edge occurs exactly once');
 for(const e of p.graph.edges){
  const originalEdges=e.sourceIndices.map(i=>g.edges[i]);
  assert.equal(originalEdges[0].from,e.from);assert.equal(originalEdges.at(-1).to,e.to);
  assert.equal(originalEdges[0].label,e.label);
  for(let i=1;i<originalEdges.length;i++)assert.equal(originalEdges[i-1].to,originalEdges[i].from);
  assert.deepEqual(e.sourceActions.map(a=>a.id),originalEdges.slice(0,-1).map(x=>x.to));
  assert.deepEqual(e.sourceActions.map(a=>a.label),e.sourceActions.map(a=>g.nodes.find(n=>n.id===a.id).label));
 }
 const first=p.graph.edges.find(e=>e.sourceActions.some(a=>a.label==='First operation'));
 assert.deepEqual(first.sourceActions.map(a=>a.label),['First operation','Second operation']);assert.match(railText(first),/\[2\]/);
 assert.ok(p.graph.nodes.some(n=>n.label==='Shared operation'),'multi-incoming action stays an explicit join');
 assert.equal(JSON.stringify(g),original);assert.deepEqual(projectActions(g),p);
 const modes=graph('fulfillment');assert.equal(projectActions(modes).graph,modes,'model-checker mode paths are kept exact');
 const protectedGraph={...g,edges:g.edges.map((e,i)=>i===0?{...e,sourceKey:'witness-id'}:e)};
 assert.equal(projectActions(protectedGraph).graph,protectedGraph);
});
test('action projection does not hide explicit calls, loop markers, branch points, or all-action cycles',()=>{
 const {projectActions}=require('../media/railway-layout');
 const n=(id,type='action')=>({id,label:id,kind:'step',details:[type],calls:[]});
 const g={profile:'flow',entry:['s'],nodes:[n('s','branch'),n('a'),n('call','insertion'),n('loop','loopbegin'),n('fork'),n('left'),n('right'),n('end','end')],edges:[['s','a'],['a','call'],['call','loop'],['loop','fork'],['fork','left'],['fork','right'],['left','end'],['right','end']].map(([from,to])=>({from,to,label:'',steps:[]}))};
 const p=projectActions(g);assert.equal(p.count,3);for(const id of ['s','call','loop','fork','end'])assert.ok(p.graph.nodes.some(n=>n.id===id));
 const cyclic={profile:'flow',entry:['s'],nodes:[n('s','branch'),n('end','end'),n('x'),n('y')],edges:[['s','end'],['x','y'],['y','x']].map(([from,to])=>({from,to,label:'',steps:[]}))};
 assert.equal(projectActions(cyclic).graph,cyclic);
});

test('action locomotives touch true rail points and do not change any route, in both layouts',()=>{
 const {projectActions,decorateTracks,optimize,polyline}=require('../media/railway-layout');
 const source=parse(fs.readFileSync(path.join(__dirname,'fixtures','converging-flow.drakon'),'utf8'),'.drakon'),g={...projectActions(source).graph,compact:true};
 for(const wrapped of [false,true]){
  const geometry=optimize(g,1300,wrapped).geometry,decor=decorateTracks(g,geometry,wrapped);let count=0;
  for(const [i,r] of decor.entries()){
   const edge=g.edges[i],original=route(geometry.positions.get(edge.from),geometry.positions.get(edge.to),i,geometry,wrapped);
   assert.equal(r.d,original.d);if(!r.train)continue;count++;
   assert.ok(edge.caption);
   const p=polyline(r.d);
   function onSegment(q,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(dx*dx+dy*dy);return t>=-1e-6&&t<=1+1e-6&&Math.hypot(q[0]-a[0]-dx*t,q[1]-a[1]-dy*t)<1e-5;}
   for(const [j,contact] of r.train.contacts.entries()){
    assert.ok(p.slice(1).some((b,k)=>onSegment(contact,p[k],b)),'contact on actual path');
    const wheel=r.train.wheels[j];assert.ok(Math.abs(Math.hypot(wheel.cx-contact[0],wheel.cy-contact[1])-wheel.r)<1e-6);
   }
   for(const a of geometry.positions.values()){const b=r.train.bounds;assert.ok(b[2]<a.x||b[0]>a.x+(geometry.nodeWidth??W)||b[3]<a.y||b[1]>a.y+H,'locomotive outside every station allocation');}
  }
  assert.ok(count>0);if(!wrapped)assert.equal(count,8);
  assert.deepEqual(decor,decorateTracks(g,geometry,wrapped));
 }
});

test('compact houses receive each route directly at their contour, and the converging example shrinks without crossings',()=>{
 const {projectActions,optimize,polyline}=require('../media/railway-layout');
 const source=parse(fs.readFileSync(path.join(__dirname,'fixtures','converging-flow.drakon'),'utf8'),'.drakon'),oldView=projectActions(source).graph;
 const g={...oldView,compact:true},r=optimize(g,1300,false),old=optimize(oldView,1300,false);
 assert.equal(r.after.crossings,0);assert.equal(r.after.overlap,0);assert.equal(r.after.stations,0);
 assert.ok(r.geometry.extent.w<old.geometry.extent.w*.8);
 for(const wrapped of [false,true]){
  const q=optimize(g,1300,wrapped).geometry,half=q.nodeWidth/2;
  for(const [i,e] of g.edges.entries()){
   const a=q.positions.get(e.from),b=q.positions.get(e.to),p=polyline(route(a,b,i,q,wrapped).d);
   for(const [point,n] of [[p[0],a],[p.at(-1),b]]){
    const x=point[0]-n.x,y=point[1]-n.y,side=Math.abs(Math.abs(x-half)-16)<.001&&y>=13-.001&&y<=26+.001,topBottom=Math.abs(x-half)<.001&&(Math.abs(y)<.001||Math.abs(y-26)<.001);
    assert.ok(side||topBottom,'real endpoint on the house outline: '+JSON.stringify([x,y]));
   }
  }
 }
 assert.deepEqual(g.edges,oldView.edges);assert.deepEqual(g.nodes,oldView.nodes);
});
