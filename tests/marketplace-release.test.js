'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {assertContext,validateRelease}=require('../scripts/check-marketplace-release.cjs');
const version='0.9.0',digest='a'.repeat(64),sha='b'.repeat(40),file='vscode-drakon-railway-petri-model-checker-'+version+'.vsix';
const checksum=Buffer.from(digest+'  '+file+'\n');
const checksumDigest=createHash('sha256').update(checksum).digest('hex');
const url='https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/releases';
const fixture=()=>({
  event:'push',repository:'InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker',repositoryId:'1512238106',ref:'refs/heads/main',actor:'InExSu',actorId:'36605404',triggeringActor:'InExSu',
  sha,version,digest,size:'3441655',marketplace:'true',
  manifest:{name:'vscode-drakon-railway-petri-model-checker',publisher:'InExSu',version},
  request:{version,marketplace:true},
  tag:{ref:'refs/tags/v'+version,object:{type:'commit',sha}},
  release:{tag_name:'v'+version,draft:false,prerelease:false,html_url:url+'/tag/v'+version,assets:[
    {name:file,size:3441655,digest:'sha256:'+digest,state:'uploaded',browser_download_url:url+'/download/v'+version+'/'+file},
    {name:file+'.sha256',size:checksum.length,digest:'sha256:'+checksumDigest,state:'uploaded',browser_download_url:url+'/download/v'+version+'/'+file+'.sha256'}
  ]}
});
test('authorize only the exact, public, tested release',()=>assert.equal(validateRelease(fixture()),file));
test('validate context before constructing download paths',()=>assert.equal(assertContext(fixture()),file));
for(const [label,mutate] of [
 ['GitHub-only request',d=>d.marketplace='false'],
 ['request not explicitly true',d=>delete d.request.marketplace],
 ['wrong request version',d=>d.request.version='0.1.0'],
 ['untrusted request field',d=>d.request.command='unexpected'],
 ['old repository',d=>d.repository='InExSu/VSCode-DRAKON'],
 ['wrong numeric repository',d=>d.repositoryId='1'],
 ['wrong numeric actor',d=>d.actorId='1'],
 ['old extension identity',d=>d.manifest.name='vscode-drakon'],
 ['other repository',d=>d.repository='Other/VSCode-DRAKON-Railway-Petri-Model-Checker'],
 ['other actor',d=>d.actor='other'],
 ['other retry actor',d=>d.triggeringActor='other'],
 ['non-main',d=>d.ref='refs/heads/topic'],
 ['PR',d=>d.event='pull_request'],
 ['malformed digest',d=>d.digest='xyz'],
 ['oversized package',d=>d.size='21000000'],
 ['unsafe version',d=>d.version='../../evil'],
 ['different publisher',d=>d.manifest.publisher='Other'],
 ['wrong manifest version',d=>d.manifest.version='0.8.0'],
 ['tag moved',d=>d.tag.object.sha='c'.repeat(40)],
 ['tag wrong type',d=>d.tag.object.type='tag'],
 ['draft release',d=>d.release.draft=true],
 ['prerelease',d=>d.release.prerelease=true],
 ['wrong release version',d=>d.release.tag_name='v0.1.0'],
 ['missing checksum asset',d=>d.release.assets.pop()],
 ['extra asset',d=>d.release.assets.push({name:'extra'})],
 ['wrong digest',d=>d.release.assets[0].digest='sha256:'+'e'.repeat(64)],
 ['wrong checksum digest',d=>d.release.assets[1].digest='sha256:'+'e'.repeat(64)],
 ['wrong size',d=>d.release.assets[0].size++],
 ['not uploaded',d=>d.release.assets[0].state='new'],
 ['untrusted asset URL',d=>d.release.assets[0].browser_download_url='https://example.invalid/a.vsix'],
]){
  test('reject '+label,()=>{const d=fixture();mutate(d);assert.throws(()=>validateRelease(d));});
}
test('workflow encodes default-off, main-only, post-release OIDC gates with no PAT',()=>{
  const s=fs.readFileSync(path.join(__dirname,'../.github/workflows/release.yml'),'utf8');
  const [before,marketplace]=s.split('  publish_marketplace:\n');
  assert.ok(before&&marketplace);
  assert.match(before,/on:\n  push:\n    branches: \[main\]\n    paths:\n      - '\.github\/release-requests\/\*\.json'/);
  assert.ok(!before.includes('id-token: write'));
  assert.match(before,/Actual VS Code desktop \(isolated profile\)/);
  assert.match(before,/Actual VS Code desktop \(minimum 1\.85\.0\)/);
  assert.match(marketplace,/needs: \[build, publish\]/);
  assert.match(marketplace,/success\(\).*needs\.build\.outputs\.marketplace == 'true'.*github\.event_name == 'push'.*github\.ref == 'refs\/heads\/main'/);
  assert.match(marketplace,/permissions:\n      contents: read\n      id-token: write/);
  assert.ok(!marketplace.includes('contents: write'));
  assert.ok(marketplace.includes("github.repository_id == '1512238106'"));
  assert.ok(marketplace.includes("github.actor_id == '36605404'"));
  assert.ok(before.includes("test \"$GITHUB_REPOSITORY_ID\" = '1512238106'"));
  assert.ok(!marketplace.includes('secrets.'));
  assert.ok(marketplace.includes('gh release download "$tag"'));
  assert.ok(!marketplace.includes('gh release create'));
  assert.ok(marketplace.includes('node scripts/verify-vsix.cjs "$package"'));
  assert.ok(marketplace.includes('npm ci --ignore-scripts --no-audit --no-fund'));
  assert.ok(!marketplace.includes('npm run package'));
  assert.match(marketplace,/vsce publish --oidc --packagePath "\$package"/);
  assert.ok(!marketplace.includes('--skip-duplicate'));
  assert.equal((s.match(/id-token: write/g)||[]).length,1);
});
