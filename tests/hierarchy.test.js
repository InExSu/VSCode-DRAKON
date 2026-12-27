'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {parseDiagram}=require('../src/diagram');
const {resolveHierarchy}=require('../src/hierarchy');
const fixture=path.join(__dirname,'fixtures/hierarchy');
async function setup(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'drakon-hierarchy-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  await fs.cp(fixture,dir,{recursive:true});
  const root=path.join(dir,'order.drakon');
  const diagram=parseDiagram(await fs.readFile(root,'utf8'));
  return {dir,root,diagram};
}
test('exact native hierarchy resolves all four and insertion links',async t=>{
  const {root,diagram}=await setup(t);
  const h=await resolveHierarchy(root,diagram);
  assert.deepEqual(Object.keys(h.machines),['order','fulfillment','stock','payment']);
  const links=Object.values(h.machines.fulfillment.calls);
  assert.deepEqual(new Set(links.map(x=>x.machine)),new Set(['stock','payment']));
});
test('missing and escaped references do not read outside the sibling folder',async t=>{
  const {dir,root,diagram}=await setup(t);
  await fs.unlink(path.join(dir,'stock.drakon'));
  let h=await resolveHierarchy(root,diagram);
  assert.match(Object.values(h.machines.fulfillment.calls).find(x=>x.machine==='stock').error,/Не удалось/);
  const model=JSON.parse(await fs.readFile(path.join(dir,'fulfillment.model.json'),'utf8'));
  model.calls.stock.machine='../outside';
  await fs.writeFile(path.join(dir,'fulfillment.model.json'),JSON.stringify(model));
  h=await resolveHierarchy(root,diagram);
  assert.match(Object.values(h.machines.fulfillment.calls).find(x=>x.label==='stock').error,/Нет объявленной/);
});
test('cycle is bounded and no symlink target is read',async t=>{
  const {dir,root,diagram}=await setup(t);
  const model=JSON.parse(await fs.readFile(path.join(dir,'fulfillment.model.json'),'utf8'));
  model.calls.stock.machine='order';
  await fs.writeFile(path.join(dir,'fulfillment.model.json'),JSON.stringify(model));
  let h=await resolveHierarchy(root,diagram);
  assert.equal(Object.values(h.machines.fulfillment.calls).find(x=>x.label==='stock').machine,'order');
  model.calls.stock.machine='stock';
  await fs.writeFile(path.join(dir,'fulfillment.model.json'),JSON.stringify(model));
  await fs.unlink(path.join(dir,'stock.drakon'));
  await fs.symlink(path.join(fixture,'stock.drakon'),path.join(dir,'stock.drakon'));
  h=await resolveHierarchy(root,diagram);
  assert.ok(Object.values(h.machines.fulfillment.calls).find(x=>x.machine==='stock').error);
});

test('DSL hierarchy uses the same bounded contract and exact child source; invalid native remains a separate error',async t=>{
 const {dir}=await setup(t),root=path.join(dir,'order.dsl'),text=await fs.readFile(root,'utf8'),{parse}=require('../src/railway-graph'),graph=parse(text,'.dsl');
 const h=await resolveHierarchy(root,undefined,()=>undefined,text,graph);
 assert.deepEqual(Object.keys(h.machines),['order','fulfillment','stock','payment']);
 assert.equal(h.machines.fulfillment.sourceText,await fs.readFile(path.join(dir,'fulfillment.dsl'),'utf8'));
 assert.equal(h.machines.fulfillment.diagram,undefined);assert.deepEqual(h.machines.fulfillment.graph.entry,['NEW']);
 const nativeFile=path.join(dir,'order.drakon'),native=await fs.readFile(nativeFile,'utf8'),nh=await resolveHierarchy(nativeFile,parseDiagram(native),()=>undefined,native);
 const semantic=g=>({...g,edges:g.edges.map(({sourceKey,...e})=>e)});assert.deepEqual(semantic(nh.machines.fulfillment.graph),semantic(h.machines.fulfillment.graph));
 assert.equal(nh.machines.fulfillment.sourceText,await fs.readFile(path.join(dir,'fulfillment.drakon'),'utf8'));
 await fs.unlink(path.join(dir,'stock.dsl'));await fs.symlink(path.join(fixture,'stock.dsl'),path.join(dir,'stock.dsl'));
 const h2=await resolveHierarchy(root,undefined,()=>undefined,text,parse(text,'.dsl'));
 assert.ok(Object.values(h2.machines.fulfillment.calls).find(x=>x.label==='stock').error);
});

test('validated sibling model contract stays in host and identifies selected child analysis',async t=>{
 const {dir,root,diagram}=await setup(t),source=await fs.readFile(root,'utf8'),h=await resolveHierarchy(root,diagram,()=>undefined,source);
 const entry=h.machines.fulfillment;assert.equal(entry.logicContract.initialMode,'NEW');
 assert.equal(entry.logicContract.inputs.available,'bool');assert.ok(entry.logicContract.rules['Товар зарезервирован?']);
 assert.ok(!Object.hasOwn(JSON.parse(JSON.stringify(entry)),'logicContract'),'contract is not marshalled into the webview');
 const r=require('../src/logic-analysis').analyzeLogic(entry.sourceText,{contract:entry.logicContract});
 assert.equal(r.profile,'modes');assert.equal(r.entry,'NEW');assert.equal(r.nodeCount,5);
});

test('standalone sibling model is bounded, exact and never follows a symlink',async t=>{
 const {dir}=await setup(t),{readStandaloneModel}=require('../src/hierarchy');
 const model=JSON.parse(await fs.readFile(path.join(__dirname,'fixtures/finite-order.model.json'),'utf8'));
 const root=path.join(dir,'finite-order.dsl'),manifest=path.join(dir,'finite-order.model.json');
 await fs.writeFile(manifest,JSON.stringify(model));assert.deepEqual(await readStandaloneModel(root),model);
 const dirty={...model,initialMode:'OTHER'};assert.deepEqual(await readStandaloneModel(root,p=>p===manifest?JSON.stringify(dirty):undefined),dirty);
 await fs.unlink(manifest);assert.equal(await readStandaloneModel(root),undefined);
 await fs.symlink(path.join(dir,'order.model.json'),manifest);await assert.rejects(()=>readStandaloneModel(root));
});
