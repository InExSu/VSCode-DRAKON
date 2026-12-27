'use strict';
// Pure verification of an already-published GitHub release. No OIDC,
// credential use, HTTP, or upload occurs in this helper or its unit tests.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const REPO='InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker';
const OWNER='inexsu';
const SHA=/^[0-9a-f]{40}$/;
const VERSION=/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const DIGEST=/^[0-9a-f]{64}$/;
function assertContext({event,repository,repositoryId,ref,actor,actorId,triggeringActor,sha,version,digest,size,marketplace,manifest,request}){
  assert.equal(event,'push');
  assert.equal(repository,REPO);
  assert.equal(repositoryId,'1512238106');
  assert.equal(ref,'refs/heads/main');
  assert.equal(String(actor).toLowerCase(),OWNER);
  assert.equal(actorId,'36605404');
  assert.equal(String(triggeringActor).toLowerCase(),OWNER);
  assert.equal(marketplace,'true','No explicit Marketplace request');
  assert.match(sha??'',SHA);
  assert.match(version??'',VERSION);
  assert.match(digest??'',DIGEST);
  assert.match(size??'',/^[1-9][0-9]*$/);
  assert.ok(Number.isSafeInteger(Number(size))&&Number(size)<=20_000_000,'Invalid VSIX size');
  assert.equal(manifest.name,'vscode-drakon-railway-petri-model-checker');
  assert.equal(manifest.publisher,'InExSu');
  assert.equal(manifest.version,version);
  assert.deepEqual(request,{version,marketplace:true},'Request file must explicitly authorize Marketplace for this version');
  return 'vscode-drakon-railway-petri-model-checker-'+version+'.vsix';
}
function validateRelease(input){
  const file=assertContext(input);
  const {sha,version,digest,size,tag,release}=input;
  assert.equal(tag.ref,'refs/tags/v'+version);
  assert.equal(tag.object?.type,'commit','Expected the original lightweight tag');
  assert.equal(tag.object?.sha,sha,'Release tag does not match the built source');
  assert.equal(release.tag_name,'v'+version);
  assert.equal(release.draft,false);
  assert.equal(release.prerelease,false);
  const base='https://github.com/'+REPO+'/releases/download/v'+version+'/';
  assert.equal(release.html_url,'https://github.com/'+REPO+'/releases/tag/v'+version);
  assert.ok(Array.isArray(release.assets));
  assert.deepEqual(release.assets.map(asset=>asset.name).sort(),[file,file+'.sha256'].sort());
  const asset=release.assets.find(a=>a.name===file);
  const checksum=release.assets.find(a=>a.name===file+'.sha256');
  const checksumBytes=Buffer.from(digest+'  '+file+'\n','utf8');
  const checksumDigest=createHash('sha256').update(checksumBytes).digest('hex');
  for(const [item,expected] of [[asset,{size:Number(size),digest,name:file}],[checksum,{size:checksumBytes.length,digest:checksumDigest,name:file+'.sha256'}]]){
    assert.equal(item.state,'uploaded');
    assert.equal(item.size,expected.size);
    assert.equal(item.digest,'sha256:'+expected.digest);
    assert.equal(item.browser_download_url,base+expected.name);
  }
  return file;
}
function main(){
  const {GITHUB_EVENT_NAME:event,GITHUB_REPOSITORY:repository,GITHUB_REPOSITORY_ID:repositoryId,GITHUB_REF:ref,GITHUB_ACTOR:actor,GITHUB_ACTOR_ID:actorId,
    GITHUB_TRIGGERING_ACTOR:triggeringActor,GITHUB_SHA:sha,VERSION:version,DIGEST:digest,
    SIZE:size,MARKETPLACE:marketplace}=process.env;
  assert.match(version??'',VERSION);
  const manifest=JSON.parse(readFileSync('package.json','utf8'));
  const request=JSON.parse(readFileSync('.github/release-requests/v'+version+'.json','utf8'));
  const input={event,repository,repositoryId,ref,actor,actorId,triggeringActor,sha,version,digest,size,marketplace,manifest,request};
  if(process.argv[2]==='--context'){
    assert.equal(process.argv.length,3);
    console.log(assertContext(input));return;
  }
  assert.equal(process.argv.length,4,'Expected release and tag metadata file paths');
  const [tagPath,releasePath]=process.argv.slice(2);
  const file=validateRelease({...input,tag:JSON.parse(readFileSync(tagPath,'utf8')),
    release:JSON.parse(readFileSync(releasePath,'utf8'))});
  console.log(file);
}
if(require.main===module){try{main()}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={assertContext,validateRelease};
