'use strict';
// View-only colors. No user styles, markup, links or code are interpreted.
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
  else root.DrakonStateColors=api;
})(typeof globalThis==='object'?globalThis:this,()=>{
  const palette=['#2563eb','#d97706','#0f766e','#9333ea','#65a30d','#be123c','#0891b2','#b45309','#64748b','#db2777','#4f46e5','#15803d'];
  function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
  function luminance(hex){return rgb(hex).reduce((sum,v,i)=>{const s=v/255;return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);},0);}
  function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
  function generated(i){
    const h=(i*137.508)%360,s=.59,l=[.42,.51,.63][Math.floor(i/12)%3],a=s*Math.min(l,1-l);
    const channel=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};
    return '#'+channel(0)+channel(8)+channel(4);
  }
  const assigned=[...palette],used=new Set(assigned);let next=palette.length;
  function styleFor(i){
    // Exact RGB values do not repeat within the supported icon budget.
    // Hue distinction is still a visual aid, not a guarantee of perception.
    while(assigned.length<=i){const c=generated(next++);if(!used.has(c)){used.add(c);assigned.push(c);}}
    const iconBack=assigned[i];
    const color=contrast(iconBack,'#ffffff')>=contrast(iconBack,'#000000')?'#ffffff':'#000000';
    // Neutral outline with contrast to the fill; text color remains explicit.
    return {iconBack,iconBorder:color,internalLine:color,color};
  }
  function colorize(diagram,graph){
    const items=diagram?.items;if(!items)return diagram;
    const styles=new Map();
    const branches=Object.entries(items).filter(([,n])=>n.type==='branch').sort((a,b)=>a[1].branchId-b[1].branchId);
    if(branches.length>1){
      const byName=new Map();
      branches.forEach(([id,n],i)=>{if(!n.content?.trim())return;const style=styleFor(i);styles.set(id,style);const name=n.content.trim();byName.set(name,byName.has(name)?null:style);});
      // Explicit native Address uses its actual branch target when present;
      // otherwise match a unique exact name, never a partial/fuzzy match.
      for(const [id,n] of Object.entries(items))if(n.type==='address'){
        const style=items[n.one]?.type==='branch'?styles.get(n.one):byName.get(n.content?.trim());if(style)styles.set(id,style);
      }
    }else if(graph?.profile==='modes'&&branches.length===1){
      // Only a recognized formal dispatcher. Ordinary selects/cases are not states.
      let selector=items[branches[0][1].one];const skipped=new Set();
      while(selector?.type==='comment'&&!skipped.has(selector)){skipped.add(selector);selector=items[selector.one];}
      const byMode=new Map(),seen=new Set();
      if(selector?.type==='select'&&selector.content==='Управляющее состояние'){
        let id=selector.one,i=0;
        while(id&&items[id]?.type==='case'&&!seen.has(id)){
          seen.add(id);const c=items[id],name=c.content;
          if(graph.nodes?.some(n=>n.id===name)&&!byMode.has(name)){const style=styleFor(i++);styles.set(id,style);byMode.set(name,style);}
          id=c.two;
        }
        // Edges carry exact source case/transition IDs from the validated graph.
        for(const e of graph.edges||[]){
          let key;try{key=JSON.parse(e.sourceKey);}catch{continue;}
          if(!Array.isArray(key)||!seen.has(key[0]))continue;
          const n=items[key[1]],style=byMode.get(e.to);
          if(style&&n?.type==='action'&&/^Переход:\s*/u.test(n.content||'')&&n.content.replace(/^Переход:\s*/u,'').trim()===e.to)styles.set(key[1],style);
        }
      }
    }
    if(!styles.size)return diagram;
    return {...diagram,items:Object.fromEntries(Object.entries(items).map(([id,n])=>[id,styles.has(id)?{...n,style:JSON.stringify(styles.get(id))}:n]))};
  }
  return {colorize,styleFor,contrast};
});
