'use strict';
const {execFileSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const SHA=/^[0-9a-f]{40}$/;
const VERSION=/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
function expectedRequest(version){
  assert.equal(typeof version,'string','Manifest version must be a stable semver');
  assert.match(version,VERSION,'Manifest version must be a stable semver');
  return '.github/release-requests/v'+version+'.json';
}
function validate({event,ref,before,sha,head,version,diff,request,repository,actor,triggeringActor}){
  assert.equal(event,'push','Only an explicit main push may publish');
  assert.equal(ref,'refs/heads/main');
  assert.match(before,SHA);assert.match(sha,SHA);
  assert.notEqual(before,'0'.repeat(40));
  assert.equal(head,sha,'Checkout does not match the push SHA');
  const path=expectedRequest(version);
  assert.equal(diff,'A\t'+path+'\0','Push must add exactly one new version request, nothing else');
  const parsed=JSON.parse(request);
  const explicit=Object.hasOwn(parsed??{},'marketplace');
  if(explicit) assert.equal(typeof parsed.marketplace,'boolean','marketplace must be a boolean');
  const marketplace=explicit && parsed.marketplace===true;
  assert.deepEqual(parsed,explicit?{version,marketplace:parsed.marketplace}:{version},
    'Release request must match the manifest and contain only version and optional marketplace');
  if(marketplace){
    assert.equal(repository,'InExSu/VSCode-DRAKON','Marketplace is authorized only from this repository');
    assert.equal(String(actor).toLowerCase(),'inexsu','Marketplace release must be requested by the repository owner');
    assert.equal(String(triggeringActor).toLowerCase(),'inexsu','Marketplace retries must be triggered by the repository owner');
  }
  return {version,marketplace};
}
function main(){
  const {GITHUB_EVENT_NAME:event,GITHUB_REF:ref,GITHUB_SHA:sha,BEFORE:before,GITHUB_REPOSITORY:repository,GITHUB_ACTOR:actor,GITHUB_TRIGGERING_ACTOR:triggeringActor}=process.env;
  assert.match(before??'',SHA);assert.match(sha??'',SHA);
  const git=(args)=>execFileSync('git',args,{encoding:'utf8'});
  const head=git(['rev-parse','HEAD']).trim();
  execFileSync('git',['merge-base','--is-ancestor',before,sha]);
  const version=JSON.parse(readFileSync('package.json','utf8')).version;
  const path=expectedRequest(version);
  const diff=git(['diff','--no-renames','--name-status','-z',before,sha]).replace(/^A\0/,'A\t');
  const request=readFileSync(path,'utf8');
  const result=validate({event,ref,before,sha,head,version,diff,request,repository,actor,triggeringActor});
  console.log('version='+result.version+'\nmarketplace='+result.marketplace);
}
if(require.main===module){try{main()}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={validate,expectedRequest};
