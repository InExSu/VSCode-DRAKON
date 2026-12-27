'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {analyzeLogic}=require('../src/logic-analysis');
const {parse,dslDocument}=require('../src/railway-graph');
const fixture=n=>fs.readFileSync(path.join(__dirname,'fixtures',n),'utf8');
const doc=items=>JSON.stringify({type:'drakon',name:'Test',items:{b:{type:'branch',branchId:0,one:'a'},z:{type:'end'},...items}});
const find=(report,code)=>report.findings.filter(f=>f.code===code);
const model=(rules={},initialMode='A')=>({initialMode,inputs:{x:'bool',y:'bool'},rules});
const dsl=(body,contract)=>analyzeLogic('# Test\n'+body,{dsl:true,contract});
test('structural unreachable node is reported even when preview rejects the orphan; exact node IDs',()=>{
 const input=doc({a:{type:'action',content:'Run',one:'z'},orphan:{type:'action',one:'z'}});
 const r=analyzeLogic(input);assert.equal(r.profile,'flow');assert.equal(r.entry,'b');assert.deepEqual(find(r,'unreachable')[0].refs,['#orphan']);
 assert.equal(find(r,'dead-end').length,0);assert.deepEqual(r,analyzeLogic(input),'deterministic report');
});
test('missing successor is a structural dead end; broken links prevent false reachability proofs',()=>{
 const r=analyzeLogic(doc({a:{type:'action'},orphan:{type:'action',one:'z'}}));
 assert.equal(r.status,'partial');assert.ok(find(r,'dead-end')[0].refs.includes('#a'));assert.ok(find(r,'missing-successor')[0].refs.includes('#a.one'));assert.equal(find(r,'unreachable').length,0);
 const broken=analyzeLogic(doc({a:{type:'action',one:'not-found'}}));assert.ok(find(broken,'bad-link')[0].refs.includes('#a.one'));assert.equal(find(broken,'unreachable').length,0);
});
test('only repeated exact literal cases with same selector and same target count as duplicate declarations',()=>{
 const input=(left,right,dest='z')=>doc({a:{type:'select',content:'Selector',one:'c1'},c1:{type:'case',content:left,one:'z',two:'c2'},c2:{type:'case',content:right,one:dest},other:{type:'action',one:'z'}});
 assert.deepEqual(find(analyzeLogic(input('true','true')),'duplicate')[0].refs,['#a','#c1.one','#c2.one']);
 assert.equal(find(analyzeLogic(input('true','false')),'duplicate').length,0);
 assert.equal(find(analyzeLogic(input('true','true','other')),'duplicate').length,0);
 assert.equal(find(analyzeLogic(input('query()','query()')),'duplicate').length,0);
 const merge=doc({a:{type:'question',content:'Condition',one:'z',two:'z',flag1:1}});assert.equal(find(analyzeLogic(merge),'duplicate').length,0,'complementary decisions converge legitimately');
});
test('native question flag1 is respected and DSL references include original line numbers',()=>{
 const r=analyzeLogic(doc({a:{type:'question',content:'true',flag1:0,one:'z',two:'z'}}));
 assert.deepEqual(find(r,'contradiction')[0].refs,['#a.one']);
 const text='# Test\n\n  ? false\n    да:\n      Action\n    нет:\n      Other';
 const parsed=dslDocument(text),id=Object.keys(parsed.doc.items).find(id=>parsed.doc.items[id].type==='question');assert.equal(parsed.sourceLines[id],3);
 const x=analyzeLogic(text,{dsl:true});assert.deepEqual(find(x,'contradiction')[0].refs,['#'+id+' (стр. 3).one']);
});
const modeBody='  $ Управляющее состояние\n    = A\n      ? Positive\n        да:\n          ? Negative\n            да:\n              Переход: B\n            нет:\n              Переход: END\n        нет:\n          Переход: END\n    = B\n      Итог: done\n    = END\n      Итог: done\n    = LOST\n      Итог: unused';
const modeContract=model({Positive:{test:'$x'},Negative:{test:['not','$x']}});
test('model initial state and finite Boolean rules give separate unreachable and contradictory route evidence',()=>{
 const r=dsl(modeBody,modeContract);assert.equal(r.profile,'modes');assert.equal(r.entry,'A');
 assert.match(find(r,'unreachable')[0].refs.join(' '),/LOST.*стр\./);assert.ok(!find(r,'unreachable')[0].refs.some(x=>x.startsWith('B ')),'structural reachability does not prune guards');
 const contradiction=find(r,'contradiction');assert.equal(contradiction.length,1);assert.match(contradiction[0].refs[0],/A → B/);assert.match(contradiction[0].refs.join(' '),/стр\. 4.*стр\. 6/);
 assert.equal(find(r,'duplicate').length,0,'different guard branches to END are not duplicates');
 const standalone=dsl(modeBody);assert.equal(standalone.entry,null);assert.equal(find(standalone,'unreachable').length,0);assert.ok(find(standalone,'reachability-unknown').length);assert.ok(find(standalone,'unknown-guard').length);
});
test('effects, arbitrary text and unsupported model expressions never create false contradictions',()=>{
 const actionBetween=modeBody.replace('          ? Negative','          Effect\n          ? Negative');
 assert.equal(find(dsl(actionBetween,modeContract),'contradiction').length,0,'action breaks guard segment');
 const f=modeContract;const text=modeBody.replace('Positive','globalThis.__logicExecuted=true');
 assert.equal(find(dsl(text,f),'contradiction').length,0);assert.equal(globalThis.__logicExecuted,undefined);
 const unknown=model({Positive:{test:['eq','$x',1]},Negative:{test:['not','$x']}});
 assert.equal(find(dsl(modeBody,unknown),'contradiction').length,0);assert.ok(find(dsl(modeBody,unknown),'unknown-guard').length);
});
test('bounded Boolean proof accepts only typed input formula operators',()=>{
 const body='  $ Управляющее состояние\n    = A\n      ? Condition\n        да:\n          Переход: B\n        нет:\n          Переход: END\n    = B\n      Итог: done\n    = END\n      Итог: done';
 const proof=model({Condition:{test:['and',['eq','$x',true],['ne','$x',true]]}});
 assert.equal(find(dsl(body,proof),'contradiction').length,1);
 for(const rule of [{test:['eq','$x',1]},{test:['eq','$unknown',true]},{test:['at','$x',0]},{test:'x'},{test:['not',null]}]){
  const r=dsl(body,model({Condition:rule}));assert.equal(find(r,'contradiction').length,0);assert.ok(find(r,'unknown-guard').length);
 }
});
test('paced sensor polling is observation, not defect; loop with exit never gets closed-cycle warning',()=>{
 const polling=analyzeLogic(fixture('upstream/ru-sensor-polling.drakon'));assert.ok(find(polling,'paced-cycle').length);assert.equal(find(polling,'closed-cycle').length,0);
 const closed=analyzeLogic(doc({a:{type:'action',one:'a'}}));assert.equal(find(closed,'closed-cycle')[0].level,'warning');assert.ok(find(closed,'closed-cycle')[0].text.includes('может'));
 const exit=analyzeLogic(doc({a:{type:'question',content:'retry?',flag1:1,one:'a',two:'z'}}));assert.equal(find(exit,'cycle-exit')[0].level,'info');assert.equal(find(exit,'closed-cycle').length,0);
 const bypass=analyzeLogic(doc({a:{type:'question',content:'retry?',flag1:1,one:'a',two:'p'},p:{type:'pause',one:'a'}}));assert.ok(find(bypass,'closed-cycle').length);assert.equal(find(bypass,'paced-cycle').length,0);
});
test('parallel same targets are not duplicate transitions and unknown syntax/oversize fails closed',()=>{
 const p=dsl('  !par Work\n    ветка:\n      A\n    ветка:\n      B\n  Done');assert.equal(find(p,'duplicate').length,0);
 assert.equal(analyzeLogic('# bad\n  !unknown x',{dsl:true}).status,'unsupported');assert.equal(analyzeLogic('x'.repeat(1000001)).status,'unsupported');
 const invalid=dsl(modeBody.replace('Переход: B','Переход: MISSING'),modeContract);assert.equal(invalid.profile,'flow-fallback');assert.equal(find(invalid,'unreachable').length,0);assert.ok(find(invalid,'mode-unsupported').length);
});
test('real hierarchy mode parser shape and source are unchanged; no executable rules are evaluated',()=>{
 for(const name of ['order','fulfillment']){
  const src=fixture('hierarchy/'+name+'.dsl'),contract=JSON.parse(fixture('hierarchy/'+name+'.model.json'));
  const a=analyzeLogic(src,{dsl:true,contract});assert.equal(a.profile,'modes');assert.equal(a.entry,contract.initialMode);assert.equal(find(a,'unknown-guard').length,1);assert.equal(find(a,'contradiction').length,0);
  const semantic=g=>({...g,edges:g.edges.map(({sourceKey,...e})=>e)});assert.deepEqual(semantic(parse(src,'.dsl')),semantic(parse(fixture('hierarchy/'+name+'.drakon'),'.drakon')));
 }
});

test('unknown native metadata makes semantic checks explicitly incomplete',()=>{
 const d=JSON.parse(doc({a:{type:'question',content:'true',one:'z',two:'z',flag1:1}}));d.items.a.customGuardSemantics='different';
 const r=analyzeLogic(JSON.stringify(d));assert.equal(r.status,'partial');assert.ok(find(r,'unsupported-metadata').length);assert.equal(find(r,'contradiction').length,0);assert.equal(find(r,'unreachable').length,0);
});
