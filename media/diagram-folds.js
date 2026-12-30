'use strict';
// View-only, conservative single-entry/single-exit (SESE) graph regions.
// No source edits, semantic rewriting, or hidden call/loop/parallel nodes.
// UMD for independent Node validation and the webview.
((factory)=>{
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.DrakonFolds=api;
})(()=>{
  const flow=n=>[n.one,n.two].filter(Boolean);
  const allowed=new Set(['question','select','case','action','comment']);
  const linear=n=>n&&['action','comment'].includes(n.type)&&!n.side&&!n.two;
  const decision=n=>n&&['question','select'].includes(n.type)&&!n.side;
  const label=(n,id)=>(n?.content||id).trim().replace(/\s+/g,' ').slice(0,100);
  function discover(diagram){
    const items=diagram?.items||{},ids=Object.keys(items),incoming=new Map(ids.map(id=>[id,[]]));
    for(const id of ids)for(const to of flow(items[id]))incoming.get(to)?.push(id);
    const candidates=[];let budget=2_000_000;
    // Exit itself is never folded. Every interior path must reach it, and
    // external incoming edges may only enter at the region's entry.
    function region(entry,exit){
      const seen=new Set(),active=new Set();let ok=true;
      function visit(id){
        if(!ok||id===exit)return;
        if(--budget<0){ok=false;return;}
        if(active.has(id)){ok=false;return;}
        if(seen.has(id))return;
        const n=items[id];
        if(!n||!allowed.has(n.type)||n.side||!n.one){ok=false;return;}
        seen.add(id);active.add(id);for(const to of flow(n))visit(to);active.delete(id);
      }
      visit(entry);
      if(!ok||seen.size<2||seen.size>1000)return;
      for(const id of seen)if(id!==entry&&incoming.get(id).some(from=>!seen.has(from)))return;
      return seen;
    }
    function add(entry,exit,kind,inside){if(inside)candidates.push({entry,exit,kind,nodes:[...inside],label:label(items[entry],entry)});}
    for(const id of ids){
      if(budget<=0)break;
      const n=items[id];
      if(!decision(n)||n.content==='Управляющее состояние')continue;
      // Breadth-first search stops at branch/loop/call boundaries; candidates
      // are checked in increasing distance, so choose the first safe join.
      const queue=flow(n),seen=new Set([id]);let i=0;
      while(i<queue.length&&budget>0){
        const exit=queue[i++];if(seen.has(exit))continue;seen.add(exit);budget--;
        if((incoming.get(exit)?.length||0)>1&&items[exit]?.type!=='case'){
          const inside=region(id,exit);
          if(inside){add(id,exit,'choice',inside);break;}
        }
        const target=items[exit];
        if(target&&allowed.has(target.type)&&!target.side)queue.push(...flow(target));
      }
    }
    for(const id of ids){
      if(budget<=0)break;
      if(!linear(items[id]))continue;
      const pred=incoming.get(id);
      if(pred.length===1&&linear(items[pred[0]]))continue;
      const seen=new Set([id]);let exit=items[id].one;
      while(linear(items[exit])&&incoming.get(exit).length===1&&!seen.has(exit)&&--budget>0){
        seen.add(exit);exit=items[exit].one;
      }
      if(seen.size>1&&!seen.has(exit))add(id,exit,'sequence',region(id,exit));
    }
    // A region may be nested or disjoint, never partially overlap.
    // Prefer larger enclosing regions; retain smaller safe descendants.
    const accepted=[],sets=new Map();
    for(const c of candidates.sort((a,b)=>b.nodes.length-a.nodes.length||ids.indexOf(a.entry)-ids.indexOf(b.entry))){
      const s=new Set(c.nodes);
      if(accepted.some(a=>a.entry===c.entry||(
        a.nodes.some(id=>s.has(id))&&!c.nodes.every(id=>sets.get(a).has(id))
      )))continue;
      accepted.push(c);sets.set(c,s);
    }
    return accepted.sort((a,b)=>ids.indexOf(a.entry)-ids.indexOf(b.entry));
  }
  function project(diagram,blocks,collapsed){
    const items={...diagram.items},hidden=new Set(),visible=[];
    // Ancestors first, so descendants of a closed block remain hidden.
    const order=[...blocks].sort((a,b)=>b.nodes.length-a.nodes.length);
    for(const b of order){
      if(hidden.has(b.entry))continue;
      visible.push(b);
      if(collapsed.has(b.entry)){
        for(const id of b.nodes)if(id!==b.entry){hidden.add(id);delete items[id];}
        items[b.entry]={type:'insertion',style:'',content:'⊕ '+b.label+'\n('+b.nodes.length+' иконок)',one:b.exit};
      }else{
        const n=items[b.entry];items[b.entry]={...n,content:'⊖ '+(n.content||b.label)};
      }
    }
    return {diagram:{...diagram,items},visible:visible.sort((a,b)=>blocks.indexOf(a)-blocks.indexOf(b))};
  }
  return {discover,project};
});
