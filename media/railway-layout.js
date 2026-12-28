'use strict';
// Layout only: node IDs and edge indices always refer to the unchanged graph.
// Export same deterministic geometry for the webview and independent tests.
(function (root,factory) {
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.RailwayLayout=api;
})(typeof window!=='undefined'?window:globalThis,()=>{
 const W=170,H=52,PX=265,PY=130,M=70,BAND_GAP=70,LANE_GAP=18;
 // Shared vector geometry: a house rests on the rail; the locomotive
 // wheels touch its baseline. Both editors consume these primitives.
 function compactGlyphParts(kind,x,y){
  if(kind==='station')return [{tag:'path',attrs:{d:'M'+(x-16)+' '+y+' V'+(y-13)+' H'+(x-20)+' L'+x+' '+(y-26)+' L'+(x+20)+' '+(y-13)+' H'+(x+16)+' V'+y+' Z M'+(x-4)+' '+y+' V'+(y-9)+' H'+(x+4)+' V'+y}}];
  return [{tag:'path',attrs:{d:'M'+(x-18)+' '+(y-7)+' V'+(y-18)+' H'+(x-7)+' V'+(y-14)+' H'+(x+5)+' V'+(y-21)+' H'+(x+11)+' V'+(y-14)+' H'+(x+15)+' L'+(x+19)+' '+(y-7)+' Z M'+(x-15)+' '+(y-11)+' V'+(y-16)+' H'+(x-10)+' V'+(y-11)+' Z'}},...[-10,10].map(offset=>({tag:'circle',attrs:{cx:x+offset,cy:y-3.6,r:3.6}}))];
 }
 // A presentation-only quotient of linear ordinary action chains. The
 // source graph remains intact: every displayed rail records the ordered
 // original edge indices and action IDs. Mode/checker edges and explicit
 // joins, branch points, event sources, calls and loop markers stay intact.
 function projectActions(graph){
  if(graph.profile!=='flow'||graph.edges.some(e=>e.sourceKey||e.source))return {graph,count:0};
  const incoming=new Map(),outgoing=new Map();
  for(const [i,e] of graph.edges.entries()){if(!incoming.has(e.to))incoming.set(e.to,[]);incoming.get(e.to).push(i);if(!outgoing.has(e.from))outgoing.set(e.from,[]);outgoing.get(e.from).push(i);}
  const candidates=new Map(graph.nodes.filter(n=>n.kind==='step'&&n.details?.length===1&&n.details[0]==='action'&&!n.calls?.length&&!graph.entry.includes(n.id)&&incoming.get(n.id)?.length===1&&outgoing.get(n.id)?.length===1).map(n=>[n.id,n]));
  const edges=[],visited=new Set(),collapsed=new Set();
  for(const [first,e] of graph.edges.entries()){
   if(candidates.has(e.from))continue;
   let index=first;const indices=[],actions=[],seen=new Set();
   while(true){
    if(visited.has(index)||seen.has(index))return {graph,count:0};
    visited.add(index);seen.add(index);indices.push(index);
    const tail=graph.edges[index],action=candidates.get(tail.to);
    if(!action){
     const label=e.label||'',caption=actions.length?(label?label+' · ':'')+(actions.length>1?'['+actions.length+'] ':'')+actions[0].label:undefined;
     // Record exact ordered original edges, not a guessed merged guard.
     edges.push({...e,to:tail.to,sourceIndices:indices,sourceActions:actions,caption});break;
    }
    if(collapsed.has(action.id))return {graph,count:0};
    collapsed.add(action.id);actions.push({id:action.id,label:action.label});index=outgoing.get(action.id)[0];
   }
  }
  // A disconnected all-action cycle cannot be traversed from a retained
  // node. Fail closed rather than silently losing its transitions.
  if(visited.size!==graph.edges.length||!collapsed.size)return {graph,count:0};
  return {graph:{...graph,nodes:graph.nodes.filter(n=>!collapsed.has(n.id)),edges},count:collapsed.size};
 }
 const railText=e=>{
  if(e.caption)return e.caption.length>24?e.caption.slice(0,23)+'…':e.caption;
  const shown=e.label.includes(' — ')?e.label.split(' — ').at(-1):e.label;
  return shown.length>15?shown.slice(0,14)+'…':shown;
 };
 const nodeWidth=graph=>graph.compact?104:W;
 const functionNode=n=>n.kind==='call'||n.kind==='step'&&['action','insertion','simpleinput','simpleoutput','input','output','process','shelf','timer','pause','ctrlstart','ctrlend'].includes(n.details?.[0]);
 const columnPitch=graph=>graph.compact?Math.max(175,...graph.edges.filter(e=>e.caption).map(e=>40+[...railText(e)].length*7+36)):Math.max(PX,...graph.edges.filter(e=>e.caption).map(e=>W+[...railText(e)].length*7+24));
 function layout(graph,width,wrapped,order=null,columnOverride=null){
  const pitch=columnPitch(graph),W=nodeWidth(graph);
  const rank=new Map(),row=new Map(),rows=new Map(),out=new Map();
  for(const edge of graph.edges){if(!out.has(edge.from))out.set(edge.from,[]);out.get(edge.from).push(edge.to);}
  for(const id of graph.entry)rank.set(id,0);
  if(!rank.size&&graph.nodes.length)rank.set(graph.nodes[0].id,0);
  const q=[...rank.keys()];
  for(let i=0;i<q.length;i++){const id=q[i];for(const to of out.get(id)||[])if(!rank.has(to)){rank.set(to,rank.get(id)+1);q.push(to);}}
  // Only ranks from declared entries carry direction semantics. Fallback
  // and disconnected positions are layout aids, not inferred control flow.
  const declaredRanks=graph.entry.length?new Map(rank):new Map();
  let maxRank=Math.max(0,...rank.values());
  for(const node of graph.nodes){if(!rank.has(node.id))rank.set(node.id,++maxRank);const col=rank.get(node.id),r=rows.get(col)||0;rows.set(col,r+1);row.set(node.id,r);}
  const maxColumns=maxRank+1;
  // The override is a presentation-only capacity in ranks. Never insert
  // artificial columns beyond the actual graph or change rank assignment.
  const autoColumns=Math.min(maxColumns,Math.max(1,Math.floor((Math.max(0,width)-2*M-W)/pitch)+1));
  const columns=wrapped?(Number.isSafeInteger(columnOverride)?Math.max(1,Math.min(maxColumns,columnOverride)):autoColumns):maxColumns;
  const bands=Math.max(1,Math.ceil((maxRank+1)/columns)),bandRows=Array(bands).fill(1),bandY=[];
  for(const [col,count] of rows){const band=Math.floor(col/columns);bandRows[band]=Math.max(bandRows[band],count);}
  let y=90;
  for(let band=0;band<bands;band++){bandY.push(y);y+=(bandRows[band]-1)*PY+H+BAND_GAP;}
  const positions=new Map();
  if(order)for(const ids of order.values())ids.forEach((id,i)=>row.set(id,i));
  for(const n of graph.nodes){
   const col=rank.get(n.id),band=Math.floor(col/columns),local=col%columns,dir=band%2===0?1:-1;
   const display=dir===1?local:columns-1-local;
   positions.set(n.id,{x:M+display*pitch,y:bandY[band]+row.get(n.id)*PY,rank:col,row:row.get(n.id),band,dir});
  }
  let left=M,right=M+(columns-1)*pitch+W;
  const extent={w:wrapped?Math.max(390,right+M):Math.max(390,140+maxRank*pitch+180),h:wrapped?Math.max(260,y-BAND_GAP+50):Math.max(260,180+Math.max(0,...rows.values())*PY)};
  const wrapOffsets=new Map(),pairCounts=new Map();
  const pairKey=(a,b)=>JSON.stringify([a,b].sort());
  for(const e of graph.edges){const key=pairKey(e.from,e.to);pairCounts.set(key,(pairCounts.get(key)||0)+1);}
  const uniqueEdges=new Set(graph.edges.flatMap((e,i)=>pairCounts.get(pairKey(e.from,e.to))===1?[i]:[]));
  // Color overlapping vertical gutter intervals into separate lanes. Reuse
  // a lane only after its previous vertical segment has ended. The 18px
  // centerline gap leaves 15px clear between nominal 3px tracks.
  if(wrapped){
   const gutters=new Map([[1,[]],[-1,[]]]);
   for(const [i,e] of graph.edges.entries()){
    const a=positions.get(e.from),b=positions.get(e.to);if(!a||!b)continue;
    const nextBand=b.band===a.band+1&&b.rank===a.rank+1;
    if(!nextBand&&a.band===b.band){
     if(b.rank===a.rank+1||a.row===b.row||a.rank===b.rank&&Math.abs(a.row-b.row)===1&&uniqueEdges.has(i))continue;
    }
    const off=12+(i%5)*8;
    const start=nextBand?a.y+H/2:a.y+H+off,end=nextBand?b.y+H/2:b.y-off-10;
    gutters.get(a.dir).push({i,lo:Math.min(start,end),hi:Math.max(start,end)});
   }
   const margins=new Map([[1,M],[-1,M]]);
   for(const [dir,list] of gutters){
    const ends=[];
    for(const track of list.sort((a,b)=>a.lo-b.lo||a.hi-b.hi||a.i-b.i)){
     let lane=ends.findIndex(end=>end+LANE_GAP<track.lo);
     if(lane<0)lane=ends.length;
     ends[lane]=track.hi;track.lane=lane;
    }
    for(const track of list){
     const shared=track.lane!==0||list.some(other=>other.lane!==0&&other.lo<=track.hi+LANE_GAP&&other.hi+LANE_GAP>=track.lo);
     const offset=(shared?12:24)+track.lane*LANE_GAP;wrapOffsets.set(track.i,offset);
     margins.set(dir,Math.max(margins.get(dir),offset+18));
    }
   }
   // Crowded maps can require more gutter than the nominal margin. Keep
   // the full routes inside the map instead of clipping outer tracks.
   const shift=margins.get(-1)-M;
   if(shift){for(const p of positions.values())p.x+=shift;left+=shift;right+=shift;}
   extent.w=Math.max(390,right+margins.get(1));
  }
  return {positions,extent,columns,maxColumns,bands,left,right,wrapOffsets,uniqueEdges,declaredRanks,nodeWidth:W,compact:Boolean(graph.compact),functions:graph.compact?new Set(graph.nodes.filter(functionNode).map(n=>positions.get(n.id))):null};
 }
 function rawRoute(a,b,index,geometry,wrapped){
  const W=geometry.nodeWidth??170;
  if(!a||!b)return null;
  if(geometry.routes)return geometry.routes[index];
  if(!wrapped){
   const endX=b.x,startX=a.x+W,mid=(startX+endX)/2,back=b.x<=a.x,off=45+(index%4)*9;
   return {d:back?'M'+(a.x+(geometry.compact?W/2:80))+' '+(a.y+H)+' V'+(a.y+H+off)+' H'+(b.x-22)+' V'+(b.y+25)+' H'+endX:'M'+startX+' '+(a.y+25)+' C'+mid+' '+(a.y+25)+' '+mid+' '+(b.y+25)+' '+endX+' '+(b.y+25),labelX:back?b.x-22:mid,labelY:back?a.y+50+off:(a.y+b.y)/2+14};
  }
  const ay=a.y+H/2,by=b.y+H/2,off=12+(index%5)*8;
  const edgePoint=(p,dir,gap=0)=>dir===1?p.x+W+gap:p.x-gap;
  // Adjacent stations in the same column have an empty vertical gap.
  // Route directly through that gap instead of detouring to the outer
  // gutter and back. For non-adjacent rows retain the obstacle-safe route.
  if(a.band===b.band&&a.rank===b.rank&&Math.abs(a.row-b.row)===1&&geometry.uniqueEdges.has(index)){
   const down=b.row>a.row,sx=a.x+W/2,sy=down?a.y+H:a.y,ty=down?b.y:b.y+H;
   return {d:'M'+sx+' '+sy+' V'+ty,labelX:sx+18,labelY:(sy+ty)/2};
  }
  if(a.band===b.band&&b.rank===a.rank+1){
   const sx=edgePoint(a,a.dir),ex=edgePoint(b,-a.dir),mid=(sx+ex)/2;
   return {d:'M'+sx+' '+ay+' C'+mid+' '+ay+' '+mid+' '+by+' '+ex+' '+by,labelX:mid,labelY:(ay+by)/2-10};
  }
  if(b.band===a.band+1&&b.rank===a.rank+1){
   // Last column joins the first column of the next, reversed band on
   // its outer side. Both ports face this gutter; direction follows source→target.
   const sx=edgePoint(a,a.dir),ex=edgePoint(b,a.dir),gutterOffset=geometry.wrapOffsets.get(index)??24,gx=a.dir===1?geometry.right+gutterOffset:geometry.left-gutterOffset;
   return {d:'M'+sx+' '+ay+' H'+gx+' V'+by+' H'+ex,labelX:gx,labelY:(ay+by)/2-7};
  }
  if(a.rank===b.rank&&a.row===b.row&&a.band===b.band){
   const sx=a.x+W,ex=a.x+W,gx=sx+off+14,gy=a.y+H+off;
   return {d:'M'+sx+' '+ay+' H'+gx+' V'+gy+' H'+(a.x+W/2)+' V'+(a.y+H),labelX:gx,labelY:gy-6};
  }
  if(a.band===b.band){
   // Same-band skip/back edge runs between node rows, then enters target
   // from below. No apparent extra connection or fabricated edge.
   const sx=a.x+W/2,ex=b.x+W/2,sy=a.y+H,ty=b.y+H,channel=Math.max(a.y,b.y)+H+off;
   if(a.row===b.row)return {d:'M'+sx+' '+sy+' V'+channel+' H'+ex+' V'+ty,labelX:(sx+ex)/2,labelY:channel-6};
  }
  // General cross-row/cross-band route through an outer track gutter.
  // Horizontal segments use empty row channels; vertical segments are outside all cards.
  const sx=a.x+W/2,ex=b.x+W/2,sy=a.y+H,ty=b.y,startY=sy+off,endY=b.y-off-10;
  const dir=a.dir,gutterOffset=geometry.wrapOffsets.get(index)??24,gx=dir===1?geometry.right+gutterOffset:geometry.left-gutterOffset;
  return {d:'M'+sx+' '+sy+' V'+startY+' H'+gx+' V'+endY+' H'+ex+' V'+ty,labelX:gx,labelY:(startY+endY)/2-6};
 }
 // Compact rails meet the actual station outline directly. The
 // virtual allocation is only for routing/label space; no inner stub or
 // right-angle funnel is drawn. Preserve interior routing and exact IDs.
 function directCompactRoute(r,a,b,geometry){
  const width=geometry.nodeWidth,cx=width/2;
  const port=(p,v)=>{
   const x=v[0]-p.x,y=v[1]-p.y,fn=geometry.functions?.has(p);
   if(Math.abs(y)<.001)return [p.x+cx+(fn?8:0),p.y+(fn?5:0)];
   if(Math.abs(y-H)<.001)return [p.x+cx,p.y+H/2];
   const left=x<width/2,half=fn?20:16,py=fn?26:Math.abs(y-25)<.01||Math.abs(y-26)<.01?26:Math.max(13,Math.min(26,y));
   return [p.x+cx+(left?-half:half),p.y+py];
  };
  const tokens=r.d.match(/[MLCHV]|-?\d+(?:\.\d+)?/g),commands=[];let x=0,y=0;
  for(let i=0;i<tokens.length;){
   const op=tokens[i++],n=op==='C'?6:op==='H'||op==='V'?1:2,v=tokens.slice(i,i+n).map(Number);i+=n;
   if(op==='H')x=v[0];else if(op==='V')y=v[0];else [x,y]=v.slice(-2);commands.push({op,v,end:[x,y]});
  }
  const first=commands[0].end,last=commands.at(-1).end,start=port(a,first),end=port(b,last),fmt=p=>p.map(n=>+n.toFixed(3)).join(' ');
  let d='M'+fmt(start);
  for(let i=1;i<commands.length;i++){
   const {op,v,end:oldEnd}=commands[i],final=i===commands.length-1,target=final?end:oldEnd;
   if(op==='C'){
    const c1=v.slice(0,2),c2=v.slice(2,4);
    if(i===1){c1[0]+=start[0]-first[0];c1[1]+=start[1]-first[1];}
    if(final){c2[0]+=end[0]-last[0];c2[1]+=end[1]-last[1];}
    d+=' C'+fmt(c1)+' '+fmt(c2)+' '+fmt(target);
   }else d+=' L'+fmt(target);
  }
  return {...r,d,bendCount:(r.d.match(/[HV]/g)||[]).length};
 }
 function route(a,b,index,geometry,wrapped){
  const r=rawRoute(a,b,index,geometry,wrapped);return r&&geometry.compact?directCompactRoute(r,a,b,geometry):r;
 }
 // Only non-increasing BFS ranks need a direction cue. Same-rank links
 // are ambiguous under row reordering, including self loops. The natural
 // progression along the Snake (even its reversed rows) stays unmarked.
 // No semantic rank for disconnected or unspecified-entry nodes.
 function needsArrow(edge,geometry){
  const a=geometry.declaredRanks.get(edge.from),b=geometry.declaredRanks.get(edge.to);
  return a!==undefined&&b!==undefined&&b<=a;
 }
 // Open chevron wholly inside the final straight segment, with a gap to
 // the target card. This geometry is shared by screen and PNG rendering.
 function arrowPath(d){
  const points=polyline(d),end=points.at(-1),previous=points.at(-2);
  if(!previous||!end)return null;
  const dx=end[0]-previous[0],dy=end[1]-previous[1],length=Math.hypot(dx,dy);
  if(length<14)return null;
  const ux=dx/length,uy=dy/length,tip=[end[0]-ux*5,end[1]-uy*5],base=[tip[0]-ux*9,tip[1]-uy*9];
  const p=[base[0]-uy*5,base[1]+ux*5],q=[base[0]+uy*5,base[1]-ux*5];
  const fmt=v=>v.map(n=>Number(n.toFixed(3))).join(' ');
  return 'M'+fmt(p)+' L'+fmt(tip)+' L'+fmt(q);
 }
 // Compute geometry of the actual SVG paths. Cubic segments are flattened
 // deterministically to <=0.25 world px; no graph-only crossing proxy.
 const EPS=1e-7;
 const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
 const dist=(a,b)=>Math.hypot(...sub(a,b)),mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
 function polyline(d){
  const t=d.match(/[MLCHV]|-?\d+(?:\.\d+)?/g),p=[];let x=0,y=0;
  function cubic(a,b,c,d,depth){
   const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),abc=mid(ab,bc),bcd=mid(bc,cd),center=mid(abc,bcd);
   const chord=sub(d,a),len=dist(a,d);
   const flat=len>EPS&&[b,c].every(q=>Math.abs(cross(sub(q,a),chord))/len<=.2&&dot(sub(q,a),chord)>=0&&dot(sub(q,d),chord)<=0);
   if(depth>=12||flat){p.push(d);return;}
   cubic(a,ab,abc,center,depth+1);cubic(center,bcd,cd,d,depth+1);
  }
  for(let i=0;i<t.length;){const cmd=t[i++];if(cmd==='M'||cmd==='L'){x=+t[i++];y=+t[i++];p.push([x,y]);}else if(cmd==='H'){x=+t[i++];p.push([x,y]);}else if(cmd==='V'){y=+t[i++];p.push([x,y]);}else if(cmd==='C'){const b=[+t[i++],+t[i++]],c=[+t[i++],+t[i++]],d=[+t[i++],+t[i++]];cubic([x,y],b,c,d,0);[x,y]=d;}}
  return p.filter((v,i)=>!i||dist(v,p[i-1])>EPS);
 }
 const box=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
 const intersects=(a,b)=>a[0]<=b[2]+EPS&&a[2]>=b[0]-EPS&&a[1]<=b[3]+EPS&&a[3]>=b[1]-EPS;
 function intersection(a,b,c,d){
  if(!intersects(box(a,b),box(c,d)))return null;
  const r=sub(b,a),s=sub(d,c),v=sub(c,a),den=cross(r,s);
  if(Math.abs(den)<EPS){
   if(Math.abs(cross(v,r))>EPS)return null;
   const r2=dot(r,r),t=dot(v,r)/r2,u=dot(sub(d,a),r)/r2,lo=Math.max(0,Math.min(t,u)),hi=Math.min(1,Math.max(t,u));
   if(hi<lo-EPS)return null;
   return hi-lo>EPS?{overlap:(hi-lo)*Math.sqrt(r2)}:{point:[a[0]+lo*r[0],a[1]+lo*r[1]]};
  }
  const t=cross(v,s)/den,u=cross(v,r)/den;
  return t>=-EPS&&t<=1+EPS&&u>=-EPS&&u<=1+EPS?{point:[a[0]+t*r[0],a[1]+t*r[1]]}:null;
 }
 function hitsRect(a,b,r){
  if(!intersects(box(a,b),r))return false;
  const inside=p=>p[0]>r[0]+EPS&&p[0]<r[2]-EPS&&p[1]>r[1]+EPS&&p[1]<r[3]-EPS;
  if(inside(a)||inside(b)||inside(mid(a,b)))return true;
  // Clip segment against the open rectangle (boundary-only contact is OK).
  let lo=0,hi=1;
  for(let k=0;k<2;k++){const v=b[k]-a[k],min=r[k]+EPS,max=r[k+2]-EPS;if(Math.abs(v)<EPS){if(a[k]<=min||a[k]>=max)return false;}else{const t=(min-a[k])/v,u=(max-a[k])/v;lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));}}
  return hi-lo>EPS;
 }
 function measure(graph,geometry,wrapped){
  let crossings=0,overlap=0,stations=0,labels=0,bends=0,length=0;
  const rects=[...geometry.positions].map(([id,p])=>({id,rect:[p.x,p.y,p.x+(geometry.nodeWidth??W),p.y+H]}));
  const paths=graph.edges.map((e,i)=>{
   const r=route(geometry.positions.get(e.from),geometry.positions.get(e.to),i,geometry,wrapped),p=polyline(r.d);
   const text=railText(e);
   // Conservative nominal text bounds, independent of installed system font.
   const w=[...text].length*7+4,label=text?[r.labelX-w/2,r.labelY-12,r.labelX+w/2,r.labelY+4]:null;
   const seg=p.slice(1).map((b,j)=>[p[j],b]);
   length+=seg.reduce((n,[a,b])=>n+dist(a,b),0);bends+=r.bendCount??(r.d.match(/[HV]/g)||[]).length;
   for(const {id,rect} of rects){if((!geometry.compact||id!==e.from&&id!==e.to)&&seg.some(([a,b])=>hitsRect(a,b,rect)))stations++;if(label&&intersects(label,rect))labels++;}
   return {e,p,seg,label};
  });
  for(let i=0;i<paths.length;i++)for(let j=0;j<i;j++){
   const a=paths[i],b=paths[j],points=[];
   const common=[a.e.from,a.e.to].filter(id=>id===b.e.from||id===b.e.to);
   const endpoint=(p,path,id)=>(path.e.from===id&&dist(p,path.p[0])<EPS)||(path.e.to===id&&dist(p,path.p.at(-1))<EPS);
   for(const [p,q] of a.seg)for(const [r,s] of b.seg){
    const hit=intersection(p,q,r,s);if(!hit)continue;
    if(hit.overlap){overlap+=hit.overlap;continue;}
    if(common.some(id=>endpoint(hit.point,a,id)&&endpoint(hit.point,b,id)))continue;
    if(!points.some(p=>dist(p,hit.point)<.25))points.push(hit.point);
   }
   crossings+=points.length;
   if(a.label&&b.label&&intersects(a.label,b.label))labels++;
   if(a.label&&b.seg.some(([p,q])=>hitsRect(p,q,a.label)))labels++;
   if(b.label&&a.seg.some(([p,q])=>hitsRect(p,q,b.label)))labels++;
  }
  return {crossings,overlap:Math.round(overlap*100)/100,stations,labels,bends,length:Math.round(length)};
 }
 // Connected acyclic structural flows only: lay converging nodes after
 // all predecessors. Reserve virtual rows for long tracks, not new states.
 // A bounded layered pass avoids forcing a common destination near the
 // first incoming edge and drawing all longer routes backwards over it.
 function layeredFlow(graph,original){
  if(graph.profile!=='flow'||graph.entry.length!==1||graph.nodes.length>64||graph.edges.length>96||original.declaredRanks.size!==graph.nodes.length)return null;
  const pitch=columnPitch(graph),W=nodeWidth(graph),PY=graph.compact?104:130;
  const rank=new Map(graph.nodes.map(n=>[n.id,0])),incoming=new Map(graph.nodes.map(n=>[n.id,0])),out=new Map(graph.nodes.map(n=>[n.id,[]]));
  for(const [i,e] of graph.edges.entries()){incoming.set(e.to,incoming.get(e.to)+1);out.get(e.from).push({to:e.to,i});}
  const queue=graph.nodes.filter(n=>incoming.get(n.id)===0).map(n=>n.id);
  for(let i=0;i<queue.length;i++){const u=queue[i];for(const {to} of out.get(u)){rank.set(to,Math.max(rank.get(to),rank.get(u)+1));incoming.set(to,incoming.get(to)-1);if(!incoming.get(to))queue.push(to);}}
  if(queue.length!==graph.nodes.length)return null;
  const cols=Array.from({length:Math.max(...rank.values())+1},()=>[]),neighbors=new Map(),chains=[];
  const add=(key,r)=>{cols[r].push(key);neighbors.set(key,{left:[],right:[]});};
  for(const n of graph.nodes)add(n.id,rank.get(n.id));
  let virtual=0;
  for(const e of graph.edges){
   const chain=[e.from];for(let r=rank.get(e.from)+1;r<rank.get(e.to);r++){if(++virtual>128)return null;const key=Symbol();add(key,r);chain.push(key);}
   chain.push(e.to);chains.push(chain);
   for(let i=1;i<chain.length;i++){neighbors.get(chain[i-1]).right.push(chain[i]);neighbors.get(chain[i]).left.push(chain[i-1]);}
  }
  const rowMap=()=>new Map(cols.flatMap(col=>col.map((key,row)=>[key,row])));
  const inversions=()=>{let score=0;const rows=rowMap();for(let r=0;r+1<cols.length;r++){const links=cols[r].flatMap(a=>neighbors.get(a).right.map(b=>[rows.get(a),rows.get(b)]));for(let i=0;i<links.length;i++)for(let j=0;j<i;j++)if((links[i][0]-links[j][0])*(links[i][1]-links[j][1])<0)score++;}return score;};
  let best=cols.map(c=>c.slice()),score=inversions();
  for(let pass=0;pass<6;pass++){
   const reverse=pass%2===1;
   for(const r of reverse?[...cols.keys()].reverse():[...cols.keys()]){
    const row=rowMap(),side=reverse?'right':'left',bary=k=>neighbors.get(k)[side].length?neighbors.get(k)[side].reduce((sum,n)=>sum+row.get(n),0)/neighbors.get(k)[side].length:row.get(k);
    cols[r].sort((a,b)=>bary(a)-bary(b)||row.get(a)-row.get(b));
   }
   const current=inversions();if(current<score){score=current;best=cols.map(c=>c.slice());}
  }
  for(const [i,col] of best.entries())cols[i].splice(0,cols[i].length,...col);
  for(let pass=0;pass<2;pass++)for(const col of cols)for(let i=0;i+1<col.length;i++){[col[i],col[i+1]]=[col[i+1],col[i]];const current=inversions();if(current<score)score=current;else [col[i],col[i+1]]=[col[i+1],col[i]];}
  const all=new Map(),positions=new Map();
  for(const [r,col] of cols.entries())for(const [row,key] of col.entries()){const p={x:M+r*pitch,y:90+row*PY,rank:r,row,band:0,dir:1};all.set(key,p);if(typeof key!=='symbol')positions.set(key,p);}
  const ports=(side)=>{
   const groups=new Map(),offsets=new Map();
   for(const [i,chain] of chains.entries()){const key=side==='start'?chain[0]:chain.at(-1),near=side==='start'?chain[1]:chain.at(-2);if(!groups.has(key))groups.set(key,[]);groups.get(key).push({i,y:all.get(near).y});}
   for(const list of groups.values()){list.sort((a,b)=>a.y-b.y||a.i-b.i);const spacing=graph.compact?Math.min(6,12/Math.max(1,list.length-1)):Math.min(18,(H-12)/Math.max(1,list.length-1));for(const [j,{i}] of list.entries())offsets.set(i,graph.compact?(j-(list.length-1))*spacing:(j-(list.length-1)/2)*spacing);}
   return offsets;
  };
  const start=ports('start'),end=ports('end');
  const routes=chains.map((chain,i)=>{
   const a=all.get(chain[0]),b=all.get(chain.at(-1)),anchors=[[a.x+W,a.y+H/2+start.get(i)],...chain.slice(1,-1).map(key=>{const p=all.get(key);return [p.x+W/2,p.y+H/2];}),[b.x,b.y+H/2+end.get(i)]];
   const fmt=p=>p.map(n=>+n.toFixed(3)).join(' ');let d='M'+fmt(anchors[0]);
   for(let j=1;j<anchors.length;j++){const u=anchors[j-1],v=anchors[j],mid=(u[0]+v[0])/2;d+=u[1]===v[1]?' H'+v[0]:' C'+fmt([mid,u[1]])+' '+fmt([mid,v[1]])+' '+fmt(v);}
   const [u,v]=anchors;return {d,labelX:(u[0]+v[0])/2,labelY:(u[1]+v[1])/2-10};
  });
  const columns=cols.length,extent={w:Math.max(390,2*M+(columns-1)*pitch+W),h:Math.max(260,180+Math.max(...cols.map(c=>c.length))*PY)};
  return {...original,positions,routes,extent,columns,maxColumns:columns,bands:1,left:M,right:M+(columns-1)*pitch+W,functions:graph.compact?new Set(graph.nodes.filter(functionNode).map(n=>positions.get(n.id))):null};
 }
 // Put a small locomotive on two actual points of an action rail. A
 // deterministic search rejects card, line, and label collisions. Where
 // there is insufficient space, keep the readable action caption alone.
 function decorateTracks(graph,geometry,wrapped){
  const routes=graph.edges.map((e,i)=>route(geometry.positions.get(e.from),geometry.positions.get(e.to),i,geometry,wrapped));
  if((!geometry.compact&&!graph.edges.some(e=>e.caption))||graph.nodes.length>100||graph.edges.length>120)return routes;
  const paths=routes.map(r=>polyline(r.d)),segments=paths.map(p=>p.slice(1).map((v,j)=>[p[j],v]));
  const cards=[...geometry.positions.values()].map(p=>[p.x,p.y,p.x+(geometry.nodeWidth??W),p.y+H]);
  const labelBox=(text,x,y)=>[x-([...text].length*7+4)/2,y-12,x+([...text].length*7+4)/2,y+4];
  const occupied=[],parallel=new Map();
  for(const [i,e] of graph.edges.entries()){const key=JSON.stringify([e.from,e.to]);if(!parallel.has(key))parallel.set(key,[]);parallel.get(key).push(i);}
  const sidePreference=new Map();
  for(const indices of parallel.values())if(indices.length===2){
   indices.sort((a,b)=>paths[a][0][1]-paths[b][0][1]||paths[a].at(-1)[1]-paths[b].at(-1)[1]||a-b);
   sidePreference.set(indices[0],-1);sidePreference.set(indices[1],1);
  }
  // Label ordinary guarded tracks individually too, so two close Yes/No
  // paths retain readable captions on opposite sides when needed.
  const adjusted=routes.map((r,i)=>{
   const e=graph.edges[i],text=railText(e);if(e.caption||!text)return r;
   const candidates=[];
   const stride=Math.max(1,Math.ceil(segments[i].length/32));
   for(const [a,b] of segments[i].filter((_,j)=>j%stride===0||j===segments[i].length-1)){
    for(const fraction of [.25,.5,.75]){
     const x=a[0]+(b[0]-a[0])*fraction,y=a[1]+(b[1]-a[1])*fraction;
     for(const dy of [-9,16,-20,27])candidates.push({x,y:y+dy,score:Math.hypot(x-r.labelX,y+dy-r.labelY)+Math.abs(dy)*.25+(sidePreference.has(i)&&Math.sign(dy)!==sidePreference.get(i)?1000:0)});
    }
   }
   candidates.sort((a,b)=>a.score-b.score);
   const fits=c=>{const box=labelBox(text,c.x,c.y);return !cards.some(c=>intersects(box,c))&&!occupied.some(c=>intersects(box,c))&&!segments.some(track=>track.some(([p,q])=>hitsRect(p,q,box)));};
   const chosen=candidates.find(fits)??{x:r.labelX,y:r.labelY};occupied.push(labelBox(text,chosen.x,chosen.y));
   return {...r,labelX:chosen.x,labelY:chosen.y};
  });
  const fmt=p=>p.map(x=>+x.toFixed(3)).join(' ');
  return adjusted.map((r,i)=>{
   const e=graph.edges[i];if(!e.caption)return r;
   const points=paths[i],lengths=[0];for(let j=1;j<points.length;j++)lengths.push(lengths.at(-1)+dist(points[j-1],points[j]));
   const length=lengths.at(-1),pointAt=t=>{
    let j=1;while(j+1<lengths.length&&lengths[j]<t)j++;const ratio=(t-lengths[j-1])/(lengths[j]-lengths[j-1]);return [points[j-1][0]+ratio*(points[j][0]-points[j-1][0]),points[j-1][1]+ratio*(points[j][1]-points[j-1][1])];
   };
   const candidates=[];for(let j=0;j<=24;j++){const t=25+(length-50)*j/24;if(t<25||t>length-25)continue;const p=pointAt(t);candidates.push({t,score:dist(p,[r.labelX,r.labelY+10])});}
   candidates.sort((a,b)=>a.score-b.score||a.t-b.t);
   for(const {t} of candidates){
    const a=pointAt(t-10),b=pointAt(t+10),midpoint=mid(a,b),chord=dist(a,b);if(chord<18||dist(midpoint,pointAt(t))>1.5)continue;
    const u=[(b[0]-a[0])/chord,(b[1]-a[1])/chord];let n=[u[1],-u[0]];if(n[1]>0)n=n.map(x=>-x);
    const p=(x,y)=>[midpoint[0]+u[0]*x+n[0]*y,midpoint[1]+u[1]*x+n[1]*y];
    const outline=[[-18,7],[-18,18],[-7,18],[-7,14],[5,14],[5,21],[11,21],[11,14],[15,14],[19,7],[-18,7]].map(([x,y])=>p(x,y));
    const window=[[-15,11],[-15,16],[-10,16],[-10,11],[-15,11]].map(([x,y])=>p(x,y));
    const wheels=[a,b].map(q=>({cx:q[0]+n[0]*3.6,cy:q[1]+n[1]*3.6,r:3.6}));
    const xs=outline.map(q=>q[0]).concat(wheels.flatMap(q=>[q.cx-q.r,q.cx+q.r])),ys=outline.map(q=>q[1]).concat(wheels.flatMap(q=>[q.cy-q.r,q.cy+q.r]));
    const bounds=[Math.min(...xs)-2,Math.min(...ys)-2,Math.max(...xs)+2,Math.max(...ys)+2];
    if(cards.some(c=>intersects(bounds,c))||occupied.some(c=>intersects(bounds,c))||segments.some((track,j)=>j!==i&&track.some(([p,q])=>hitsRect(p,q,bounds))))continue;
    // A slope may run upward into the caption. Try a few nearby positions
    // before giving up the locomotive; keep labels out of every rail.
    for(const dy of [5,18,30])for(const dx of [0,-18,18,-36,36]){
     const x=midpoint[0]+dx,y=bounds[1]-dy,label=labelBox(railText(e),x,y);
     if(cards.some(c=>intersects(label,c))||occupied.some(c=>intersects(label,c))||segments.some(track=>track.some(([p,q])=>hitsRect(p,q,label))))continue;
     occupied.push(bounds,label);
     return {...r,labelX:x,labelY:y,train:{d:'M'+outline.map(fmt).join(' L')+' M'+window.map(fmt).join(' L'),wheels,contacts:[a,b],bounds}};
    }
   }
   occupied.push(labelBox(railText(e),r.labelX,r.labelY));return r;
  });
 }
 // Preserve ranks, bands, direction and every edge. Explore bounded
 // deterministic row orders only; accept strictly fewer geometric crossings
 // with no extra overlapping track, station or label obstruction.
 function optimize(graph,width,wrapped,columnOverride=null){
  const original=layout(graph,width,wrapped,null,columnOverride);
  if(graph.nodes.length>100||graph.edges.length>120)return {geometry:original,reason:'limit'};
  const before=measure(graph,original,wrapped);
  if(!before.crossings)return {geometry:original,before,after:before,reason:'unchanged'};
  const groups=new Map(),incoming=new Map(),outgoing=new Map();
  for(const [id,p] of original.positions){if(!groups.has(p.rank))groups.set(p.rank,[]);groups.get(p.rank).push(id);}
  for(const e of graph.edges){if(!incoming.has(e.to))incoming.set(e.to,[]);incoming.get(e.to).push(e.from);if(!outgoing.has(e.from))outgoing.set(e.from,[]);outgoing.get(e.from).push(e.to);}
  let best=original,after=before,bestOrder=groups,budget=Math.min(24,Math.max(4,Math.floor(57600/Math.max(1,graph.edges.length**2))));
  const tuple=m=>[m.crossings,m.overlap,m.stations,m.labels,m.bends,m.length];
  function better(a,b){const aa=tuple(a),bb=tuple(b);for(let i=0;i<aa.length;i++)if(aa[i]!==bb[i])return aa[i]<bb[i];return false;}
  function attempt(order){
   if(budget--<=0)return;
   const geometry=layout(graph,width,wrapped,order,columnOverride);
   const m=measure(graph,geometry,wrapped);
   if(m.crossings<before.crossings&&m.overlap<=before.overlap&&m.stations<=before.stations&&m.labels<=before.labels&&better(m,after)){best=geometry;after=m;bestOrder=order;}
  }
  const clone=groups=>new Map([...groups].map(([k,v])=>[k,[...v]]));
  for(const [reverse,neighbors] of [[false,incoming],[true,outgoing],[false,outgoing],[true,incoming]]){
   const order=clone(groups),rows=new Map([...original.positions].map(([id,p])=>[id,p.row]));
   const ranks=[...order.keys()].sort((a,b)=>reverse?b-a:a-b);
   for(const rank of ranks){const ids=order.get(rank),average=id=>{const ns=neighbors.get(id)||[];return ns.length?ns.reduce((sum,n)=>sum+rows.get(n),0)/ns.length:rows.get(id);};ids.sort((a,b)=>average(a)-average(b));ids.forEach((id,i)=>rows.set(id,i));}
   attempt(order);
  }
  // Adjacent swaps from the best available order, no random or global search.
  for(const rank of [...groups.keys()].sort((a,b)=>a-b)){for(let i=0;i<groups.get(rank).length-1&&budget>0;i++){const order=clone(bestOrder),ids=order.get(rank);[ids[i],ids[i+1]]=[ids[i+1],ids[i]];attempt(order);}}
  // The enhanced DAG candidate is deliberately limited to straight layout;
  // Snake capacity/gutters and cyclic/mode graphs retain prior guarantees.
  if(!wrapped){
   const candidate=layeredFlow(graph,original);
   if(candidate){const m=measure(graph,candidate,false);if(m.crossings<=after.crossings&&m.overlap<=after.overlap&&m.stations<=after.stations&&m.labels<=after.labels&&better(m,after)){best=candidate;after=m;}}
  }
  return {geometry:best,before,after,reason:best===original?'unchanged':'improved'};
 }
 return {layout,route,measure,optimize,polyline,needsArrow,arrowPath,projectActions,railText,decorateTracks,functionNode,compactGlyphParts,directCompactRoute,W,H,PX,PY,LANE_GAP};
});
