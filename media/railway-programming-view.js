'use strict';
(()=>{
 const $=id=>document.getElementById('rp-'+id), api=acquireVsCodeApi(),NS='http://www.w3.org/2000/svg';
 const {parseRailway}=window.RailwayProgramming,{buildGeometry,frameFromTrace,scene,mount}=window.RailwayDiagram;
 const MAX_TRACE=512,CHECK_LIMIT=256,MAX_FINDINGS=40;
 let revision=-1,loaded=false,railway=null,trace=[],at=0,witness=null,report=null,geometry=null,exporting=false,pngId=0,svgExporting=false,svgId=0;
 const html=(tag,label)=>{const e=document.createElement(tag);e.textContent=label;return e;};
 const state=()=>at?trace[at-1].next:railway.initial();
 function updateControls(){$('png').disabled=exporting||svgExporting||!railway;$('svg').disabled=exporting||svgExporting||!railway;$('open-source').disabled=!loaded;}
 function finishPng(id,status,text){
  if(!exporting||id!==pngId)return;
  exporting=false;$('png').dataset.exportState=status;updateControls();$('status').textContent=text;
 }
 function reset(clearReport=true){
  trace=[];at=0;witness=null;
  if(clearReport){report=null;$('analysis').hidden=true;$('findings').replaceChildren();}
 }
 function clear(){
  railway=null;geometry=null;reset();$('main').hidden=true;$('map').replaceChildren();updateControls();$('title').textContent='Railway Programming';$('error').hidden=true;
 }
 function effectiveTheme(){const value=$('theme').value;return value==='auto'?(document.body.classList.contains('vscode-light')||document.body.classList.contains('vscode-high-contrast-light')?'light':document.body.classList.contains('vscode-dark')||document.body.classList.contains('vscode-high-contrast')?'dark':matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):value;}
 function paint(){document.body.dataset.theme=effectiveTheme();if(railway&&geometry){const current=state();mount($('map'),scene(geometry,frameFromTrace(railway.initial(),trace,at,railway.signals(current),witness),effectiveTheme()));}}
 function renderMap(){geometry=buildGeometry(railway.model);}
 function show(){
  const current=state(),step=at?trace[at-1]:null,signals=railway.signals(current);paint();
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
   $('event').replaceChildren(...events.map(e=>{const option=html('option',e);option.value=e;return option;}));
   renderMap();$('main').hidden=false;updateControls();show();
  }catch(e){clear();$('error').hidden=false;$('error').textContent=String(e.message).slice(0,300);$('status').textContent='Модель не поддерживается';}
 });
 api.postMessage({type:'ready'});
})();
