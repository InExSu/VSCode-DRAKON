'use strict';
// Runs inside the actual VS Code extension-development host. Only the
// isolated workbench is accessed through Playwright's loopback CDP.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const vscode=require('vscode');
const {fork}=require('node:child_process');
const viewType='inexsu.drakonPreview';
const extensionId='InExSu.vscode-drakon';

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
  try {
    console.log('DESKTOP runtime host Node '+process.versions.node+'; driver Node '+await ui.call('connect',port));
    await vscode.commands.executeCommand('vscode.open',uri);
    await activePreview(uri);
    await until(()=>ext.isActive,'real extension activation');
    await ui.call('find','Первый вид');
    await until(()=>ui.call('hasCanvas'),'actual rendered canvas');
    const initialCanvas=await ui.call('canvas');
    assert.ok(initialCanvas.length>10000,'nonempty canvas');
    await ui.call('json');
    await until(async()=>await ui.call('sourceVisible')&&await ui.call('source')===before,'exact source visible in JSON tab');
    assert.equal(await fs.readFile(pathname,'utf8'),before,'viewer did not write file');
    await ui.call('diagram');
    await until(async()=>!await ui.call('sourceVisible'),'diagram reopened');
    assert.equal(await fs.readFile(pathname,'utf8'),before,'diagram/JSON toggle did not write');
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
    await ui.call('json');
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
    await until(async()=>await ui.call('source')===newer,'JSON shows new file after revert');
    await ui.call('diagram');
    assert.equal(await fs.readFile(pathname,'utf8'),newer);
    console.log('DESKTOP OK revert restores current disk content and visibly refreshes');

    await vscode.commands.executeCommand('vscode.open',alternate);
    await activePreview(alternate);
    await ui.call('find','Другой формат');
    await until(()=>ui.call('hasCanvas'),'.drakon.json actual canvas');
    console.log('DESKTOP OK .drakon.json opens as actual preview');
    const hierarchyDir=path.join(work,'hierarchy');
    await fs.cp(path.join(ext.extensionPath,'tests/fixtures/hierarchy'),hierarchyDir,{recursive:true});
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
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  } finally { ui.dispose(); }
}
module.exports={run};
