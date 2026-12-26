'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseDiagram, MAX_ITEMS} = require('../src/diagram');
const fixture = name => fs.readFileSync(path.join(__dirname,'fixtures',name+'.drakon'),'utf8');
const native = () => JSON.parse(fixture('minimal'));
const edit = mutate => {const d=native(); mutate(d); return JSON.stringify(d);};
for (const f of ['minimal','choice-and-loop','silhouette','select','parallel-and-timer','Orders','Dispatch']) {
  test('valid native fixture: '+f,()=>{
    const orig=fixture(f), after=parseDiagram(orig);
    assert.equal(after.access,'read');
    assert.equal(Object.keys(after.items).length,Object.keys(JSON.parse(orig).items).length);
    assert.match(after.name,/[А-Яа-я]/u);
    assert.equal(after.type,'drakon');
  });
}
test('compatible widget JSON with header replaced by name',()=>{
  const v=native();delete v.type;delete v.items['2'];v.name='Совместимая схема';
  assert.equal(parseDiagram(JSON.stringify(v)).name,v.name);
});
test('UTF-8 BOM accepted',()=>assert.equal(parseDiagram('\uFEFF'+fixture('minimal')).name,'Минимум'));
test('preserves source, rejects active content by projecting safe plain model',()=>{
  const value=native();
  value.items['4'].content='<img src=x onerror="alert(1)"> https://example.invalid/';
  value.items['4'].style='{"background":"url(https://example.invalid/)"}';
  value.items['4'].link='javascript:alert(1)';
  value.style='{"textFormat":"html"}';value.access='write';
  const snapshot=JSON.stringify(value);
  const result=parseDiagram(snapshot);
  assert.equal(snapshot,JSON.stringify(value));
  assert.equal(result.access,'read');assert.equal(result.style,'');
  assert.equal(result.items['4'].content,value.items['4'].content);
  assert.equal(result.items['4'].style,'');assert.ok(!('link' in result.items['4']));
});
const invalid = [
 ['bad JSON','{',/JSON/],
 ['database magic','SQLite format 3\0',/JSON/],
 ['arbitrary JSON','{"foo":1}',/DrakonHub/],
 ['unknown type',edit(x=>x.type='graf'),/DrakonHub/],
 ['unsupported extension schema',edit(x=>x.extra=true),/Неизвестное поле/],
 ['missing target',edit(x=>x.items['4'].one='999'),/отсутствующую/],
 ['unsupported icon',edit(x=>x.items['4'].type='drakon-image'),/неподдерживаемый/],
 ['bad question targets',edit(x=>x.items['4'].type='question'),/вопрос требует/],
 ['duplicate branch',edit(x=>x.items['22']={type:'branch',one:'4',branchId:0}),/Дублируются/],
 ['no end',edit(x=>x.items['1']={type:'action',one:'4'}),/end/],
 ['unreachable node',edit(x=>x.items['22']={type:'action',one:'1'}),/недостижима/],
 ['wrong link type',edit(x=>x.items['4'].one=7),/отсутствующую/],
 ['missing loopend',edit(x=>x.items['4'].type='loopbegin'),/loopbegin/],
 ['invalid prototype key',fixture('minimal').replace('"4":','"__proto__":'),/Недопустимый ID|отсутствующую/],
 ['invalid node field',edit(x=>x.items['4'].s_Join='7'),/неизвестное поле/],
 ['nonstructural cycle with exit',edit(x=>x.items['4']={type:'question',content:'Продолжить?',one:'4',two:'7',flag1:1}),/цикл/],
 ['node budget',edit(x=>{for(let i=0;i<MAX_ITEMS;i++)x.items['z'+i]={type:'end'}}),/иконок/]
];
for (const [name,input,pattern] of invalid) test('invalid: '+name,()=>assert.throws(()=>parseDiagram(input),pattern));
