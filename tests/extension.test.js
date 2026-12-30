'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {setTimeout:sleep} = require('node:timers/promises');
const source=fs.readFileSync(path.join(__dirname,'fixtures','minimal.drakon'),'utf8');
function uri(name) {return {scheme:'file',path:name,fsPath:name,toString:()=>name};}
function signal() {
  const handlers=new Set();
  return Object.assign(handler=>{handlers.add(handler);return {dispose(){handlers.delete(handler);}};},
    {fire(value){for(const h of handlers)h(value);},get size(){return handlers.size;}});
}
function harness(kind="drakon",filename="/test/scheme."+kind) {
  const events={message:signal(),document:signal(),create:signal(),change:signal(),delete:signal(),dispose:signal()};
  const messages=[];const file=uri(filename);let disk=source, buffer=source, failRead=false, delayRead=0;
  let providers=[],providerEntry,watcherDisposed=false,writes=0,dialogCalls=0,dialogResult,openSourceCalls=[],commands=new Map(),warningResult,warningCalls=0,openDialogResult;
  const workspace={
    onDidChangeTextDocument:events.document,
    fs:{
      stat:async()=>{if(failRead)throw Error('Файл отсутствует');return {size:Buffer.byteLength(disk)};},
      readFile:async()=>{const snapshot=disk;await sleep(delayRead);return Buffer.from(snapshot,'utf8');},
      writeFile(){writes++;throw Error('unexpected write');}
    },
    createFileSystemWatcher:()=>({onDidCreate:events.create,onDidChange:events.change,
      onDidDelete:events.delete,dispose(){watcherDisposed=true;}})
  };
  const fake={workspace,Uri:{joinPath:(u,...xs)=>uri(u.toString()+'/'+xs.join('/'))},
    RelativePattern:class{constructor(base,pattern){this.base=base;this.pattern=pattern;}},
    ViewColumn:{Beside:-2,Active:-1},commands:{registerCommand:(id,f)=>{commands.set(id,f);return {dispose(){}}},executeCommand:async(...args)=>{openSourceCalls.push(args);}},
    window:{tabGroups:{all:[]},showTextDocument:async(doc,opts)=>{openSourceCalls.push([doc,opts]);},showWarningMessage:async()=>{warningCalls++;return warningResult;},showSaveDialog:async options=>{dialogCalls++;return dialogResult;},showOpenDialog:async()=>openDialogResult,registerCustomEditorProvider:(name,provider,options)=>{providers.push({name,provider,options});return {dispose(){}};}}};
  const original=Module._load;
  let extension;
  try {Module._load=function(id,...args){if(id==='vscode')return fake;return original.call(this,id,...args);};extension=require('../src/extension');}
  finally{Module._load=original; delete require.cache[require.resolve('../src/extension')];}
  const document={uri:file,isDirty:false,getText:()=>buffer};
  const panel={webview:{asWebviewUri:u=>u,cspSource:'https://local.invalid',
    onDidReceiveMessage:events.message,postMessage:async m=>{messages.push(m);return true;}},
    onDidDispose:events.dispose};
  const context={extensionUri:uri('/extension'),subscriptions:[]};
  extension.activate(context);
  providerEntry=providers.find(x=>x.name===(kind==='dsl'?'inexsu.drakonRailwayPetriModelChecker.dslPreview':kind==='railway'?'inexsu.drakonRailwayPetriModelChecker.railwayFilePreview':kind==='railway.json'?'inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview':kind==='petri.json'?'inexsu.drakonRailwayPetriModelChecker.petriPreview':'inexsu.drakonRailwayPetriModelChecker.nativePreview'));
  providerEntry.provider.resolveCustomTextEditor(document,panel);
  return {events,panel,document,messages,providerEntry,file,
    commands,openSourceCalls,get warningCalls(){return warningCalls;},chooseWarning(result){warningResult=result;},get writes(){return writes;},get dialogCalls(){return dialogCalls;},choosePng(result){dialogResult=result;},chooseResults(result){openDialogResult=result;},get watcherDisposed(){return watcherDisposed;},
    disk(value){disk=value;},buffer(value){buffer=value;},
    readFail(value){failRead=value;},delay(value){delayRead=value;}};
}
const renamed=name=>JSON.stringify({...JSON.parse(source),name});
test('custom editor is registered; CSP and local-only resources',()=>{
  const h=harness();
  assert.equal(h.providerEntry.name,'inexsu.drakonRailwayPetriModelChecker.nativePreview');
  assert.equal(h.providerEntry.options.supportsMultipleEditorsPerDocument,true);
  assert.equal(h.panel.webview.options.enableCommandUris,false);
  assert.equal(h.panel.webview.options.localResourceRoots.length,1);
  assert.match(h.panel.webview.html,/default-src 'none'/);
  assert.match(h.panel.webview.html,/connect-src 'none'/);
  assert.match(h.panel.webview.html,/script-src 'nonce-[^']+'/);
  assert.ok(!h.panel.webview.html.includes('unsafe-eval'));
  h.events.dispose.fire();
});
test('initial handshake previews current text; malicious webview message cannot write',async()=>{
  const h=harness();h.events.message.fire({type:'write',contents:'BAD'});
  assert.equal(h.messages.length,0);h.events.message.fire({type:'ready'});await sleep(150);
  assert.equal(h.messages.at(-1).diagram.name,'Минимум');assert.equal(h.messages.at(-1).sourceText,source);assert.equal(h.writes,0);
  h.events.dispose.fire();
});
test('external atomic recreation renders disk content and preserves dirty buffer',async()=>{
  const h=harness();h.events.message.fire({type:'ready'});await sleep(150);
  h.disk(renamed('Агент обновил'));h.events.create.fire(h.file);await sleep(150);
  assert.equal(h.messages.at(-1).diagram.name,'Агент обновил');
  h.document.isDirty=true;h.buffer(renamed('Редактор'));h.events.document.fire({document:h.document});
  h.disk(renamed('Диск'));h.events.change.fire(h.file);await sleep(150);
  assert.equal(h.messages.at(-1).diagram.name,'Редактор');assert.equal(h.writes,0);
  h.events.dispose.fire();
});
test('broken document and deleted file produce errors; valid restoration recovers',async()=>{
  const h=harness();h.buffer('{broken');h.events.message.fire({type:'ready'});await sleep(150);
  assert.match(h.messages.at(-1).error,/JSON/);assert.equal(h.messages.at(-1).sourceText,'{broken');
  h.readFail(true);h.events.delete.fire(h.file);await sleep(150);
  assert.match(h.messages.at(-1).error,/не удалось прочитать/i);
  h.readFail(false);h.disk(renamed('Восстановлено'));h.events.create.fire(h.file);await sleep(150);
  assert.equal(h.messages.at(-1).diagram.name,'Восстановлено');
  h.events.dispose.fire();
});
test('an old async disk read cannot replace a newer editor revision; dispose unsubscribes',async()=>{
  const h=harness();h.events.message.fire({type:'ready'});await sleep(150);
  h.delay(300);h.disk(renamed('Устаревшее'));h.events.change.fire(h.file);await sleep(120);
  h.document.isDirty=true;h.buffer(renamed('Свежая схема'));h.events.document.fire({document:h.document});
  await sleep(480);assert.equal(h.messages.at(-1).diagram.name,'Свежая схема');
  assert.ok(!h.messages.some(m=>m.diagram?.name==='Устаревшее'));
  h.events.dispose.fire();assert.equal(h.events.change.size,0);assert.equal(h.events.document.size,0);
  assert.equal(h.watcherDisposed,true);
  const n=h.messages.length;h.events.document.fire({document:h.document});await sleep(150);assert.equal(h.messages.length,n);
});

