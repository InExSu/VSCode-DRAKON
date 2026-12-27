'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {parse}=require('../src/railway-graph');
const fixture=n=>fs.readFileSync(path.join(__dirname,'fixtures',/^(order|fulfillment|payment|stock)\./.test(n)?'hierarchy/'+n:n),'utf8');
for(const name of ['order','fulfillment'])test('native/DSL state parity: '+name,()=>{
 const a=parse(fixture(name+'.drakon'),'.drakon'),b=parse(fixture(name+'.dsl'),'.dsl');
 assert.equal(a.profile,'modes');const semantic=g=>({...g,edges:g.edges.map(({sourceKey,...e})=>e)});assert.deepEqual(semantic(a),semantic(b));for(const g of [a,b])assert.equal(new Set(g.edges.map(e=>e.sourceKey)).size,g.edges.length);
});
test('order has exactly five independently expected routes',()=>{
 const g=parse(fixture('order.dsl'),'.dsl');
 assert.deepEqual(g.edges.map(e=>[e.from,e.to]).sort(),[['NEW','CHECKING'],['CHECKING','SHIP'],['CHECKING','REJECT'],['SHIP','SUCCESS'],['REJECT','FAILURE']].sort());
 assert.ok(g.edges.some(e=>e.label==='Подготовка успешна? — да'));assert.ok(g.edges.some(e=>e.label==='Подготовка успешна? — нет'));
 assert.deepEqual(g.nodes.filter(n=>n.kind==='terminal').map(n=>n.id),['SUCCESS','FAILURE']);
 assert.deepEqual(g.entry,[]);
});
test('silhouette nested phase and shared continuation',()=>{
 const g=parse(fixture('silhouette.dsl'),'.dsl');assert.deepEqual(g.nodes.filter(n=>n.kind==='station').map(n=>n.label).sort(),['Приём','Отказ','Завершение'].sort());
 assert.ok(g.edges.some(e=>e.label==='да'));assert.ok(g.edges.some(e=>e.label==='нет'));
});
test('native flag1 0 flips true/false tracks',()=>{
 const d={type:'drakon',items:{h:{type:'header',content:'x'},b:{type:'branch',branchId:0,one:'q'},q:{type:'question',content:'Q?',flag1:0,one:'a',two:'z'},a:{type:'action',content:'no',one:'z'},z:{type:'end'}}};
 const g=parse(JSON.stringify(d),'.drakon');assert.deepEqual(g.edges.filter(e=>e.from==='q').map(e=>[e.to,e.label]),[['a','нет'],['z','да']]);
});
test('bad reference and missing mode fail closed',()=>{
 const d=JSON.parse(fixture('order.drakon'));d.items['4'].one='missing';assert.throws(()=>parse(JSON.stringify(d),'.drakon'),/Unknown reference/);
 assert.throws(()=>parse(fixture('order.dsl').replace('Переход: CHECKING','Переход: UNDECLARED'),'.dsl'),/Unknown mode/);
});
test('structured parallel and explicit arrow loop',()=>{
 const g=parse('# Parallel\n  !par Work\n    ветка:\n      A\n    ветка:\n      B\n  ~ Again\n    ? Retry?\n      да:\n        ^\n      нет:\n        Done\n','.dsl');assert.equal(g.edges.filter(e=>e.label.startsWith('parallel')).length,2);assert.ok(g.edges.some(e=>e.label==='↶'));assert.ok(g.nodes.some(n=>n.label==='Join'));
});
test('unknown constructs and oversized source are errors, code labels are inert',()=>{
 assert.throws(()=>parse('# x\n  !unknown x','.dsl'),/Unsupported/);
 assert.throws(()=>parse('x'.repeat(1000001),'.dsl'),/size/);
 const g=parse('# x\n  <script>alert(1)</script>','.dsl');assert.ok(g.nodes.some(n=>n.label==='<script>alert(1)</script>'));
});

