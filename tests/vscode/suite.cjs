'use strict';
// Runs inside the actual VS Code extension-development host. Only the
// isolated workbench is accessed through Playwright's loopback CDP.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const vscode=require('vscode');
const {fork}=require('node:child_process');
const viewType='inexsu.drakonRailwayPetriModelChecker.nativePreview';
const extensionId='InExSu.vscode-drakon-railway-petri-model-checker';

async function until(predicate,label,timeout=18000){
  const deadline=Date.now()+timeout;
  let error;
  while(Date.now()<deadline){
    try{const r=await predicate();if(r)return r;}catch(e){error=e;}
    await sleep(100);
  }
  throw Error('Timeout: '+label+(error?' ('+error.message+')':''));
}
function driver(){
  const node=process.env.DRAKON_E2E_NODE;
  assert.ok(node,'host-independent Node test driver');
  const child=fork(path.join(__dirname,'driver.cjs'),[],{execPath:node,execArgv:[],stdio:['ignore','inherit','inherit','ipc']});
  let next=0;const pending=new Map();
  function rejectAll(error){for(const {reject,timer} of pending.values()){clearTimeout(timer);reject(error);}pending.clear();}
  child.on('error',rejectAll);
  child.on('exit',(code,signal)=>rejectAll(Error('Desktop driver exited: '+code+'/'+signal)));
  child.on('message',({id,result,error})=>{
    const p=pending.get(id);if(!p)return;
    pending.delete(id);clearTimeout(p.timer);
    if(error)p.reject(Error(error));else p.resolve(result);
  });
  function call(op,value){
    return new Promise((resolve,reject)=>{
      const id=++next;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Desktop driver timeout: '+op));},35000);
      pending.set(id,{resolve,reject,timer});
      child.send({id,op,value},error=>{if(error){pending.delete(id);clearTimeout(timer);reject(error);}});
    });
  }
  return {call,dispose(){child.kill();}};
}
async function activePreview(uri){
  return until(()=>{
    const input=vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    return input?.viewType===viewType&&input.uri?.toString()===uri.toString();
  },'VS Code default diagram editor '+uri.path);
}
async function run(){
  const work=process.env.DRAKON_E2E_WORKSPACE;
  const port=process.env.DRAKON_E2E_PORT;
  assert.ok(work);assert.match(port||'',/^\d+$/);
  const ext=vscode.extensions.getExtension(extensionId);
  assert.ok(ext,'extension installed in test host');
  const initial=JSON.parse(await fs.readFile(path.join(ext.extensionPath,'tests/fixtures/minimal.drakon'),'utf8'));
  const text=name=>{
    const d=JSON.parse(JSON.stringify(initial));d.name=name;d.items['2'].content=name;
    return JSON.stringify(d,null,2)+'\n';
  };
  const pathname=path.join(work,'live.drakon');
  const uri=vscode.Uri.file(pathname);
  const alternate=vscode.Uri.file(path.join(work,'other.drakon.json'));
  const before=text('Первый вид');
  await fs.writeFile(pathname,before);
  await fs.writeFile(alternate.fsPath,text('Другой формат'));
  const ui=driver();
  async function checkNativeSource(root,target,source,title){
    assert.deepEqual(await ui.call('nativeSourceControls'),{duplicate:false,editor:true});
    await ui.call('nativeOpenSource');
    await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===target.toString(),'native source editor opens exact file');
    assert.equal(vscode.window.activeTextEditor.document.getText(),source);
    assert.equal(vscode.window.activeTextEditor.document.languageId,'json');
    await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    await vscode.commands.executeCommand('inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram',root);
    await activePreview(root);await ui.call('findNative',title);
    assert.ok(!await ui.call('sourceVisible'));
  }
  try {
    console.log('DESKTOP runtime host Node '+process.versions.node+'; driver Node '+await ui.call('connect',port));
    await vscode.commands.executeCommand('vscode.open',uri);
    await activePreview(uri);
    await until(()=>ext.isActive,'real extension activation');
    await ui.call('find','Первый вид');
    await until(()=>ui.call('hasCanvas'),'actual rendered canvas');
    const initialCanvas=await ui.call('canvas');
    assert.ok(initialCanvas.length>10000,'nonempty canvas');
    await checkNativeSource(uri,uri,before,'Первый вид');
    assert.equal(await fs.readFile(pathname,'utf8'),before,'viewer did not write file');
    await ui.call('diagram');
    await until(async()=>!await ui.call('sourceVisible'),'diagram reopened');
    assert.equal(await fs.readFile(pathname,'utf8'),before,'diagram/JSON toggle did not write');
    await until(async()=>{const p=await ui.call('petriCapability');return p.disabled&&p.state==='unsupported'&&p.title.includes('недоступна');},'unsupported plain native Petri button disabled');
    console.log('DESKTOP OK custom editor and actual canvas, JSON roundtrip, no writes');

    async function atomicReplace(value){
      const temp=pathname+'.tmp';
      await fs.writeFile(temp,value);
      await fs.rename(temp,pathname);
    }
    const external=text('Агент заменил файл');
    await atomicReplace(external);
    await ui.call('find','Агент заменил файл');
    await until(()=>ui.call('hasCanvas'),'updated actual canvas');
    const updatedCanvas=await ui.call('canvas');
    assert.notEqual(updatedCanvas,initialCanvas,'new visible mark changes rendered canvas');
    assert.equal(await fs.readFile(pathname,'utf8'),external);
    console.log('DESKTOP OK atomic replacement reflected in actual webview');

    const document=await vscode.workspace.openTextDocument(uri);
    await until(()=>document.getText()===external,'VS Code buffer reflects external change');
    const dirty=text('Несохранённая метка');
    const edit=new vscode.WorkspaceEdit();
    edit.replace(uri,new vscode.Range(document.positionAt(0),document.positionAt(document.getText().length)),dirty);
    assert.ok(await vscode.workspace.applyEdit(edit),'test simulates user editing text buffer');
    assert.ok(document.isDirty);
    await ui.call('find','Несохранённая метка');
    const newer=text('Новый внешний файл');
    await atomicReplace(newer);
    await sleep(600);
    assert.deepEqual(await ui.call('nativeSourceControls'),{duplicate:false,editor:true});
    await until(async()=>await ui.call('source')===dirty,'dirty buffer wins over disk');
    assert.equal(await fs.readFile(pathname,'utf8'),newer,'external file unmodified by viewer');
    assert.ok(document.isDirty);
    console.log('DESKTOP OK unsaved buffer wins after external atomic replacement');

    // The workbench command reverts the dirty document; if the desktop asks
    // for confirmation, accept only its explicit Revert button in this test.
    const revert=vscode.commands.executeCommand('workbench.action.files.revert');
    await until(async()=>{
      if(!document.isDirty)return true;
      await ui.call('revertIfVisible');
      return !document.isDirty;
    },'revert to externally updated file');
    await revert;
    await until(()=>document.getText()===newer,'reverted source');
    await ui.call('find','Новый внешний файл');
    await until(async()=>await ui.call('source')===newer,'preview snapshot shows new file after revert');
    await ui.call('diagram');
    assert.equal(await fs.readFile(pathname,'utf8'),newer);
    console.log('DESKTOP OK revert restores current disk content and visibly refreshes');

    await vscode.commands.executeCommand('vscode.open',alternate);
    await activePreview(alternate);
    await ui.call('find','Другой формат');
    await until(()=>ui.call('hasCanvas'),'.drakon.json actual canvas');
    console.log('DESKTOP OK .drakon.json opens as actual preview');
    const hierarchyDir=path.join(work,'hierarchy');
    await fs.cp(path.join(ext.extensionPath,'examples/hierarchy'),hierarchyDir,{recursive:true});
    const hierarchyUri=vscode.Uri.file(path.join(hierarchyDir,'order.drakon'));
    const originalHierarchy=await fs.readFile(hierarchyUri.fsPath,'utf8');
    await vscode.commands.executeCommand('vscode.open',hierarchyUri);
    await activePreview(hierarchyUri);
    await ui.call('find','Управление заказом');
    await until(async()=>String(await ui.call('hierarchyText')).includes('fulfillment'),'hierarchy native links');
    await ui.call('clickInsertion');
    await until(async()=>await ui.call('hierarchyCount')===1,'actual insertion click renders child');
    await ui.call('hierarchyButton','+ stock · stock');
    await ui.call('hierarchyButton','+ payment · payment');
    await until(async()=>await ui.call('hierarchyCount')===3,'two nested branches open');
    const stockPath=path.join(hierarchyDir,'stock.drakon'),stock=JSON.parse(await fs.readFile(stockPath,'utf8'));
    stock.name='Обновлённый резерв';const temp=stockPath+'.tmp';
    await fs.writeFile(temp,JSON.stringify(stock));await fs.rename(temp,stockPath);
    await until(async()=>String(await ui.call('hierarchyText')).includes('Обновлённый резерв'),'child external update');
    await ui.call('hierarchyButton','− fulfillment · fulfillment');
    await until(async()=>await ui.call('hierarchyCount')===0,'collapse descendants');
    assert.equal(await fs.readFile(hierarchyUri.fsPath,'utf8'),originalHierarchy);
    console.log('DESKTOP OK actual native insertion click, three nested canvases, external child refresh, collapse and no writes');
    await ui.call('railway');await until(async()=>await ui.call('railEdges').then(e=>e.length===5),'native Railway root');
    await ui.call('railPress','CHECKING');await ui.call('railPress','Открыть fulfillment →');
    await until(async()=>String(await ui.call('railTitle')).includes('order / fulfillment'),'native Railway child');
    await ui.call('logic');
    const childAnalysis=await until(async()=>{const r=await ui.call('logicReport');return r.state==='partial'&&r.title.includes('order / fulfillment')&&r;},'selected child analysis');
    assert.match(childAnalysis.summary,/Узлы: 5, переходы: 5. Начало: NEW/);assert.ok(childAnalysis.codes.includes('unknown-guard'));
    await ui.call('logicClose');await until(async()=> (await ui.call('logicReport')).hidden,'analysis closed');
    console.log('DESKTOP OK logic panel uses actual selected child model contract');
    const edges=await ui.call('railEdges');
    await ui.call('railPress','Оптимизировать');await until(async()=>/2 → 0/.test(await ui.call('railSummary')),'actual railway optimization');
    assert.deepEqual((await ui.call('railEdges')).map(e=>e.slice(0,3)),edges.map(e=>e.slice(0,3)));
    await ui.call('railPress','Исходный вид');assert.deepEqual(await ui.call('railEdges'),edges);
    const childPath=path.join(hierarchyDir,'fulfillment.drakon'),childSource=await fs.readFile(childPath,'utf8');
    await checkNativeSource(hierarchyUri,vscode.Uri.file(childPath),childSource,'Управление заказом');
    await ui.call('diagram');await until(async()=>await ui.call('hierarchyCount')===1,'native selected child restored');assert.equal(await ui.call('location'),'order / fulfillment');
    await ui.call('railway');assert.deepEqual(await ui.call('railEdges'),edges);
    const baseZoom=await ui.call('railZoom'),baseMetrics=await ui.call('railMetrics');await ui.call('zoomPlus');await ui.call('zoomPlus');const beforeZoom=await ui.call('railZoom'),beforeMetrics=await ui.call('railMetrics');
    const changedChild=JSON.stringify({...JSON.parse(childSource),name:'Схема ребёнка обновлена'});await fs.writeFile(childPath+'.tmp',changedChild);await fs.rename(childPath+'.tmp',childPath);
    await until(async()=>String(await ui.call('railTitle')).includes('Схема ребёнка обновлена'),'child Railway external refresh');
    const afterMetrics=await ui.call('railMetrics');assert.deepEqual(await ui.call('railZoom'),beforeZoom);
    await ui.call('fit');const fitMetrics=await ui.call('railMetrics');
    console.log('DESKTOP fit geometry '+JSON.stringify({baseMetrics,beforeMetrics,afterMetrics,fitMetrics}));
    assert.deepEqual(fitMetrics.extent,baseMetrics.extent,'rename must preserve world geometry');
    {const {w,h}=fitMetrics.svg,{w:ew,h:eh}=fitMetrics.extent;
    const expectedScale=Math.max(.08,Math.min(1,(w-30)/ew,(h-30)/eh));
    const expectedX=(w-ew*expectedScale)/2,expectedY=(h-eh*expectedScale)/2;
    const [,actualX,actualY,actualScale]=fitMetrics.transform.match(/^translate\(([^ ]+) ([^ )]+)\) scale\(([^)]+)\)$/).map(Number);
    assert.ok(Math.abs(actualScale-expectedScale)<1e-9&&Math.abs(actualX-expectedX)<1e-6&&Math.abs(actualY-expectedY)<1e-6,'fit must center full world at actual viewport geometry');
    assert.equal(fitMetrics.label,Math.round(expectedScale*100)+'%');
    if(baseMetrics.svg.w===w&&baseMetrics.svg.h===h)assert.deepEqual(await ui.call('railZoom'),baseZoom,'unchanged viewport must preserve exact original fit');
    else assert.ok(Math.abs(actualX-expectedX)<1e-6&&Math.abs(actualY-expectedY)<1e-6,'changed viewport must remain centered');}
    await checkNativeSource(hierarchyUri,vscode.Uri.file(childPath),changedChild,'Управление заказом');
    assert.equal(await fs.readFile(hierarchyUri.fsPath,'utf8'),originalHierarchy);
    console.log('DESKTOP OK Native/Railway and actual source editor, exact child navigation, optimization/restoration, external child refresh');
    const file=path.join(hierarchyDir,'order.dsl'),dsl=await fs.readFile(file,'utf8'),dslUri=vscode.Uri.file(file);
    await vscode.commands.executeCommand('vscode.openWith',dslUri,'inexsu.drakonRailwayPetriModelChecker.dslPreview');
    await until(()=>vscode.window.tabGroups.activeTabGroup.activeTab?.input?.viewType==='inexsu.drakonRailwayPetriModelChecker.dslPreview','optional DSL custom editor');
    await ui.call('findDsl','Управление заказом');await until(async()=>await ui.call('railEdges').then(e=>e.length===5),'actual DSL Railway');
    await ui.call('diagram');assert.match(await ui.call('message'),/геометрия недоступна/);
    await ui.call('json');assert.equal(await ui.call('source'),dsl);
    await ui.call('railway');await ui.call('railPress','CHECKING');await ui.call('railPress','Открыть fulfillment →');await ui.call('json');
    assert.equal(await ui.call('source'),await fs.readFile(path.join(hierarchyDir,'fulfillment.dsl'),'utf8'));assert.equal(await fs.readFile(file,'utf8'),dsl);
    const long=path.join(work,'long-route.dsl'),longSource=await fs.readFile(path.join(ext.extensionPath,'tests/fixtures/long-route.dsl'),'utf8');await fs.writeFile(long,longSource);
    await vscode.commands.executeCommand('vscode.openWith',vscode.Uri.file(long),'inexsu.drakonRailwayPetriModelChecker.dslPreview');await ui.call('findDsl','Обработка партии заказов');
    const longEdges=await ui.call('railEdges');assert.ok(longEdges.length>30);assert.deepEqual(await ui.call('railArrowIds'),[]);
    await ui.call('railPress','Змейка');await until(async()=>await ui.call('railBands')>1,'DSL Snake');assert.deepEqual(await ui.call('railArrowIds'),[]);
    await ui.call('railPress','Выпрямить');assert.deepEqual(await ui.call('railEdges'),longEdges);assert.equal(await fs.readFile(long,'utf8'),longSource);
    console.log('DESKTOP OK optional DSL, exact text, native unavailable message, child hierarchy, long Snake and restoration');
    const neutral=path.join(work,'snake-branches.drakon'),neutralSource=await fs.readFile(path.join(ext.extensionPath,'tests/fixtures/snake-branches.drakon'),'utf8');
    await fs.writeFile(neutral,neutralSource);await vscode.commands.executeCommand('vscode.open',vscode.Uri.file(neutral));
    await activePreview(vscode.Uri.file(neutral));await ui.call('find','Маршрут обработки');
    const pngNative=path.join(work,'native-export.png'),pngRail=path.join(work,'snake-export.png');
    // A previous «PNG сохранён» must not satisfy the next save. Wait for
    // the receipt carrying this operation's ID; the host sends success only
    // after the atomic rename completes, so the file must already exist.
    async function waitPng(requestId,state,label,statusOp='pngStatus'){
      const receipt=await until(async()=>{
        const receipt=await ui.call(statusOp);
        return receipt.requestId===requestId&&receipt.state!=='saving'&&receipt;
      },label);
      assert.equal(receipt.state,state,receipt.footer);
    }
    const cancelled=await ui.call('savePng',null);await waitPng(cancelled,'cancelled','cancel specific PNG export');
    assert.deepEqual((await fs.readdir(work)).filter(name=>name.endsWith('.png')),[],'cancelled dialog must not write a PNG');
    async function assertPng(png){
      const bytes=await fs.readFile(png);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.ok(bytes.length>1000);
      assert.ok(bytes.readUInt32BE(16)>100&&bytes.readUInt32BE(20)>100);
      return bytes;
    }
    const nativeRequest=await ui.call('savePng',pngNative);await waitPng(nativeRequest,'saved','native PNG receipt after real write');await assertPng(pngNative);
    await ui.call('railway');const marked=await ui.call('railArrowIds');assert.equal(marked.length,6);await ui.call('railPress','Змейка');await until(async()=>await ui.call('railBands')>1,'neutral Snake');assert.deepEqual(await ui.call('railArrowIds'),marked);
    await ui.call('railPress','Оптимизировать');assert.deepEqual(await ui.call('railArrowIds'),marked);await ui.call('railPress','Исходный вид');assert.deepEqual(await ui.call('railArrowIds'),marked);
    const snakeRequest=await ui.call('savePng',pngRail);assert.ok(snakeRequest>nativeRequest);
    await waitPng(snakeRequest,'saved','Snake PNG receipt after real write');await assertPng(pngRail);
    assert.equal(await fs.readFile(neutral,'utf8'),neutralSource,'PNG exports never modify source');
    console.log('DESKTOP OK actual Native and Snake PNG Save dialogs, selective direction marks and optimization, cancellation and source unchanged');
    const originalEdges=(await ui.call('railEdges')).map(e=>e.slice(0,3));
    await ui.call('railPress','Авто');let c=await ui.call('railColumns');
    assert.ok(c.max>=4&&c.mode==='auto');
    while(c.n>2){await ui.call('railPress','Меньше колонок');c=await ui.call('railColumns');}
    while(c.n<2){await ui.call('railPress','Больше колонок');c=await ui.call('railColumns');}
    for(const n of [3,4]){await ui.call('railPress','Больше колонок');c=await ui.call('railColumns');assert.equal(c.n,n);assert.equal(c.count,String(n));assert.equal(c.mode,'manual');assert.equal(c.auto,'false');}
    await ui.call('railPress','Меньше колонок');assert.equal((await ui.call('railColumns')).n,3);
    await ui.call('railPress','Больше колонок');
    await ui.call('railPress','Оптимизировать');assert.equal((await ui.call('railColumns')).n,4);
    assert.deepEqual((await ui.call('railEdges')).map(e=>e.slice(0,3)),originalEdges);
    const columnsPng=path.join(work,'manual-columns.png'),columnsRequest=await ui.call('savePng',columnsPng);
    await waitPng(columnsRequest,'saved','manual Snake PNG receipt');await assertPng(columnsPng);
    await ui.call('railPress','Выпрямить');assert.ok((await ui.call('railColumns')).hidden);
    await ui.call('railPress','Змейка');c=await ui.call('railColumns');assert.equal(c.n,4);assert.equal(c.mode,'manual');assert.ok(!c.hidden);
    await ui.call('railPress','Авто');c=await ui.call('railColumns');assert.equal(c.mode,'auto');assert.equal(c.auto,'true');assert.equal(c.n,Math.min(c.max,Math.max(1,Math.floor((c.width-310)/265)+1)));
    assert.equal(await fs.readFile(neutral,'utf8'),neutralSource);
    console.log('DESKTOP OK manual Snake 2→3→4, optimized PNG, straight/restore and Auto; source unchanged');
    const logicFile=path.join(work,'logic-check.dsl'),literal='# Проверка логики\n\n  ? true\n    да:\n      Продолжить\n    нет:\n      Отказ';
    await fs.writeFile(logicFile,literal);await vscode.commands.executeCommand('vscode.openWith',vscode.Uri.file(logicFile),'inexsu.drakonRailwayPetriModelChecker.dslPreview');
    await ui.call('findDsl','Проверка логики');await ui.call('logic');
    const logicResult=await until(async()=>{const r=await ui.call('logicReport');return r.state==='complete'&&r.codes.includes('contradiction')&&r;},'real DSL contradiction report');
    assert.match(logicResult.text,/стр\. 3/);assert.equal(await fs.readFile(logicFile,'utf8'),literal);
    const unknown=literal.replace('? true','? externalCheck()');await fs.writeFile(logicFile+'.tmp',unknown);await fs.rename(logicFile+'.tmp',logicFile);
    await until(async()=>{const r=await ui.call('logicReport');return r.state==='partial'&&r.codes.includes('unknown-guard')&&!r.codes.includes('contradiction');},'open logic panel follows external edit');
    assert.equal(await fs.readFile(logicFile,'utf8'),unknown);
    await ui.call('logicClose');await until(async()=>(await ui.call('logicReport')).hidden,'logic panel closed');
    console.log('DESKTOP OK actual DSL logic report, source line evidence, external refresh, no source writes');
    const finiteSource=await fs.readFile(path.join(ext.extensionPath,'examples/finite/finite-order.dsl'),'utf8');
    const finiteContract=await fs.readFile(path.join(ext.extensionPath,'examples/finite/finite-order.model.json'),'utf8');
    const finiteFile=path.join(work,'finite-order.dsl'),finiteModel=path.join(work,'finite-order.model.json');
    await fs.writeFile(finiteFile,finiteSource);await fs.writeFile(finiteModel,finiteContract);
    await vscode.commands.executeCommand('vscode.openWith',vscode.Uri.file(finiteFile),'inexsu.drakonRailwayPetriModelChecker.dslPreview');
    await ui.call('findDsl','Проверка заказа');await ui.call('logic');
    const modelResult=await until(async()=>{const r=await ui.call('modelReport');return r.state==='counterexample'&&r;},'real finite model checker');
    assert.equal(modelResult.steps,2);assert.match(modelResult.text,/Завершённый заказ требует резерва/);
    await ui.call('showWitness');const w=await until(async()=>{const w=await ui.call('witness');return !w.hidden&&w;},'real railway witness');
    assert.equal(w.start,'NEW');assert.equal(w.end,'DONE');assert.deepEqual(w.edges.map(e=>e.slice(0,2)),[['NEW','RESERVE'],['RESERVE','DONE']]);
    assert.ok(w.edges.every(e=>e[2]));
    await ui.call('railPress','Оптимизировать');assert.deepEqual(await ui.call('witness'),w);
    await ui.call('railPress','Змейка');assert.deepEqual(await ui.call('witness'),w);
    const repaired=JSON.parse(finiteContract);repaired.rules['Установить резерв'].set.reserved=true;
    await fs.writeFile(finiteModel+'.tmp',JSON.stringify(repaired));await fs.rename(finiteModel+'.tmp',finiteModel);
    await until(async()=> (await ui.call('witness')).hidden,'external model change clears old witness');
    await ui.call('logic');await until(async()=> (await ui.call('modelReport')).state==='complete','correct model completes exhaustive finite check');
    assert.equal(await fs.readFile(finiteFile,'utf8'),finiteSource);assert.equal(await fs.readFile(finiteModel,'utf8'),JSON.stringify(repaired));
    console.log('DESKTOP OK real sibling finite model, replayed witness on exact rails, optimize/Snake, model external change clears stale trace and repaired model completes');
    await ui.call('logicClose');await until(async()=>!(await ui.call('petriCapability')).disabled,'supported DSL Petri capability');await ui.call('petriProjection');
    await until(async()=> (await ui.call('petriState')).state==='ready','selected formal DSL projects into Petri');
    await ui.call('petriInput','1');assert.match(await ui.call('petriRefs'),/C2 · DONE.*reserved":true/);
    await ui.call('petriStep');await until(async()=> (await ui.call('petriState')).steps===1,'projected DSL first step');
    const projectionAck=await ui.call('petriPlay');assert.ok(projectionAck.playing||projectionAck.steps>projectionAck.before);
    await until(async()=> (await ui.call('petriState')).state==='completed','projected DSL terminal marking');
    assert.equal((await ui.call('petriState')).steps,2);
    await ui.call('json');assert.equal(await ui.call('source'),finiteSource);
    const nativeExample=path.join(work,'finite-order.drakon'),nativeExampleSource=await fs.readFile(path.join(ext.extensionPath,'examples/finite/finite-order.drakon'),'utf8');
    await fs.writeFile(nativeExample,nativeExampleSource);await vscode.commands.executeCommand('vscode.open',vscode.Uri.file(nativeExample));await activePreview(vscode.Uri.file(nativeExample));await ui.call('findNative','Проверка заказа');
    await until(async()=>!(await ui.call('petriCapability')).disabled,'supported native Petri capability');await ui.call('petriProjection');await until(async()=> (await ui.call('petriState')).state==='ready','public native example projects using sibling model');
    await ui.call('petriInput','0');await ui.call('petriStep');await until(async()=> (await ui.call('petriState')).state==='completed','native refusal input terminal marking');
    assert.match(await ui.call('petriRefs'),/C1 · REFUSED/);assert.equal(await fs.readFile(nativeExample,'utf8'),nativeExampleSource);
    console.log('DESKTOP OK DRAKON Petri button opens actual public native/DSL examples, input variants, exact final and source unchanged');
    const petriPath=path.join(work,'order.petri.json'),petriSource=await fs.readFile(path.join(ext.extensionPath,'examples/order.petri.json'),'utf8');
    await fs.writeFile(petriPath,petriSource);
    await vscode.commands.executeCommand('vscode.openWith',vscode.Uri.file(petriPath),'inexsu.drakonRailwayPetriModelChecker.petriPreview');
    await ui.call('findPetri','Два заказа: склад и оплата');
    await until(async()=> (await ui.call('petriState')).state==='ready','actual Petri model');
    await ui.call('petriSelect','pay_b:1');await ui.call('petriStep');
    const afterPetri=await until(async()=>{const s=await ui.call('petriState');return s.steps===1&&s;},'actual selected transition');
    assert.match(afterPetri.marking,/Оплачено \(1\/2\)Order: B ×1/);
    const playAck=await ui.call('petriPlay');
    assert.equal(playAck.revision,afterPetri.revision,'Play still targets the same document revision');
    assert.equal(playAck.before,1,'one manual committed step precedes Play');
    assert.ok(playAck.playing||playAck.steps>playAck.before,'single Play activation must be accepted: '+JSON.stringify(playAck));
    try{await until(async()=> (await ui.call('petriState')).state==='completed','automatic exact final marking');}catch(e){console.error('Petri diagnostic',JSON.stringify(await ui.call('petriState')));throw e;}
    const completedPetri=await ui.call('petriState');assert.equal(completedPetri.steps,6);assert.match(completedPetri.marking,/Заказы готовы \(2\/2\)Order: A ×1Order: B ×1/);
    assert.equal(completedPetri.source,petriSource);assert.equal(await fs.readFile(petriPath,'utf8'),petriSource);
    const changedPetri=petriSource.replace('Два заказа: склад и оплата','Обновлённая сеть');
    await fs.writeFile(petriPath+'.tmp',changedPetri);await fs.rename(petriPath+'.tmp',petriPath);
    await ui.call('findPetri','Обновлённая сеть');const freshPetri=await until(async()=>{const s=await ui.call('petriState');return s.state==='ready'&&s.steps===0&&s;},'source revision resets marking');
    assert.equal(freshPetri.source,changedPetri);assert.equal(await fs.readFile(petriPath,'utf8'),changedPetri);
    console.log('DESKTOP OK optional Petri custom editor, chosen typed binding, automatic final marking, external revision reset, exact unchanged source');



    const railwayFile=path.join(work,'order.railway'),railwaySource=await fs.readFile(path.join(ext.extensionPath,'examples/order.railway'),'utf8');
    assert.equal(railwaySource,await fs.readFile(path.join(ext.extensionPath,'examples/order.railway.json'),'utf8'));
    await fs.writeFile(railwayFile,railwaySource);await vscode.commands.executeCommand('vscode.open',vscode.Uri.file(railwayFile));
    await until(()=>vscode.window.tabGroups.activeTabGroup.activeTab?.input?.viewType==='inexsu.drakonRailwayPetriModelChecker.railwayFilePreview','short .railway default custom editor');
    await ui.call('findRailwayProgramming','Обработка заказа');
    await ui.call('rpEvent','finish');assert.match((await ui.call('rpState')).step,/blocked/);
    for(const event of ['reserve','paid','finish'])await ui.call('rpEvent',event);
    assert.equal((await ui.call('rpState')).value.station,'end');assert.deepEqual((await ui.call('rpState')).value.effects,['completeOrder']);
    await ui.call('rpPrev');assert.equal((await ui.call('rpState')).value.station,'paid');
    assert.match(await ui.call('rpCheck'),/^pass/);assert.equal(await fs.readFile(railwayFile,'utf8'),railwaySource);
    assert.equal(await ui.call('rpZoom'),'100%');const zoomState=await ui.call('rpState');
    await ui.call('rpWheelZoom');await until(async()=>await ui.call('rpZoom')==='110%','actual plain wheel zoom on executable railway');await ui.call('rpZoomReset');assert.equal(await ui.call('rpZoom'),'100%');
    await ui.call('rpZoomPlus');assert.equal(await ui.call('rpZoom'),'125%');await ui.call('rpZoomPlus');assert.equal(await ui.call('rpZoom'),'156%');await ui.call('rpPrev');assert.equal(await ui.call('rpZoom'),'156%');
    // Return to the previous test's exact step and verify zoom did not execute an event.
    await ui.call('rpZoomMinus');assert.equal(await ui.call('rpZoom'),'125%');
    await ui.call('rpZoomReset');assert.equal(await ui.call('rpZoom'),'100%');await ui.call('rpZoomFit');assert.ok(parseInt(await ui.call('rpZoom'),10)<=100);
    await ui.call('rpZoomReset');assert.equal(await ui.call('rpZoom'),'100%');
    await ui.call('rpNext');assert.deepEqual(await ui.call('rpState'),zoomState);
    const rpPng=path.join(work,'executable-railway.png'),cancelRp=await ui.call('rpSavePng',null);
    await waitPng(cancelRp,'cancelled','Railway Programming PNG cancel','rpPngStatus');
    const rpPngRequest=await ui.call('rpSavePng',rpPng);await waitPng(rpPngRequest,'saved','Railway Programming full PNG saved','rpPngStatus');await assertPng(rpPng);
    const rpSvg=path.join(work,'executable-railway.svg'),cancelSvg=await ui.call('rpSaveSvg',null);
    await waitPng(cancelSvg,'cancelled','Railway SVG cancel','rpSvgStatus');
    const svgRequest=await ui.call('rpSaveSvg',rpSvg);await waitPng(svgRequest,'saved','Railway full SVG saved','rpSvgStatus');
    const exportedSvg=await fs.readFile(rpSvg,'utf8').catch(async e=>{throw Error('Requested SVG absent after matching saved receipt: '+e.message+'; files: '+JSON.stringify(await fs.readdir(work)));});assert.match(exportedSvg,/<svg xmlns=/);assert.match(exportedSvg,/data-guarded="true"/);assert.match(exportedSvg,/rp-station station current" data-station="paid"/);assert.ok(!exportedSvg.includes('<script'));
    assert.equal(await fs.readFile(railwayFile,'utf8'),railwaySource);
    // Real native text editor, not webview simulation; return without edits
    // must retain the existing trace in its original editor group.
    const shortUri=vscode.Uri.file(railwayFile);
    await ui.call('rpOpenSource');await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===shortUri.toString(),'Railway opens actual source editor');
    assert.equal(vscode.window.activeTextEditor.document.languageId,'json');assert.equal(vscode.window.activeTextEditor.document.getText(),railwaySource);
    await vscode.commands.executeCommand('inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram',shortUri);
    await until(()=>vscode.window.tabGroups.activeTabGroup.activeTab?.input?.viewType==='inexsu.drakonRailwayPetriModelChecker.railwayFilePreview','real return command focuses graph');
    await ui.call('findRailwayProgramming','Обработка заказа');assert.equal((await ui.call('rpState')).value.station,'paid');
    await ui.call('rpOpenSource');await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===shortUri.toString(),'reopen native source');
    const rpEditor=vscode.window.activeTextEditor,rpDocument=rpEditor.document;
    const replaceAll=async(editor,text)=>{const d=editor.document;assert.ok(await editor.edit(edit=>edit.replace(new vscode.Range(d.positionAt(0),d.positionAt(d.getText().length)),text)));};
    await replaceAll(rpEditor,'{}');
    await until(async()=>{const result=await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',shortUri,new vscode.Position(0,1));return result?.items?.some(item=>String(typeof item.label==='string'?item.label:item.label.label).includes('version'));},'native JSON Schema completion offers version');
    await vscode.commands.executeCommand('undo');await until(()=>rpDocument.getText()===railwaySource,'undo completion probe');
    const formatEdits=await vscode.commands.executeCommand('vscode.executeFormatDocumentProvider',shortUri,{insertSpaces:true,tabSize:2});assert.ok(Array.isArray(formatEdits)&&formatEdits.length>0,'native JSON formatter provides edits');
    await replaceAll(rpEditor,railwaySource.replace('"version": 1','"version": 2'));
    await until(()=>vscode.languages.getDiagnostics(shortUri).some(d=>d.severity===vscode.DiagnosticSeverity.Warning||d.severity===vscode.DiagnosticSeverity.Error),'native JSON schema diagnostics');
    await until(async()=>/Unsupported railway version/.test(await ui.call('rpError')),'invalid unsaved source reflected in graph');
    assert.equal(await fs.readFile(railwayFile,'utf8'),railwaySource);
    await vscode.commands.executeCommand('undo');await until(()=>rpDocument.getText()===railwaySource,'native editor undo restores exact source');
    const editedRailway=railwaySource.replace('Обработка заказа','Отредактированный заказ');await replaceAll(rpEditor,editedRailway);
    assert.ok(rpDocument.isDirty);assert.equal(await fs.readFile(railwayFile,'utf8'),railwaySource);
    await vscode.commands.executeCommand('inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram',shortUri);await ui.call('findRailwayProgramming','Отредактированный заказ');
    assert.equal((await ui.call('rpState')).value.station,'depot');assert.equal(await fs.readFile(railwayFile,'utf8'),railwaySource,'unsaved model drives graph without changing disk');
    await ui.call('rpOpenSource');await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===shortUri.toString(),'reopen same dirty Railway document');
    assert.equal(vscode.window.activeTextEditor.document,rpDocument);assert.ok(rpDocument.isDirty);assert.equal(rpDocument.getText(),editedRailway);assert.ok(await rpDocument.save());assert.equal(await fs.readFile(railwayFile,'utf8'),editedRailway);
    await vscode.commands.executeCommand('inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram',shortUri);await ui.call('findRailwayProgramming','Отредактированный заказ');assert.equal((await ui.call('rpState')).value.station,'depot');

    const changedRailway=railwaySource.replace('Обработка заказа','Новое железнодорожное задание');await fs.writeFile(railwayFile+'.tmp',changedRailway);await fs.rename(railwayFile+'.tmp',railwayFile);
    await ui.call('findRailwayProgramming','Новое железнодорожное задание');assert.equal((await ui.call('rpState')).value.station,'depot');
    const shortRailwayUri=vscode.Uri.file(railwayFile);
    await vscode.commands.executeCommand('vscode.openWith',shortRailwayUri,'default');
    await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===shortRailwayUri.toString()&&vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputText,'short Railway can reopen in Text Editor');
    assert.equal(vscode.window.activeTextEditor.document.getText(),changedRailway);
    await vscode.commands.executeCommand('vscode.openWith',shortRailwayUri,'inexsu.drakonRailwayPetriModelChecker.railwayFilePreview');
    await until(()=>vscode.window.tabGroups.activeTabGroup.activeTab?.input?.viewType==='inexsu.drakonRailwayPetriModelChecker.railwayFilePreview','short Railway can reopen in the custom editor');
    await ui.call('findRailwayProgramming','Новое железнодорожное задание');
    const legacyRailwayFile=path.join(work,'order.railway.json'),legacyUri=vscode.Uri.file(legacyRailwayFile);
    await fs.writeFile(legacyRailwayFile,railwaySource);await vscode.commands.executeCommand('vscode.open',legacyUri);
    await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===legacyUri.toString()&&vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputText,'legacy Railway opens text by default');
    await vscode.commands.executeCommand('vscode.openWith',legacyUri,'inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview');
    await until(()=>vscode.window.tabGroups.activeTabGroup.activeTab?.input?.viewType==='inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview','legacy Railway optional custom editor');
    await ui.call('findRailwayProgramming','Обработка заказа');await ui.call('rpEvent','reserve');assert.equal((await ui.call('rpState')).value.station,'reserved');
    await ui.call('rpOpenSource');await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===legacyUri.toString(),'legacy source native editor');assert.equal(vscode.window.activeTextEditor.document.languageId,'json');assert.equal(vscode.window.activeTextEditor.document.getText(),railwaySource);
    const genericJsonUri=vscode.Uri.file(path.join(work,'ordinary.json'));await fs.writeFile(genericJsonUri.fsPath,railwaySource);
    await vscode.commands.executeCommand('vscode.open',genericJsonUri);
    await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===genericJsonUri.toString()&&vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputText,'ordinary JSON stays text even with Railway model content');
    assert.equal(vscode.window.activeTextEditor.document.getText(),railwaySource);
    assert.equal(await fs.readFile(legacyRailwayFile,'utf8'),railwaySource);
    const editDrakonUri=vscode.Uri.file(path.join(work,'editable.drakon')),editDrakonSource=JSON.stringify({...JSON.parse(await fs.readFile(path.join(ext.extensionPath,'tests/fixtures/minimal.drakon'),'utf8')),name:'Редактируемый ДРАКОН'});
    await fs.writeFile(editDrakonUri.fsPath,editDrakonSource);await vscode.commands.executeCommand('vscode.open',editDrakonUri);await ui.call('findNative','Редактируемый ДРАКОН');
    await ui.call('nativeOpenSource');await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===editDrakonUri.toString(),'DRАKON source opens actual JSON editor');
    const drakonEditor=vscode.window.activeTextEditor,drakonDocument=drakonEditor.document;assert.equal(drakonDocument.languageId,'json');assert.equal(drakonDocument.getText(),editDrakonSource);
    await replaceAll(drakonEditor,'{');await until(()=>vscode.languages.getDiagnostics(editDrakonUri).some(d=>d.severity===vscode.DiagnosticSeverity.Error),'native JSON syntax diagnostics for .drakon');
    await until(async()=>/не может быть показана/.test(await ui.call('message')),'invalid .drakon buffer reflected in graph');assert.equal(await fs.readFile(editDrakonUri.fsPath,'utf8'),editDrakonSource);
    await vscode.commands.executeCommand('undo');await until(()=>drakonDocument.getText()===editDrakonSource,'native DRAKON undo restores source');
    const editedDrakon=editDrakonSource.replace('Редактируемый ДРАКОН','Обновлённый ДРАКОН');await replaceAll(drakonEditor,editedDrakon);
    assert.ok(drakonDocument.isDirty);assert.equal(await fs.readFile(editDrakonUri.fsPath,'utf8'),editDrakonSource);
    await vscode.commands.executeCommand('inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram',editDrakonUri);await ui.call('findNative','Обновлённый ДРАКОН');
    assert.equal(await fs.readFile(editDrakonUri.fsPath,'utf8'),editDrakonSource,'unsaved native JSON drives graph without changing disk');
    await ui.call('nativeOpenSource');await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===editDrakonUri.toString(),'reopen same dirty DRAKON document');
    assert.equal(vscode.window.activeTextEditor.document,drakonDocument);assert.ok(drakonDocument.isDirty);assert.equal(drakonDocument.getText(),editedDrakon);assert.ok(await drakonDocument.save());
    await vscode.commands.executeCommand('inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram',editDrakonUri);await ui.call('findNative','Обновлённый ДРАКОН');assert.equal(await fs.readFile(editDrakonUri.fsPath,'utf8'),editedDrakon);
    const legacyDrakonUri=vscode.Uri.file(path.join(work,'legacy.drakon.json'));
    await fs.writeFile(legacyDrakonUri.fsPath,editDrakonSource.replace('Редактируемый ДРАКОН','Старый формат ДРАКОН'));await vscode.commands.executeCommand('vscode.open',legacyDrakonUri);await ui.call('findNative','Старый формат ДРАКОН');
    await ui.call('nativeOpenSource');await until(()=>vscode.window.activeTextEditor?.document.uri.toString()===legacyDrakonUri.toString(),'legacy .drakon.json opens standard JSON editor');assert.equal(vscode.window.activeTextEditor.document.languageId,'json');
    const labelsFile=path.join(work,'labeled.railway'),labelsSource=(await fs.readFile(path.join(ext.extensionPath,'examples/order-labeled.ru.railway'),'utf8')).replace('Обработка заказа','Заказ с русскими подписями');await fs.writeFile(labelsFile,labelsSource);await vscode.commands.executeCommand('vscode.open',vscode.Uri.file(labelsFile));await ui.call('findRailwayProgramming','Заказ с русскими подписями');
    await until(async()=> (await ui.call('rpLabels')).options.some(([id,label])=>id==='reserve'&&label==='Зарезервировать товар [reserve]'),'actual native extension Russian event label with exact ID');
    assert.match((await ui.call('rpLabels')).signals,/Зарезервировать товар.*Товар зарезервирован/);await ui.call('rpEvent','reserve');assert.equal((await ui.call('rpState')).value.event,'reserve');assert.equal((await ui.call('rpState')).value.station,'reserved');
    const labels=await ui.call('rpLabels');assert.match(labels.station,/Товар зарезервирован/);assert.match(labels.event,/Зарезервировать товар/);assert.match(labels.trace,/Зарезервировать товар/);assert.equal(await fs.readFile(labelsFile,'utf8'),labelsSource);
    console.log('DESKTOP OK localized Railway display labels and exact dispatch IDs');
    console.log('DESKTOP OK Railway short/legacy and ordinary JSON association; full PNG, native JSON source, schema diagnostics, undo/save and graph refresh for Railway and DRAKON');
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  } finally { ui.dispose(); }
}
module.exports={run};
