'use strict';
// Runs inside the actual VS Code extension-development host. Only the
// isolated workbench is accessed through Playwright's loopback CDP.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const vscode=require('vscode');
const {chromium}=require('playwright');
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
async function previewFrame(browser,title){
  return until(async()=>{
    for(const context of browser.contexts())for(const page of context.pages())for(const frame of page.frames()){
      const toolbar=frame.locator('#title');
      if(await toolbar.count() && await toolbar.textContent()===title &&
          await frame.locator('#diagram-view').count())return {page,frame};
    }
    return false;
  },'real webview: '+title);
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
  const browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:30000});
  await vscode.commands.executeCommand('vscode.open',uri);
  await activePreview(uri);
  await until(()=>ext.isActive,'real extension activation');
  let {frame,page}=await previewFrame(browser,'Первый вид');
  await until(async()=>await frame.locator('#area canvas').count()>0,'actual rendered canvas');
  const initialCanvas=await frame.locator('#area canvas').first().evaluate(c=>c.toDataURL());
  assert.ok(initialCanvas.length>10000,'nonempty canvas');
  await frame.getByRole('button',{name:'JSON',exact:true}).click();
  await until(async()=>await frame.locator('#source-text').isVisible()&&await frame.locator('#source-text').textContent()===before,'exact source visible in JSON tab');
  assert.equal(await fs.readFile(pathname,'utf8'),before,'viewer did not write file');
  await frame.getByRole('button',{name:'Схема',exact:true}).click();
  await until(async()=>await frame.locator('#source-text').isHidden(),'diagram reopened');
  assert.equal(await fs.readFile(pathname,'utf8'),before,'diagram/JSON toggle did not write');
  console.log('DESKTOP OK custom editor and actual canvas, JSON roundtrip, no writes');

  async function atomicReplace(value){
    const temp=pathname+'.tmp';
    await fs.writeFile(temp,value);
    await fs.rename(temp,pathname);
  }
  const external=text('Агент заменил файл');
  await atomicReplace(external);
  ({frame,page}=await previewFrame(browser,'Агент заменил файл'));
  await until(async()=>await frame.locator('#area canvas').count()>0,'updated actual canvas');
  const updatedCanvas=await frame.locator('#area canvas').first().evaluate(c=>c.toDataURL());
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
  ({frame,page}=await previewFrame(browser,'Несохранённая метка'));
  const newer=text('Новый внешний файл');
  await atomicReplace(newer);
  await sleep(600);
  await frame.getByRole('button',{name:'JSON',exact:true}).click();
  await until(async()=>await frame.locator('#source-text').textContent()===dirty,'dirty buffer wins over disk');
  assert.equal(await fs.readFile(pathname,'utf8'),newer,'external file unmodified by viewer');
  assert.ok(document.isDirty);
  console.log('DESKTOP OK unsaved buffer wins after external atomic replacement');

  // The workbench command reverts the dirty document; if the desktop asks
  // for confirmation, accept only its explicit Revert button in this test.
  const revert=vscode.commands.executeCommand('workbench.action.files.revert');
  await until(async()=>{
    if(!document.isDirty)return true;
    const button=page.getByRole('button',{name:'Revert',exact:true});
    if(await button.count()&&await button.first().isVisible())await button.first().click();
    return !document.isDirty;
  },'revert to externally updated file');
  await revert;
  await until(()=>document.getText()===newer,'reverted source');
  ({frame}=await previewFrame(browser,'Новый внешний файл'));
  await until(async()=>await frame.locator('#source-text').textContent()===newer,'JSON shows new file after revert');
  await frame.getByRole('button',{name:'Схема',exact:true}).click();
  assert.equal(await fs.readFile(pathname,'utf8'),newer);
  console.log('DESKTOP OK revert restores current disk content and visibly refreshes');

  await vscode.commands.executeCommand('vscode.open',alternate);
  await activePreview(alternate);
  ({frame}=await previewFrame(browser,'Другой формат'));
  await until(async()=>await frame.locator('#area canvas').count()>0,'.drakon.json actual canvas');
  console.log('DESKTOP OK .drakon.json opens as actual preview');
  // VS Code owns this connection and the test runner shuts down the isolated
  // workbench process. Do not send Browser.close to the running workbench.
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
}
module.exports={run};
