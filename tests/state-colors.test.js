'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {colorize,styleFor,contrast}=require('../media/state-colors');
const {parseDiagram}=require('../src/diagram'),{parse}=require('../src/railway-graph');
const fixture=n=>fs.readFileSync(path.join(__dirname,'fixtures',n+'.drakon'),'utf8');
const style=n=>JSON.parse(n.style);
test('state palette chooses readable text and distinct colors within the 1000-icon budget',()=>{
 const colors=Array.from({length:1000},(_,i)=>styleFor(i));
 assert.equal(new Set(colors.map(x=>x.iconBack)).size,1000);
 for(const c of colors){assert.match(c.iconBack,/^#[0-9a-f]{6}$/u);assert.ok(contrast(c.iconBack,c.color)>=4.5);assert.ok(['#ffffff','#000000'].includes(c.color));}
});
test('native state branch and exact address receive same generated color, source immutable',()=>{
 const input=JSON.parse(fixture('silhouette'));input.items['a']={type:'address',content:'Отказ',one:'5'};input.items['30'].one='a';
 const doc=parseDiagram(JSON.stringify(input)),before=JSON.stringify(doc),view=colorize(doc,parse(JSON.stringify(input),'.drakon'));
 assert.equal(JSON.stringify(doc),before);assert.equal(new Set(['4','5','6'].map(id=>style(view.items[id]).iconBack)).size,3);
 assert.deepEqual(style(view.items.a),style(view.items['5']));assert.equal(view.items['10'].style,'');assert.equal(view.items['20'].style,'');
});
test('recognized mode cases and every exact transition occurrence share target color, not condition/action',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../examples/finite/finite-order.drakon'),'utf8'),doc=parseDiagram(source),graph=parse(source,'.drakon'),before=JSON.stringify(doc),view=colorize(doc,graph);
 assert.equal(graph.profile,'modes');assert.equal(JSON.stringify(doc),before);
 const cases=new Map(Object.values(view.items).filter(n=>n.type==='case'&&n.style).map(n=>[n.content,style(n)]));
 assert.equal(cases.size,graph.nodes.length);assert.equal(new Set([...cases.values()].map(s=>s.iconBack)).size,cases.size);
 for(const e of graph.edges){const id=JSON.parse(e.sourceKey)[1];assert.deepEqual(style(view.items[id]),cases.get(e.to));}
 for(const n of Object.values(view.items).filter(n=>n.type==='question'||n.type==='action'&&!n.content.startsWith('Переход:')))assert.equal(n.style,'');
 assert.equal(colorize(doc,{...graph,profile:'flow'}),doc,'ordinary select cases are not colored as control states');
});
