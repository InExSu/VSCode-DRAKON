'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseDiagram}=require('../src/diagram');
const {native}=require('../src/railway-graph');
const {diagnostic}=require('../src/legacy-diagnostic');
const source=(items,id='example.drakon')=>JSON.stringify({type:'drakon',id,items});
test('untitled legacy primitive and 1-based silhouette use file id without changing links',()=>{
 for(const branchId of [0,1]){
  const items={a:{type:'branch',branchId,one:'b'},b:{type:'action',content:'<p>Example</p>',one:'c',two:''},c:{type:'end'}};
  const text=source(items),d=parseDiagram(text);assert.equal(d.name,'example');
  assert.equal(d.items.b.one,'c');assert.equal(d.items.b.two,undefined);assert.equal(JSON.parse(text).items.b.two,'');
  assert.equal(native(d).edges.length,2);
 }
});
test('legacy side annotation remains an annotation and strict native field rules remain',()=>{
 const items={a:{type:'branch',branchId:0,one:'b'},b:{type:'question',content:'<p>Ready?</p>',one:'c',two:'c',flag1:1,side:'d'},c:{type:'end'},d:{type:'duration',content:'<p>time</p>'}};
 assert.equal(parseDiagram(source(items)).items.b.side,'d');
 assert.throws(()=>parseDiagram(JSON.stringify({type:'drakon',name:'New',items})),/side/);
});
test('diagnostic preserves empty conditions, all ends, disconnected icons and literal links',()=>{
 const items={a:{type:'branch',branchId:1,one:'b'},b:{type:'question',one:'c',two:'d',side:'s',flag1:1},c:{type:'end'},d:{type:'end'},s:{type:'duration',content:'<p>time</p>'},x:{type:'rectangle',content:'<img src=x onerror=alert(1)>'}};
 const text=source(items);assert.throws(()=>parseDiagram(text));
 const graph=diagnostic(text,'strict error');
 assert.equal(graph.profile,'diagnostic');assert.equal(graph.nodes.length,6);assert.deepEqual(graph.entry,['a']);
 assert.deepEqual(graph.edges.map(e=>[e.from,e.to,e.label]),[['a','b','one'],['b','c','one · да'],['b','d','two · нет'],['b','s','side · аннотация']]);
 assert.equal(graph.nodes.find(n=>n.id==='x').label,items.x.content);
 assert.match(graph.note,/не модель исполнения/);
});
test('missing reference identified, no synthetic control path, bounded and not generic fallback',()=>{
 const text=source({a:{type:'branch',branchId:0,one:'x'},b:{type:'action',one:'',two:'invalid path'}});
 const graph=diagnostic(text,'missing');assert.equal(graph.nodes.length,3);assert.equal(graph.edges.length,1);assert.match(graph.nodes.at(-1).label,/Нет иконки #x/);
 assert.equal(diagnostic('{'),undefined);assert.equal(diagnostic(JSON.stringify({type:'drakon',name:'New',items:{a:{type:'end'}}})),undefined);
 assert.equal(diagnostic(source({a:{type:'end',content:'a'.repeat(8001)}})),undefined);
});
