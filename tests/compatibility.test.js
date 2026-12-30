'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parseDiagram}=require('../src/diagram');
const fixture=name=>fs.readFileSync(path.join(__dirname,'fixtures','upstream',name+'.drakon'),'utf8');
const mutate=(name,fn)=>{const data=JSON.parse(fixture(name));fn(data);return JSON.stringify(data);};
for(const lang of ['en','ru']){
  test('upstream ATM '+lang+' renders as safe read-only with separate annotations',()=>{
    const source=fixture(lang+'-atm-withdrawal');
    const original=JSON.parse(source), projected=parseDiagram(source);
    assert.equal(projected.access,'read');assert.equal(Object.keys(projected.items).length,37);
    assert.equal(projected.preview.description,original.description);
    assert.equal(projected.preview.hints.a1,original.items.a1.hint);
    assert.equal('hint' in projected.items.a1,false);
    assert.deepEqual(projected.preview.warnings,[]);
  });
  test('upstream polling '+lang+' previews intentional named paced branch with warning',()=>{
    const projected=parseDiagram(fixture(lang+'-sensor-polling'));
    assert.equal(Object.keys(projected.items).length,21);
    assert.equal(projected.access,'read');
    assert.equal(projected.preview.warnings.length,1);
    assert.match(projected.preview.warnings[0],/Нет пути к завершению/);
  });
}
const poll='en-sensor-polling';
for(const [description,change,error] of [
  ['no pause on closed cycle',d=>{d.items.p1.type='action'},/Нет пути к end/],
  ['empty name',d=>{d.items.b1.content=' '},/Нет пути к end/],
  ['orphan branch',d=>{d.items.q1.one='b2'},/Нет пути к end/],
  ['no exit from entry',d=>{d.items.q1.two='b1'},/Нет пути к end/],
  ['pause bypass on one cycle',d=>{d.items.le1.one='q2';d.items.q2={type:'question',content:'Wait?',one:'p1',two:'b1',flag1:1}},/Нет пути к end|loop/],
  ['invalid link',d=>{d.items.p1.one='missing'},/отсутствующую/],
  ['unpaired loop',d=>{d.items.le1.type='action'},/loopbegin/],
  ['non-branch cycle',d=>{d.items.p1.one='lb1'},/Нет пути к end|цикл/],
  ['hint nonstring',d=>{d.items.a1.hint={x:'unsafe'}},/hint/],
  ['description too long',d=>{d.description='x'.repeat(8001)},/description/],
]){
  test('reject '+description,()=>assert.throws(()=>parseDiagram(mutate(poll,change)),error));
}
test('markup in annotations is preserved only as literal metadata',()=>{
  const source=mutate('en-atm-withdrawal',d=>{d.items.a1.hint='<img src=x onerror=alert(1)>';d.description='<script>alert(1)</script>';});
  const projected=parseDiagram(source);
  assert.equal(projected.preview.hints.a1,'<img src=x onerror=alert(1)>');
  assert.equal(projected.preview.description,'<script>alert(1)</script>');
  assert.equal('hint' in projected.items.a1,false);
});

const legacySource=fs.readFileSync(path.join(__dirname,'fixtures','legacy-rich.drakon'),'utf8');
test('legacy file id, branch-zero title, HTML paragraphs and lists are projected as text',()=>{
 const original=JSON.parse(legacySource), d=parseDiagram(legacySource);
 assert.equal(d.name,'Проверка заказа');assert.equal(d.preview.legacy,true);
 assert.equal(d.items['3'].content,'Проверить & собрать:\n• Первый пункт\n• Второй пункт');
 assert.equal(d.items['6'].content,'Вызвать отчёт');assert.equal(d.items['7'].content,'Примечание');
 assert.deepEqual(Object.keys(d.items),Object.keys(original.items));
 for(const [id,n] of Object.entries(original.items))for(const k of ['type','branchId','one','two','flag1'])assert.equal(d.items[id][k],n[k]);
 assert.equal(d.access,'read');assert.equal('id' in d,false);
 assert.equal(JSON.parse(legacySource).items['3'].content,original.items['3'].content);
 const {parse,native}=require('../src/railway-graph'),g=parse(legacySource,'.drakon');
 assert.deepEqual(g,native(d));assert.equal(g.title,d.name);assert.equal(g.profile,'flow');
 assert.deepEqual(g.edges.filter(e=>e.from==='4').map(e=>[e.to,e.label]),[['5','да'],['2','нет']]);
 assert.equal(g.nodes.find(n=>n.id==='3').label,d.items['3'].content);
 assert.equal(g.edges.find(e=>e.from==='6').to,'8');
 const analysis=require('../src/logic-analysis').analyzeLogic(legacySource);
 assert.equal(analysis.title,d.name);assert.equal(analysis.findings.some(f=>f.code==='unsupported-metadata'),false);
});
test('legacy rich text is inert, not executable; absent legacy title has a safe fallback',()=>{
 const d=JSON.parse(legacySource);
 d.items['3'].content='<p>&lt;script&gt;alert(1)&lt;/script&gt;<br><img src=x onerror=alert(1)></p>';
 assert.equal(parseDiagram(JSON.stringify(d)).items['3'].content,'<script>alert(1)</script>\n<img src=x onerror=alert(1)>');
 d.items['4'].two='missing';assert.throws(()=>parseDiagram(JSON.stringify(d)),/отсутствующую/);
 d.items['4'].two='2';d.items['1'].content='<p> </p>';const untitled=parseDiagram(JSON.stringify(d));assert.ok(untitled.name);assert.match(untitled.preview.warnings.join(' '),/ID файла/);
 d.items['1'].content='Title';d.id={};assert.throws(()=>parseDiagram(JSON.stringify(d)),/id/);
});
