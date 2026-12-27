'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {checkModel,LIMITS}=require('../src/model-check');
const {dslDocument,parse}=require('../src/railway-graph');
const source=fs.readFileSync(path.join(__dirname,'fixtures/finite-order.dsl'),'utf8');
const broken=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/finite-order.model.json'),'utf8'));
const check=(contract=structuredClone(broken),s=source,dsl=true)=>checkModel(s,{dsl,contract});
test('real configuration counterexample, shortest input+data witness and exact source edge identity; repair removes violation',()=>{
 const r=check();assert.equal(r.status,'counterexample');const w=r.counterexample;
 assert.equal(w.replayed,true);assert.equal(w.initial.input.available,true);assert.equal(w.initial.data.reserved,false);
 assert.deepEqual(w.steps.map(s=>[s.before.mode,s.after.mode]),[['NEW','RESERVE'],['RESERVE','DONE']]);
 assert.equal(w.final.data.reserved,false);assert.equal(w.error.kind,'invariant');
 const graph=parse(source,'.dsl');
 for(const s of w.steps){const edge=graph.edges.find(e=>e.sourceKey===s.edgeKey);assert.ok(edge);assert.equal(edge.from,s.before.mode);assert.equal(edge.to,s.after.mode);}
 const fixed=structuredClone(broken);fixed.rules['Установить резерв'].set.reserved=true;
 const safe=check(fixed);assert.equal(safe.status,'complete');assert.equal(safe.configurations,5);assert.equal(safe.terminals,2);assert.equal(safe.counterexample,null);
});
test('actual mutation of native question ports flips input witness; raw source IDs are retained',()=>{
 const fixed=structuredClone(broken);fixed.rules['Установить резерв'].set.reserved='$available';
 const native=dslDocument(source).doc;assert.equal(check(fixed,JSON.stringify(native),false).status,'complete');
 const q=Object.values(native.items).find(n=>n.type==='question');q.flag1=0;
 const r=check(fixed,JSON.stringify(native),false);assert.equal(r.status,'counterexample');assert.equal(r.counterexample.initial.input.available,false);
 assert.equal(r.counterexample.steps[0].steps[0].port,'one');assert.equal(r.counterexample.steps[0].steps[0].answer,false);
});
test('initial invariant error wins before any transition; post failure marks terminal, no fake edge',()=>{
 const m=structuredClone(broken);m.invariants={'Неверный начальный инвариант':'$available'};
 let r=check(m);assert.equal(r.status,'counterexample');assert.equal(r.counterexample.steps.length,0);assert.equal(r.counterexample.final.mode,'NEW');
 m.invariants={ok:true};m.post={bad:false};
 r=check(m);assert.equal(r.counterexample.error.kind,'post');assert.equal(r.counterexample.steps.at(-1).edgeKey,null);assert.equal(r.counterexample.steps.at(-1).terminal,true);
});
test('atomic assignments checked against old snapshot; intermediate invariant failure does not highlight an untraversed edge',()=>{
 const m=structuredClone(broken);m.data={reserved:false,done:false};m.dataDomains={reserved:[false,true],done:[false,true]};
 m.rules['Установить резерв'].set={reserved:true,done:'$reserved'};m.invariants={bad:['eq','$reserved','$done']};
 const r=check(m);assert.equal(r.status,'counterexample');assert.equal(r.counterexample.final.mode,'RESERVE');
 assert.equal(r.counterexample.steps.at(-1).edgeKey,null);assert.equal(r.counterexample.final.data.reserved,true);assert.equal(r.counterexample.final.data.done,false);
});
test('same mode with distinct finite data values is explored; repeated configuration not a defect',()=>{
 const s='# Counter\n  $ Управляющее состояние\n    = ONE\n      Increment\n      ? Stop\n        да:\n          Переход: DONE\n        нет:\n          Переход: ONE\n    = DONE\n      Итог: ok';
 const m={initialMode:'ONE',inputs:{},domains:{},data:{n:0},dataDomains:{n:[0,1,2]},rules:{Increment:{set:{n:['add','$n',1]}},Stop:{test:['eq','$n',2]}},invariants:{bound:['le','$n',2]}};
 let r=check(m,s);assert.equal(r.status,'complete');assert.equal(r.configurations,3);assert.equal(r.transitions,2);
 m.rules.Increment.set.n='$n';r=check(m,s);assert.equal(r.status,'complete');assert.equal(r.cycles,1);assert.equal(r.terminals,0);
});
test('unsupported rules/calls/no initial/domain/invariant, unknown operator, malformed source are not marked complete',()=>{
 for(const mutate of [
  m=>delete m.initialMode,m=>delete m.domains,m=>delete m.dataDomains,m=>delete m.invariants,
  m=>m.calls={x:{machine:'worker'}},m=>m.rules['Установить резерв'].emit='event',
  m=>m.rules['Запас доступен?'].test='process.exit()',m=>m.rules['Запас доступен?'].test=['exec','x'],
  m=>m.rules['Установить резерв'].set.available=true,m=>m.rules['Установить резерв'].set.reserved=1]){
   const m=structuredClone(broken);mutate(m);const r=check(m);assert.equal(r.status,'unknown',r.reason);
 }
 assert.equal(check(broken,'# invalid\n nonsense').status,'unknown');
 assert.equal(checkModel(source,{dsl:true}).status,'unknown');
});
test('domain escape and product bound report incomplete; no false safe',()=>{
 const m=structuredClone(broken);m.dataDomains.reserved=[false];m.rules['Установить резерв'].set.reserved=true;
 let r=check(m);assert.equal(r.status,'incomplete');assert.match(r.reason,/dataDomains/);
 m.inputs.extra='int';m.inputs.another='int';m.domains.extra=Array.from({length:32},(_,i)=>i);m.domains.another=Array.from({length:32},(_,i)=>i);
 r=check(m);assert.equal(r.status,'incomplete');assert.match(r.reason,/комбинаций/);
 assert.ok(LIMITS.inputs<2048);
});

test('explicit null or conflicting manifest domain cannot silently override model constraints',()=>{
 const m=structuredClone(broken);m.domains=null;
 assert.equal(checkModel(source,{dsl:true,contract:m,domains:{available:[true]}}).status,'unknown');
 m.domains={available:[true,false]};
 assert.equal(checkModel(source,{dsl:true,contract:m,domains:{available:[true]}}).status,'unknown');
 assert.equal(checkModel(source,{dsl:true,contract:m,domains:{available:[false,true]}}).status,'counterexample');
 delete m.domains;assert.equal(checkModel(source,{dsl:true,contract:m,domains:{available:[false,true]}}).status,'counterexample');
});
