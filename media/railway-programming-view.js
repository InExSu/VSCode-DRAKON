'use strict';
(()=>{
 const $=id=>document.getElementById('rp-'+id), api=acquireVsCodeApi(),NS='http://www.w3.org/2000/svg';
 const {parseRailway}=window.RailwayProgramming,{layout,route,polyline,needsArrow,arrowPath,W,H}=window.RailwayLayout;
 const MAX_TRACE=512,CHECK_LIMIT=256,MAX_FINDINGS=40;
 let revision=-1,loaded=false,railway=null,trace=[],at=0,witness=null,report=null,graph=null,geometry=null,exporting=false,pngId=0;
 const svg=(tag,attrs={},label)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label!==undefined)e.textContent=label;return e;};
 const html=(tag,label)=>{const e=document.createElement(tag);e.textContent=label;return e;};
 const state=()=>at?trace[at-1].next:railway.initial();
 function updateControls(){$('png').disabled=exporting||!railway;$('open-source').disabled=!loaded;}
 function finishPng(id,status,text){
  if(!exporting||id!==pngId)return;
  exporting=false;$('png').dataset.exportState=status;updateControls();$('status').textContent=text;
 }
 function reset(clearReport=true){
  trace=[];at=0;witness=null;
  if(clearReport){report=null;$('analysis').hidden=true;$('findings').replaceChildren();}
 }
 function clear(){
  railway=null;graph=null;geometry=null;reset();$('main').hidden=true;$('map').replaceChildren();updateControls();$('title').textContent='Railway Programming';$('error').hidden=true;
 }
 function renderMap(){
  const m=railway.model;
  graph={nodes:m.stations.map(s=>({id:s.id,label:s.label,kind:s.terminal?'terminal':'station'})),entry:[m.initial],edges:m.tracks.map(t=>({from:t.from,to:t.to,label:t.on}))};
  geometry=layout(graph,1100,false);const map=$('map');map.replaceChildren();
  const allPoints=[],pairs=new Map();
  for(const [i,t] of m.tracks.entries()){const key=JSON.stringify([t.from,t.to].sort());if(!pairs.has(key))pairs.set(key,[]);pairs.get(key).push(i);}
  // Separate parallel/antiparallel transitions by explicit track index.
  // Only the drawing changes; a signal's ID and replay remain exact.
  function trackRoute(t,i){
   const a=geometry.positions.get(t.from),b=geometry.positions.get(t.to),ids=pairs.get(JSON.stringify([t.from,t.to].sort()));
   if(ids.length===1)return route(a,b,i,geometry,false);
   const lane=ids.indexOf(i),off=22+lane*22,ax=a.x+W/2,bx=b.x+W/2,ay=a.y+H,by=b.y+H;
   if(t.from===t.to){const sx=a.x+W,sy=a.y+H/2,gx=sx+off,gy=ay+off;
    return {d:'M'+sx+' '+sy+' H'+gx+' V'+gy+' H'+ax+' V'+ay,labelX:gx,labelY:gy-8};}
   if(a.rank===b.rank){
    const sx=a.x+W,ex=b.x+W,sy=a.y+H/2,ty=b.y+H/2,gx=Math.max(sx,ex)+off;
    return {d:'M'+sx+' '+sy+' H'+gx+' V'+ty+' H'+ex,labelX:gx+8,labelY:(sy+ty)/2-8};
   }
   const channel=Math.max(ay,by)+off;
   // All labels and vertical lanes are distinct, preserving both directed
   // tracks even when they share stations (very dense layouts can overlap).
   const sx=ax+Math.min(65,lane*5),ex=bx-Math.min(65,lane*5);
   return {d:'M'+sx+' '+ay+' V'+channel+' H'+ex+' V'+by,labelX:(sx+ex)/2,labelY:channel-8};
  }
  for(const [i,t] of m.tracks.entries()){
   const r=trackRoute(t,i);
   allPoints.push(...polyline(r.d));const g=svg('g',{class:'rp-track','data-track':t.id});
   g.append(svg('title',{},t.id+' · '+t.from+' → '+t.to+' · '+t.on+' · '+JSON.stringify(t.when??{})));
   g.append(svg('path',{class:'rp-rail',d:r.d}));
   if(needsArrow(graph.edges[i],geometry)){const d=arrowPath(r.d);if(d)g.append(svg('path',{class:'rp-arrow',d}));}
   // Signal is separate from the track and labelled with event, so it
   // cannot hide direction or conflate blocked and non-local paths.
   g.append(svg('circle',{class:'rp-signal',cx:r.labelX,cy:r.labelY-5,r:5}),svg('text',{class:'rp-label',x:r.labelX+9,y:r.labelY-1},t.on.length>24?t.on.slice(0,23)+'…':t.on));
   allPoints.push([r.labelX-8,r.labelY-16],[r.labelX+180,r.labelY+10]);map.append(g);
  }
  for(const s of m.stations){
   const p=geometry.positions.get(s.id),g=svg('g',{class:'rp-station','data-station':s.id,transform:'translate('+p.x+' '+p.y+')'});
   g.append(svg('title',{},s.label+' ['+s.id+']'),svg('rect',{width:W,height:H,rx:8}),svg('text',{x:12,y:22},s.label.length>24?s.label.slice(0,23)+'…':s.label),svg('text',{x:12,y:40,class:'rp-kind'},(s.id.length>16?s.id.slice(0,15)+'…':s.id)+(s.terminal?' · КОНЕЧНАЯ':s.id===m.initial?' · НАЧАЛО':'')));
   const train=svg('g',{class:'rp-train','aria-hidden':'true',transform:'translate('+ (W-24)+' 5)'});
   train.append(svg('path',{d:'M0 10 V4 H5 V0 H11 V4 H17 V10 Z'}),svg('circle',{cx:4,cy:12,r:2}),svg('circle',{cx:13,cy:12,r:2}));g.append(train);
   allPoints.push([p.x,p.y],[p.x+W,p.y+H]);map.append(g);
  }
  let left=0,top=0,right=geometry.extent.w,bottom=geometry.extent.h;
  for(const [x,y] of allPoints){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}
  left-=20;top-=20;right+=20;bottom+=20;
  map.setAttribute('viewBox',[left,top,right-left,bottom-top].join(' '));map.setAttribute('width',right-left);map.setAttribute('height',bottom-top);
 }
 function show(){
  const current=state(),step=at?trace[at-1]:null,signals=railway.signals(current),byTrack=new Map(signals.map(s=>[s.track,s])),visited=new Set(trace.slice(0,at).filter(s=>s.status==='moved').map(s=>s.track));
  const witnessTracks=new Set((witness?.path||[]).filter(s=>s.status==='moved').map(s=>s.track)),attempts=new Set((witness?.path||[]).flatMap(s=>s.status==='ambiguous'?s.tracks:[]));
  for(const g of $('map').querySelectorAll('[data-track]')){
   const id=g.dataset.track,s=byTrack.get(id);g.classList.toggle('visited',visited.has(id));g.classList.toggle('witness',witnessTracks.has(id));g.classList.toggle('attempt',attempts.has(id));
   g.dataset.signal=s?(s.green?'green':s.ambiguous?'ambiguous':'red'):'inactive';
  }
  for(const g of $('map').querySelectorAll('[data-station]')){
   g.classList.toggle('current',g.dataset.station===current.station);g.classList.toggle('failure',g.dataset.station===witness?.state?.station);
  }
  $('step').textContent=at+' / '+trace.length+' · '+(step?step.status:'initial');
  $('state').textContent=JSON.stringify({station:current.station,data:current.data,event:step?.event??null,track:step?.track??null,tracks:step?.tracks??[],effects:step?.effects??[]},null,2);
  $('signals').replaceChildren(...signals.map(s=>html('li',(s.green?'🟢 ':s.ambiguous?'🔴 Неоднозначно: ':'🔴 ')+s.event+' → '+s.to+' ['+s.track+']')));
  $('trace').replaceChildren(...trace.map((s,i)=>{const li=html('li',(i+1)+'. '+s.event+' · '+s.status+' · '+s.from+' → '+s.to+(s.track?' ['+s.track+']':'')+(s.tracks?.length?' ['+s.tracks.join(', ')+']':''));if(i+1===at)li.setAttribute('aria-current','step');return li;}));
  $('prev').disabled=at===0;$('next').disabled=at===trace.length;
  $('dispatch').disabled=at!==trace.length||trace.length>=MAX_TRACE||!$('event').value||!!witness;
  $('status').textContent=(trace.length>=MAX_TRACE?'Достигнут предел трассы ('+MAX_TRACE+'). ':'')+(witness?'Контрпример: '+witness.type+'; «Сначала» возвращает обычный режим.':'Модель готова. События выполняются только по кнопке.');
 }
 function check(){
  report=railway.check({limit:CHECK_LIMIT});$('analysis').hidden=false;
  $('report').textContent=report.status+' · '+(report.complete?'Обход завершён':'Неполный обход (лимит '+CHECK_LIMIT+')')+' · '+report.states+' конфигураций · '+report.edges+' разрешённых переходов · '+report.findings.length+' находок'+(report.unreachable===null?'':'; недостижимые станции: '+(report.unreachable.join(', ')||'нет'))+'. Не является доказательством завершения при любом расписании или корректности внешних эффектов.';
  $('findings').replaceChildren(...report.findings.slice(0,MAX_FINDINGS).map(f=>{
   const li=html('li',f.type+(f.name?' · '+f.name:'')+(f.state?' · '+f.state.station:''));
   if(Array.isArray(f.path)){
    const button=html('button','Показать контрпример');button.addEventListener('click',()=>{
     const events=f.path.map(s=>s.event),replayed=railway.replay(events);
     // Verify exact dispatch result, not another layout or guessed path.
     if(JSON.stringify(replayed.steps)!==JSON.stringify(f.path)){$('status').textContent='Контрпример не подтверждён повторным исполнением.';return;}
     witness=f;trace=replayed.steps;at=0;show();
    });li.append(button);
   }return li;
  }));
  if(report.findings.length>MAX_FINDINGS)$('findings').append(html('li','Показано '+MAX_FINDINGS+' из '+report.findings.length+' находок.'));
 }
 $('dispatch').onclick=()=>{if(!railway||$('dispatch').disabled)return;trace.push(railway.dispatch(state(),$('event').value));at=trace.length;show();};
 $('event').onchange=()=>{if(railway)show();};
 $('prev').onclick=()=>{if(railway&&at>0){at--;show();}};
 $('next').onclick=()=>{if(railway&&at<trace.length){at++;show();}};
 $('reset').onclick=()=>{if(railway){reset(false);show();}};
 $('check').onclick=()=>{if(railway)check();};$('clear').onclick=()=>{if(railway){if(witness)reset();else{report=null;$('analysis').hidden=true;$('findings').replaceChildren();}show();}};
 $('theme').onchange=()=>{document.body.dataset.theme=$('theme').value;};
 $('open-source').onclick=()=>{if(!$('open-source').disabled)api.postMessage({type:'openSource',revision});};
 $('png').onclick=()=>{
  if($('png').disabled)return;
  const requestId=++pngId;exporting=true;$('png').dataset.exportId=String(requestId);$('png').dataset.exportState='saving';updateControls();$('status').textContent='Сохранение PNG…';
  try{
   const canvas=window.RailwayRaster.exportCanvas($('map'),getComputedStyle(document.body).getPropertyValue('--bg').trim()),data=canvas.toDataURL('image/png');
   if(!data.startsWith('data:image/png;base64,')||data.length>33554432)throw Error('Изображение слишком большое для PNG');
   api.postMessage({type:'savePng',requestId,revision,view:'railway-programming',data});
  }catch(e){finishPng(requestId,'error','PNG: '+e.message);}
 };
 window.addEventListener('message',({data:m})=>{
  if(m?.type==='pngSaved'){finishPng(m.requestId,m.ok?'saved':m.cancelled?'cancelled':'error',m.ok?'PNG сохранён':m.cancelled?'Сохранение отменено':'PNG: '+(m.error||'Ошибка сохранения'));return;}
  if(!m||!Number.isSafeInteger(m.revision)||m.revision<revision)return;
  if(m.type==='rp-loading'&&m.revision>revision){revision=m.revision;loaded=false;clear();$('status').textContent='Обновление…';return;}
  if(m.type!=='rp-document'||m.revision===revision&&loaded)return;
  revision=m.revision;loaded=true;clear();
  try{
   if(m.error)throw Error(m.error);railway=parseRailway(m.source);$('title').textContent=railway.model.name;
   const events=[...new Set(railway.model.tracks.map(t=>t.on))].sort();
   $('event').replaceChildren(...events.map(e=>{const option=html('option',e);option.value=e;return option;}));
   renderMap();$('main').hidden=false;updateControls();show();
  }catch(e){clear();$('error').hidden=false;$('error').textContent=String(e.message).slice(0,300);$('status').textContent='Модель не поддерживается';}
 });
 api.postMessage({type:'ready'});
})();