test('DSL provider shows structural graph and exact source, without native conversion',async()=>{
 const h=harness('dsl'),text='# Order\n  ? Ready?\n    да:\n      Ship\n    нет:\n      Reject\n';
 h.buffer(text);h.events.message.fire({type:'ready'});await sleep(150);
 const m=h.messages.at(-1);assert.equal(m.dsl,true);assert.equal(m.diagram,undefined);assert.equal(m.graph.title,'Order');assert.equal(m.sourceText,text);assert.equal(h.writes,0);h.events.dispose.fire();
});

test('strict native failure cannot render a native canvas; independent inert railway projection is explicit',async()=>{
 const h=harness(),data=JSON.stringify({...JSON.parse(source),unknownMetadata:'not supported by native viewer'});
 h.buffer(data);h.events.message.fire({type:'ready'});await sleep(150);
 const m=h.messages.at(-1);assert.match(m.error,/Неизвестное поле/);assert.equal(m.diagram,undefined);assert.ok(m.graph.nodes.length>0);assert.equal(m.sourceText,data);assert.equal(h.writes,0);h.events.dispose.fire();
});

test('PNG bridge rejects forged paths and malformed input, and opens a Save dialog only for an image',async()=>{
  const h=harness(),data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jh/oAAAAASUVORK5CYII=';
  h.events.message.fire({type:'savePng',requestId:1,view:'diagram',data});await sleep(20);assert.equal(h.dialogCalls,0);
  h.events.message.fire({type:'ready'});await sleep(150);
  let id=1;const send=async message=>{const requestId=++id;h.events.message.fire({type:'savePng',requestId,...message});await sleep(40);const receipt=h.messages.at(-1);assert.equal(receipt.requestId,message.requestId??requestId);return receipt;};
  assert.equal((await send({requestId:0,view:'diagram',data})).ok,false);
  assert.equal((await send({view:'diagram',data,path:'/test/scheme.drakon'})).ok,false);
  assert.equal((await send({view:'railway',data:'not png'})).ok,false);
  assert.equal(h.dialogCalls,0);
  assert.equal((await send({view:'diagram',data})).cancelled,true);assert.equal(h.dialogCalls,1);
  h.choosePng({scheme:'file',fsPath:'/test/scheme.drakon'});
  assert.equal((await send({view:'diagram',data})).ok,false);assert.equal(h.dialogCalls,2);assert.equal(h.writes,0);
  h.events.dispose.fire();
});

