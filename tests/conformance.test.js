'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {generate,compare,wWords,LIMITS,canon}=require('../src/conformance');
const {run}=require('../scripts/run-conformance.cjs');
const source=fs.readFileSync(path.join(__dirname,'fixtures/finite-order.dsl'),'utf8');
const model=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/finite-order.model.json'),'utf8'));
const repaired=()=>{const m=structuredClone(model);m.rules['Установить резерв'].set.reserved=true;return m;};
function machine(table,alphabet=['a','b']){return {alphabet,states:table.map((_,i)=>i),initial:0,transition:(q,a)=>table[q][alphabet.indexOf(a)]};}
function trace(m,word){let q=m.initial;return word.map(a=>{const t=m.transition(q,a);q=t.to;return t.output;});}
function equivalent(a,b){const queue=[[a.initial,b.initial]],seen=new Set();for(const [q,r] of queue){const k=q+','+r;if(seen.has(k))continue;seen.add(k);for(const l of a.alphabet){const t=a.transition(q,l),u=b.transition(r,l);if(canon(t.output)!==canon(u.output))return false;queue.push([t.to,u.to]);}}return true;}
test('exhaustive independent product check of every binary-output Mealy machine with <= 2 states',()=>{
 const spec=machine([[{to:1,output:0},{to:0,output:0}],[{to:1,output:1},{to:0,output:1}]]),w=wWords(spec,2);
 assert.equal(w.minimal,2);let candidates=0;
 for(let n=1;n<=2;n++){
  const choices=n*2,total=choices**(n*2);
  for(let id=0;id<total;id++){
   let x=id;const table=Array.from({length:n},()=>Array.from({length:2},()=>{const v=x%choices;x=Math.floor(x/choices);return {to:Math.floor(v/2),output:v%2};}));
   const other=machine(table);const passed=w.words.every(s=>canon(trace(spec,s))===canon(trace(other,s)));
   assert.equal(passed,equivalent(spec,other),'candidate '+n+':'+id);candidates++;
  }
 }assert.equal(candidates,260);
});
test('hidden extra state demonstrates why the implementation bound is essential',()=>{
 const spec=machine([[{to:0,output:0}]],['a']),impl=machine([[{to:1,output:0}],[{to:1,output:1}]],['a']);
 assert.ok(wWords(spec,1).words.every(s=>canon(trace(spec,s))===canon(trace(impl,s))));
 assert.ok(wWords(spec,2).words.some(s=>canon(trace(spec,s))!==canon(trace(impl,s))));
 assert.equal(equivalent(spec,impl),false);
});
test('minimization uses behavior, not raw state count; explicit lower bound and finite budgets',()=>{
 const s=machine([[{to:1,output:0}],[{to:1,output:0}]],['a']);assert.equal(wWords(s,1).minimal,1);
 const spec=machine([[{to:1,output:0}],[{to:1,output:1}]],['a']);assert.throws(()=>wWords(spec,1),/меньше/);
 assert.equal(generate(source,{dsl:true,contract:repaired(),maxStates:65}).status,'unsupported');
 assert.equal(generate(source,{dsl:true,contract:model,maxStates:4}).status,'unsupported');
 assert.equal(generate(source,{dsl:true,maxStates:4}).status,'unsupported');
});
function adapter(bug=false){
 let available,mode,reserved;
 const observe=()=>({mode,data:{reserved},terminal:['DONE','REFUSED'].includes(mode)});
 return {
  reset(input){assert.deepEqual(Object.keys(input),['available']);available=input.available;mode='NEW';reserved=false;return observe();},
  step(event){assert.equal(event,'step');if(mode==='NEW')mode=available?'RESERVE':'REFUSED';else if(mode==='RESERVE'){reserved=!bug;mode='DONE';}return observe();}
 };
}
test('separate real-code adapter, repeatable suite, mismatch yields exact expected DRAKON route',async()=>{
 const options={dsl:true,contract:repaired(),maxStates:4},p=generate(source,options);
 assert.equal(p.status,'ready');assert.deepEqual(p.suite,generate(source,options).suite);
 assert.equal(p.suite.variants.length,2);
 const good=await run(p.suite,adapter());assert.equal(compare(p,good).status,'matched');
 const bad=await run(p.suite,adapter(true)),r=compare(p,bad);
 assert.equal(r.status,'mismatch');assert.equal(r.expected.mode,'DONE');assert.equal(r.actual.data.reserved,false);
 assert.equal(r.witness.kind,'conformance');assert.equal(r.witness.steps.length,2);
 const graph=require('../src/railway-graph').parse(source,'.dsl');
 assert.ok(r.witness.steps.every(s=>graph.edges.some(e=>e.sourceKey===s.edgeKey)));
 const truncated=structuredClone(good);truncated.cases.pop();assert.equal(compare(p,truncated).status,'incomplete');
 assert.equal(compare(generate(source,{...options,maxStates:5}),good).status,'incomplete');
 const forged=structuredClone(good);forged.cases[0].initial.data.reserved={};assert.equal(compare(p,forged).status,'incomplete');
 await assert.rejects(run({...p.suite,suiteId:'wrong'},adapter()),/Invalid suite/);
});
test('native example and standalone CLI adapter are independently consistent',async()=>{
 const root=path.join(__dirname,'../examples/w-order');
 const s=fs.readFileSync(path.join(root,'order.drakon'),'utf8'),m=JSON.parse(fs.readFileSync(path.join(root,'order.model.json'),'utf8'));
 const p=generate(s,{contract:m,maxStates:4});assert.equal(p.status,'ready');
 const adapter=require(path.join(root,'adapter.cjs')),observations=await run(p.suite,adapter);assert.equal(compare(p,observations).status,'matched');
 assert.equal(p.suite.cases.length,11);
});
