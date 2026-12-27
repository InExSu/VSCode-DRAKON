'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {projectPetri}=require('../src/petri-projection'),{compile}=require('../media/petri-model'),{dslDocument}=require('../src/railway-graph');
const source=fs.readFileSync(path.join(__dirname,'fixtures/finite-order.dsl'),'utf8'),contract=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/finite-order.model.json'),'utf8'));
test('all declared inputs produce exact initial/terminal markings and same actual ports, including invariant-failing flow',()=>{
 const r=projectPetri(source,{dsl:true,contract});assert.equal(r.status,'ready');
 assert.equal(r.variants.length,2);
 for(const [i,v] of r.variants.entries()){
  const n=compile(v.generated);let m=n.initial();const modes=['NEW'];
  for(const s of v.steps){const choices=n.choices(m).filter(c=>c.enabled);assert.equal(choices.length,1);assert.equal(choices[0].transition,s.id);m=n.fire(m,choices[0].id).mark;modes.push(v.configs[s.to].mode);assert.ok(s.sourceId&&s.caseId&&s.edgeKey);}
  assert.deepEqual(modes,i?['NEW','RESERVE','DONE']:['NEW','REFUSED']);assert.equal(n.status(m).status,'completed');
  assert.equal(v.steps[0].ports[0].answer,i===1);
  if(i)assert.equal(v.configs.at(-1).data.reserved,false,'invariant does not become a guard or rewrite model');
 }
});
test('native mutation switches concrete route, retains raw source IDs, no fake resources',()=>{
 const d=dslDocument(source).doc,q=Object.values(d.items).find(n=>n.type==='question');q.flag1=0;
 const r=projectPetri(JSON.stringify(d),{contract});assert.equal(r.status,'ready');assert.deepEqual(r.variants[0].configs.map(c=>c.mode),['NEW','RESERVE','DONE']);assert.equal(r.variants[0].steps[0].ports[0].answer,false);
 const net=JSON.parse(r.variants[0].generated);assert.deepEqual(Object.keys(net.colors),['Configuration']);assert.equal(net.places.flatMap(p=>p.initial).length,1);assert.ok(net.places.every(p=>p.capacity===1));
});
test('a self-transition remains one enabled firing from and to the same full configuration',()=>{
 const s='# Poll\n  $ Управляющее состояние\n    = WAIT\n      Переход: WAIT';
 const r=projectPetri(s,{dsl:true,contract:{initialMode:'WAIT',inputs:{},domains:{},data:{},rules:{},invariants:{ok:true}}});
 assert.equal(r.status,'ready');const v=r.variants[0],net=compile(v.generated),m=net.initial();assert.equal(v.configs.length,1);assert.equal(v.steps.length,1);assert.deepEqual(net.fire(m,net.choices(m).find(x=>x.enabled).id).mark,m);assert.equal(net.status(m).status,'ready');
});
test('missing contract, unsupported effect/call/parallel, domain escape or budget fail closed',()=>{
 assert.equal(projectPetri(source,{dsl:true}).status,'unsupported');
 for(const mutate of [m=>delete m.domains,m=>m.calls={child:{machine:'worker'}},m=>m.rules['Установить резерв'].emit='reserve',m=>{m.dataDomains.reserved=[false];m.rules['Установить резерв'].set.reserved=true;}]){
  const c=structuredClone(contract);mutate(c);assert.equal(projectPetri(source,{dsl:true,contract:c}).status,'unsupported');
 }
 const parallel='# Work\n  !par tasks\n    ветка:\n      A\n    ветка:\n      B';
 assert.equal(projectPetri(parallel,{dsl:true,contract}).status,'unsupported');
});