test('logic bridge uses only the exact document snapshot, rejects forged machine/source and stale revisions',async()=>{
 const h=harness();h.events.message.fire({type:'ready'});await sleep(150);
 const doc=h.messages.at(-1),command={type:'analyzeLogic',requestId:1,revision:doc.revision,machine:null};
 for(const bad of [{...command,machine:'../other'},{...command,source:'fake'},{...command,revision:doc.revision-1}]){
  const before=h.messages.length;h.events.message.fire(bad);assert.equal(h.messages.length,before);
 }
 h.events.message.fire(command);let res=h.messages.at(-1);
 assert.equal(res.type,'logicResult');assert.equal(res.revision,doc.revision);assert.equal(res.report.nodeCount,5);assert.equal(res.report.findings.length,0);
 const changed=JSON.parse(source);changed.items.orphan={type:'action',one:'1'};
 h.document.isDirty=true;h.buffer(JSON.stringify(changed));h.events.document.fire({document:h.document});
 const before=h.messages.length;h.events.message.fire(command);assert.equal(h.messages.length,before,'stale request rejected during refresh');
 await sleep(150);const latest=h.messages.at(-1);assert.match(latest.error,/недостижима/);
 h.events.message.fire({...command,revision:latest.revision,requestId:2});res=h.messages.at(-1);
 assert.equal(res.requestId,2);assert.ok(res.report.findings.some(f=>f.code==='unreachable'&&f.refs.includes('#orphan')));
 assert.equal(h.writes,0);assert.equal(h.dialogCalls,0);h.events.dispose.fire();
});


