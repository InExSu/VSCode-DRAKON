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
