'use strict';
window.createPetriView=function(shell){
 const $=id=>shell.querySelector('#petri-'+id),svg=$('map');
 const ns='http://www.w3.org/2000/svg',palette=['#85d9f5','#fbc77e','#aee597','#e0adf4','#f3abc2','#f0e887','#8ce0c9','#b3bdf8'];
 let revision=-1,net=null,mark=null,selected=null,history=[],running=false,animating=false,timer=null,animationTimer=null,frame=null,last=null;
 const svgEl=(tag,attrs={},label)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label!==undefined)e.textContent=label;return e;};
 const html=(tag,label,cls)=>{const e=document.createElement(tag);if(label!==undefined)e.textContent=label;if(cls)e.className=cls;return e;};
 const labelFor=c=>{const bindings=Object.entries(c.values).map(([k,v])=>k+'='+JSON.stringify(v)).join(', ');return net.transitions.find(t=>t.id===c.transition).label+(bindings?' · '+bindings:'');};
 const valueText=v=>typeof v==='string'?v:JSON.stringify(v);
 function swatch(color,value){const ci=net.colors.findIndex(c=>c.id===color),vi=net.colors[ci].values.findIndex(v=>Object.is(v,value)||v===value);return palette[(ci*3+vi)%palette.length];}
 function cancel(){running=false;animating=false;clearTimeout(timer);clearTimeout(animationTimer);cancelAnimationFrame(frame);timer=null;animationTimer=null;frame=null;}
 function reset(){cancel();mark=net.initial();history=[];last=null;selected=null;render();}
 function controls(){
  const available=net?net.choices(mark).filter(c=>c.enabled).length:0,exhausted=history.length>=PetriModel.limits.steps;
  $('play').textContent=running?'Пауза':'Пуск';$('play').setAttribute('aria-pressed',String(running));
  $('play').disabled=!net||(!running&&(!available||exhausted));
  $('step').disabled=!net||running||animating||!selected||exhausted;$('reset').disabled=!net;$('choice').disabled=!available||running||animating||exhausted;
 }
 function layout(){
  const nodes=[...net.places.map(p=>({...p,kind:'place'})),...net.transitions.map(t=>({...t,kind:'transition'}))],arcs=net.transitions.flatMap(t=>[...t.consume.map(a=>({...a,from:a.place,to:t.id})),...t.produce.map(a=>({...a,from:t.id,to:a.place}))]);
  const adj=new Map(nodes.map(n=>[n.id,[]])),degree=new Map(nodes.map(n=>[n.id,0]));
  for(const a of arcs){adj.get(a.from).push(a.to);degree.set(a.to,degree.get(a.to)+1);}
  const topo=nodes.filter(n=>degree.get(n.id)===0).map(n=>n.id),ranks=new Map(nodes.map(n=>[n.id,n.kind==='place'?0:1]));
  for(let i=0;i<topo.length;i++){const id=topo[i];for(const to of adj.get(id)){ranks.set(to,Math.max(ranks.get(to),ranks.get(id)+1));degree.set(to,degree.get(to)-1);if(degree.get(to)===0)topo.push(to);}}
  // Cyclic graph: use bounded deterministic breadth-first ranks without
  // interpreting the layout as execution or unrolling a cycle.
  if(topo.length!==nodes.length){ranks.clear();const initial=net.initial(),seed=net.places.filter(p=>initial[p.index].some(n=>n>0)).map(p=>p.id);for(const n of [...seed,...nodes.map(x=>x.id)])if(!ranks.has(n)){ranks.set(n,0);const q=[n];for(let i=0;i<q.length;i++)for(const to of adj.get(q[i]))if(!ranks.has(to)){ranks.set(to,ranks.get(q[i])+1);q.push(to);}}}
  // Keep all places in even columns, transitions in odd columns. For DAG,
  // longest rank retains the join after both worker results.
  for(const n of nodes){let r=ranks.get(n.id),parity=n.kind==='place'?0:1;if(r%2!==parity)r++;ranks.set(n.id,r);}
  const columns=new Map();for(const n of nodes){const r=ranks.get(n.id);if(!columns.has(r))columns.set(r,[]);columns.get(r).push(n);}
  const longCount=arcs.filter(a=>Math.abs(ranks.get(a.to)-ranks.get(a.from))>1).length,top=45+longCount*24;
  const maxRows=Math.max(...[...columns.values()].map(a=>a.length)),w=Math.max(700,175+Math.max(...columns.keys())*190),h=top+Math.max(385,45+maxRows*125),positions=new Map();
  for(const [rank,group] of columns)group.forEach((n,i)=>{const x=85+rank*190,y=top+(h-top-45)*(i+.5)/group.length;positions.set(n.id,{x,y,kind:n.kind});});
  return {w,h,positions,nodes,arcs};
 }
 function renderGraph(options){
  const {w,h,positions,nodes,arcs}=layout();svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.replaceChildren();
  const defs=svgEl('defs'),marker=svgEl('marker',{id:'petriArrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:6,markerHeight:6,orient:'auto-start-reverse'});marker.append(svgEl('path',{d:'M 0 0 L 10 5 L 0 10 z',class:'arrow'}));defs.append(marker);svg.append(defs);
  const chosen=options.find(c=>c.id===selected)?.transition,active=new Set(options.filter(c=>c.enabled).map(c=>c.transition)),fired=new Set(last?.arcs.map(a=>a.id)||[]);
  const pairCounts=new Map();let gutter=0;
  for(const a of arcs){
   const f=positions.get(a.from),t=positions.get(a.to),dir=t.x>=f.x?1:-1,dx=t.x-f.x,dy=t.y-f.y;
   const startX=f.x+dir*(f.kind==='place'?35:12),endX=t.x-dir*(t.kind==='place'?35:12);
   const pair=[a.from,a.to].sort().join('|'),lane=pairCounts.get(pair)||0;pairCounts.set(pair,lane+1);
   const bend=lane*20+(dx===0?70:0),mid=(startX+endX)/2;
   // A long edge must not cross the body of an intermediate place or
   // transition. Use the reserved upper gutter, with vertical legs in the
   // gaps between columns, rather than drawing a false connection.
   let d;
   if(Math.abs(dx)>190){const gy=20+24*gutter++,sx=startX+28*dir,ex=endX-28*dir;d='M '+startX+' '+f.y+' L '+sx+' '+f.y+' L '+sx+' '+gy+' L '+ex+' '+gy+' L '+ex+' '+t.y+' L '+endX+' '+t.y;}
   else d='M '+startX+' '+f.y+' C '+(mid+bend)+' '+(f.y+bend)+' '+(mid+bend)+' '+(t.y+bend)+' '+endX+' '+t.y;
   const path=svgEl('path',{d,class:'arc'+(fired.has(a.id)?' fired':''),'data-arc':a.id,'data-from':a.from,'data-to':a.to});svg.append(path);
   const at=path.getPointAtLength(path.getTotalLength()*.5);
   svg.append(svgEl('text',{x:at.x,y:at.y-7,'text-anchor':'middle',class:'arc-label'},String(a.value)+' ×'+a.count));
  }
  for(const n of nodes){
   const p=positions.get(n.id),g=svgEl('g',{'data-id':n.id,transform:'translate('+p.x+' '+p.y+')'});
   if(n.kind==='place'){
    g.append(svgEl('circle',{r:35,class:'place'}));
    const counts=mark[n.index],c=net.colors.find(x=>x.id===n.color),tokens=[];
    for(let i=0;i<counts.length;i++)if(counts[i])tokens.push({value:c.values[i],count:counts[i]});
    tokens.slice(0,4).forEach((t,i)=>{
      const x=tokens.length===1?0:(i%2?15:-15),y=tokens.length<=2?0:(i<2?-15:15);
      const circle=svgEl('circle',{cx:x,cy:y,r:12,fill:swatch(n.color,t.value),'data-token-value':JSON.stringify(t.value),'data-token-color':n.color,'data-count':t.count});circle.append(svgEl('title',{},n.color+': '+valueText(t.value)+' ×'+t.count));g.append(circle);
      g.append(svgEl('text',{x,y:y+3,'text-anchor':'middle',class:'token-label'},t.count>1?String(t.count):valueText(t.value).slice(0,3)));
    });
    if(tokens.length>4)g.append(svgEl('text',{x:0,y:53,'text-anchor':'middle'},'+'+(tokens.length-4)+' знач.'));
   }else g.append(svgEl('rect',{x:-12,y:-32,width:24,height:64,rx:3,class:'transition'+(active.has(n.id)?' enabled':'')+(last?.transition===n.id?' fired':'')+(chosen===n.id?' chosen':'')}));
   g.append(svgEl('text',{x:0,y:-44,'text-anchor':'middle',class:'node-label'},n.label.length>23?n.label.slice(0,22)+'…':n.label));
   if(n.kind==='transition')g.append(svgEl('title',{},n.label));
   svg.append(g);
  }
 }
 function render(){
  const opts=net.choices(mark),ready=opts.filter(c=>c.enabled),state=net.status(mark);
  $('status').dataset.state=state.status;$('status').dataset.steps=String(history.length);
  $('status').textContent=({ready:'Разрешено связываний: '+ready.length,completed:'Завершение: точная заявленная маркировка',blocked:'Остановка: нет разрешённых связываний, конечная маркировка не достигнута',stopped:'Остановка: нет разрешённых связываний; конечная маркировка не задана'}[state.status])+' · шагов: '+history.length+(history.length>=PetriModel.limits.steps?' · предел анимации':'');
  if(!ready.some(c=>c.id===selected))selected=ready[0]?.id??null;
  $('choice').replaceChildren(...ready.map(c=>{const o=html('option',labelFor(c));o.value=c.id;return o;}));if(selected)$('choice').value=selected;
  $('choices').replaceChildren(...opts.map(c=>{const row=html('div',undefined,'petri-option '+(c.enabled?'enabled':'disabled'));row.dataset.binding=c.id;row.append(html('span',c.enabled?'●':'○','signal'));const body=html('span',labelFor(c));if(c.reason)body.append(html('small',c.reason,'reason'));row.append(body);return row;}));
  $('colors').replaceChildren();
  function token(color,value,count){const e=html('span',undefined,'token-value'),chip=html('i',undefined,'token-swatch');chip.style.backgroundColor=swatch(color,value);e.append(chip,document.createTextNode(color+': '+valueText(value)+(count===undefined?'':' ×'+count)));return e;}
  for(const c of net.colors)for(const v of c.values)$('colors').append(token(c.id,v));
  $('marking').replaceChildren(...net.places.map(p=>{const row=html('div',undefined,'petri-mark'),color=net.colors.find(c=>c.id===p.color);row.dataset.place=p.id;row.append(html('strong',p.label+' ('+mark[p.index].reduce((a,b)=>a+b,0)+'/'+p.capacity+')'));for(const [i,count] of mark[p.index].entries())if(count)row.append(token(p.color,color.values[i],count));return row;}));
  $('history').replaceChildren(...history.slice(-16).map(h=>html('li',h)));
  renderGraph(opts);controls();
 }
 function animate(event){
  animating=true;controls();
  const moving=[];
  for(const a of event.arcs){const path=[...svg.querySelectorAll('.arc')].find(p=>p.dataset.arc===a.id);if(!path)continue;
   const point=path.getPointAtLength(0),circle=svgEl('g',{transform:'translate('+point.x+' '+point.y+')',class:'moving-token','data-value':JSON.stringify(a.resolved)});
   circle.append(svgEl('circle',{r:10,fill:swatch(a.color,a.resolved),stroke:'#183c3d','stroke-width':1.5}));
   circle.append(svgEl('text',{y:3,'text-anchor':'middle',class:'token-label'},a.count>1?'×'+a.count:valueText(a.resolved).slice(0,3)));
   circle.append(svgEl('title',{},a.color+': '+valueText(a.resolved)+' ×'+a.count));
   svg.append(circle);moving.push({circle,path,len:path.getTotalLength()});
  }
  const start=performance.now(),duration=400;
  function tick(now){
   const f=Math.min(1,(now-start)/duration);for(const m of moving){const p=m.path.getPointAtLength(m.len*f);m.circle.setAttribute('transform','translate('+p.x+' '+p.y+')');}
   if(f<1)frame=requestAnimationFrame(tick);
  }
  // Rendering is decorative. Electron may suspend animation frames in an
  // occluded view; never let that suspend the finite model or the controls.
  frame=requestAnimationFrame(tick);
  animationTimer=setTimeout(()=>{
   animationTimer=null;cancelAnimationFrame(frame);frame=null;
   moving.forEach(m=>m.circle.remove());animating=false;controls();
   if(running)timer=setTimeout(()=>{timer=null;perform();},180);
  },duration);
 }
 function perform(){
  if(!net||animating||history.length>=PetriModel.limits.steps||!selected){running=false;controls();return;}
  const c=net.choices(mark).find(c=>c.id===selected&&c.enabled);if(!c){running=false;controls();return;}
  const event=net.fire(mark,selected);mark=event.mark;last=event;history.push(labelFor(c));selected=null;
  if(net.status(mark).enabled===0||history.length>=PetriModel.limits.steps)running=false;
  render();animate(event);
 }
 $('choice').onchange=()=>{selected=$('choice').value;renderGraph(net.choices(mark));controls();};
 $('step').onclick=()=>perform();
 $('play').onclick=()=>{
  if(running){running=false;clearTimeout(timer);timer=null;controls();return;}
  // The model firing already committed, even if its movement markers are
  // still animating. Accept Play now and let the existing animation timer
  // schedule the next firing; do not drop the request or fire twice.
  running=true;controls();if(!animating)perform();
 };
 $('reset').onclick=()=>reset();
 $('theme').onchange=()=>{shell.dataset.theme=$('theme').value;};
 function load(d){
  if(!Number.isSafeInteger(d.revision)||d.revision<=revision)return;revision=d.revision;$('status').dataset.revision=String(revision);
  cancel();net=null;mark=null;history=[];selected=null;last=null;svg.replaceChildren();$('main').hidden=true;
  $('title').textContent='Сеть Петри';$('status').textContent='Проверка модели…';$('source').textContent=typeof d.source==='string'?d.source:'';
  try{if(d.error)throw Error(d.error);net=PetriModel.compile(d.source);$('error').hidden=true;$('title').textContent=net.name;$('main').hidden=false;reset();}
  catch(e){$('error').hidden=false;$('error').textContent='Неподдерживаемая модель: '+String(e.message).slice(0,300);$('status').textContent='Модель недоступна';$('status').dataset.state='unknown';controls();}
 }
 return {load,pause:()=>{running=false;clearTimeout(timer);timer=null;controls();},hide:()=>{cancel();net=null;mark=null;svg.replaceChildren();$('main').hidden=true;controls();}};
};
if(document.body.dataset.standalonePetri==='true'){
 const api=acquireVsCodeApi(),view=window.createPetriView(document.body);
 window.addEventListener('message',e=>{if(e.data?.type==='petri-document')view.load(e.data);});
 api.postMessage({type:'ready'});
}