test('Petri editor optional read-only provider exact source, dirty refresh and no command bridge',async()=>{
 const h=harness('petri.json'),value=fs.readFileSync(path.join(__dirname,'fixtures/order.petri.json'),'utf8');
 assert.equal(h.providerEntry.name,'inexsu.drakonRailwayPetriModelChecker.petriPreview');assert.match(h.panel.webview.html,/connect-src 'none'/);assert.match(h.panel.webview.html,/petri-model.js/);
 h.buffer(value);h.events.message.fire({type:'ready'});await sleep(150);
 assert.equal(h.messages.at(-1).type,'petri-document');assert.equal(h.messages.at(-1).source,value);
 const before=h.messages.length;for(const m of [{type:'write',path:'/tmp/model',content:'bad'},{type:'fire',binding:'x'},{type:'ready'}])h.events.message.fire(m);
 assert.equal(h.messages.length,before);
 const changed=value.replace('Два заказа: склад и оплата','Обновлено');
 h.document.isDirty=true;h.buffer(changed);h.events.document.fire({document:h.document});await sleep(150);
 assert.equal(h.messages.at(-1).source,changed);assert.equal(h.writes,0);h.events.dispose.fire();assert.equal(h.events.document.size,0);
});


test('migration: new Marketplace and registry IDs are disjoint from legacy, lock roots agree',()=>{
  const manifest=require('../package.json'),lock=require('../package-lock.json');
  assert.equal(manifest.name,'vscode-drakon-railway-petri-model-checker');
  assert.equal(manifest.publisher,'InExSu');
  // The identity was introduced in 0.9.0, but later stable releases
  // must keep it. The exact requested version is enforced by release
  // guards, while this regression test checks the migration's floor.
  assert.match(manifest.version,/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/);
  const [major,minor]=manifest.version.split('.').map(BigInt);
  assert.ok(major>0n||minor>=9n,'New extension identity starts at version 0.9.0');
  assert.equal(lock.name,manifest.name);assert.equal(lock.version,manifest.version);
  assert.equal(lock.packages[''].name,manifest.name);assert.equal(lock.packages[''].version,manifest.version);
  const types=manifest.contributes.customEditors.map(e=>e.viewType);
  assert.equal(new Set(types).size,5);
  for(const old of ['inexsu.drakonPreview','inexsu.drakonDslPreview','inexsu.petriPreview'])assert.ok(!types.includes(old));
  assert.deepEqual(manifest.activationEvents,[...types.map(t=>'onCustomEditor:'+t),'onCommand:inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram','onCommand:inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram']);
  assert.deepEqual(manifest.contributes.commands,[{command:'inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram',title:'Схема ЖД',icon:'$(graph)'},{command:'inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram',title:'ДРАКОН',icon:'$(graph)'}]);assert.equal(manifest.contributes.configuration,undefined);
});

test('Railway Programming custom editor only reads exact model text, invalidates stale revisions and has no command bridge',async()=>{
 const h=harness('railway.json'),value=fs.readFileSync(path.join(__dirname,'../examples/order.railway.json'),'utf8');
 assert.equal(h.providerEntry.name,'inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview');
 assert.match(h.panel.webview.html,/connect-src 'none'/);assert.match(h.panel.webview.html,/railway-programming-engine.js/);
 h.buffer(value);h.events.message.fire({type:'ready'});await sleep(150);
 assert.equal(h.messages.at(-1).type,'rp-document');assert.equal(h.messages.at(-1).source,value);
 const before=h.messages.length;
 for(const m of [{type:'dispatch',event:'reserve'},{type:'write',path:'/tmp/target'},{type:'ready'}])h.events.message.fire(m);
 assert.equal(h.messages.length,before);assert.equal(h.writes,0);assert.equal(h.dialogCalls,0);
 h.document.isDirty=true;h.buffer(value.replace('Обработка заказа','Обновлено'));h.events.document.fire({document:h.document});
 assert.equal(h.messages.at(-1).type,'rp-loading');await sleep(150);assert.match(h.messages.at(-1).source,/Обновлено/);
 h.events.dispose.fire();assert.equal(h.events.document.size,0);
});

