'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {discover,project}=require('../media/diagram-folds');
const {parseDiagram}=require('../src/diagram');
const d=(items)=>parseDiagram(JSON.stringify({type:'drakon',name:'Workshop',items}));
const a=(content,one)=>({type:'action',content,one});
const q=(content,one,two)=>({type:'question',content,one,two,flag1:1});
const b=(branchId,content,one)=>({type:'branch',branchId,content,one});
const sample=()=>d({start:b(0,'Start','a'),a:a('Collect material','b'),b:a('Inspect material','choice'),choice:{type:'select',content:'Choose finish',one:'c1'},c1:{type:'case',content:'Paint',one:'paint',two:'c2'},c2:{type:'case',content:'Polish',one:'polish'},paint:a('Paint item','q'),polish:a('Polish item','q'),q:q('Ready?','done','q2'),done:a('Pack','end'),q2:q('Repair?','repair','reject'),repair:a('Repair','end'),reject:a('Reject','end'),end:{type:'end'}});
const validate=diagram=>{const {preview,...n}=diagram;return parseDiagram(JSON.stringify({type:'drakon',name:n.name,items:n.items}));};
test('Three top-level regions and nested decision, reversible projection, identical original',()=>{
 const source=sample(),original=JSON.stringify(source),blocks=discover(source);
 assert.deepEqual(blocks.map(b=>[b.entry,b.exit,b.nodes.length]),[['a','choice',2],['choice','q',5],['q','end',5],['q2','end',3]]);
 const folded=project(source,blocks,new Set(blocks.map(b=>b.entry)));
 assert.deepEqual(Object.keys(folded.diagram.items),['start','a','choice','q','end']);
 assert.deepEqual(folded.visible.map(b=>b.entry),['a','choice','q']);validate(folded.diagram);
 const partial=project(source,blocks,new Set(['a','q2']));
 assert.equal(partial.diagram.items.q.type,'question');assert.equal(partial.diagram.items.q2.type,'insertion');validate(partial.diagram);
 const full=project(source,blocks,new Set());assert.equal(Object.keys(full.diagram.items).length,Object.keys(source.items).length);
 assert.equal(JSON.stringify(source),original);
});
test('Every subset preserves all boundary edges and strict structural validity',()=>{
 const source=sample(),blocks=discover(source);
 for(let mask=0;mask<2**blocks.length;mask++){
  const closed=new Set(blocks.filter((_,i)=>mask&(1<<i)).map(b=>b.entry)),{diagram}=project(source,blocks,closed);
  validate(diagram);
  for(const [id,n] of Object.entries(diagram.items))for(const to of [n.one,n.two].filter(Boolean))assert.ok(diagram.items[to],id+' '+to);
 }
});
test('Reject external entrance, escapes, explicit calls, and cycles inside blocks',()=>{
 const items={start:b(0,'Start','q'),q:q('Check','x','y'),x:a('X','z'),y:a('Y','z'),z:{type:'end'},outside:b(1,'Outside','x')};
 assert.equal(discover({items}).some(b=>b.entry==='q'),false);
 delete items.outside;items.y.one='q';assert.equal(discover({items}).some(b=>b.entry==='q'),false);
 items.y={type:'insertion',content:'Subtask',one:'z'};assert.equal(discover({items}).some(b=>b.entry==='q'),false);
});
test('Do not fold formal dispatcher identity or a branch heading',()=>{
 const source=d({s:b(0,'S','select'),select:{type:'select',content:'Управляющее состояние',one:'case1'},case1:{type:'case',content:'A',one:'a',two:'case2'},case2:{type:'case',content:'B',one:'b'},a:a('First','end'),b:a('Second','end'),end:{type:'end'}});
 assert.deepEqual(discover(source),[]);
});
