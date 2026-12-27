'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {parseDiagram}=require('../src/diagram'),{resolveHierarchy}=require('../src/hierarchy'),{checkModel}=require('../src/model-check'),{projectPetri}=require('../src/petri-projection'),{compile}=require('../media/petri-model');
const root=path.join(__dirname,'../examples'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('public examples open via the same native parser, hierarchy and finite projection',async()=>{
 assert.ok(parseDiagram(read('minimal.drakon')).items);
 const p=path.join(root,'hierarchy/order.drakon'),source=read('hierarchy/order.drakon'),h=await resolveHierarchy(p,parseDiagram(source),()=>undefined,source);
 assert.equal(Object.keys(h.machines).length,4);
 const native=read('finite/finite-order.drakon'),dsl=read('finite/finite-order.dsl'),contract=JSON.parse(read('finite/finite-order.model.json'));
 for(const [s,isDsl] of [[native,false],[dsl,true]]){
  assert.equal(checkModel(s,{dsl:isDsl,contract}).status,'counterexample');assert.equal(projectPetri(s,{dsl:isDsl,contract}).status,'ready');
 }
 const fixed=structuredClone(contract);fixed.rules['Установить резерв'].set.reserved=true;assert.equal(checkModel(native,{contract:fixed}).status,'complete');
 const n=compile(read('order.petri.json'));let m=n.initial();for(const id of ['pay_b:1','reserve:0','pay_a:0','join:0','reserve:1','join:1'])m=n.fire(m,id).mark;assert.equal(n.status(m).status,'completed');
});
