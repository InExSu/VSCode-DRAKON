'use strict';
// Real Chromium + exact extension Webview markup, local resource routing.
// VS Code host API is simulated; the editor and native host aren't installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseDiagram} = require('../src/diagram');
const {parse:parseRailway}=require('../src/railway-graph');
const {makeHtml}=require('../src/html');
const {resolveHierarchy}=require('../src/hierarchy');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=path.resolve(__dirname,'..');
const fixture=f=>fs.readFileSync(path.join(__dirname,'fixtures',f+'.drakon'),'utf8');
const ORIGIN='https://drakon-preview.invalid';
const cspSource="'self'";
const html=makeHtml({asWebviewUri:f=>f,cspSource}, ORIGIN+'/media','drakon-local-browser-test',(p,f)=>p+'/'+f);
const heads=['minimal','choice-and-loop','silhouette','select','parallel-and-timer','Orders','Dispatch'];
async function checkPetri(browser,checked){
 const {makePetriHtml}=require('../src/petri-preview'),view=makePetriHtml({asWebviewUri:f=>f,cspSource},ORIGIN+'/media','petri-test',(p,f)=>p+'/'+f);
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[],unexpected=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('**/*',async r=>{
   const url=r.request().url();if(url===ORIGIN+'/petri')return r.fulfill({contentType:'text/html',body:view});
   for(const f of ['petri-model.js','petri-view.js','petri.css'])if(url===ORIGIN+'/media/'+f)return r.fulfill({contentType:f.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(path.join(root,'media',f))});
   unexpected.push(url);return r.abort();
  });
  await page.addInitScript(()=>{window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});window.animated=[];new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1&&n.classList.contains('moving-token'))animated.push(n.dataset.value);}).observe(document,{childList:true,subtree:true});});
  await page.goto(ORIGIN+'/petri');assert.deepEqual(await page.evaluate(()=>messages),[{type:'ready'}]);
  const source=fs.readFileSync(path.join(__dirname,'fixtures/order.petri.json'),'utf8');
  async function send(revision,sourceText){await page.evaluate(d=>window.postMessage(d,'*'),{type:'petri-document',revision,source:sourceText});}
  await send(1,source);await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='ready');
  const choice=page.locator('#petri-choice'),step=page.locator('#petri-step'),play=page.locator('#petri-play');
  assert.equal(await choice.locator('option').count(),4);assert.equal(await page.locator('[data-binding="join:0"] .reason').textContent().then(s=>s.startsWith('Ожидание')),true);
  assert.equal(await page.locator('#petri-map [data-id="stock_free"] [data-count="2"]').count(),1);
  const tintA=await page.locator('#petri-map [data-token-color="Order"][data-token-value=\'"A"\']').first().getAttribute('fill'),tintB=await page.locator('#petri-map [data-token-color="Order"][data-token-value=\'"B"\']').first().getAttribute('fill');
  assert.notEqual(tintA,tintB);
  const falseConnections=await page.locator('#petri-map').evaluate(svg=>{
   const nodes=[...svg.querySelectorAll('g[data-id]')].map(g=>({id:g.dataset.id,x:g.transform.baseVal.getItem(0).matrix.e,y:g.transform.baseVal.getItem(0).matrix.f,place:!!g.querySelector('.place')}));
   const failures=[];
   for(const arc of svg.querySelectorAll('.arc'))for(let d=0;d<arc.getTotalLength();d+=4){const p=arc.getPointAtLength(d);for(const n of nodes)if(n.id!==arc.dataset.from&&n.id!==arc.dataset.to&&(n.place?Math.hypot(p.x-n.x,p.y-n.y)<35:Math.abs(p.x-n.x)<12&&Math.abs(p.y-n.y)<32))failures.push([arc.dataset.arc,n.id]);}
   return failures;
  });assert.deepEqual(falseConnections,[],'no neutral arc crosses an unrelated place/transition body');

  if(process.env.PETRI_SCREENSHOT)await page.screenshot({path:process.env.PETRI_SCREENSHOT+'-initial.png'});
  await choice.selectOption('pay_b:1');await step.click();
  await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.steps==='1'&&!document.querySelector('#petri-step').disabled);
  assert.match(await page.locator('[data-place="paid"]').textContent(),/Order: B ×1/);
  assert.equal(await page.locator('[data-place="reserved"] .token-value').count(),0);
  assert.ok((await page.evaluate(()=>animated)).includes('"B"'));
  if(process.env.PETRI_SCREENSHOT)await page.screenshot({path:process.env.PETRI_SCREENSHOT+'-step.png'});
  await page.locator('#petri-theme').selectOption('dark');
  assert.equal(await page.locator('#petri-map [data-id="paid"] [data-token-value]').getAttribute('fill'),tintB);
  await page.locator('#petri-reset').click();await choice.selectOption('pay_b:1');
  // Reproduce the failed release boundary exactly: a manual step commits
  // but movement markers have not finished. A single Play click must be
  // accepted even in that event turn, then continue from that marking.
  const queued=await page.evaluate(()=>{
   const step=document.querySelector('#petri-step'),play=document.querySelector('#petri-play'),s=document.querySelector('#petri-status');
   step.click();const before={steps:Number(s.dataset.steps),stepDisabled:step.disabled,playDisabled:play.disabled};
   play.click();return {before,steps:Number(s.dataset.steps),playing:play.getAttribute('aria-pressed')==='true'};
  });
  assert.deepEqual(queued,{before:{steps:1,stepDisabled:true,playDisabled:false},steps:1,playing:true});
  await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='completed');
  assert.equal(await page.locator('#petri-status').getAttribute('data-steps'),'6');
  await page.locator('#petri-reset').click();await choice.selectOption('reserve:0');
  // Start then pause in the same browser event turn: this proves exactly
  // one atomic firing was committed, regardless of animation duration.
  await page.evaluate(()=>{const b=document.querySelector('#petri-play');b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.steps==='1'&&!document.querySelector('#petri-step').disabled);
  assert.equal(await play.textContent(),'Пуск');assert.match(await page.locator('[data-place="reserved"]').textContent(),/Order: A ×1/);
  // Electron can suspend paint frames for an occluded webview. Playback
  // must still terminate without relying on decorative requestAnimationFrame.
  await page.evaluate(()=>{window.savedPetriRAF=window.requestAnimationFrame;window.requestAnimationFrame=()=>0;});
  await play.click();await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='completed');
  await page.waitForFunction(()=>!document.querySelectorAll('.moving-token').length);
  await page.evaluate(()=>{window.requestAnimationFrame=window.savedPetriRAF;});
  assert.equal(await page.locator('#petri-status').getAttribute('data-steps'),'6');assert.match(await page.locator('[data-place="done"]').textContent(),/Order: A ×1.*Order: B ×1/);
  assert.equal(await page.locator('#petri-source').textContent(),source);assert.ok(await step.isDisabled());
  await send(2,source);await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.steps==='0');
  await send(1,'bad stale');assert.equal(await page.locator('#petri-status').getAttribute('data-state'),'ready');
  await send(3,'{"type":"concurrent"}');await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='unknown');
  assert.equal(await page.locator('#petri-map [data-id]').count(),0);assert.ok(await step.isDisabled());
  await send(4,source.replace('Два заказа: склад и оплата','<script>alert(1)</script>'));await page.waitForFunction(()=>document.querySelector('#petri-title').textContent==='<script>alert(1)</script>');
  assert.equal(await page.locator('#petri-title script').count(),0);
  assert.deepEqual(await page.evaluate(()=>messages),[{type:'ready'}]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  checked('Actual Petri editor: typed token colours, chosen binding animation, atomic pause/play, exact final, reset/revision and fail closed, no external requests');
 }finally{await page.close();}
}
async function checkRailwayProgramming(browser,checked){
 const {makeRailwayProgrammingHtml}=require('../src/railway-programming-preview'),view=makeRailwayProgrammingHtml({asWebviewUri:f=>f,cspSource},ORIGIN+'/media','rp-test',(p,f)=>p+'/'+f);
 const engine=require('../media/railway-programming-engine'),source=fs.readFileSync(path.join(root,'examples/order.railway'),'utf8'),reference=engine.parseRailway(source);
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[],unexpected=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('**/*',r=>{
   const url=r.request().url();if(url===ORIGIN+'/rp')return r.fulfill({contentType:'text/html',body:view});
   for(const f of ['railway-programming-engine.js','railway-programming-diagram.js','railway-programming-view.js','railway-programming.css','railway-layout.js','railway-raster.js'])if(url===ORIGIN+'/media/'+f)return r.fulfill({contentType:f.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(path.join(root,'media',f))});
   unexpected.push(url);return r.abort();
  });
  await page.addInitScript(()=>{window.hostMessages=[];window.acquireVsCodeApi=()=>({postMessage:m=>hostMessages.push(m)});});
  await page.goto(ORIGIN+'/rp');assert.deepEqual(await page.evaluate(()=>hostMessages),[{type:'ready'}]);
  async function send(revision,text,type='rp-document'){await page.evaluate(m=>window.postMessage(m,'*'),{type,revision,source:text});}
  const evidence=async()=>JSON.parse(await page.locator('#rp-state').textContent());
  async function event(name){await page.locator('#rp-event').selectOption(name);await page.locator('#rp-dispatch').click();}
  await send(1,source);await page.waitForFunction(()=>!document.querySelector('#rp-main').hidden);
  assert.equal(await page.locator('[data-track="reserve"]').getAttribute('data-signal'),'green');
  assert.equal(await page.locator('[data-track="finish"]').getAttribute('data-signal'),'inactive');
  let state=reference.initial();
  for(const name of ['finish','reserve','paid','finish','cancel']){
   const expect=reference.dispatch(state,name);state=expect.next;await event(name);
   const observed=await evidence();assert.deepEqual({station:observed.station,data:observed.data},state);assert.deepEqual(observed.effects,expect.effects);assert.equal(observed.track,expect.track??null);assert.match(await page.locator('#rp-step').textContent(),new RegExp(expect.status));
  }
  assert.equal(await page.locator('.rp-track.visited').count(),3);await page.locator('#rp-prev').click();assert.ok(await page.locator('#rp-dispatch').isDisabled());await page.locator('#rp-next').click();
  await page.locator('#rp-check').click();assert.match(await page.locator('#rp-report').textContent(),/^pass.*5 конфигураций/);await page.locator('#rp-clear').click();assert.equal((await evidence()).station,'end');
  let lastId=0;
  async function exportRp(){
   const before=await page.evaluate(()=>hostMessages.length);await page.locator('#rp-png').click();
   await page.waitForFunction(n=>hostMessages.length===n+1,before);
   const m=await page.evaluate(()=>hostMessages.at(-1));assert.equal(m.type,'savePng');assert.equal(m.view,'railway-programming');assert.equal(m.requestId,++lastId);
   const bytes=require('../src/png').decodePng(m.data);
   const info=await page.evaluate(async data=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,colors={};
    for(let i=0;i<rgba.length;i+=4){const k=rgba[i]+','+rgba[i+1]+','+rgba[i+2];colors[k]=(colors[k]||0)+1;}
    return {w:canvas.width,h:canvas.height,colors};
   },m.data);
   assert.equal(info.w,bytes.readUInt32BE(16));assert.equal(info.h,bytes.readUInt32BE(20));
   await page.evaluate(id=>window.postMessage({type:'pngSaved',requestId:id,ok:true},'*'),m.requestId-1);assert.ok(await page.locator('#rp-png').isDisabled());
   await page.evaluate(id=>window.postMessage({type:'pngSaved',requestId:id,ok:true},'*'),m.requestId);
   await page.waitForFunction(id=>document.querySelector('#rp-png').dataset.exportState==='saved'&&+document.querySelector('#rp-png').dataset.exportId===id,m.requestId);
   return {bytes,info};
  }
  await page.locator('#rp-theme').selectOption('dark');assert.equal(await page.locator('[data-station=depot] [data-symbol=station]').count(),1);assert.equal(await page.locator('[data-symbol=action]').count(),0);assert.ok(await page.locator('[data-symbol=function]').count()>0);const full=await exportRp();
  assert.ok(full.info.colors['255,220,108']>10,'current station gold pixels');
  assert.deepEqual([full.info.w,full.info.h],(await page.locator('#rp-map').getAttribute('viewBox')).split(' ').slice(2).map(Number));assert.ok(full.info.colors['114,188,255']>10,'visited blue pixels');
  assert.ok(full.info.colors['14,26,33']>1000,'dark background');
  await page.setViewportSize({width:520,height:700});
  const hint=await page.locator('#rp-mouse-hint').boundingBox(),dispatchHeading=await page.locator('aside h2').boundingBox();assert.ok(hint.y+hint.height<=dispatchHeading.y,'mouse hint above dispatcher at narrow width');assert.equal(await page.locator('aside').getByText(/Ctrl\+колесо/).count(),0);
  const zoom=()=>page.locator('#rp-zoom-reset').textContent(),viewMetrics=()=>page.locator('.rp-map').evaluate(e=>({x:e.scrollLeft,y:e.scrollTop,w:e.clientWidth,h:e.clientHeight,sw:e.scrollWidth,sh:e.scrollHeight,box:document.querySelector('#rp-map').getAttribute('viewBox')}));
  const beforeZoom=await evidence(),canonicalBox=(await viewMetrics()).box;
  assert.equal(await zoom(),'100%');await page.locator('#rp-zoom-plus').click();assert.equal(await zoom(),'125%');await page.locator('#rp-zoom-plus').click();assert.equal(await zoom(),'156%');await page.locator('#rp-zoom-plus').click();assert.equal(await zoom(),'195%');
  await page.locator('.rp-map').evaluate(e=>{e.scrollLeft=120;e.scrollTop=60;});const initialPan=await viewMetrics();
  await page.locator('#rp-prev').click();await page.locator('#rp-next').click();assert.deepEqual(await evidence(),beforeZoom);assert.equal(await zoom(),'195%');assert.deepEqual(await viewMetrics(),initialPan,'step rerender preserves viewport');
  await page.locator('#rp-theme').selectOption('light');await page.locator('#rp-theme').selectOption('dark');assert.deepEqual(await viewMetrics(),initialPan);
  const rect=await page.locator('.rp-map').boundingBox();await page.mouse.move(rect.x+180,rect.y+100);await page.mouse.down();await page.mouse.move(rect.x+130,rect.y+70,{steps:5});await page.mouse.up();const dragged=await viewMetrics();assert.ok(dragged.x>initialPan.x&&dragged.y>initialPan.y,'drag pans in both axes');
  await page.mouse.wheel(0,60);await page.waitForFunction(()=>document.querySelector('#rp-zoom-reset').textContent==='150%');const scrolledDown=await viewMetrics();assert.equal((await viewMetrics()).box,canonicalBox);
  await page.keyboard.down('Shift');await page.mouse.wheel(0,60);await page.keyboard.up('Shift');const scrolledRight=await viewMetrics();assert.ok(scrolledRight.x>scrolledDown.x);assert.equal(await zoom(),'150%');
  await page.keyboard.down('Control');await page.mouse.wheel(0,-60);await page.keyboard.up('Control');await page.waitForFunction(()=>document.querySelector('#rp-zoom-reset').textContent==='200%');
  // Small trackpad deltas accumulate into one level; aside wheel does not zoom.
  await page.locator('.rp-map').evaluate(e=>{for(let i=0;i<4;i++)e.dispatchEvent(new WheelEvent('wheel',{deltaY:-6,bubbles:true,cancelable:true}));});assert.equal(await zoom(),'250%');
  await page.locator('.rp-map').evaluate(e=>e.dispatchEvent(new WheelEvent('wheel',{deltaY:60,bubbles:true,cancelable:true})));assert.equal(await zoom(),'200%');
  const aside=await page.locator('aside').boundingBox();await page.mouse.move(aside.x+20,aside.y+30);await page.mouse.wheel(0,100);assert.equal(await zoom(),'200%');
  const scrolled=await exportRp();assert.ok(scrolled.info.w>520&&scrolled.bytes.equals(full.bytes),'full map PNG is independent of viewport scroll and zoom');
  await page.locator('#rp-zoom-minus').click();assert.equal(await zoom(),'160%');await page.locator('#rp-zoom-reset').click();assert.equal(await zoom(),'100%');await page.locator('#rp-zoom-fit').click();assert.ok(parseInt(await zoom(),10)<100);
  assert.equal((await viewMetrics()).box,canonicalBox);assert.deepEqual(await evidence(),beforeZoom);
  await page.setViewportSize({width:1500,height:900});await page.waitForFunction(()=>{const e=document.querySelector('.rp-map'),box=document.querySelector('#rp-map').viewBox.baseVal,z=Math.max(2500,Math.min(10000,Math.round(10000*Math.min((e.clientWidth-40)/box.width,(e.clientHeight-40)/box.height))));return document.querySelector('#rp-zoom-reset').textContent===Math.round(z/100)+'%';});
  console.log('RP fit wide',await zoom(),JSON.stringify(await viewMetrics()));await page.locator('#rp-zoom-reset').click();assert.equal(await zoom(),'100%');
  checked('Railway Programming native-style +/-/100%/Fit, plain/Ctrl-wheel zoom, small trackpad accumulation, Shift-wheel horizontal, drag and step/theme/resize preservation');
  await page.setViewportSize({width:1500,height:900});
  const preserved=await evidence();await page.locator('#rp-open-source').click();assert.deepEqual(await page.evaluate(()=>hostMessages.at(-1)),{type:'openSource',revision:1});assert.deepEqual(await evidence(),preserved);
  checked('Railway Programming PNG captures complete current map and state independent of viewport; source button selects same revision');
  checked('Executable railway uses actual dispatcher for moved/blocked events, exact effects, replay, and complete check');
  const modified=JSON.parse(source);modified.tracks.push({id:'bad',from:'reserved',to:'end',on:'skip'});modified.tracks.push({id:'duplicateRoute',from:'reserved',to:'cancelled',on:'paid'});
  await send(2,JSON.stringify(modified));await page.waitForFunction(()=>document.querySelector('#rp-map [data-track="bad"]'));
  assert.equal((await evidence()).station,'depot');await event('reserve');
  assert.equal(await page.locator('[data-track="paid"]').getAttribute('data-signal'),'ambiguous');assert.equal(await page.locator('[data-track="duplicateRoute"]').getAttribute('data-signal'),'ambiguous');
  assert.notEqual(await page.locator('[data-track="duplicateRoute"] path').first().getAttribute('d'),await page.locator('[data-track="cancelReserved"] path').first().getAttribute('d'));
  // Check actual SVG bounding rectangles, not a text-width heuristic.
  const collisions=await page.locator('#rp-map').evaluate(map=>{
   const stations=[...map.querySelectorAll('.rp-station > rect')].map(e=>e.getBoundingClientRect()),labels=[...map.querySelectorAll('.rp-label,.rp-symbol:not(.rp-station .rp-symbol),.rp-signal')];
   const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
   return labels.filter(e=>stations.some(r=>overlaps(r,e.getBoundingClientRect()))).map(e=>[e.closest('[data-track]')?.dataset.track,e.textContent,e.getAttribute('data-symbol')]);
  });assert.deepEqual(collisions,[],'real glyphs, signals and labels clear station bodies');
  if(process.env.RP_SIGNAL_SCREENSHOT)await page.screenshot({path:process.env.RP_SIGNAL_SCREENSHOT});
  await event('paid');assert.match(await page.locator('#rp-step').textContent(),/ambiguous/);assert.equal((await evidence()).station,'reserved');assert.deepEqual((await evidence()).effects,[]);
  await page.locator('#rp-check').click();assert.match(await page.locator('#rp-report').textContent(),/^violation/);
  const forbidden=page.locator('#rp-findings li').filter({hasText:'forbidden · unpaidFinish'});await forbidden.getByRole('button',{name:'Показать контрпример'}).click();
  assert.equal((await evidence()).station,'depot');assert.deepEqual(await page.locator('.rp-track.witness').evaluateAll(es=>es.map(e=>e.dataset.track)),['reserve','bad']);assert.equal(await page.locator('.rp-station.failure').getAttribute('data-station'),'end');
  await page.locator('#rp-next').click();await page.locator('#rp-next').click();assert.equal((await evidence()).station,'end');assert.equal((await evidence()).data.paid,false);
  await page.locator('#rp-theme').selectOption('light');const witnessPng=await exportRp();assert.ok(witnessPng.info.colors['132,28,175']>10,'witness purple preserved');assert.ok(witnessPng.info.colors['234,241,239']>1000,'light background');
  assert.ok(await page.locator('#rp-map [data-symbol="station"]').count()>0);assert.ok(await page.locator('#rp-map [data-role="decision"] [data-symbol="station"]').count()>0);assert.ok(await page.locator('#rp-map [data-role="terminal"] [data-symbol="station"]').count()>0);assert.ok(await page.locator('#rp-map [data-guarded="true"]').count()>0);assert.ok(await page.locator('#rp-map [data-symbol="function"]').count()>0);assert.equal(await page.locator('#rp-map [data-symbol="action"]').count(),0);assert.match(await page.locator('[data-station=reserved] title').textContent(),/Развилка:/);assert.match(await page.locator('[data-track=reserve] title').textContent(),/effect: reserveStock/);
  await page.locator('#rp-svg').click();const svgRequest=await page.evaluate(()=>hostMessages.at(-1));assert.equal(svgRequest.type,'saveSvg');assert.equal(svgRequest.at,2);assert.equal(svgRequest.theme,'light');
  const svgText=require('../src/railway-programming-preview').buildSvgFrame(JSON.stringify(modified),svgRequest).toString();
  assert.equal(await page.locator('#rp-map').evaluate((live,text)=>{
    const expected=new DOMParser().parseFromString(text,'image/svg+xml').documentElement;
    const norm=e=>[e.localName,[...e.attributes].filter(a=>!['id','xmlns'].includes(a.name)).map(a=>[a.name,a.value]).sort(),e.children.length?[...e.children].map(norm):e.textContent];
    return JSON.stringify(norm(live))===JSON.stringify(norm(expected));
  },svgText),true,'full SVG snapshot is exactly the visible scene including model checker witness, icons, state and paths');
  assert.deepEqual([witnessPng.info.w,witnessPng.info.h],(await page.locator('#rp-map').getAttribute('viewBox')).split(' ').slice(2).map(Number));
  await page.evaluate(id=>window.postMessage({type:'svgSaved',requestId:id,ok:true},'*'),svgRequest.requestId);
  await page.waitForFunction(()=>document.querySelector('#rp-svg').dataset.exportState==='saved');
  if(process.env.RP_SCREENSHOT){await page.locator('aside').evaluate(e=>{e.scrollTop=0;});await page.screenshot({path:process.env.RP_SCREENSHOT});}
  await send(3,null,'rp-loading');await page.waitForFunction(()=>document.querySelector('#rp-main').hidden);await send(2,source);assert.ok(await page.locator('#rp-main').isHidden());
  await send(3,source);await page.waitForFunction(()=>!document.querySelector('#rp-main').hidden);assert.equal((await evidence()).station,'depot');assert.equal(await page.locator('.rp-track.witness').count(),0);
  await send(4,'{"version":1,"version":1}');await page.waitForFunction(()=>!document.querySelector('#rp-error').hidden);assert.match(await page.locator('#rp-error').textContent(),/Duplicate JSON key/);
  const hostile=JSON.parse(source);hostile.name='<img src=x onerror=alert(1)>';hostile.stations[0].label='<script>alert(1)</script>';
  await send(5,JSON.stringify(hostile));await page.waitForFunction(()=>document.querySelector('#rp-title').textContent.includes('<img'));assert.equal(await page.locator('img').count(),0);assert.equal(await page.locator('#rp-title').textContent(),hostile.name);
  // Author-provided labels, with exact event IDs as <option value> and
  // raw evidence; old unlabeled files continue to show their IDs.
  const labeled=JSON.parse(fs.readFileSync(path.join(root,'examples/order-labeled.ru.railway'),'utf8'));
  await send(6,JSON.stringify(labeled));await page.waitForFunction(()=>document.querySelector('#rp-event option[value=reserve]')?.textContent.includes('Зарезервировать товар'));
  assert.equal(await page.locator('#rp-event option[value=reserve]').textContent(),'Зарезервировать товар [reserve]');
  assert.match(await page.locator('#rp-signals').textContent(),/Зарезервировать товар \[reserve\].*Товар зарезервирован \[reserved\]/);
  await event('reserve');assert.equal((await evidence()).event,'reserve');assert.equal((await evidence()).station,'reserved');
  assert.match(await page.locator('#rp-current-station').textContent(),/Товар зарезервирован \[reserved\]/);assert.match(await page.locator('#rp-current-event').textContent(),/Зарезервировать товар \[reserve\]/);
  assert.match(await page.locator('#rp-trace').textContent(),/Зарезервировать товар.*Депо: новый заказ.*Товар зарезервирован/);
  assert.match(await page.locator('[data-track=reserve] title').textContent(),/Зарезервировать товар .*reserve/);assert.equal(await page.locator('[data-station=reserved] [data-symbol=station]').count(),1);assert.equal(await page.locator('[data-symbol=action]').count(),0);assert.ok(await page.locator('[data-symbol=function]').count()>0);
  const mutatedLabels=structuredClone(labeled);mutatedLabels.tracks.push({id:'bad',from:'reserved',to:'end',on:'skip'});mutatedLabels.eventLabels.skip='Пропустить оплату';
  await send(7,JSON.stringify(mutatedLabels));await page.waitForFunction(()=>document.querySelector('#rp-event option[value=skip]')?.textContent.includes('Пропустить оплату'));await page.locator('#rp-check').click();
  const labeledFinding=page.locator('#rp-findings li').filter({hasText:'unpaidFinish'});assert.match(await labeledFinding.textContent(),/Заказ завершён \[end\]/);
  await labeledFinding.getByRole('button',{name:'Показать контрпример'}).click();await page.locator('#rp-next').click();await page.locator('#rp-next').click();assert.match(await page.locator('#rp-current-event').textContent(),/Пропустить оплату \[skip\]/);assert.equal((await evidence()).event,'skip');assert.equal((await evidence()).data.paid,false);
  if(process.env.RP_LABEL_SCREENSHOT){await page.locator('aside').evaluate(e=>{e.scrollTop=0;});await page.screenshot({path:process.env.RP_LABEL_SCREENSHOT});}
  const english=fs.readFileSync(path.join(root,'examples/order-labeled.en.railway'),'utf8');await send(8,english);await page.waitForFunction(()=>document.querySelector('#rp-event option[value=reserve]')?.textContent==='Reserve stock [reserve]');assert.match(await page.locator('#rp-current-station').textContent(),/New order \[depot\]/);
  labeled.eventLabels.reserve='<img src=x onerror=alert(1)>';await send(9,JSON.stringify(labeled));await page.waitForFunction(()=>document.querySelector('#rp-event option[value=reserve]')?.textContent.includes('<img'));assert.equal(await page.locator('img').count(),0);
  await send(10,source);await page.waitForFunction(()=>document.querySelector('#rp-event option[value=reserve]')?.textContent==='reserve');
  checked('Railway authored RU/EN display labels in dropdown, signals, state, traces, witness and map; exact model IDs, legacy fallback and inert text');
  assert.deepEqual(await page.evaluate(()=>hostMessages.map(m=>m.type)),['ready','savePng','savePng','openSource','savePng','saveSvg']);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  checked('Executable railway exact counterexample replay and track IDs, ambiguous red signals, parallel tracks, revision reset, invalid/injection safety and no host writes');
 }finally{await page.close();}
}
async function run(){
  const browser=await chromium.launch({
    executablePath:process.env.CHROME_BIN||undefined,headless:true,args:['--no-sandbox']
  });
  const page=await browser.newPage({viewport:{width:1360,height:900}});
  const unexpected=[],requested=[],errors=[],violations=[];
  let checks=0;
  const checked=(label)=>{checks++;console.log('OK',label);};
  try {
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error') violations.push(m.text());});
    await page.route('**/*',async route=>{
      const url=route.request().url();requested.push(url);
      if (url===ORIGIN+'/') return route.fulfill({contentType:'text/html',body:html});
      const files={
        '/media/vendor/drakonwidget.js':'media/vendor/drakonwidget.js',
        '/media/preview.js':'media/preview.js','/media/diagram-folds.js':'media/diagram-folds.js','/media/state-colors.js':'media/state-colors.js',
        '/media/preview.css':'media/preview.css',
        '/media/railway.css':'media/railway.css','/media/railway-layout.js':'media/railway-layout.js','/media/railway-raster.js':'media/railway-raster.js','/media/railway-view.js':'media/railway-view.js','/media/petri.css':'media/petri.css','/media/petri-model.js':'media/petri-model.js','/media/petri-view.js':'media/petri-view.js'
      };
      const p=url.startsWith(ORIGIN)?files[url.slice(ORIGIN.length)]:null;
      if (p) return route.fulfill({contentType:p.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(path.join(root,p))});
      unexpected.push(url);return route.abort();
    });
    await page.addInitScript(()=>{
      window.hostMessages=[];
      // In the hierarchy test, deliberately hold the root resize callback
      // so the old paint and the new layout coexist before the next redraw.
      const NativeResizeObserver=window.ResizeObserver;
      window.ResizeObserver=class extends NativeResizeObserver {
        constructor(cb){
          super((entries,observer)=>{
            if(window.delayRootResize&&entries.some(e=>e.target.id==='area')){
              window.delayObserved=true;
              setTimeout(()=>cb(entries,observer),250);
            }else cb(entries,observer);
          });
        }
      };
      window.renderedTexts=[];window.exportedTexts=[];window.canvasTextPoints=new WeakMap();
      window.rasterPaths=[];const NativePath2D=window.Path2D;
      window.Path2D=class extends NativePath2D{constructor(...args){super(...args);if(typeof args[0]==='string')window.rasterPaths.push(args[0]);}};
      window.acquireVsCodeApi=()=>({postMessage:m=>window.hostMessages.push(m)});
      const orig=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function(s,...args){
        window.renderedTexts.push(String(s));if(!this.canvas.isConnected&&this.canvas.width>100&&this.canvas.height>100)window.exportedTexts.push(String(s));
        const [x,y]=args,pt=this.getTransform().transformPoint({x,y:y-5});
        let points=window.canvasTextPoints.get(this.canvas);
        if(!points){points=new Map();window.canvasTextPoints.set(this.canvas,points);}
        points.set(String(s),{x:pt.x,y:pt.y,w:this.canvas.width,h:this.canvas.height});
        return orig.call(this,s,...args);
      };
      const stroke=CanvasRenderingContext2D.prototype.strokeText;
      CanvasRenderingContext2D.prototype.strokeText=function(s,...args){window.renderedTexts.push(String(s));return stroke.call(this,s,...args);};
      window.addEventListener('securitypolicyviolation',event=>{
        (window.cspViolations??=[]).push(event.violatedDirective+' '+event.blockedURI);
      });
    });
    await page.goto(ORIGIN+'/');
    await page.waitForFunction(()=>window.hostMessages.some(m=>m.type==='ready'));
    checked('Webview boots, sends ready');
    let rev=0;
    const send = doc=>page.evaluate(value=>window.postMessage(value,'*'),doc);
    const nativeOpens=[];
    async function nativeSource(machine=null){
      assert.ok(await page.locator('#json-view').isHidden(),'no duplicate native Source button');
      assert.ok(await page.locator('#source-text').isHidden(),'native source panel stays hidden');
      assert.ok(await page.locator('#open-native-source').isVisible());
      await page.locator('#open-native-source').click();
      const expected={type:'openSource',revision:rev,machine};nativeOpens.push(expected);
      assert.deepEqual(await page.evaluate(()=>window.hostMessages.at(-1)),expected);
    }

    async function show(name,data,expectText){
      const diagram=parseDiagram(data);
      await page.evaluate(()=>window.renderedTexts=[]);
      await send({type:'document',revision:++rev,diagram,sourceText:data});
      await page.waitForFunction(({name,count})=>document.getElementById('title').textContent===name &&
        document.getElementById('status').textContent===count+' иконок' &&
        document.getElementById('message').hidden,{name:diagram.name,count:Object.keys(diagram.items).length});
      try{await page.waitForFunction(()=>{const area=document.querySelector('#area'),canvas=area.querySelector('canvas'),rect=area.getBoundingClientRect();return canvas&&window.renderedTexts.length>0&&Math.abs(canvas.width-Math.floor(rect.width))<=1&&Math.abs(canvas.height-Math.floor(rect.height))<=1;});}catch(e){console.error('CANVAS_LAYOUT',await page.evaluate(()=>{const a=document.querySelector('#area'),c=a?.querySelector('canvas'),r=a.getBoundingClientRect(),cr=c?.getBoundingClientRect();return {area:[r.width,r.height],canvas:[c?.width,c?.height,cr?.width,cr?.height],viewport:document.querySelector('#viewport').className,visibility:a.className,source:document.querySelector('#title').textContent,window:[innerWidth,innerHeight],texts:window.renderedTexts.length,body:document.body.scrollHeight};}));throw e;}
      const texts=await page.evaluate(()=>window.renderedTexts.join(' '));
      if(!expectText) assert.match(texts,/[А-Яа-я]/u);
      if(expectText) assert.ok(texts.includes(expectText),JSON.stringify(texts.slice(0,250)));
      const canvas=await page.locator('#area canvas').first().evaluate(c=>({w:c.width,h:c.height,pixels:c.toDataURL().length}));
      assert.ok(canvas.w>800&&canvas.h>600&&canvas.pixels>10_000);
      checked('Native '+name+' — visible canvas and expected labels');
    }
    for (const [lang,kind,label] of [
      ['en','atm-withdrawal','Take the card'],['ru','atm-withdrawal','Принять карту'],
      ['en','sensor-polling','Open the measurement log'],['ru','sensor-polling','Открыть журнал измерений']
    ]) {
      const src=fixture('upstream/'+lang+'-'+kind);
      await show(lang+' '+kind,src,label);
      const data=JSON.parse(src);
      if(kind==='atm-withdrawal') {
        assert.ok(await page.locator('#warning').isHidden());
        assert.ok(await page.locator('#notes').isVisible());
        await page.locator('#notes summary').click();
        assert.ok((await page.locator('#notes-body').textContent()).includes(data.items.a1.hint));
        assert.ok((await page.locator('#notes-body').textContent()).includes(data.description));
        await page.locator('#notes summary').click();
      } else {
        assert.ok(await page.locator('#warning').isVisible());
        assert.match(await page.locator('#warning').textContent(),/Нет пути к завершению/);
      }
    }
    checked('Four exact upstream diagrams render; annotation and nontermination warning are visible');
    const sample=fixture('upstream/ru-sensor-polling');
    await show('semantic palette',sample,'Открыть журнал измерений');
    const canvasColors=()=>page.locator('#area canvas').first().evaluate(c=>{
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      const counts={};
      for(let i=0;i<pixels.length;i+=4) {
        const key=[pixels[i],pixels[i+1],pixels[i+2]].join(',');
        counts[key]=(counts[key]||0)+1;
      }
      return counts;
    });
    await page.locator('#theme').selectOption('light');
    await page.waitForFunction(()=>document.getElementById('area').dataset.theme==='light');
    await page.waitForTimeout(150);
    const light=await canvasColors();
    assert.ok(light['255,240,184']>50,'decision color visible');
    assert.ok(light['238,228,255']>50,'loop color visible');
    assert.ok(light['216,245,238']>50,'insertion color visible');
    await page.locator('#theme').selectOption('dark');
    await page.waitForFunction(()=>document.getElementById('area').dataset.theme==='dark');
    await page.waitForTimeout(150);
    const dark=await canvasColors();
    assert.ok(dark['102,82,22']>50,'dark decision color visible');
    assert.ok(dark['74,53,109']>50,'dark loop color visible');
    assert.ok(dark['28,81,72']>50,'dark insertion color visible');
    console.log('Connection pixel counts', light['51,73,91']||0, dark['192,206,219']||0);
    assert.ok(dark['192,206,219']>50,'light connecting lines visible on dark background');
    assert.ok(light['51,73,91']>50,'dark connecting lines visible on light background');
    await page.locator('#theme').selectOption('auto');
    await page.evaluate(()=>document.body.classList.add('vscode-dark'));
    await page.waitForFunction(()=>document.getElementById('area').dataset.theme==='dark');
    await page.evaluate(()=>{document.body.classList.remove('vscode-dark');document.body.classList.add('vscode-light');});
    await page.waitForFunction(()=>document.getElementById('area').dataset.theme==='light');
    await page.evaluate(()=>{document.body.classList.remove('vscode-light');document.body.classList.add('vscode-high-contrast');});
    await page.waitForFunction(()=>document.getElementById('area').dataset.theme==='dark');
    await page.waitForTimeout(150);
    assert.ok((await canvasColors())['192,206,219']>50,'light lines in high contrast dark theme');
    await page.evaluate(()=>{document.body.classList.remove('vscode-high-contrast');document.body.classList.add('vscode-high-contrast-light');});
    await page.waitForFunction(()=>document.getElementById('area').dataset.theme==='light');
    await page.waitForTimeout(150);
    assert.ok((await canvasColors())['51,73,91']>50,'dark lines in high contrast light theme');
    await page.evaluate(()=>{document.body.classList.remove('vscode-high-contrast-light');document.body.classList.add('vscode-light');});
    checked('Semantic groups and connecting lines visible on actual canvas in light/dark/high contrast; auto follows VS Code');
    const legacy=fixture('legacy-rich'),legacyDiagram=parseDiagram(legacy),legacyGraph=parseRailway(legacy,'.drakon');
    await show('legacy rich export',legacy,'Первый пункт');
    assert.ok(!(await page.evaluate(()=>window.renderedTexts.join(' '))).includes('<li>'));
    await send({type:'document',revision:++rev,diagram:legacyDiagram,sourceText:legacy,graph:legacyGraph});
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#railway-world .node'));
    assert.ok((await page.locator('#railway-world').textContent()).includes('Подготовка'));
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#area canvas'));
    checked('Legacy branch-zero title, formatted labels and structural railway render without HTML execution');
    if(process.env.PRIVATE_LEGACY_DIR){
      for(const file of fs.readdirSync(process.env.PRIVATE_LEGACY_DIR).filter(f=>f.endsWith('.drakon'))){
        const privateSource=fs.readFileSync(path.join(process.env.PRIVATE_LEGACY_DIR,file),'utf8'),diagram=parseDiagram(privateSource),graph=parseRailway(privateSource,'.drakon');
        await show('private legacy fixture',privateSource,diagram.items[Object.keys(diagram.items).find(k=>diagram.items[k].type==='action')]?.content?.split(' ')[0]||'');
        await send({type:'document',revision:++rev,diagram,sourceText:privateSource,graph});
        await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
        await page.waitForFunction(count=>document.querySelectorAll('#railway-world .node').length===count,graph.nodes.length);
        await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
      }
    }

    {const untitled=JSON.stringify({type:'drakon',id:'Untitled example.drakon',items:{
      a:{type:'branch',branchId:1,one:'b'},b:{type:'action',content:'<p>Neutral step</p>',one:'c',two:''},c:{type:'end'}}});
    await show('legacy file title fallback',untitled,'Neutral step');
    const invalid=JSON.stringify({type:'drakon',id:'Teaching example.drakon',items:{
      a:{type:'branch',branchId:1,one:'b'},b:{type:'question',flag1:1,one:'c',two:'missing'},c:{type:'end'},d:{type:'end'},e:{type:'rectangle',content:'<img src=x onerror=alert(1)>'}}});
    const diagnostic=require('../src/legacy-diagnostic').diagnostic(invalid,'Example rejected by strict parser');
    await send({type:'document',revision:++rev,error:'Example rejected by strict parser',sourceText:invalid,graph:diagnostic});
    await page.waitForFunction(()=>!document.querySelector('#railway-panel').hidden&&document.querySelectorAll('#railway-world .node').length===6);
    assert.match(await page.locator('#railway-summary').textContent(),/Учебный диагностический граф/);
    assert.ok(await page.locator('#logic-analysis').isDisabled());
    assert.ok(await page.locator('#petri-view').isDisabled());
    assert.equal(await page.locator('#railway-world img').count(),0);
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    assert.match(await page.locator('#message').textContent(),/учебный диагностический граф/);
    await show('strict preview restored',fixture('minimal'),'');
    checked('Untitled legacy title and diagnostic graph render; analysis/Petri disabled for unsupported teaching examples');}

    // Compare the unmodified upstream width rule and the opt-in rule with the
    // actual vendored renderer. Measured boxes, token positions and topology,
    // not screenshot similarity, are the acceptance conditions.
    async function layoutProbe(diagram,compact){
      return page.evaluate(async({data,compact})=>{
        const {preview,...doc}=data,host=document.createElement('div');host.style.position='absolute';host.style.left='-10000px';document.body.append(host);
        try{
          const w=createDrakonWidget();host.append(w.render(1360,900,{canSelect:false,allowResize:false,canvasIcons:true,textFormat:'plain',compactSkewers:compact}));
          await w.setDiagram('width-test',doc,{stop(){},pushEdit(){}},false);
          const nodes=Object.values(w.visuals.nodes),aligned=nodes.filter(n=>Object.hasOwn(w.visuals.config.alignedNodes,n.type)&&n.content&&n.skewer);
          const tokens=b=>b?.lines.flatMap(l=>l.tokens.filter(t=>t.type!=='space').map(t=>t.text))||[];
          const flows=n=>[n.flowBlock,n.topFlowBlock,n.bottomFlowBlock].filter(Boolean);
          const png=w.exportCanvas(10000);
          const boxes=aligned.map(n=>({id:n.id,skewer:n.skewer.id,width:n.w*2,x:n.x,y:n.y,h:n.h*2,within:flows(n).every(b=>b.lines.every(l=>l.left>=-0.01&&l.left+l.width<=n.w*2+0.01)),tokens:flows(n).flatMap(tokens)}));
          return {width:w.getDiagramBox().width,png:[png.width,png.height],boxes,
              nodes:nodes.map(n=>[n.id,n.type,n.content]),edges:Object.values(w.visuals.edges).map(e=>[e.id,e.head?.id,e.tail?.id])};
        }finally{host.remove();}
      },{data:diagram,compact});
    }
    const shortDiagram=parseDiagram(fixture('silhouette'));
    const looseWidth=await layoutProbe(shortDiagram,false),tightWidth=await layoutProbe(shortDiagram,true);
    assert.ok(tightWidth.width<looseWidth.width*.8,'compact silhouette is materially narrower');
    assert.deepEqual(tightWidth.nodes,looseWidth.nodes);assert.deepEqual(tightWidth.edges,looseWidth.edges);
    assert.deepEqual(tightWidth.boxes.map(n=>[n.id,n.tokens]),looseWidth.boxes.map(n=>[n.id,n.tokens]));
    assert.ok(tightWidth.boxes.every(n=>n.within&&n.width>=100&&n.width<=400));
    for(const s of new Set(tightWidth.boxes.map(n=>n.skewer))){
      const lane=tightWidth.boxes.filter(n=>n.skewer===s);assert.equal(new Set(lane.map(n=>n.width)).size,1);assert.equal(new Set(lane.map(n=>n.x)).size,1);
    }
    assert.ok(new Set(tightWidth.boxes.map(n=>n.width)).size>1,'different lanes fit their own longest label');
    const wrapped=JSON.parse(fixture('silhouette'));wrapped.items['10'].content='Длинная подпись с переносами '.repeat(20).trim();
    const wrapOld=await layoutProbe(parseDiagram(JSON.stringify(wrapped)),false),wrapNew=await layoutProbe(parseDiagram(JSON.stringify(wrapped)),true);
    assert.deepEqual(wrapNew.nodes,wrapOld.nodes);assert.deepEqual(wrapNew.edges,wrapOld.edges);assert.deepEqual(wrapNew.boxes.map(n=>n.tokens),wrapOld.boxes.map(n=>n.tokens));
    assert.ok(wrapNew.boxes.every(n=>n.within&&n.width<=400),'ordinary wrapped text stays inside capped icons');
    checked('Measured per-skewer widths, same source and visual edges, alignment, all text and wrapping');
    // Real glyph colors, including vendor-created lower Address icons and
    // formal transition labels (not just data structures or CSS declarations).
    const stateColors=require('../media/state-colors');
    const colorKey=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)).join(',');
    async function paintedStates(source,expected){
      const diagram=parseDiagram(source),graph=parseRailway(source,'.drakon');
      await send({type:'document',revision:++rev,diagram,sourceText:source,graph});
      await page.waitForFunction(title=>document.querySelector('#title').textContent===title&&document.querySelector('#area canvas'),diagram.name);
      await page.locator('#fit-view').click();
      for(const theme of ['light','dark']){
        await page.locator('#theme').selectOption(theme);await page.waitForFunction(t=>document.querySelector('#area').dataset.theme===t,theme);
        await page.waitForTimeout(150);const counts=await canvasColors();for(const style of expected)assert.ok(counts[colorKey(style.iconBack)]>50,'state fill visible in '+theme+': '+style.iconBack);
      }
      return page.evaluate(async({data,graph})=>{
        const {preview,...diagram}=data,host=document.createElement('div');host.style.position='absolute';host.style.left='-10000px';document.body.append(host);
        try{
          const w=createDrakonWidget();host.append(w.render(1360,900,{canSelect:false,allowResize:false,canvasIcons:true,textFormat:'plain',compactSkewers:true,stateColors:true}));
          await w.setDiagram('state-colors',DrakonStateColors.colorize(diagram,graph),{stop(){},pushEdit(){}},false);
          const nodes=Object.values(w.visuals.nodes).filter(n=>n.style?.iconBack).map(n=>({type:n.type,content:n.content,id:n.id,branch:n.branch?.id,back:n.style.iconBack,text:n.flowBlock?.options.color,style:n.style.color}));
          const png=w.exportCanvas(10000),pix=png.getContext('2d').getImageData(0,0,png.width,png.height).data,counts={};
          const wanted=new Set(nodes.map(n=>n.back.slice(1).match(/../g).map(s=>parseInt(s,16)).join(',')));
          for(let i=0;i<pix.length;i+=4){const k=[pix[i],pix[i+1],pix[i+2]].join(',');if(wanted.has(k))counts[k]=(counts[k]||0)+1;}
          return {nodes,counts};
        }finally{host.remove();}
      },{data:diagram,graph});
    }
    const branchSource=fixture('silhouette'),branchStyles=[0,1,2].map(stateColors.styleFor),coloredBranches=await paintedStates(branchSource,branchStyles);
    const branchNodes=coloredBranches.nodes.filter(n=>n.type==='branch'),addresses=coloredBranches.nodes.filter(n=>n.type==='address');
    assert.equal(branchNodes.length,3);assert.ok(addresses.length>=2,'actual generated Address icons');
    for(const a of addresses){const dest=branchNodes.find(n=>n.id===a.branch);assert.ok(dest);assert.equal(a.back,dest.back);assert.equal(a.text,dest.text);assert.equal(a.text,a.style);}
    for(const s of branchStyles)assert.ok(coloredBranches.counts[colorKey(s.iconBack)]>50,'export fills preserved');
    const modeSource=fs.readFileSync(path.join(root,'examples/finite/finite-order.drakon'),'utf8'),modeGraph=parseRailway(modeSource,'.drakon');
    const coloredModes=await paintedStates(modeSource,modeGraph.nodes.map((_,i)=>stateColors.styleFor(i)));
    const modeCases=new Map(coloredModes.nodes.filter(n=>n.type==='case').map(n=>[n.content,n]));assert.equal(modeCases.size,modeGraph.nodes.length);
    const transitionNodes=coloredModes.nodes.filter(n=>n.type==='action');assert.ok(transitionNodes.length>=2);
    for(const n of transitionNodes){const target=modeCases.get(n.content.replace(/^Переход:\s*/u,''));assert.ok(target);assert.equal(n.back,target.back);assert.equal(n.text,target.text);assert.equal(n.style,n.text);}
    assert.ok(coloredModes.nodes.every(n=>stateColors.contrast(n.back,n.text)>=4.5));
    await page.locator('#reset').click();await page.locator('#theme').selectOption('auto');
    checked('State colors in both themes and PNG; actual generated Addresses and formal transition glyphs match their destination labels');
    for(const f of heads) await show(f,fixture(f));
    assert.ok(await page.locator('#warning').isHidden());
    assert.ok(await page.locator('#notes').isHidden());

    // A real leaf state machine has a valid hierarchy contract but no calls.
    const leafPath=path.join(__dirname,'fixtures/hierarchy/stock.drakon'),leafSource=fs.readFileSync(leafPath,'utf8'),leafDiagram=parseDiagram(leafSource),leafGraph=parseRailway(leafSource,'.drakon');
    const leafHierarchy=await resolveHierarchy(leafPath,leafDiagram,()=>undefined,leafSource,leafGraph);
    assert.equal(Object.keys(leafHierarchy.machines.stock.calls).length,0);
    const dimensions=()=>page.evaluate(()=>{const v=document.querySelector('#viewport'),a=document.querySelector('#area'),h=document.querySelector('#hierarchy');return {viewport:v.clientHeight,area:a.clientHeight,panel:h.getBoundingClientRect().height,scroll:v.scrollHeight,hidden:h.hidden};});
    await send({type:'document',revision:++rev,diagram:leafDiagram,sourceText:leafSource,graph:leafGraph,hierarchy:leafHierarchy});
    await page.waitForFunction(()=>document.querySelector('#title').textContent==='Управление резервом'&&document.querySelector('#hierarchy').hidden&&document.querySelector('#area canvas')?.height===document.querySelector('#viewport').clientHeight);
    let leafSize=await dimensions();assert.equal(leafSize.panel,0);assert.equal(leafSize.area,leafSize.viewport);assert.equal(leafSize.scroll,leafSize.viewport);
    // Preserve actionable hierarchy errors but give the rest of the window to the canvas.
    await send({type:'document',revision:++rev,diagram:leafDiagram,sourceText:leafSource,hierarchy:{error:'Некорректный hierarchy.json'}});
    await page.waitForFunction(()=>document.querySelector('#hierarchy').textContent.includes('Некорректный hierarchy.json')&&!document.querySelector('#hierarchy').hidden);
    let errorSize=await dimensions();assert.ok(errorSize.panel<80);assert.ok(Math.abs(errorSize.area+errorSize.panel-errorSize.viewport)<=1);
    checked('Hierarchy leaf uses the whole canvas; diagnostics reserve only their actual height');
    const rootPath=path.join(__dirname,'fixtures/hierarchy/order.drakon');
    const hierarchySource=fs.readFileSync(rootPath,'utf8'),hierarchyDiagram=parseDiagram(hierarchySource);
    const hierarchy=await resolveHierarchy(rootPath,hierarchyDiagram);
    await page.evaluate(()=>{window.canvasTextPoints=new WeakMap();window.insertionSnapshot=null;window.delayObserved=false;window.delayRootResize=true;});
    await send({type:'document',revision:++rev,diagram:hierarchyDiagram,hierarchy,sourceText:hierarchySource});
    await page.waitForFunction(()=>document.querySelector('#hierarchy .hierarchy-disclosure'));
    const collapsedSize=await dimensions();assert.ok(collapsedSize.panel<150);assert.ok(Math.abs(collapsedSize.area+collapsedSize.panel-collapsedSize.viewport)<=1,'collapsed hierarchy has no blank reserved space');
    // Switching to hierarchy shrinks #area, then ResizeObserver replaces its
    // canvas. Never combine a paint from the old canvas with the new bounds.
    // Poll on animation frames until the actual painted canvas, area and point
    // agree and the same snapshot has survived two subsequent frames.
    const handle=await page.waitForFunction(()=>{
      const area=document.querySelector('#area'),canvas=area?.querySelector('canvas');
      const p=canvas&&window.canvasTextPoints.get(canvas)?.get('fulfillment');
      if(!p){window.insertionSnapshot=null;return false;}
      const r=canvas.getBoundingClientRect(),a=area.getBoundingClientRect();
      if(p.w!==canvas.width||p.h!==canvas.height||!r.width||!r.height||
          Math.abs(r.width-Math.floor(a.width))>1||Math.abs(r.height-Math.floor(a.height))>1){
        window.insertionSnapshot=null;return false;
      }
      const x=r.x+p.x*r.width/p.w,y=r.y+p.y*r.height/p.h;
      if(x<r.left||x>=r.right||y<r.top||y>=r.bottom){window.insertionSnapshot=null;return false;}
      const key=JSON.stringify([r.x,r.y,r.width,r.height,a.x,a.y,a.width,a.height,p.x,p.y,p.w,p.h]);
      const prior=window.insertionSnapshot;
      const stable=prior?.canvas===canvas&&prior.key===key?prior.stable+1:0;
      window.insertionSnapshot={canvas,key,stable};
      return stable>=2?{x,y}:false;
    },undefined,{polling:'raf'});
    const point=await handle.jsonValue();
    await handle.dispose();
    assert.ok(await page.evaluate(()=>window.delayObserved),'root ResizeObserver delay exercised');
    await page.evaluate(()=>{window.delayRootResize=false;});
    await page.mouse.click(point.x,point.y);
    await page.waitForFunction(()=>document.querySelector('.hierarchy-disclosure').getAttribute('aria-expanded')==='true');
    await page.waitForFunction(()=>document.querySelector('.hierarchy-canvas canvas'));
    await page.getByRole('button',{name:'+ stock · stock',exact:true}).click();
    await page.getByRole('button',{name:'+ payment · payment',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.hierarchy-canvas canvas').length===3);
    await page.getByRole('button',{name:'− fulfillment · fulfillment',exact:true}).click();
    assert.equal(await page.locator('.hierarchy-canvas').count(),0);
    const restoredSize=await dimensions();assert.ok(Math.abs(restoredSize.area+restoredSize.panel-restoredSize.viewport)<=1,'collapse returns spare space to the root canvas');
    checked('Actual insertion canvas click expands owning branch, multiple descendants and collapse');
    const cyclic=JSON.parse(JSON.stringify(hierarchy));
    const stockLink=Object.values(cyclic.machines.fulfillment.calls).find(l=>l.label==='stock');stockLink.machine='order';
    await send({type:'document',revision:++rev,diagram:hierarchyDiagram,hierarchy:cyclic,sourceText:hierarchySource});
    await page.waitForFunction(()=>document.querySelector('#hierarchy .hierarchy-disclosure')?.textContent.startsWith('+'));
    await page.getByRole('button',{name:'+ fulfillment · fulfillment',exact:true}).click();
    await page.getByRole('button',{name:'+ stock · order',exact:true}).click();
    assert.match(await page.locator('#hierarchy').textContent(),/Циклическая ссылка/);
    assert.equal(await page.locator('.hierarchy-canvas').count(),1);
    await nativeSource('fulfillment');
    assert.equal(await page.locator('#source-text').textContent(),hierarchy.machines.fulfillment.sourceText);
    await page.locator('#focus-parent').click();
    assert.equal(await page.locator('#source-text').textContent(),hierarchySource);
    assert.ok(await page.locator('#hierarchy').isVisible());
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();

    await show('normal-after-hierarchy',fixture('Dispatch'));

    const before=await page.locator('#area canvas').first().evaluate(c=>c.toDataURL());
    await page.getByRole('button',{name:'Увеличить'}).click();
    await page.waitForFunction(()=>document.querySelector('#reset').textContent==='125%');
    await page.waitForTimeout(150);
    const bigger=await page.locator('#area canvas').first().evaluate(c=>c.toDataURL());assert.notEqual(before,bigger);
    checked('Zoom button updates scale and canvas');
    await page.locator('#reset').click();
    await page.waitForFunction(()=>document.querySelector('#reset').textContent==='100%');
    await page.waitForTimeout(150);
    const panBefore=await page.locator('#area canvas').first().evaluate(c=>c.toDataURL());
    await page.mouse.move(800,400);await page.mouse.wheel(0,600);
    await page.waitForTimeout(200);
    const panAfter=await page.locator('#area canvas').first().evaluate(c=>c.toDataURL());
    assert.notEqual(panBefore,panAfter);
    checked('Wheel pans long diagram');
    await page.locator('#home').click();
    await page.waitForTimeout(200);
    const home=await page.locator('#area canvas').first().evaluate(c=>c.toDataURL());
    assert.notEqual(home,panAfter);
    checked('Home resets viewport');
    await page.mouse.move(900,500); await page.mouse.down(); await page.mouse.move(900,260,{steps:8}); await page.mouse.up();
    await page.waitForTimeout(200);
    const drag=await page.locator('#area canvas').first().evaluate(c=>c.toDataURL());
    assert.notEqual(home,drag); checked('Drag pans in read-only mode');
    // A compact diagram can already fit a wide editor; force a narrow
    // viewport so this still tests a real reduction in zoom.
    const fitViewport=page.viewportSize();await page.setViewportSize({width:540,height:650});
    await page.waitForFunction(()=>document.querySelector('#area canvas').width<=540);
    await page.getByRole('button',{name:'Вписать',exact:true}).click();
    await page.waitForFunction(()=>parseInt(document.querySelector('#reset').textContent,10)<100);
    assert.ok(parseInt(await page.locator('#reset').textContent(),10)>=25);
    await page.locator('#reset').click();await page.waitForFunction(()=>document.querySelector('#reset').textContent==='100%');
    await page.setViewportSize(fitViewport);
    checked('Common Fit uses native diagram bounds and retains Home and 100% reset');

    const compatible=JSON.parse(fixture('minimal'));delete compatible.type;delete compatible.items['2'];compatible.name='Совместимый JSON';
    await show('compatible-widget-json',JSON.stringify(compatible));
    const modified=JSON.parse(fixture('minimal'));modified.name='Агент сохранил новую схему';
    modified.items['2'].content=modified.name;modified.items['4'].content='Новый шаг';
    await show('external-update',JSON.stringify(modified),'Новый шаг');
    await nativeSource();
    assert.equal(await page.locator('#source-text').textContent(),JSON.stringify(modified));
    assert.ok(await page.locator('#source-text').isHidden());
    assert.ok(!await page.getByRole('button',{name:'Увеличить'}).isDisabled());
    const jsonRevision=JSON.stringify({...modified,name:'JSON обновлён'});
    await send({type:'document',revision:++rev,diagram:parseDiagram(jsonRevision),sourceText:jsonRevision});
    await page.waitForFunction(expected=>document.getElementById('source-text').textContent===expected,jsonRevision);
    assert.ok(await page.locator('#source-text').isHidden());
    await page.waitForFunction(()=>document.getElementById('title').textContent==='JSON обновлён');
    assert.ok(await page.locator('#source-text').isHidden());
    assert.ok(!await page.getByRole('button',{name:'Увеличить'}).isDisabled());
    checked('Single native source control requests the real editor and preserves live diagram refresh');
    const older=parseDiagram(fixture('minimal'));
    await send({type:'document',revision:rev-1,diagram:older});
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#title').textContent(),'JSON обновлён');
    checked('Stale update ignored');
    await send({type:'document',revision:++rev,error:'Некорректный JSON',sourceText:'{broken'});
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Ошибка');
    assert.equal(await page.locator('#area canvas').count(),0);
    assert.match(await page.locator('#message').textContent(),/Некорректный JSON/);
    assert.ok(await page.getByRole('button',{name:'Увеличить'}).isDisabled());
    await nativeSource();
    assert.equal(await page.locator('#source-text').textContent(),'{broken');
    assert.ok(await page.locator('#message').isVisible());
    checked('Readable error instead of stale canvas; invalid JSON inspectable');
    await show('error-recovery',fixture('minimal'));
    const attack=JSON.parse(fixture('minimal'));attack.name='Проверка безопасности';attack.items['2'].content=attack.name;
    attack.items['4'].content='<script>alert(1)</script> <img src="https://example.invalid/pixel" onerror="window.pwned=1">';
    attack.description='<script>window.pwned=1</script>';
    attack.items['4'].hint='<img src=https://example.invalid/pixel onerror=window.pwned=1>';
    attack.items['4'].style='{"background":"url(https://example.invalid/pixel)"}';
    attack.items['4'].link='javascript:window.pwned=1';
    await show('plain-text payload',JSON.stringify(attack),'<script>');
    await page.locator('#notes summary').click();
    assert.match(await page.locator('#notes-body').textContent(),/<script>window.pwned=1<\/script>/);
    assert.match(await page.locator('#notes-body').textContent(),/<img src=https:/);
    await page.locator('#notes summary').click();
    assert.ok(await page.locator('#json-view').isHidden());
    assert.equal(await page.locator('#source-text').textContent(),JSON.stringify(attack));
    assert.equal(await page.locator('#source-text img').count(),0);
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    assert.equal(await page.locator('img').count(),0);assert.equal(await page.locator('a').count(),0);
    assert.equal(await page.evaluate(()=>window.pwned),undefined);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(await page.evaluate(()=>window.cspViolations??[]),[]);
    assert.deepEqual(await page.evaluate(()=>window.hostMessages.filter(m=>m.type!=='projectPetri')),[{type:'ready'},...nativeOpens]);assert.ok((await page.evaluate(()=>window.hostMessages.filter(m=>m.type==='projectPetri'))).every(m=>Object.keys(m).sort().join(',')==='machine,requestId,revision,type'));
    checked('No navigation, execution, extra host messages or outbound requests');
    await page.setViewportSize({width:800,height:650});
    await page.waitForFunction(()=>document.querySelector('#area canvas').width<=800);
    await page.waitForTimeout(100);
    assert.ok(await page.locator('#message').isHidden());
    checked('Resize rerenders');
    await page.setViewportSize({width:390,height:650});
    await page.waitForFunction(()=>document.querySelector('#area canvas').width<=390);
    await nativeSource();
    assert.ok(await page.locator('#source-text').isHidden());
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    checked('Narrow split editor keeps view controls usable');
    // Medium editor widths previously let the title's span overlap the mode
    // buttons. Physical clicks (not forced) exercise each control with a long title.
    await page.setViewportSize({width:850,height:650});
    const longTitle=JSON.stringify({...JSON.parse(fixture('minimal')),name:'Длинное название схемы '.repeat(8)});
    await send({type:'document',revision:++rev,diagram:parseDiagram(longTitle),sourceText:longTitle});
    await page.waitForFunction(()=>document.querySelector('#title').textContent.startsWith('Длинное название схемы'));
    await nativeSource();
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    assert.ok(await page.locator('#source-text').isHidden());
    checked('Medium width toolbar title does not intercept physical mode clicks');

    // Unified native/railway/source views share one selected hierarchy path.
    await page.setViewportSize({width:1360,height:900});
    const fullPath=path.join(__dirname,'fixtures/hierarchy/order.drakon'),fullSource=fs.readFileSync(fullPath,'utf8'),fullDiagram=parseDiagram(fullSource),fullGraph=parseRailway(fullSource,'.drakon');
    const fullHierarchy=await resolveHierarchy(fullPath,fullDiagram,()=>undefined,fullSource,fullGraph);
    const fullDoc={type:'document',diagram:fullDiagram,sourceText:fullSource,graph:fullGraph,hierarchy:fullHierarchy};
    await send({...fullDoc,revision:++rev});await page.waitForFunction(()=>document.querySelector('#title').textContent==='Управление заказом');
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('#railway-world .node').length===6);
    await page.getByRole('button',{name:'CHECKING',exact:true}).click();
    await page.getByRole('button',{name:'Открыть fulfillment →',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent.includes('order / fulfillment'));
    const routes=()=>page.locator('#railway-world .edge').evaluateAll(es=>es.map(e=>[e.dataset.from,e.dataset.to,e.getAttribute('aria-label'),e.querySelector('.track').getAttribute('d')]));
    const edges=await routes();
    await page.getByRole('button',{name:'Оптимизировать',exact:true}).click();assert.match(await page.locator('#railway-summary').textContent(),/2 → 0/);
    assert.deepEqual((await routes()).map(e=>e.slice(0,3)),edges.map(e=>e.slice(0,3)));
    assert.ok(await page.locator('#railway-world .edge').evaluateAll(es=>es.every(e=>e.querySelectorAll('.track').length===1&&!e.querySelector('.track').hasAttribute('marker-end')&&getComputedStyle(e.querySelector('.hit')).strokeWidth==='18px')));
    await page.getByRole('button',{name:/NEW → PAYMENT/}).press('Enter');assert.match(await page.locator('#railway-details').textContent(),/Товар зарезервирован/);
    const lightRail=await page.locator('#railway-world .track').first().evaluate(e=>getComputedStyle(e).stroke);
    await page.locator('#theme').selectOption('dark');assert.notEqual(await page.locator('#railway-world .track').first().evaluate(e=>getComputedStyle(e).stroke),lightRail);
    await page.locator('#theme').selectOption('light');
    const fitBefore=await page.locator('#railway-world').getAttribute('transform');
    await page.locator('#plus').click();assert.notEqual(await page.locator('#railway-world').getAttribute('transform'),fitBefore);
    await page.getByRole('button',{name:'Вписать',exact:true}).click();assert.equal(await page.locator('#railway-world').getAttribute('transform'),fitBefore);
    if(process.env.UNIFIED_SCREENSHOT)await page.screenshot({path:process.env.UNIFIED_SCREENSHOT+'-railway.png'});
    await page.getByRole('button',{name:'Исходный вид',exact:true}).click();assert.deepEqual(await routes(),edges);
    await nativeSource('fulfillment');assert.equal(await page.locator('#source-text').textContent(),fullHierarchy.machines.fulfillment.sourceText);
    if(process.env.UNIFIED_SCREENSHOT)await page.screenshot({path:process.env.UNIFIED_SCREENSHOT+'-toolbar.png'});
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.hierarchy-canvas canvas').length===1);
    assert.equal(await page.locator('#location').textContent(),'order / fulfillment');
    if(process.env.UNIFIED_SCREENSHOT)await page.screenshot({path:process.env.UNIFIED_SCREENSHOT+'-scheme.png'});
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();assert.deepEqual(await routes(),edges);
    // Regression observed in actual VS Code at a 626px editor: 70% → 110%
    // widened #reset by 8.26px, wrapped the toolbar and invalidated Fit.
    await page.setViewportSize({width:626,height:747});
    await page.locator('body').evaluate(e=>{e.style.setProperty('--vscode-font-family','monospace');});
    await page.getByRole('button',{name:'Вписать',exact:true}).click();
    const compact=()=>page.evaluate(()=>{const r=s=>{const b=document.querySelector(s).getBoundingClientRect();return [b.width,b.height]};return {bar:r('.toolbar'),map:r('#railway-svg'),button:r('#reset')};});
    const compactBefore=await compact(),compactFit=await page.locator('#railway-world').getAttribute('transform');
    await page.locator('#plus').click();await page.locator('#plus').click();assert.deepEqual(await compact(),compactBefore,'zoom digits must not resize the viewport');
    await page.getByRole('button',{name:'Вписать',exact:true}).click();assert.equal(await page.locator('#railway-world').getAttribute('transform'),compactFit);
    await page.locator('body').evaluate(e=>e.style.removeProperty('--vscode-font-family'));await page.setViewportSize({width:1360,height:900});
    await page.getByRole('button',{name:'PAYMENT',exact:true}).click();await page.getByRole('button',{name:'Открыть payment →',exact:true}).click();
    assert.match(await page.locator('#railway-title').textContent(),/order \/ fulfillment \/ payment/);
    await page.locator('#plus').click();await page.locator('#plus').click();
    const zoomBefore=await page.locator('#reset').textContent(),transformBefore=await page.locator('#railway-world').getAttribute('transform'),heightBefore=await page.locator('#railway-svg').evaluate(e=>e.getBoundingClientRect().height);
    const changed=JSON.parse(fullHierarchy.machines.payment.sourceText);changed.name='Оплата обновлена · '+'длинная метка '.repeat(20);
    const updated=JSON.parse(JSON.stringify(fullHierarchy));updated.machines.payment.sourceText=JSON.stringify(changed);updated.machines.payment.diagram=parseDiagram(updated.machines.payment.sourceText);updated.machines.payment.graph=parseRailway(updated.machines.payment.sourceText,'.drakon');
    await send({...fullDoc,hierarchy:updated,revision:++rev});await page.waitForFunction(()=>document.querySelector('#railway-title').textContent.includes('Оплата обновлена'));
    assert.equal(await page.locator('#reset').textContent(),zoomBefore);assert.equal(await page.locator('#railway-world').getAttribute('transform'),transformBefore);assert.equal(await page.locator('#railway-svg').evaluate(e=>e.getBoundingClientRect().height),heightBefore,'long changed title must not resize map');
    await nativeSource('payment');assert.equal(await page.locator('#source-text').textContent(),updated.machines.payment.sourceText);
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.hierarchy-canvas canvas').length===2);assert.match(await page.locator('#location').textContent(),/payment/);
    // A schema generator may renumber insertion IDs without changing the
    // call contract. Rebind the semantic location instead of losing the child.
    const renumber=JSON.parse(fullSource),oldId=Object.keys(updated.machines.order.calls)[0],newId='renumbered-insertion';
    renumber.items[newId]=renumber.items[oldId];delete renumber.items[oldId];
    for(const item of Object.values(renumber.items))for(const k of ['one','two','side'])if(item[k]===oldId)item[k]=newId;
    const regenerated=JSON.stringify(renumber),newDiagram=parseDiagram(regenerated),newGraph=parseRailway(regenerated,'.drakon');
    const regeneratedHierarchy=await resolveHierarchy(fullPath,newDiagram,()=>undefined,regenerated,newGraph);
    regeneratedHierarchy.machines.payment=updated.machines.payment;
    await send({type:'document',revision:++rev,diagram:newDiagram,sourceText:regenerated,graph:newGraph,hierarchy:regeneratedHierarchy});
    await page.waitForFunction(()=>document.querySelectorAll('.hierarchy-canvas canvas').length===2&&document.querySelector('#location').textContent==='order / fulfillment / payment');
    await nativeSource('payment');
    assert.equal(await page.locator('#source-text').textContent(),updated.machines.payment.sourceText);
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    checked('Unified native canvas, optimized railway, exact child source and child external update preserve hierarchy location');
    // Repeated native insertion labels are distinct IDs, not guessed links.
    const repeated=JSON.parse(fullSource),firstId=Object.keys(fullHierarchy.machines.order.calls)[0],secondId='repeat-call';
    repeated.items[secondId]={...repeated.items[firstId]};repeated.items[firstId].one=secondId;
    const repeatedSource=JSON.stringify(repeated),repeatedDiagram=parseDiagram(repeatedSource),repeatedGraph=parseRailway(repeatedSource,'.drakon');
    const repeatedHierarchy=await resolveHierarchy(fullPath,repeatedDiagram,()=>undefined,repeatedSource,repeatedGraph);
    await send({type:'document',revision:++rev,diagram:repeatedDiagram,sourceText:repeatedSource,graph:repeatedGraph,hierarchy:repeatedHierarchy});
    await page.waitForFunction(()=>document.querySelector('#title').textContent==='Управление заказом');
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    while(await page.locator('#railway-back').isVisible())await page.locator('#railway-back').click();
    await page.getByRole('button',{name:'CHECKING',exact:true}).press('Enter');
    assert.equal(await page.locator('#railway-calls button').count(),2);
    await page.getByRole('button',{name:'Открыть fulfillment → · вставка repeat-call',exact:true}).click();
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-path="order/repeat-call"] .hierarchy-disclosure')?.getAttribute('aria-expanded')==='true');
    checked('Repeated native insertion labels offer explicit IDs and round-trip to the chosen disclosure');
    // DSL is not silently converted into an unrelated native file.
    const dslFile=path.join(__dirname,'fixtures/hierarchy/order.dsl'),dslSource=fs.readFileSync(dslFile,'utf8'),dslGraph=parseRailway(dslSource,'.dsl');
    const dslHierarchy=await resolveHierarchy(dslFile,undefined,()=>undefined,dslSource,dslGraph);
    await send({type:'document',revision:++rev,dsl:true,sourceText:dslSource,graph:dslGraph,hierarchy:dslHierarchy});
    await page.waitForFunction(()=>document.querySelector('#railway-view').getAttribute('aria-pressed')==='true'&&document.querySelectorAll('#railway-world .node').length===6);
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();assert.match(await page.locator('#message').textContent(),/геометрия недоступна/);assert.equal(await page.locator('#area canvas').count(),0);
    await page.getByRole('button',{name:'Исходник',exact:true}).click();assert.equal(await page.locator('#source-text').textContent(),dslSource);assert.ok(await page.locator('#open-native-source').isHidden());assert.ok(await page.locator('#save-png').isDisabled());
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();await page.getByRole('button',{name:'CHECKING',exact:true}).click();await page.getByRole('button',{name:'Открыть fulfillment →',exact:true}).click();
    await page.getByRole('button',{name:'Исходник',exact:true}).click();assert.equal(await page.locator('#source-text').textContent(),dslHierarchy.machines.fulfillment.sourceText);
    checked('DSL optional preview uses exact DSL and real hierarchy, native conversion explicitly unavailable');
    const long=fs.readFileSync(path.join(__dirname,'fixtures/long-route.dsl'),'utf8'),longGraph=parseRailway(long,'.dsl');
    await send({type:'document',revision:++rev,dsl:true,sourceText:long,graph:longGraph});await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.waitForFunction(n=>document.querySelectorAll('#railway-world .node').length===n,longGraph.nodes.length);
    const straight=await routes();assert.equal(await page.locator('#railway-world .track-arrow').count(),0);
    await page.getByRole('button',{name:'Змейка',exact:true}).click();await page.waitForFunction(()=>+document.querySelector('#railway-svg').dataset.bands>1);
    const bands=+(await page.locator('#railway-svg').getAttribute('data-bands'));assert.equal(await page.locator('#railway-world .track-arrow').count(),0);
    await page.setViewportSize({width:620,height:800});await page.waitForFunction(n=>+document.querySelector('#railway-svg').dataset.bands>n,bands);
    assert.deepEqual((await routes()).map(e=>e.slice(0,3)),straight.map(e=>e.slice(0,3)));
    await page.getByRole('button',{name:'Выпрямить',exact:true}).click();assert.deepEqual(await routes(),straight);
    await page.getByRole('button',{name:'Оптимизировать',exact:true}).click();assert.match(await page.locator('#railway-summary').textContent(),/0 → 0/);
    await page.getByRole('button',{name:'Исходный вид',exact:true}).click();
    const stale=rev;
    await send({type:'document',revision:++rev,dsl:true,error:'Invalid mode',railwayError:'Invalid mode',sourceText:'# bad'});
    await page.waitForFunction(()=>!document.querySelector('#railway-error').hidden);assert.equal(await page.locator('#railway-world .node').count(),0);
    await send({type:'document',revision:stale,dsl:true,sourceText:long,graph:longGraph});assert.equal(await page.locator('#railway-world .node').count(),0);
    await page.getByRole('button',{name:'Исходник',exact:true}).click();assert.equal(await page.locator('#source-text').textContent(),'# bad');
    checked('Integrated long Snake resize, exact restore, optimization unchanged and invalid/stale DSL');
    const doubleDsl='# Choice\n  ? Ready?\n    да:\n    нет:\n  Continue\n',doubleGraph=parseRailway(doubleDsl,'.dsl');
    await send({type:'document',revision:++rev,dsl:true,sourceText:doubleDsl,graph:doubleGraph});await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#title').textContent==='Choice');
    for(const guard of doubleGraph.edges.filter(e=>e.label==='да'||e.label==='нет')){await page.getByRole('button',{name:guard.from+' → '+guard.to+' '+guard.label,exact:true}).press('Enter');assert.match(await page.locator('#railway-details').textContent(),new RegExp(guard.label));}
    assert.equal(await page.locator('#railway-world .edge').count(),doubleGraph.edges.length);
    checked('Parallel guarded tracks remain distinct and keyboard selectable');

    assert.deepEqual(unexpected,[]);assert.deepEqual(await page.evaluate(()=>window.hostMessages.filter(m=>m.type!=='projectPetri')),[{type:'ready'},...nativeOpens]);assert.ok((await page.evaluate(()=>window.hostMessages.filter(m=>m.type==='projectPetri'))).every(m=>Object.keys(m).sort().join(',')==='machine,requestId,revision,type'));
    // PNG is generated from the complete selected machine, independent of
    // view zoom/pan; decode the actual bytes emitted by the webview.
    const neutral=fixture('snake-branches'),neutralGraph=parseRailway(neutral,'.drakon'),neutralDiagram=parseDiagram(neutral);
    await page.setViewportSize({width:1240,height:900});
    await send({type:'document',revision:++rev,diagram:neutralDiagram,sourceText:neutral,graph:neutralGraph});
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    const save=page.getByRole('button',{name:'Сохранить PNG',exact:true});
    await page.waitForFunction(()=>!document.querySelector('#save-png').disabled&&document.querySelector('#title').textContent==='Маршрут обработки');
    await page.locator('#theme').selectOption('light');
    let lastPngId=0;
    async function exportPng(view){
      const previous=await page.evaluate(()=>window.hostMessages.length);
      await save.click();
      await page.waitForFunction(n=>window.hostMessages.length===n+1,previous);
      const m=await page.evaluate(()=>window.hostMessages.at(-1));
      assert.equal(m.type,'savePng');assert.equal(m.view,view);assert.deepEqual(Object.keys(m).sort(),['data','requestId','type','view']);
      assert.equal(m.requestId,lastPngId+1);
      // Deterministically deliver the previous success after the next
      // request is in flight. Resolve only after the actual message event
      // reaches the webview; no timing assumption or artificial delay.
      const stale=await page.evaluate(requestId=>new Promise(resolve=>{
        const inspect=e=>{if(e.data?.type==='pngSaved'&&e.data.requestId===requestId){
          window.removeEventListener('message',inspect);const b=document.querySelector('#save-png');
          resolve({disabled:b.disabled,state:b.dataset.exportState,footer:document.querySelector('#status').textContent});
        }};
        window.addEventListener('message',inspect);window.postMessage({type:'pngSaved',requestId,ok:true},'*');
      }),lastPngId);
      assert.deepEqual(stale,{disabled:true,state:'saving',footer:'Сохранение PNG…'});
      const bytes=require('../src/png').decodePng(m.data);
      const info=await page.evaluate(async data=>{
        const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/png'}));
        const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
        const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,background=[...rgba.slice(0,4)];
        let nonBackground=0;for(let i=0;i<rgba.length;i+=4)if(background.some((v,j)=>rgba[i+j]!==v))nonBackground++;
        return {w:canvas.width,h:canvas.height,background,nonBackground};
      },m.data);
      assert.ok(info.nonBackground>1000&&info.w===bytes.readUInt32BE(16)&&info.h===bytes.readUInt32BE(20));
      await send({type:'pngSaved',requestId:m.requestId,ok:true});
      await page.waitForFunction(id=>{const b=document.querySelector('#save-png');return !b.disabled&&Number(b.dataset.exportId)===id&&b.dataset.exportState==='saved';},m.requestId);
      lastPngId=m.requestId;
      return {bytes,info};
    }
    const native=await exportPng('diagram');
    await page.locator('#plus').click();
    const nativeZoomed=await exportPng('diagram');assert.ok(nativeZoomed.bytes.equals(native.bytes),'same complete native diagram bytes at another zoom');
    assert.deepEqual(native.info.background,[245,246,248,255]);
    const folds=require('../media/diagram-folds'),markedDiagram=folds.project(neutralDiagram,folds.discover(neutralDiagram),new Set()).diagram;
    const compactPngSize=await layoutProbe(markedDiagram,true),oldPngSize=await layoutProbe(neutralDiagram,false);
    assert.deepEqual([native.info.w,native.info.h],compactPngSize.png,'PNG uses measured compact layout');assert.ok(native.info.w<oldPngSize.png[0]);
    assert.ok(await page.locator('#json-view').isHidden());assert.ok(!await save.isDisabled());
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.waitForFunction(n=>document.querySelectorAll('#railway-world .node').length===n,neutralGraph.nodes.length);
    if(await page.locator('#railway-wrap').textContent()==='Змейка')await page.locator('#railway-wrap').click();
    await page.waitForFunction(()=>+document.querySelector('#railway-svg').dataset.bands>1);
    const bounds=await page.locator('#railway-world').evaluate(el=>{const b=el.getBBox();return [Math.ceil(b.width+48),Math.ceil(b.height+48)]});
    const arrows=()=>page.locator('#railway-world .edge').evaluateAll(es=>es.filter(e=>e.querySelector('.track-arrow')).map(e=>e.dataset.id));
    const marked=await arrows();assert.equal(marked.length,6);
    const checkArrowColour=()=>page.locator('#railway-world .track-arrow').evaluateAll(es=>es.every(a=>getComputedStyle(a).stroke===getComputedStyle(a.parentElement.querySelector('.track')).stroke));
    assert.ok(await checkArrowColour());
    const arrowEdge=page.locator('#railway-world .edge:has(.track-arrow)').first();
    await arrowEdge.press('Enter');assert.ok(await arrowEdge.evaluate(e=>e.classList.contains('selected')&&getComputedStyle(e.querySelector('.track')).stroke===getComputedStyle(e.querySelector('.track-arrow')).stroke));
    await page.locator('#railway-world .node').first().press('Enter');
    await page.locator('#railway-optimize').click();assert.deepEqual(await arrows(),marked);
    await page.locator('#railway-optimize').click();assert.deepEqual(await arrows(),marked);
    const rail=await exportPng('railway');assert.ok(rail.info.w>=bounds[0]-16&&rail.info.h>=bounds[1]-16,'entire SVG world fits in PNG');assert.ok(rail.info.h>900);
    assert.deepEqual(rail.info.background,[234,241,239,255]);
    // Remove only the presentation chevrons in the test DOM. Export from
    // the unchanged graph with identical routes and compare actual pixels.
    await page.evaluate(()=>{window.testArrows=[...document.querySelectorAll('#railway-world .track-arrow')].map(el=>({el,parent:el.parentElement,next:el.nextSibling}));for(const {el} of testArrows)el.remove();});
    const noArrows=await exportPng('railway');assert.notDeepEqual(noArrows.bytes,rail.bytes);assert.equal(noArrows.info.w,rail.info.w);assert.equal(noArrows.info.h,rail.info.h);
    await page.evaluate(()=>{for(const {el,parent,next} of testArrows)parent.insertBefore(el,next);delete window.testArrows;});
    assert.ok((await exportPng('railway')).bytes.equals(rail.bytes));
    await page.locator('#plus').click();const zoomed=await exportPng('railway');assert.ok(zoomed.bytes.equals(rail.bytes),'same full map bytes at another zoom '+JSON.stringify([rail.info,zoomed.info]));
    await page.locator('#theme').selectOption('dark');assert.ok(await checkArrowColour());const darkPng=await exportPng('railway');assert.deepEqual(darkPng.info.background,[14,26,33,255]);assert.notDeepEqual(darkPng.bytes,rail.bytes);
    await page.locator('#railway-wrap').click();assert.deepEqual(await arrows(),marked);const unwrapped=await exportPng('railway');assert.ok(unwrapped.info.w>rail.info.w&&unwrapped.info.h<rail.info.h);
    if(process.env.PNG_SAMPLE_DIR){fs.writeFileSync(path.join(process.env.PNG_SAMPLE_DIR,'diagram.png'),native.bytes);fs.writeFileSync(path.join(process.env.PNG_SAMPLE_DIR,'snake-after.png'),rail.bytes);}
    checked('Full native and Snake PNG bytes decode, preserve theme and geometry independently of zoom; native toolbar has no duplicate source control');
    // A native child export must show that child, not the root canvas or
    // a screenshot of expanded cards.
    await send({type:'document',revision:++rev,diagram:fullDiagram,sourceText:fullSource,graph:fullGraph,hierarchy:fullHierarchy});
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent==='order · Управление заказом');
    await page.getByRole('button',{name:'CHECKING',exact:true}).click();
    await page.getByRole('button',{name:'Открыть fulfillment →',exact:true}).click();
    await page.getByRole('button',{name:'ДРАКОН',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#save-png').disabled&&document.querySelector('#location').textContent==='order / fulfillment');
    await page.evaluate(()=>window.exportedTexts=[]);
    await exportPng('diagram');
    const exportedTexts=await page.evaluate(()=>window.exportedTexts.join(' '));
    assert.ok(exportedTexts.includes(fullHierarchy.machines.fulfillment.diagram.name));assert.ok(!exportedTexts.includes(fullDiagram.name));
    checked('Selected child PNG uses its own native diagram rather than the expanded root');
    // Five symbol types are actual SVG paths, not font-dependent glyphs.
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.locator('#railway-back').click();
    await page.waitForFunction(()=>document.querySelector('#railway-world .node[data-id="CHECKING"]'));
    const checking=page.locator('#railway-world .node[data-id="CHECKING"]');
    assert.equal(await checking.locator('.railway-icon').first().getAttribute('data-symbol'),'station');
    assert.match(await checking.locator('.kind').textContent(),/STATION · CALL/);
    const iconDsl='# Пять видов\n@ Начало\n  ? Готово?\n    да:\n      Действие\n      + Вызов\n    нет:\n      Другая операция\n',iconGraph=parseRailway(iconDsl,'.dsl');
    await send({type:'document',revision:++rev,dsl:true,sourceText:iconDsl,graph:iconGraph});
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent==='Пять видов');
    await page.locator('#theme').selectOption('light');
    const shapes=await page.locator('#railway-world .node').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>{
      const icons=[...n.querySelectorAll('.railway-icon')];return [icons[0]?.dataset.symbol,icons.map(i=>i.getAttribute('d'))];
    })));
    assert.deepEqual(Object.keys(shapes).sort(),['call','station','step','switch','terminal']);
    assert.equal(new Set(Object.values(shapes).map(a=>a.join('|'))).size,5);
    assert.equal(await page.locator('#railway-world .node circle').count(),0);
    assert.equal(await page.locator('#railway-legend svg:has(.railway-icon)').count(),5);
    assert.equal(await page.locator('#railway-legend svg:has(.track-arrow)').count(),1);
    await page.evaluate(()=>window.rasterPaths=[]);const iconPng=await exportPng('railway');
    const drawn=await page.evaluate(()=>window.rasterPaths);
    for(const d of Object.values(shapes).flat())assert.ok(drawn.includes(d),'same SVG icon Path2D in PNG');
    if(process.env.PNG_SAMPLE_DIR)fs.writeFileSync(path.join(process.env.PNG_SAMPLE_DIR,'railway-symbols.png'),iconPng.bytes);
    checked('Five unique SVG symbols and secondary CALL station label; all icon path geometry is rasterized in PNG');

    const analyze=require('../src/logic-analysis').analyzeLogic,logicButton=page.getByRole('button',{name:'Анализ логики',exact:true}),logicPanel=page.locator('#logic-panel');
    const literalDsl='# Проверка логики\n\n  ? true\n    да:\n      Продолжить\n    нет:\n      Отказ',literalGraph=parseRailway(literalDsl,'.dsl');
    await send({type:'document',revision:++rev,dsl:true,sourceText:literalDsl,graph:literalGraph});
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent==='Проверка логики');
    const oldRoutes=await routes();await logicButton.click();
    async function requestAfter(id=0){
      await page.waitForFunction(id=>window.hostMessages.some(m=>m.type==='analyzeLogic'&&m.requestId>id),id);
      const m=await page.evaluate(()=>window.hostMessages.filter(m=>m.type==='analyzeLogic').at(-1));
      assert.deepEqual(Object.keys(m).sort(),['machine','requestId','revision','type']);return m;
    }
    async function deliver(m,report){
      await send({type:'logicResult',requestId:m.requestId,revision:m.revision,machine:m.machine,report});
      await page.waitForFunction(status=>document.querySelector('#logic-panel').dataset.state===status,report.status);
    }
    const firstLogic=await requestAfter();assert.equal(firstLogic.machine,null);assert.equal(firstLogic.revision,rev);
    const literalReport=analyze(literalDsl,{dsl:true});await deliver(firstLogic,literalReport);
    assert.ok(await logicPanel.isVisible());assert.match(await logicPanel.locator('[data-code="contradiction"]').textContent(),/стр\. 3/);
    assert.match(await logicPanel.locator('#logic-limit-list').textContent(),/не доказывает правильность/);
    assert.deepEqual(await routes(),oldRoutes,'opening analysis does not change SVG routes');
    await page.getByRole('button',{name:'Исходник',exact:true}).click();assert.equal(await page.locator('#source-text').textContent(),literalDsl);
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    const unknownDsl=literalDsl.replace('? true','? externalCheck()');
    await send({type:'document',revision:++rev,dsl:true,sourceText:unknownDsl,graph:parseRailway(unknownDsl,'.dsl')});const nextLogic=await requestAfter(firstLogic.requestId);
    const staleLogic=await page.evaluate(m=>new Promise(resolve=>{
      const inspect=e=>{if(e.data?.type==='logicResult'&&e.data.requestId===m.requestId){
        window.removeEventListener('message',inspect);resolve(document.querySelector('#logic-panel').dataset.state);
      }};window.addEventListener('message',inspect);window.postMessage(m,'*');
    }),{type:'logicResult',requestId:firstLogic.requestId,revision:firstLogic.revision,machine:null,report:literalReport});
    assert.equal(staleLogic,'loading','old revision cannot replace pending analysis');
    await deliver(nextLogic,analyze(unknownDsl,{dsl:true}));assert.ok(await logicPanel.locator('[data-code="unknown-guard"]').count());assert.equal(await logicPanel.locator('[data-code="contradiction"]').count(),0);
    checked('Logic button: structural evidence, no route/source change, live revision refresh and stale reply rejection');
    await send({type:'document',revision:++rev,diagram:fullDiagram,sourceText:fullSource,graph:fullGraph,hierarchy:fullHierarchy});
    const rootLogic=await requestAfter(nextLogic.requestId);assert.equal(rootLogic.machine,null);
    await deliver(rootLogic,analyze(fullSource,{contract:fullHierarchy.machines.order.logicContract}));
    await page.getByRole('button',{name:'CHECKING',exact:true}).press('Enter');
    await page.getByRole('button',{name:'Открыть fulfillment →',exact:true}).press('Enter');
    const childLogic=await requestAfter(rootLogic.requestId);assert.equal(childLogic.machine,'fulfillment');
    await deliver(childLogic,analyze(fullHierarchy.machines.fulfillment.sourceText,{contract:fullHierarchy.machines.fulfillment.logicContract}));
    assert.match(await logicPanel.locator('#logic-title').textContent(),/order \/ fulfillment/);assert.match(await logicPanel.locator('#logic-summary').textContent(),/Узлы: 5, переходы: 5. Начало: NEW/);
    if(process.env.LOGIC_SCREENSHOT)await page.screenshot({path:process.env.LOGIC_SCREENSHOT});
    await logicPanel.getByRole('button',{name:'Закрыть анализ логики'}).click();assert.ok(await logicPanel.isHidden());
    const requestCount=await page.evaluate(()=>window.hostMessages.filter(m=>m.type==='analyzeLogic').length);
    await send({type:'document',revision:++rev,dsl:true,sourceText:literalDsl,graph:literalGraph});
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent==='Проверка логики');
    assert.equal(await page.evaluate(()=>window.hostMessages.filter(m=>m.type==='analyzeLogic').length),requestCount,'closed panel never requests analysis');
    checked('Open logic panel follows selected child and model entry; close stops analysis');



    // Manual rank capacity remains independent of viewport and zoom.
    await page.setViewportSize({width:900,height:900});
    await send({type:'document',revision:++rev,diagram:neutralDiagram,sourceText:neutral,graph:neutralGraph});
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent==='Маршрут обработки');
    const countField=page.locator('#railway-columns-count');
    if(await page.locator('#railway-wrap').textContent()==='Змейка'){
      assert.ok(await page.locator('#railway-columns-controls').isHidden());
      await page.locator('#railway-wrap').click();
    }
    const auto=page.locator('#railway-columns-auto'),more=page.locator('#railway-columns-plus'),less=page.locator('#railway-columns-minus');
    await auto.click();
    async function capacity(n,mode){
      await page.waitForFunction(([n,mode])=>{const s=document.querySelector('#railway-svg');
        return +s.dataset.columns===n&&s.dataset.columnMode===mode&&document.querySelector('#railway-columns-count').textContent===String(n);},[n,mode]);
      assert.equal(await countField.textContent(),String(n));
      assert.equal(await auto.getAttribute('aria-pressed'),String(mode==='auto'));
    }
    async function fits(){
      await page.waitForFunction(()=>{const s=document.querySelector('#railway-svg'),t=document.querySelector('#railway-world').getAttribute('transform');
        const z=Number(t.match(/scale\(([^)]+)\)/)[1]);const expected=Math.min(1,Math.max(1,s.getBoundingClientRect().width-30)/Number(s.dataset.fitWorldWidth));return Math.abs(z-expected)<1e-9;});
      return page.locator('#railway-world').evaluate(w=>Number(w.getAttribute('transform').match(/scale\(([^)]+)\)/)[1]));
    }
    await capacity(2,'auto');await fits();
    const semantic=(await routes()).map(e=>e.slice(0,3));
    if(process.env.PNG_COLUMNS_DIR)await page.screenshot({path:path.join(process.env.PNG_COLUMNS_DIR,'auto.png')});
    await more.click();await capacity(3,'manual');const scale3=await fits();
    await more.click();await capacity(4,'manual');const scale4=await fits();assert.ok(scale4<scale3);
    if(process.env.PNG_COLUMNS_DIR)await page.screenshot({path:path.join(process.env.PNG_COLUMNS_DIR,'manual.png')});
    await less.click();await capacity(3,'manual');assert.equal(await fits(),scale3);
    await more.click();await capacity(4,'manual');
    const manualRoutes=await routes();
    await page.setViewportSize({width:620,height:900});await capacity(4,'manual');assert.ok(await fits()<scale4);
    assert.deepEqual(await routes(),manualRoutes);
    await page.setViewportSize({width:1500,height:900});await capacity(4,'manual');assert.ok(await fits()>scale4);
    assert.deepEqual(await routes(),manualRoutes);
    await page.getByRole('button',{name:'Оптимизировать',exact:true}).click();await capacity(4,'manual');
    assert.deepEqual((await routes()).map(e=>e.slice(0,3)),semantic);await fits();
    const manualBounds=await page.locator('#railway-world').evaluate(el=>{const b=el.getBBox();return [Math.ceil(b.width+48),Math.ceil(b.height+48)];});
    const manualPng=await exportPng('railway');
    assert.ok(manualPng.info.w>=manualBounds[0]-16&&manualPng.info.h>=manualBounds[1]-16);
    await page.locator('#railway-wrap').click();assert.ok(await page.locator('#railway-columns-controls').isHidden());
    await page.locator('#railway-wrap').click();await capacity(4,'manual');
    assert.equal(await page.locator('#railway-optimize').textContent(),'Исходный вид');
    await page.setViewportSize({width:620,height:900});await capacity(4,'manual');await fits();
    await auto.click();await capacity(2,'auto');await less.click();await capacity(1,'manual');assert.ok(await less.isDisabled());await auto.click();await capacity(2,'auto');
    await page.setViewportSize({width:1240,height:900});await capacity(3,'auto');await fits();
    assert.ok(await page.locator('#json-view').isHidden());assert.equal(await page.locator('#source-text').textContent(),neutral);
    checked('Manual Snake 2→3→4, reversible fit width, resize, optimize, full PNG, straight/restore, Auto and exact original source');

    const converging=fixture('converging-flow'),cg=parseRailway(converging,'.drakon');
    await send({type:'document',revision:++rev,diagram:parseDiagram(converging),sourceText:converging,graph:cg});
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#title').textContent==='Neutral convergence');
    if(await page.locator('#railway-wrap').textContent()==='Выпрямить')await page.locator('#railway-wrap').click();
    if(await page.locator('#railway-optimize').textContent()==='Исходный вид')await page.locator('#railway-optimize').click();
    const beforeConverging=await routes(),basePng=await exportPng('railway');
    await page.locator('#railway-optimize').click();assert.match(await page.locator('#railway-summary').textContent(),/40 → 0/);
    const afterConverging=await routes();assert.deepEqual(afterConverging.map(e=>e.slice(0,3)),beforeConverging.map(e=>e.slice(0,3)));assert.notDeepEqual(afterConverging,beforeConverging);
    const parallelIds=cg.edges.map((e,i)=>[e,i]).filter(([e])=>e.from==='22'&&e.to==='10').map(([,i])=>i);
    const paths=await page.locator('#railway-world .edge').evaluateAll(es=>es.map(e=>e.querySelector('.track').getAttribute('d')));
    assert.notEqual(paths[parallelIds[0]],paths[parallelIds[1]]);
    const optimizedLight=await exportPng('railway');assert.notDeepEqual(optimizedLight.bytes,basePng.bytes);
    await page.locator('#theme').selectOption('dark');const optimizedDark=await exportPng('railway');assert.deepEqual(optimizedDark.info.background,[14,26,33,255]);assert.notDeepEqual(optimizedDark.bytes,optimizedLight.bytes);
    await page.locator('#theme').selectOption('light');await page.locator('#railway-optimize').click();assert.deepEqual(await routes(),beforeConverging);
    assert.ok((await exportPng('railway')).bytes.equals(basePng.bytes));
    assert.ok(await page.locator('#json-view').isHidden());assert.equal(await page.locator('#source-text').textContent(),converging);
    checked('Straight converging native flow 40→0 crossings, distinct parallel tracks, both themes and complete PNG, exact original view and source');
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    const actionToggle=page.locator('#railway-actions'),actionNode=page.locator('#railway-world .node[data-id="13"]');
    await actionNode.press('Enter');assert.equal(await page.locator('#railway-selection').textContent(),'Operation 1');
    assert.ok(!await actionToggle.isDisabled());await actionToggle.click();
    assert.equal(await actionToggle.textContent(),'Подробный вид');assert.equal(await page.locator('#railway-world .node[data-id="13"]').count(),0);
    assert.equal(await page.locator('#railway-world .node').count(),cg.nodes.length-8);
    assert.equal(await page.locator('#railway-world .edge').count(),cg.edges.length-8);
    assert.match(await page.locator('#railway-details').textContent(),/1\. #13 Operation 1/);
    assert.match(await page.locator('#railway-details').textContent(),/#3 → #13 · #13 → #12/);
    const covered=await page.locator('#railway-world .edge').evaluateAll(es=>es.flatMap(e=>JSON.parse(e.dataset.sourceIndices)).sort((a,b)=>a-b));
    assert.deepEqual(covered,cg.edges.map((_,i)=>i));
    assert.equal(await page.locator('#railway-world .action-caption').count(),8);
    await page.locator('#railway-optimize').click();assert.match(await page.locator('#railway-summary').textContent(),/40 → 0/);
    const compactSymbols=await page.locator('#railway-world .compact-node').evaluateAll(es=>es.map(e=>({id:e.dataset.id,baseline:+e.dataset.baseline,house:e.classList.contains('station'),visibleCard:getComputedStyle(e.querySelector('.compact-hit')).stroke!=='none'||getComputedStyle(e.querySelector('.compact-hit')).fill!=='none',bases:[...e.querySelectorAll('.compact-local-track')].map(p=>p.getAttribute('d'))})));
    assert.deepEqual(await page.locator("#railway-world .compact-glyph").evaluateAll(es=>[...new Set(es.map(e=>e.dataset.symbol))]),["station"],"questions and endpoints use the house role too");
    assert.equal(compactSymbols.length,16);assert.ok(compactSymbols.every(x=>x.baseline===26&&!x.visibleCard));
    assert.ok(compactSymbols.every(x=>x.bases.length===0),'no perpendicular inner station connectors');
    const directPorts=await page.locator('#railway-world').evaluate(world=>{
     const nodes=new Map([...world.querySelectorAll('.compact-node')].map(e=>[e.dataset.id,{x:+e.dataset.x,y:+e.dataset.y,width:+e.querySelector('.compact-hit').getAttribute('width')}]));
     return [...world.querySelectorAll('.edge')].every(e=>{const p=e.querySelector('.track');return [[p.getPointAtLength(0),nodes.get(e.dataset.from)],[p.getPointAtLength(p.getTotalLength()),nodes.get(e.dataset.to)]].every(([v,n])=>{const x=v.x-n.x,y=v.y-n.y,half=n.width/2;return Math.abs(Math.abs(x-half)-16)<.05&&y>=12.95&&y<=26.05||Math.abs(x-half)<.05&&(Math.abs(y)<.05||Math.abs(y-26)<.05);});});
    });assert.ok(directPorts,'all tracks meet direct house contour ports');
    const trains=await page.locator('#railway-world .action-train').evaluateAll(es=>es.map(e=>({contacts:JSON.parse(e.dataset.contacts),circles:[...e.querySelectorAll('circle')].map(c=>[+c.getAttribute('cx'),+c.getAttribute('cy'),+c.getAttribute('r')]),d:e.parentElement.querySelector('.track').getAttribute('d')})));
    assert.equal(trains.length,8);for(const t of trains)for(const [i,c] of t.contacts.entries())assert.ok(Math.abs(Math.hypot(t.circles[i][0]-c[0],t.circles[i][1]-c[1])-t.circles[i][2])<1e-6);
    const compactPng=await exportPng('railway');assert.notDeepEqual(compactPng.bytes,optimizedLight.bytes);assert.ok(compactPng.info.w<optimizedLight.info.w*.8,'compact full PNG actually shrinks');
    await page.locator('#theme').selectOption('dark');const compactDark=await exportPng('railway');assert.notDeepEqual(compactDark.bytes,compactPng.bytes);await page.locator('#theme').selectOption('light');
    await page.locator('#railway-wrap').click();assert.equal(await page.locator('#railway-world .action-caption').count(),8);assert.equal(await page.locator('#railway-world .node').count(),16);
    await page.locator('#railway-wrap').click();await page.locator('#railway-optimize').click();await actionToggle.click();
    assert.equal(await actionToggle.textContent(),'Действия на рельсах');assert.deepEqual(await routes(),beforeConverging);
    assert.ok(await page.locator('#json-view').isHidden());assert.equal(await page.locator('#source-text').textContent(),converging);
    checked('Action chains on rails preserve exact ordered source edges/actions, selection, optimize, Snake, both theme PNGs, detailed restoration and unchanged source');
    const callFlow=JSON.stringify({type:'drakon',name:'Function station navigation',items:{h:{type:'header',content:'Function station navigation'},s:{type:'branch',branchId:0,content:'Start',one:'prepare'},prepare:{type:'action',content:'Prepare',one:'invoke'},invoke:{type:'insertion',content:'fulfillment',one:'end'},end:{type:'end'}}});
    const callDiagram=parseDiagram(callFlow),callGraph=parseRailway(callFlow,'.drakon'),callHierarchy=await resolveHierarchy(fullPath,callDiagram,()=>undefined,callFlow,callGraph);
    await send({type:'document',revision:++rev,diagram:callDiagram,sourceText:callFlow,graph:callGraph,hierarchy:callHierarchy});
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#railway-title').textContent.includes('Function station navigation'));
    await actionToggle.click();assert.equal(await page.locator('#railway-world .node[data-id="invoke"] .compact-glyph[data-symbol="function"]').count(),3);
    await page.locator('#railway-world .node[data-id="invoke"]').press('Enter');await page.getByRole('button',{name:'Открыть fulfillment →',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent.includes('order / fulfillment'));assert.ok(await actionToggle.isDisabled(),'formal checker mode retains details and exact source keys');
    await page.locator('#railway-back').click();await page.waitForFunction(()=>document.querySelector('#railway-title').textContent.includes('Function station navigation'));assert.equal(await actionToggle.textContent(),'Подробный вид');
    await actionToggle.click();
    checked('Compact locomotive call retains its original ID and real child navigation; formal mode cannot be folded');
    const noAction='# No folded action\n  ? Ready?\n    да:\n    нет:\n';
    await send({type:'document',revision:++rev,dsl:true,sourceText:noAction,graph:parseRailway(noAction,'.dsl')});await page.waitForFunction(()=>document.querySelector('#title').textContent==='No folded action');
    assert.ok(!await actionToggle.isDisabled());await actionToggle.click();assert.ok(await page.locator('#railway-world .compact-node').count()>=2);assert.equal(await page.locator('#railway-world .action-train').count(),0);await actionToggle.click();
    // Finite state checking runs in the host; exercise the actual rendered
    // report and source-keyed counterexample mapping, not text matching.
    const modelSource=fs.readFileSync(path.join(__dirname,'fixtures/finite-order.dsl'),'utf8');
    const contract=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/finite-order.model.json'),'utf8'));
    const modelGraph=parseRailway(modelSource,'.dsl');modelGraph.entry=[contract.initialMode];
    const modelCheck=require('../src/model-check').checkModel;
    await send({type:'document',revision:++rev,dsl:true,sourceText:modelSource,graph:modelGraph});
    await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#railway-title').textContent==='Проверка заказа');
    await logicButton.click();const modelRequest=await requestAfter(childLogic.requestId);
    const report={...analyze(modelSource,{dsl:true,contract}),modelCheck:modelCheck(modelSource,{dsl:true,contract})};
    assert.equal(report.modelCheck.status,'counterexample');
    await deliver(modelRequest,report);
    assert.equal(await page.locator('#logic-model').getAttribute('data-state'),'counterexample');
    assert.match(await page.locator('#logic-model').textContent(),/Завершённый заказ требует резерва/);
    assert.equal(await page.locator('#logic-model ol li').count(),2);
    const beforeModelRoutes=await routes();
    if(process.env.MODEL_SCREENSHOT)await page.screenshot({path:process.env.MODEL_SCREENSHOT+'-report.png'});
    await page.getByRole('button',{name:'Показать контрпример на железной дороге'}).click();
    assert.ok(await logicPanel.isHidden());
    const witness=report.modelCheck.counterexample,expectedKeys=witness.steps.filter(s=>s.edgeKey).map(s=>s.edgeKey).sort();
    async function assertWitness(){
      assert.deepEqual(await page.locator('#railway-world .edge.witness-track').evaluateAll(es=>es.map(e=>e.dataset.sourceKey).sort()),expectedKeys);
      assert.equal(await page.locator('#railway-world .node.witness-start').getAttribute('data-id'),'NEW');
      assert.equal(await page.locator('#railway-world .node.witness-end').getAttribute('data-id'),'DONE');
      assert.ok(await page.locator('#railway-witness').isVisible());
      assert.deepEqual((await routes()).map(e=>e.slice(0,3)),beforeModelRoutes.map(e=>e.slice(0,3)));
    }
    await assertWitness();
    await page.locator('#theme').selectOption('light');
    if(process.env.MODEL_SCREENSHOT)await page.screenshot({path:process.env.MODEL_SCREENSHOT+'-map.png'});
    const lightStroke=await page.locator('.witness-track .track').first().evaluate(e=>getComputedStyle(e).stroke);
    await page.locator('#theme').selectOption('dark');await assertWitness();
    assert.notEqual(await page.locator('.witness-track .track').first().evaluate(e=>getComputedStyle(e).stroke),lightStroke);
    await page.locator('#plus').click();await assertWitness();
    await page.locator('#railway-wrap').click();await assertWitness();
    await page.locator('#railway-optimize').click();await assertWitness();
    const highlightedPng=await exportPng('railway');
    await page.locator('#railway-witness-clear').click();assert.equal(await page.locator('.witness-track').count(),0);
    const ordinaryPng=await exportPng('railway');assert.notDeepEqual(highlightedPng.bytes,ordinaryPng.bytes);assert.equal(highlightedPng.info.w,ordinaryPng.info.w);assert.equal(highlightedPng.info.h,ordinaryPng.info.h);
    await logicButton.click();const modelAgain=await requestAfter(modelRequest.requestId);await deliver(modelAgain,report);
    await page.getByRole('button',{name:'Показать контрпример на железной дороге'}).click();await assertWitness();
    await send({type:'document',revision:++rev,dsl:true,sourceText:modelSource,graph:modelGraph});
    await page.waitForFunction(()=>!document.querySelectorAll('.witness-track').length);
    await page.getByRole('button',{name:'Исходник',exact:true}).click();assert.equal(await page.locator('#source-text').textContent(),modelSource);
    checked('Finite model counterexample shows exact source routes and steps, distinct themes, zoom/wrap/optimization persist, clear and new revision remove it');
    // The W-method host exports only a chosen suite; the webview sends no
    // path/model. Imported observations show the *expected* route.
    {
      await page.getByRole('button',{name:'Железная дорога',exact:true}).click();
      await logicButton.click();const req=await requestAfter(modelAgain.requestId);
      const fixed=structuredClone(contract);fixed.rules['Установить резерв'].set.reserved=true;
      await deliver(req,{...analyze(modelSource,{dsl:true,contract:fixed}),modelCheck:modelCheck(modelSource,{dsl:true,contract:fixed})});
      const wGenerate=page.locator('#conformance-generate'),wCompare=page.locator('#conformance-compare'),bound=page.locator('#conformance-bound');
      await page.waitForFunction(()=>!document.querySelector('#conformance-bound').disabled);
      assert.ok(await wGenerate.isDisabled());await bound.fill('4');assert.ok(!await wGenerate.isDisabled());
      await wGenerate.click();const generated=await page.evaluate(()=>window.hostMessages.filter(m=>m.type==='conformanceGenerate').at(-1));
      assert.deepEqual(Object.keys(generated).sort(),['machine','maxStates','requestId','revision','type']);assert.equal(generated.maxStates,4);
      const engine=require('../src/conformance'),plan=engine.generate(modelSource,{dsl:true,contract:fixed,maxStates:4});assert.equal(plan.status,'ready');
      await send({type:'conformanceResult',revision:generated.revision,requestId:generated.requestId,machine:generated.machine,result:{status:'saved',reason:'Saved',cases:plan.suite.cases.length,totalSteps:plan.totalSteps,variants:plan.suite.variants}});
      await page.waitForFunction(()=>!document.querySelector('#conformance-compare').disabled);await wCompare.click();
      const compareRequest=await page.evaluate(()=>window.hostMessages.filter(m=>m.type==='conformanceCompare').at(-1));
      const observed={format:'drakon-w-results-v1',suiteId:plan.suite.suiteId,cases:plan.suite.cases.map(c=>({id:c.id,initial:c.initial,outputs:structuredClone(c.outputs)}))};
      const broken=observed.cases.find(c=>c.outputs.some(x=>x.mode==='DONE'));broken.outputs.find(x=>x.mode==='DONE').data.reserved=false;
      const mismatch=engine.compare(plan,observed);assert.equal(mismatch.status,'mismatch');
      await send({type:'conformanceResult',requestId:compareRequest.requestId,revision:compareRequest.revision,machine:compareRequest.machine,result:mismatch});
      await page.waitForFunction(()=>!document.querySelector('#conformance-route').hidden);
      assert.match(await page.locator('#conformance-details').textContent(),/"actual"/);
      await page.locator('#conformance-route').click();assert.ok(await logicPanel.isHidden());
      assert.equal(await page.locator('#railway-witness-label').textContent(),'Расхождение со спецификацией');
      assert.match(await page.locator('#railway-witness-summary').textContent(),/ожидаемый маршрут/);
      assert.deepEqual(await page.locator('.witness-track').evaluateAll(es=>es.map(e=>e.dataset.sourceKey).sort()),mismatch.witness.steps.filter(s=>s.edgeKey).map(s=>s.edgeKey).sort());
      await page.locator('#railway-witness-clear').click();
      await page.getByRole('button',{name:'Исходник',exact:true}).click();
      checked('W-method: explicit finite bound, exact host messages, imported mismatch highlights expected DRAKON route');
    }

    const petriButton=page.getByRole('button',{name:'Сеть Петри',exact:true});assert.ok(await petriButton.isDisabled());
    await page.waitForFunction(r=>window.hostMessages.some(m=>m.type==='projectPetri'&&m.revision===r),rev);
    const project=await page.evaluate(r=>window.hostMessages.filter(m=>m.type==='projectPetri'&&m.revision===r).at(-1),rev);
    assert.deepEqual(Object.keys(project).sort(),['machine','requestId','revision','type']);assert.match(await petriButton.getAttribute('title'),/Проверяю/);
    const projection=require('../src/petri-projection').projectPetri(modelSource,{dsl:true,contract});
    await send({type:'petriProjection',revision:project.revision,requestId:project.requestId,machine:project.machine,projection});
    await page.waitForFunction(()=>!document.querySelector('#petri-view').disabled);await petriButton.click();
    await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='ready');
    assert.equal(await page.locator('#petri-input option').count(),2);
    await page.locator('#petri-input').selectOption('1');assert.match(await page.locator('#petri-projection-refs').textContent(),/C2 · DONE.*reserved":false/);
    if(process.env.PETRI_PROJECTION_SCREENSHOT)await page.screenshot({path:process.env.PETRI_PROJECTION_SCREENSHOT});
    await page.getByRole('button',{name:'Шаг',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.steps==='1');
    await page.locator('#petri-play').click();await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='completed');
    assert.equal(await page.locator('#petri-status').getAttribute('data-steps'),'2');assert.match(await page.locator('#petri-marking').textContent(),/DONE.*Configuration: C2 ×1/);
    await page.getByRole('button',{name:'Исходник',exact:true}).click();assert.equal(await page.locator('#source-text').textContent(),modelSource);
    await petriButton.click();await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='ready');assert.equal(await page.evaluate(r=>window.hostMessages.filter(m=>m.type==='projectPetri'&&m.revision===r).length,rev),1,'cached projection reused within same document revision');
    // While the active view refreshes, the old projection is disabled;
    // stale replies cannot enable the button for the new revision.
    await send({type:'document',revision:++rev,dsl:true,sourceText:modelSource,graph:modelGraph});await page.waitForFunction(r=>window.hostMessages.some(m=>m.type==='projectPetri'&&m.revision===r),rev);assert.ok(await petriButton.isDisabled());
    const newest=await page.evaluate(r=>window.hostMessages.filter(m=>m.type==='projectPetri'&&m.revision===r).at(-1),rev);
    await send({type:'petriProjection',revision:project.revision,requestId:project.requestId,machine:project.machine,projection});assert.ok(await petriButton.isDisabled());
    await send({type:'petriProjection',revision:newest.revision,requestId:newest.requestId,machine:newest.machine,projection:{status:'unsupported',reason:'Нет формального контракта'}});
    await page.waitForFunction(()=>document.querySelector('#petri-view').dataset.support==='unsupported');assert.ok(await petriButton.isDisabled());assert.match(await petriButton.getAttribute('title'),/Нет формального контракта/);assert.ok(await page.locator('#petri-conversion-panel').isHidden());
    // Recover on a new supported revision; no manual click can enable an unsupported projection.
    await send({type:'document',revision:++rev,dsl:true,sourceText:modelSource,graph:modelGraph});await page.waitForFunction(r=>window.hostMessages.some(m=>m.type==='projectPetri'&&m.revision===r),rev);
    const recovered=await page.evaluate(r=>window.hostMessages.filter(m=>m.type==='projectPetri'&&m.revision===r).at(-1),rev);
    await send({type:'petriProjection',revision:recovered.revision,requestId:recovered.requestId,machine:recovered.machine,projection});await page.waitForFunction(()=>!document.querySelector('#petri-view').disabled);await petriButton.click();await page.waitForFunction(()=>document.querySelector('#petri-status').dataset.state==='ready');
    // Invalid native source is not considered a supported Petri profile.
    await send({type:'document',revision:++rev,sourceText:'{',error:'Invalid JSON'});await page.waitForFunction(r=>window.hostMessages.some(m=>m.type==='projectPetri'&&m.revision===r),rev);
    const invalid=await page.evaluate(r=>window.hostMessages.filter(m=>m.type==='projectPetri'&&m.revision===r).at(-1),rev),invalidProjection=require('../src/petri-projection').projectPetri('{',{});
    assert.equal(invalidProjection.status,'unsupported');await send({type:'petriProjection',revision:invalid.revision,requestId:invalid.requestId,machine:invalid.machine,projection:invalidProjection});await page.waitForFunction(()=>document.querySelector('#petri-view').dataset.support==='unsupported');assert.ok(await petriButton.isDisabled());
    checked('DRAKON Petri capability preflight disables loading/unsupported, cache, stale rejection, active fallback, recovery and exact final marking');



    // Real native canvas: selective, nested and global fold/unfold; source
    // and structural railway still refer to the unchanged graph.
    const foldFixture=JSON.stringify({type:'drakon',name:'Workshop fold',items:{
      start:{type:'branch',branchId:0,content:'Start',one:'a'},
      a:{type:'action',content:'Collect material',one:'b'},
      b:{type:'action',content:'Inspect material',one:'q'},
      q:{type:'question',content:'Ready?',flag1:1,one:'done',two:'q2'},
      done:{type:'action',content:'Pack',one:'end'},
      q2:{type:'question',content:'Repair?',flag1:1,one:'repair',two:'reject'},
      repair:{type:'action',content:'Repair',one:'end'},
      reject:{type:'action',content:'Reject',one:'end'},end:{type:'end'}}});
    const fd=parseDiagram(foldFixture),fg=parseRailway(foldFixture,'.drakon');
    await send({type:'document',revision:++rev,diagram:fd,graph:fg,sourceText:foldFixture});
    await page.locator('#diagram-view').click();
    await page.waitForFunction(()=>!document.querySelector('#fold-all').hidden&&!document.querySelector('#fold-all').disabled);
    await page.locator('#fold-summary').click();
    assert.equal(await page.locator('#fold-buttons button').count(),3);
    await page.evaluate(()=>window.renderedTexts=[]);
    await page.locator('#fold-a').click();
    await page.waitForFunction(()=>document.querySelector('#fold-a')?.getAttribute('aria-expanded')==='false'&&!document.querySelector('#fold-a').disabled);
    assert.ok((await page.evaluate(()=>window.renderedTexts.join(' '))).includes('⊕'));
    assert.equal(await page.locator('#fold-q').getAttribute('aria-expanded'),'true');
    await page.locator('#fold-q2').click();
    await page.waitForFunction(()=>document.querySelector('#fold-q2')?.getAttribute('aria-expanded')==='false'&&!document.querySelector('#fold-q2').disabled);
    await page.locator('#fold-q').click();
    await page.waitForFunction(()=>!document.querySelector('#fold-q2')&&!document.querySelector('#fold-all').disabled);
    await page.locator('#fold-q').click();
    await page.waitForFunction(()=>document.querySelector('#fold-q2')?.getAttribute('aria-expanded')==='false'&&!document.querySelector('#fold-q2').disabled);
    await page.locator('#fold-all').click();
    await page.waitForFunction(()=>document.querySelector('#fold-all').textContent==='Свернуть всё'&&!document.querySelector('#fold-all').disabled);
    await page.locator('#fold-all').click();
    await page.waitForFunction(()=>document.querySelector('#fold-all').textContent==='Развернуть всё'&&!document.querySelector('#fold-all').disabled);
    assert.equal(await page.locator('#fold-buttons button').count(),2);
    // Hit the actual drawn macroicon, not just its accessible companion button.
    await page.locator('#theme').selectOption('light');
    await page.locator('#fit-view').click();
    const clickPoint=await page.locator('#area canvas').first().evaluate(c=>{
      const r=c.getBoundingClientRect(),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      // The first teal insertion fill belongs to the first folded sequence.
      for(let y=0;y<c.height-25;y++)for(let x=0;x<c.width-25;x++){
        const i=(y*c.width+x)*4;
        if(data[i]===216&&data[i+1]===245&&data[i+2]===238&&data[i+3]===255)
          return {x:r.x+(x+15)*r.width/c.width,y:r.y+(y+20)*r.height/c.height};
      }
      return null;
    });
    assert.ok(clickPoint,'collapsed macroicon marker is drawn');
    await page.mouse.click(clickPoint.x,clickPoint.y);
    await page.waitForFunction(()=>document.querySelector('#fold-a')?.getAttribute('aria-expanded')==='true'&&!document.querySelector('#fold-all').disabled);
    await page.locator('#fold-a').click();
    await page.waitForFunction(()=>document.querySelector('#fold-a')?.getAttribute('aria-expanded')==='false'&&!document.querySelector('#fold-all').disabled);
    const foldedPng=await exportPng('diagram');
    await page.locator('#railway-view').click();assert.ok(await page.locator('#fold-all').isHidden());
    assert.equal(await page.locator('#railway-world .edge').count(),fg.edges.length);
    await page.locator('#diagram-view').click();
    assert.equal(await page.locator('#fold-all').textContent(),'Развернуть всё');
    await page.locator('#fold-all').click();
    await page.waitForFunction(()=>document.querySelector('#fold-all').textContent==='Свернуть всё'&&!document.querySelector('#fold-all').disabled);
    const fullPng=await exportPng('diagram');
    assert.ok(fullPng.info.h>foldedPng.info.h||fullPng.info.w>foldedPng.info.w);
    await send({type:'document',revision:++rev,diagram:fd,graph:fg,sourceText:foldFixture});
    await page.waitForFunction(()=>document.querySelector('#fold-all').textContent==='Свернуть всё'&&!document.querySelector('#fold-all').disabled);
    checked('Native blocks: selective and nested folding, global restore, exact projection PNG, railway unaffected and revision reset');

    assert.deepEqual(unexpected,[]);
    assert.deepEqual(await page.evaluate(()=>window.cspViolations??[]),[]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(violations,[]);
    await checkPetri(browser,checked);
    await checkRailwayProgramming(browser,checked);
    console.log('RESULT',checks+' browser scenarios passed; errors=0; external requests=0; assets='+new Set(requested).size);
    if(process.env.PREVIEW_SCREENSHOT) {
      await page.setViewportSize({width:1360,height:900});
      await page.waitForFunction(()=>document.querySelector('#area canvas').width>1100);
      await show('screenshot-warehouse',fixture('Orders'));
      await page.screenshot({path:process.env.PREVIEW_SCREENSHOT});
    }
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