test('short .railway is registered as default but legacy .railway.json remains optional; no generic JSON selector',async()=>{
 const manifest=require('../package.json'),editors=manifest.contributes.customEditors;
 assert.deepEqual(editors.find(e=>e.viewType.endsWith('.railwayFilePreview')),{viewType:'inexsu.drakonRailwayPetriModelChecker.railwayFilePreview',displayName:'DRAKON Preview — Railway Programming',selector:[{filenamePattern:'*.railway'}],priority:'default'});
 assert.deepEqual(editors.find(e=>e.viewType.endsWith('.railwayProgrammingPreview')).selector,[{filenamePattern:'*.railway.json'}]);
 assert.equal(editors.find(e=>e.viewType.endsWith('.railwayProgrammingPreview')).priority,'option');
 assert.ok(editors.every(e=>e.selector.every(s=>s.filenamePattern!=='*.json')));
 const h=harness('railway'),source=fs.readFileSync(path.join(__dirname,'../examples/order.railway'),'utf8');
 assert.equal(source,fs.readFileSync(path.join(__dirname,'../examples/order.railway.json'),'utf8'));
 h.buffer(source);h.events.message.fire({type:'ready'});await sleep(150);
 assert.equal(h.messages.at(-1).type,'rp-document');assert.equal(h.messages.at(-1).source,source);assert.equal(h.writes,0);
 h.events.dispose.fire();
});

