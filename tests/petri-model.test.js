'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {compile}=require('../media/petri-model');
const raw=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/order.petri.json'),'utf8'));
const model=(mutate=()=>{})=>{const m=structuredClone(raw);mutate(m);return compile(JSON.stringify(m));};
test('typed binding, independent order of reserve/pay, same-order join and exact final marking',()=>{
 const net=model(),m=net.initial(),choices=net.choices(m);
 assert.deepEqual(choices.filter(c=>c.enabled).map(c=>c.id),['reserve:0','reserve:1','pay_a:0','pay_b:1']);
 assert.equal(choices.find(c=>c.id==='pay_a:1').reason,'guard = false');assert.match(choices.find(c=>c.id==='join:0').reason,/Ожидание фишки/);
 let state=m;for(const id of ['pay_a:0','reserve:1','pay_b:1','join:1','reserve:0','join:0'])state=net.fire(state,id).mark;
 assert.equal(net.status(state).status,'completed');assert.deepEqual(state,net.final);assert.deepEqual(net.initial(),m);
 state=m;for(const id of ['reserve:0','reserve:1','pay_b:1','join:1','pay_a:0','join:0'])state=net.fire(state,id).mark;
 assert.deepEqual(state,net.final);
});
test('all reachable maps in small two-order model terminate at same marking, no false join',()=>{
 const net=model(),seen=new Set(),queue=[net.initial()];let terminals=0;
 for(let i=0;i<queue.length;i++){
  const m=queue[i],k=JSON.stringify(m);if(seen.has(k))continue;seen.add(k);
  const opts=net.choices(m).filter(b=>b.enabled);
  if(!opts.length){terminals++;assert.equal(net.status(m).status,'completed');}
  for(const b of opts){const next=net.fire(m,b.id).mark;queue.push(next);}
 }
 assert.equal(seen.size,25);assert.equal(terminals,1);
});
test('consume reserves multiset for ALL arcs atomically and output capacity is tested after subtraction',()=>{
 const net=model(m=>{m.transitions[0].consume.push({place:'stock_free',value:1,count:2});});
 const m=net.initial();assert.equal(net.choices(m).find(b=>b.id==='reserve:0').enabled,false);assert.throws(()=>net.fire(m,'reserve:0'),/Ожидание фишки/);assert.deepEqual(m,net.initial());
 const loop=model(m=>{m.transitions[0].produce.push({place:'stock_free',value:1,count:1});});
 assert.ok(loop.choices(loop.initial()).find(b=>b.id==='reserve:0').enabled);
 const cap=model(m=>{m.places.find(p=>p.id==='reserved').initial=[{value:'B',count:2}];});
 assert.match(cap.choices(cap.initial()).find(b=>b.id==='reserve:0').reason,/Нет места/);
});
test('blocked marking is not final, missing final remains unclassified',()=>{
 const net=model(m=>m.places.find(p=>p.id==='stock_free').initial=[{value:1,count:1}]);
 let state=net.initial();for(const id of ['reserve:0','pay_a:0','join:0','pay_b:1'])state=net.fire(state,id).mark;
 assert.equal(net.status(state).status,'blocked');assert.equal(net.status(state).atFinal,false);
 const net2=model(m=>{delete m.final;m.places.forEach(p=>p.initial=[]);});assert.equal(net2.status(net2.initial()).status,'stopped');
});
test('reject unsupported profile, operators, foreign colour, invalid capacity/count and reference',()=>{
 for(const patch of [m=>m.type='concurrent',m=>m.transitions[0].guard=['eval','x'],m=>m.transitions[0].consume[1].value='$order',m=>m.transitions[0].consume[0].place='../unknown',m=>m.places[0].capacity=0,m=>m.places[0].initial[0].count=0,m=>m.transitions[0].consume[0].count=-1,m=>m.transitions[0].code='alert(1)']){
  assert.throws(()=>model(patch));
 }
 const inert=model(m=>m.name='<script>alert(1)</script>');assert.equal(inert.name,'<script>alert(1)</script>');
});
