'use strict';
(()=>{
 const $=id=>document.getElementById('rp-'+id), api=acquireVsCodeApi(),NS='http://www.w3.org/2000/svg';
 const {parseRailway}=window.RailwayProgramming,{buildGeometry,frameFromTrace,scene,mount,displayEvent,displayStation}=window.RailwayDiagram;
 const MAX_TRACE=512,CHECK_LIMIT=256,MAX_FINDINGS=40;
 let revision=-1,loaded=false,railway=null,trace=[],at=0,witness=null,report=null,geometry=null,exporting=false,pngId=0,svgExporting=false,svgId=0;
 // Same user-facing zoom range, toolbar factor and Ctrl+wheel levels as
 // DrakonWidget. Only the viewport sheet has presentation dimensions;
 // the canonical SVG viewBox, drawing, trace and exports never change.
 const viewport=$('map').closest('.rp-map'),sheet=$('sheet'),zoomControls=['zoom-minus','zoom-reset','zoom-plus','zoom-fit'].map($);
 const wheelLevels=[3300,5000,6700,7500,9000,10000,11000,12000,15000,20000,25000,30000];
 let zoom=10000,autoFit=false,drag=null,savedScroll={x:0,y:0};
 const clampZoom=z=>Math.max(2500,Math.min(40000,Math.round(z)));
 function zoomLabel(){ $('zoom-reset').textContent=Math.round(zoom/100)+'%';zoomControls.forEach(b=>b.disabled=!geometry);$('zoom-minus').disabled=!geometry||zoom===2500;$('zoom-plus').disabled=!geometry||zoom===40000; }
 function resizeSheet(){if(!geometry)return;const [, ,w,h]=geometry.box;sheet.style.setProperty('--rp-world-width',w*zoom/10000+'px');sheet.style.setProperty('--rp-world-height',h*zoom/10000+'px');zoomLabel();}
 function fit(){if(!geometry||!viewport.clientWidth||!viewport.clientHeight)return;autoFit=true;const [,,w,h]=geometry.box;zoom=clampZoom(10000*Math.min(1,(viewport.clientWidth-40)/w,(viewport.clientHeight-40)/h));resizeSheet();viewport.scrollLeft=0;viewport.scrollTop=0;}
 function setZoom(next,x=viewport.clientWidth/2,y=viewport.clientHeight/2){if(!geometry)return;const old=zoom;next=clampZoom(next);autoFit=false;if(next===old)return;const left=viewport.scrollLeft,top=viewport.scrollTop;zoom=next;resizeSheet();viewport.scrollLeft=(left+x)*next/old-x;viewport.scrollTop=(top+y)*next/old-y;}
 $('zoom-minus').onclick=()=>setZoom(zoom/1.25);$('zoom-plus').onclick=()=>setZoom(zoom*1.25);$('zoom-reset').onclick=()=>setZoom(10000);$('zoom-fit').onclick=fit;
 // Ordinary wheel zooms, Ctrl-wheel remains compatible, Shift or a
 // predominantly horizontal trackpad gesture pans. Accumulate tiny
 // trackpad deltas so a single swipe does not race through every level.
 let wheelDelta=0,wheelTime=0;
 viewport.addEventListener('wheel',e=>{
  if(!geometry)return;e.preventDefault();
  const unit=e.deltaMode===1?16:e.deltaMode===2?viewport.clientHeight:1,dx=e.deltaX*unit,dy=e.deltaY*unit;
  if(e.shiftKey||(!e.ctrlKey&&Math.abs(dx)>Math.abs(dy)*1.2)){autoFit=false;wheelDelta=0;viewport.scrollLeft+=(e.shiftKey?(dy||dx):dx)/2;return;}
  if(!dy)return;
  if(e.timeStamp-wheelTime>180||Math.sign(dy)!==Math.sign(wheelDelta))wheelDelta=0;
  wheelTime=e.timeStamp;wheelDelta+=dy;
  if(Math.abs(wheelDelta)<(e.ctrlKey?10:24))return;
  const rect=viewport.getBoundingClientRect(),next=wheelDelta>0?[...wheelLevels].reverse().find(z=>z<zoom):wheelLevels.find(z=>z>zoom);wheelDelta=0;
  if(next!==undefined)setZoom(next,e.clientX-rect.left,e.clientY-rect.top);
 },{passive:false});
 viewport.addEventListener('pointerdown',e=>{if(!geometry||!e.isPrimary||e.button!==0||e.target===viewport)return;autoFit=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};viewport.setPointerCapture(e.pointerId);viewport.classList.add('dragging');e.preventDefault();});
 viewport.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId){viewport.scrollLeft=drag.left+drag.x-e.clientX;viewport.scrollTop=drag.top+drag.y-e.clientY;}});
 function endDrag(e){if(drag?.id!==e.pointerId)return;drag=null;viewport.classList.remove('dragging');if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId);}
 viewport.addEventListener('pointerup',endDrag);viewport.addEventListener('pointercancel',endDrag);viewport.addEventListener('lostpointercapture',endDrag);
 new ResizeObserver(()=>{if(geometry&&autoFit&&!$('main').hidden)fit();}).observe(viewport);
 const html=(tag,label)=>{const e=document.createElement(tag);e.textContent=label;return e;};
 const state=()=>at?trace[at-1].next:railway.initial();
 function updateControls(){$('png').disabled=exporting||svgExporting||!railway;$('svg').disabled=exporting||svgExporting||!railway;$('open-source').disabled=!loaded;zoomLabel();}
 function finishPng(id,status,text){
  if(!exporting||id!==pngId)return;
  exporting=false;$('png').dataset.exportState=status;updateControls();$('status').textContent=text;
 }
 function reset(clearReport=true){
  trace=[];at=0;witness=null;
  if(clearReport){report=null;$('analysis').hidden=true;$('findings').replaceChildren();}
 }
 function clear(){
  if(geometry)savedScroll={x:viewport.scrollLeft,y:viewport.scrollTop};
  drag=null;viewport.classList.remove('dragging');railway=null;geometry=null;reset();$('main').hidden=true;$('map').replaceChildren();updateControls();$('title').textContent='Railway Programming';$('error').hidden=true;
 }
 function effectiveTheme(){const value=$('theme').value;return value==='auto'?(document.body.classList.contains('vscode-light')||document.body.classList.contains('vscode-high-contrast-light')?'light':document.body.classList.contains('vscode-dark')||document.body.classList.contains('vscode-high-contrast')?'dark':matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):value;}
 function paint(){document.body.dataset.theme=effectiveTheme();if(railway&&geometry){const current=state();mount($('map'),scene(geometry,frameFromTrace(railway.initial(),trace,at,railway.signals(current),witness),effectiveTheme()));}}
 function renderMap(){geometry=buildGeometry(railway.model);}
 function show(){
  const current=state(),step=at?trace[at-1]:null,signals=railway.signals(current);paint();
  const eventName=id=>displayEvent(railway.model,id),stationName=id=>displayStation(railway.model,id);
  $('step').textContent=at+' / '+trace.length+' · '+(step?step.status:'initial');
  $('current-station').textContent='Станция: '+stationName(current.station);
  $('current-event').textContent='Событие: '+(step?eventName(step.event):'—');
  $('state').textContent=JSON.stringify({station:current.station,data:current.data,event:step?.event??null,track:step?.track??null,tracks:step?.tracks??[],effects:step?.effects??[]},null,2);
  $('signals').replaceChildren(...signals.map(s=>html('li',(s.green?'🟢 ':s.ambiguous?'🔴 Неоднозначно: ':'🔴 ')+eventName(s.event)+' → '+stationName(s.to)+' ['+s.track+']')));
  $('trace').replaceChildren(...trace.map((s,i)=>{const li=html('li',(i+1)+'. '+eventName(s.event)+' · '+s.status+' · '+stationName(s.from)+' → '+stationName(s.to)+(s.track?' ['+s.track+']':'')+(s.tracks?.length?' ['+s.tracks.join(', ')+']':''));if(i+1===at)li.setAttribute('aria-current','step');return li;}));
  $('prev').disabled=at===0;$('next').disabled=at===trace.length;
  $('dispatch').disabled=at!==trace.length||trace.length>=MAX_TRACE||!$('event').value||!!witness;
  $('status').textContent=(trace.length>=MAX_TRACE?'Достигнут предел трассы ('+MAX_TRACE+'). ':'')+(witness?'Контрпример: '+witness.type+'; «Сначала» возвращает обычный режим.':'Модель готова. События выполняются только по кнопке.');
 }
 function check(){
  report=railway.check({limit:CHECK_LIMIT});$('analysis').hidden=false;
  $('report').textContent=report.status+' · '+(report.complete?'Обход завершён':'Неполный обход (лимит '+CHECK_LIMIT+')')+' · '+report.states+' конфигураций · '+report.edges+' разрешённых переходов · '+report.findings.length+' находок'+(report.unreachable===null?'':'; недостижимые станции: '+(report.unreachable.map(id=>displayStation(railway.model,id)).join(', ')||'нет'))+'. Не является доказательством завершения при любом расписании или корректности внешних эффектов.';
  $('findings').replaceChildren(...report.findings.slice(0,MAX_FINDINGS).map(f=>{
   const li=html('li',f.type+(f.name?' · '+f.name:'')+(f.state?' · '+displayStation(railway.model,f.state.station):''));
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
 $('theme').onchange=paint;new MutationObserver(paint).observe(document.body,{attributes:true,attributeFilter:['class']});matchMedia('(prefers-color-scheme: light)').addEventListener('change',paint);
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
 $('svg').onclick=()=>{
  if($('svg').disabled)return;
  const witnessIndex=witness?report?.findings.findIndex(f=>JSON.stringify(f)===JSON.stringify(witness)):-1;
  if(witness&&!(witnessIndex>=0)){$('status').textContent='Сначала повторно выберите контрпример.';return;}
  const requestId=++svgId;svgExporting=true;$('svg').dataset.exportId=String(requestId);$('svg').dataset.exportState='saving';updateControls();$('status').textContent='Сохранение SVG…';
  api.postMessage({type:'saveSvg',requestId,revision,events:trace.map(s=>s.event),at,witnessIndex:witness?witnessIndex:null,theme:effectiveTheme()});
 };
 window.addEventListener('message',({data:m})=>{
  if(m?.type==='svgSaved'){if(svgExporting&&m.requestId===svgId){svgExporting=false;$('svg').dataset.exportState=m.ok?'saved':m.cancelled?'cancelled':'error';updateControls();$('status').textContent=m.ok?'SVG сохранён':m.cancelled?'Сохранение отменено':'SVG: '+(m.error||'Ошибка сохранения');}return;}
  if(m?.type==='pngSaved'){finishPng(m.requestId,m.ok?'saved':m.cancelled?'cancelled':'error',m.ok?'PNG сохранён':m.cancelled?'Сохранение отменено':'PNG: '+(m.error||'Ошибка сохранения'));return;}
  if(!m||!Number.isSafeInteger(m.revision)||m.revision<revision)return;
  if(m.type==='rp-loading'&&m.revision>revision){revision=m.revision;loaded=false;clear();$('status').textContent='Обновление…';return;}
  if(m.type!=='rp-document'||m.revision===revision&&loaded)return;
  revision=m.revision;loaded=true;clear();
  try{
   if(m.error)throw Error(m.error);railway=parseRailway(m.source);$('title').textContent=railway.model.name;
   const events=[...new Set(railway.model.tracks.map(t=>t.on))].sort();
   $('event').replaceChildren(...events.map(e=>{const option=html('option',displayEvent(railway.model,e));option.value=e;return option;}));
   renderMap();$('main').hidden=false;resizeSheet();updateControls();show();if(autoFit)fit();else{viewport.scrollLeft=savedScroll.x;viewport.scrollTop=savedScroll.y;}
  }catch(e){clear();$('error').hidden=false;$('error').textContent=String(e.message).slice(0,300);$('status').textContent='Модель не поддерживается';}
 });
 api.postMessage({type:'ready'});
})();