test('Railway source button opens only current document in native editor; scoped command returns to matching graph',async()=>{
 const h=harness('railway'),source=fs.readFileSync(path.join(__dirname,'../examples/order.railway'),'utf8');
 h.buffer(source);h.events.message.fire({type:'ready'});await sleep(150);const revision=h.messages.at(-1).revision;
 h.events.message.fire({type:'openSource',revision:revision-1});h.events.message.fire({type:'openSource',revision,path:'/wrong'});assert.equal(h.openSourceCalls.length,0);
 h.events.message.fire({type:'openSource',revision});await sleep(20);assert.equal(h.openSourceCalls.length,1);assert.equal(h.openSourceCalls[0][0],h.document);assert.equal(h.openSourceCalls[0][1].viewColumn,-2);
 const command=h.commands.get('inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram');await command(uri('/x/ordinary.json'));assert.equal(h.openSourceCalls.length,1);
 await command(h.file);assert.equal(h.openSourceCalls.at(-1)[2],'inexsu.drakonRailwayPetriModelChecker.railwayFilePreview');
 await command(uri('/x/file.railway.json'));assert.equal(h.openSourceCalls.at(-1)[2],'inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview');assert.equal(h.writes,0);h.events.dispose.fire();
});
test('Railway PNG bridge accepts only current valid requests, cancellation and explicit overwrite',async()=>{
 const h=harness('railway'),data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jh/oAAAAASUVORK5CYII=';
 h.buffer(fs.readFileSync(path.join(__dirname,'../examples/order.railway'),'utf8'));h.events.message.fire({type:'ready'});await sleep(150);const revision=h.messages.at(-1).revision;
 const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rp-png-'));
 try{
  const file=path.join(temp,'map.png'),send=async(requestId,extra={})=>{h.events.message.fire({type:'savePng',requestId,revision,view:'railway-programming',data,...extra});await sleep(70);return h.messages.at(-1);};
  assert.equal((await send(1,{path:'/forged'})).ok,false);assert.equal(h.dialogCalls,0);
  assert.equal((await send(2,{revision:revision-1})).ok,false);assert.equal(h.dialogCalls,0);
  assert.equal((await send(3)).cancelled,true);assert.equal(fs.readdirSync(temp).length,0);
  h.choosePng({scheme:'file',fsPath:file});assert.equal((await send(4)).ok,true);assert.equal(fs.readFileSync(file).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  fs.writeFileSync(file,'existing');assert.equal((await send(5)).cancelled,true);assert.equal(h.warningCalls,1);assert.equal(fs.readFileSync(file,'utf8'),'existing');
  h.chooseWarning('Заменить');assert.equal((await send(6)).ok,true);assert.equal(h.warningCalls,2);assert.equal(fs.readFileSync(file).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 }finally{fs.rmSync(temp,{recursive:true,force:true});h.events.dispose.fire();}
});

test('native DRAKON source command opens the root JSON and rejects stale/unknown children, not DSL',async()=>{
 const h=harness();h.events.message.fire({type:'ready'});await sleep(150);const revision=h.messages.at(-1).revision;
 for(const m of [{type:'openSource',revision:revision-1,machine:null},{type:'openSource',revision,machine:'../wrong'},{type:'openSource',revision,machine:null,path:'bad'}])h.events.message.fire(m);
 assert.equal(h.openSourceCalls.length,0);h.events.message.fire({type:'openSource',revision,machine:null});await sleep(20);assert.equal(h.openSourceCalls[0][0],h.document);
 const command=h.commands.get('inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram');await command(uri('/x/model.dsl'));assert.equal(h.openSourceCalls.length,1);await command(h.file);assert.equal(h.openSourceCalls.at(-1)[2],'inexsu.drakonRailwayPetriModelChecker.nativePreview');await command(uri('/x/file.drakon.json'));assert.equal(h.openSourceCalls.at(-1)[2],'inexsu.drakonRailwayPetriModelChecker.nativePreview');
 h.events.dispose.fire();const d=harness('dsl');d.buffer('# Test\n  Action');d.events.message.fire({type:'ready'});await sleep(150);d.events.message.fire({type:'openSource',revision:d.messages.at(-1).revision,machine:null});await sleep(20);assert.equal(d.openSourceCalls.length,0);d.events.dispose.fire();
});

test('Railway SVG bridge reconstructs exact model frame and rejects forged revision, path, witness and arbitrary SVG',async()=>{
 const {buildSvgFrame}=require('../src/railway-programming-preview'),h=harness('railway'),source=fs.readFileSync(path.join(__dirname,'../examples/order.railway'),'utf8');
 h.buffer(source);h.events.message.fire({type:'ready'});await sleep(150);const revision=h.messages.at(-1).revision;
 const request={type:'saveSvg',revision,events:['reserve','paid','finish'],at:2,witnessIndex:null,theme:'dark'};
 const exact=buildSvgFrame(source,request).toString();assert.match(exact,/<svg xmlns=/);assert.match(exact,/data-guarded="true"/);assert.match(exact,/rp-station station current" data-station="paid"/);assert.ok(!exact.includes('<script'));
 const malicious=JSON.parse(source);malicious.stations[0].label='<script>alert(1)</script>';assert.ok(buildSvgFrame(JSON.stringify(malicious),request).toString().includes('&lt;script'));
 const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rp-svg-'));
 try{
  const file=path.join(temp,'map.svg'),send=async(requestId,extra={})=>{h.events.message.fire({...request,requestId,...extra});await sleep(70);return h.messages.at(-1);};
  for(const [id,extra] of [[1,{path:'/forged'}],[2,{revision:revision-1}],[3,{witnessIndex:0}],[4,{svg:'<svg/>'}],[5,{at:5}]])assert.equal((await send(id,extra)).ok,false);
  assert.equal(h.dialogCalls,0);assert.equal((await send(6)).cancelled,true);assert.equal(fs.readdirSync(temp).length,0);
  h.choosePng({scheme:'file',fsPath:file});assert.equal((await send(7)).ok,true);assert.equal(fs.readFileSync(file,'utf8'),exact);
  fs.writeFileSync(file,'existing');assert.equal((await send(8)).cancelled,true);assert.equal(fs.readFileSync(file,'utf8'),'existing');h.chooseWarning('Заменить');assert.equal((await send(9)).ok,true);assert.equal(fs.readFileSync(file,'utf8'),exact);
 }finally{fs.rmSync(temp,{recursive:true,force:true});h.events.dispose.fire();}
});

test('legacy teaching example opens a diagnostic graph, retains bytes and cannot start model checks',async()=>{
 const h=harness(),data=JSON.stringify({type:'drakon',id:'teaching-example.drakon',items:{
  a:{type:'branch',branchId:1,one:'b'},b:{type:'question',flag1:1,one:'c',two:'missing'},c:{type:'end'},d:{type:'end'}}});
 h.buffer(data);h.events.message.fire({type:'ready'});await sleep(150);
 const m=h.messages.at(-1);assert.ok(m.error);assert.equal(m.diagram,undefined);assert.equal(m.railwayError,undefined);
 assert.equal(m.graph.profile,'diagnostic');assert.equal(m.graph.nodes.length,5);assert.equal(m.sourceText,data);
 const before=h.messages.length;
 for(const type of ['analyzeLogic','projectPetri'])h.events.message.fire({type,revision:m.revision,machine:null,requestId:1});
 await sleep(50);assert.equal(h.messages.length,before);assert.equal(h.writes,0);h.events.dispose.fire();
});

test('W tests save only chosen new file; import exact external observations and highlight mismatch; stale/forged requests ignored',async()=>{
 const os=require('node:os');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'drakon-w-host-'));const f=path.join(dir,'order.dsl');
 const text=fs.readFileSync(path.join(__dirname,'fixtures/finite-order.dsl'),'utf8'),model=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/finite-order.model.json'),'utf8'));
 model.rules['Установить резерв'].set.reserved=true;fs.writeFileSync(f,text);fs.writeFileSync(path.join(dir,'order.model.json'),JSON.stringify(model));
 const h=harness('dsl',f);
 try {
  h.buffer(text);h.events.message.fire({type:'ready'});await sleep(250);
  const rev=h.messages.at(-1).revision,base={revision:rev,machine:null,maxStates:4};
  const suitePath=path.join(dir,'order.w-tests.json');h.choosePng(uri(suitePath));
  h.events.message.fire({type:'conformanceGenerate',requestId:1,...base,path:f});await sleep(30);assert.equal(fs.existsSync(suitePath),false);
  h.events.message.fire({type:'conformanceGenerate',requestId:2,...base});await sleep(200);
  assert.equal(h.messages.at(-1).result.status,'saved');const suite=JSON.parse(fs.readFileSync(suitePath,'utf8'));
  assert.equal(suite.format,'drakon-w-tests-v1');assert.equal(fs.readFileSync(f,'utf8'),text);
  const before=fs.readFileSync(suitePath,'utf8');h.events.message.fire({type:'conformanceGenerate',requestId:3,...base});await sleep(100);
  assert.equal(h.messages.at(-1).result.status,'incomplete');assert.equal(fs.readFileSync(suitePath,'utf8'),before);
  const observed={format:'drakon-w-results-v1',suiteId:suite.suiteId,cases:suite.cases.map(c=>({id:c.id,initial:c.initial,outputs:structuredClone(c.outputs)}))};
  const chosen=observed.cases.find(c=>c.outputs.some(x=>x.mode==='DONE'));chosen.outputs.find(x=>x.mode==='DONE').data.reserved=false;
  const resultPath=path.join(dir,'order.w-results.json');fs.writeFileSync(resultPath,JSON.stringify(observed));h.chooseResults([uri(resultPath)]);
  h.events.message.fire({type:'conformanceCompare',requestId:4,...base});await sleep(200);
  assert.equal(h.messages.at(-1).result.status,'mismatch');assert.equal(h.messages.at(-1).result.witness.kind,'conformance');
  h.document.isDirty=true;h.buffer(text+'\n');h.events.document.fire({document:h.document});await sleep(220);
  const count=h.messages.length;h.events.message.fire({type:'conformanceCompare',requestId:5,...base});await sleep(100);assert.equal(h.messages.length,count);
  assert.equal(fs.readFileSync(f,'utf8'),text);assert.equal(h.writes,0);
 }finally{h.events.dispose.fire();fs.rmSync(dir,{recursive:true,force:true});}
});
