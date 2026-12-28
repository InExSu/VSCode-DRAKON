'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {setTimeout:sleep} = require('node:timers/promises');
const source=fs.readFileSync(path.join(__dirname,'fixtures','minimal.drakon'),'utf8');
function uri(name) {return {scheme:'file',toString:()=>name};}
function signal() {
  const handlers=new Set();
  return Object.assign(handler=>{handlers.add(handler);return {dispose(){handlers.delete(handler);}};},
    {fire(value){for(const h of handlers)h(value);},get size(){return handlers.size;}});
}
function harness(kind="drakon") {
  const events={message:signal(),document:signal(),create:signal(),change:signal(),delete:signal(),dispose:signal()};
  const messages=[];const file=uri('/test/scheme.'+kind);let disk=source, buffer=source, failRead=false, delayRead=0;
  let providers=[],providerEntry,watcherDisposed=false,writes=0,dialogCalls=0,dialogResult;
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
    window:{showSaveDialog:async options=>{dialogCalls++;return dialogResult;},registerCustomEditorProvider:(name,provider,options)=>{providers.push({name,provider,options});return {dispose(){}};}}};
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
    get writes(){return writes;},get dialogCalls(){return dialogCalls;},choosePng(result){dialogResult=result;},get watcherDisposed(){return watcherDisposed;},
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
  assert.deepEqual(manifest.activationEvents,types.map(t=>'onCustomEditor:'+t));
  assert.equal(manifest.contributes.commands,undefined);assert.equal(manifest.contributes.configuration,undefined);
});

test('Railway Programming custom editor only reads exact model text, invalidates stale revisions and has no command bridge',async()=>{
 const h=harness('railway.json'),value=fs.readFileSync(path.join(__dirname,'../examples/order.railway.json'),'utf8');
 assert.equal(h.providerEntry.name,'inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview');
 assert.match(h.panel.webview.html,/connect-src 'none'/);assert.match(h.panel.webview.html,/railway-programming-engine.js/);
 h.buffer(value);h.events.message.fire({type:'ready'});await sleep(150);
 assert.equal(h.messages.at(-1).type,'rp-document');assert.equal(h.messages.at(-1).source,value);
 const before=h.messages.length;
 for(const m of [{type:'dispatch',event:'reserve'},{type:'write',path:'/tmp/target'},{type:'ready'},{type:'savePng',data:'bad'}])h.events.message.fire(m);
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
