'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validate}=require('../scripts/check-release-request.cjs');
const v='0.9.0';
const sample={repository:'InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker',repositoryId:'1512238106',event:'push',ref:'refs/heads/main',before:'1'.repeat(40),sha:'2'.repeat(40),head:'2'.repeat(40),version:v,diff:'A\t.github/release-requests/v'+v+'.json\0',request:JSON.stringify({version:v})};
test('allow one explicit version-matched release request',()=>assert.deepEqual(validate(sample),{version:v,marketplace:false}));
for(const [name,changes] of [
 ['old canonical repository',{repository:'InExSu/VSCode-DRAKON'}],
 ['incorrect repository ID',{repositoryId:'1'}],
 ['PR',{event:'pull_request'}],
 ['non-main branch',{ref:'refs/heads/feature'}],
 ['zero before',{before:'0'.repeat(40)}],
 ['wrong checkout',{head:'3'.repeat(40)}],
 ['unsafe version',{version:'1.0.0;echo injected'}],
 ['wrong version',{request:'{"version":"0.1.0"}'}],
 ['extra metadata',{request:'{"version":"0.9.0","command":"x"}'}],
 ['modified request',{diff:sample.diff.replace('A\t','M\t')}],
 ['ordinary source changes',{diff:'M\tREADME.md\0'}],
 ['mixed changes',{diff:sample.diff+'M\tREADME.md\0'}],
 ['unparseable request',{request:'not json'}],
]) test('reject '+name,()=>assert.throws(()=>validate({...sample,...changes})));

const owner={repository:'InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker',repositoryId:'1512238106',actor:'InExSu',actorId:'36605404',triggeringActor:'InExSu'};
const optIn=JSON.stringify({version:v,marketplace:true});
test('explicit false remains GitHub-only',()=>assert.deepEqual(validate({...sample,request:JSON.stringify({version:v,marketplace:false})}),{version:v,marketplace:false}));
test('explicit true with owner and correct context permits Marketplace',()=>assert.deepEqual(validate({...sample,...owner,request:optIn}),{version:v,marketplace:true}));
for(const [name,overrides] of [
 ['old repository',{repository:'InExSu/VSCode-DRAKON'}],
 ['wrong repository ID',{repositoryId:'1'}],
 ['missing repository ID',{repositoryId:undefined}],
 ['wrong actor ID',{actorId:'1'}],
 ['missing actor',{actor:undefined}],
 ['wrong actor',{actor:'other'}],
 ['wrong triggering actor',{triggeringActor:'other'}],
 ['wrong repository',{repository:'Other/VSCode-DRAKON-Railway-Petri-Model-Checker'}],
 ['PR with opt-in',{event:'pull_request'}],
 ['wrong branch with opt-in',{ref:'refs/heads/feature'}],
 ['string opt-in',{request:JSON.stringify({version:v,marketplace:'true'})}],
 ['null opt-in',{request:JSON.stringify({version:v,marketplace:null})}],
 ['untrusted extra key',{request:JSON.stringify({version:v,marketplace:true,command:'anything'})}],
 ['wrong version with opt-in',{request:JSON.stringify({version:'0.9.9',marketplace:true})}]
]) test('reject Marketplace '+name,()=>assert.throws(()=>validate({...sample,...owner,request:optIn,...overrides})));
