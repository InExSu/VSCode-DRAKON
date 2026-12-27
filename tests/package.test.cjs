'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {output,readEntries,validateEntries}=require('../scripts/verify-vsix.cjs');

test('verified VSIX is accepted',async()=>validateEntries(await readEntries(output)));
test('reject package with accidentally shipped test or dependency',async()=>{
  const entries=await readEntries(output);
  entries.set('extension/node_modules/unexpected/index.js',Buffer.from('unexpected'));
  assert.throws(()=>validateEntries(entries),/allowlist/);
});
test('reject package missing the original widget license',async()=>{
  const entries=await readEntries(output);
  entries.delete('extension/media/vendor/UNLICENSE');
  assert.throws(()=>validateEntries(entries),/allowlist/);
});
test('reject changed runtime bytes',async()=>{
  const entries=await readEntries(output);
  entries.set('extension/src/extension.js',Buffer.from('modified'));
  assert.throws(()=>validateEntries(entries),/bytes differ/);
});
test('reject a misleading version in VSIX identity',async()=>{
  const entries=await readEntries(output);
  const xml=entries.get('extension.vsixmanifest').toString('utf8');
  entries.set('extension.vsixmanifest',Buffer.from(xml.replace('Version="'+require('../package.json').version+'"','Version="9.9.9"')));
  assert.throws(()=>validateEntries(entries),/manifest version/);
});

test('reject changed branding icon',async()=>{
  const entries=await readEntries(output);
  entries.set('extension/assets/icon.png',Buffer.from('modified'));
  assert.throws(()=>validateEntries(entries),/bytes differ/);
});


test('reject legacy Marketplace ID while retaining new version',async()=>{
  const entries=await readEntries(output);
  const xml=entries.get('extension.vsixmanifest').toString('utf8');
  entries.set('extension.vsixmanifest',Buffer.from(xml.replace('Id="vscode-drakon-railway-petri-model-checker"','Id="vscode-drakon"')));
  assert.throws(()=>validateEntries(entries),/Identity/);
});
