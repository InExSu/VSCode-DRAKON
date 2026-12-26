'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const yauzl = require('yauzl');

const ROOT = path.resolve(__dirname,'..');
const pkg = require('../package.json');
const output = path.join(ROOT,'dist',pkg.name+'-'+pkg.version+'.vsix');
const runtime = [
  'package.json','src/diagram.js','src/extension.js','src/html.js',
  'media/preview.js','media/preview.css','media/vendor/drakonwidget.js',
  'media/vendor/NOTICE.md','media/vendor/UNLICENSE'
];
const sourceFor = new Map(runtime.map(name=>['extension/'+name,name]));
sourceFor.set('extension/LICENSE.txt','LICENSE');
sourceFor.set('extension/README.en.md','README.en.md');
const expected = new Set([...sourceFor.keys(), '[Content_Types].xml',
  'extension.vsixmanifest','extension/readme.md']);

function sha256(bytes) {return createHash('sha256').update(bytes).digest('hex');}

// Do not unpack arbitrary ZIP paths. Read expected small entries in memory,
// and fail closed for duplicates, unexpected paths, or oversized entries.
function readEntries(file) {
  return new Promise((resolve,reject)=>{
    yauzl.open(file,{lazyEntries:true,validateEntrySizes:true},(error,zip)=>{
      if(error) return reject(error);
      const entries = new Map();
      let failed = false;
      const stop = err => {if (!failed) { failed=true;zip.close();reject(err); }};
      zip.on('error',stop);
      zip.on('end',()=>{if(!failed)resolve(entries);});
      zip.on('entry',entry=>{
        const name=entry.fileName;
        if(!expected.has(name)||entries.has(name))return stop(Error('Unexpected or duplicate VSIX entry: '+name));
        if(entry.uncompressedSize>2_000_000)return stop(Error('Oversized VSIX entry: '+name));
        zip.openReadStream(entry,(err,stream)=>{
          if(err)return stop(err);
          const chunks=[];
          stream.on('error',stop);
          stream.on('data',chunk=>chunks.push(chunk));
          stream.on('end',()=>{
            if(failed)return;
            entries.set(name,Buffer.concat(chunks));zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}

// VSCE rewrites README's relative GitHub links to absolute links. Permit only
// its documented repository transformation; all executable bytes are exact.
function readmeWithAbsoluteLinks(raw) {
  const base='https://github.com/InExSu/VSCode-DRAKON/blob/HEAD/';
  return raw.replace(/\]\((LICENSE|package\.json|README\.en\.md|media\/vendor\/NOTICE\.md)\)/g,
    (_,file)=>']('+base+file+')');
}
function validateEntries(entries) {
  assert.deepEqual([...entries.keys()].sort(), [...expected].sort(), 'VSIX file list must match the allowlist exactly.');
  for(const [entry,source] of sourceFor){
    assert.ok(entries.get(entry).equals(fs.readFileSync(path.join(ROOT,source))), 'VSIX bytes differ: '+entry);
  }
  const readme = fs.readFileSync(path.join(ROOT,'README.md'),'utf8');
  const included = entries.get('extension/readme.md').toString('utf8');
  assert.ok(included===readme || included===readmeWithAbsoluteLinks(readme),
    'README differs beyond the allowed relative link rewrite.');
  assert.equal(sha256(entries.get('extension/media/vendor/drakonwidget.js')),
    '73ddeaa3759362bed5148767a4b2132594b380ce4401c854e8037e4a6663d2b7',
    'Pinned DrakonWidget bytes changed');
  const m = JSON.parse(entries.get('extension/package.json').toString('utf8'));
  assert.equal(m.name,pkg.name);
  assert.equal(m.version,pkg.version);
  assert.equal(m.publisher,pkg.publisher);
  assert.equal(m.main,'./src/extension.js');
  assert.equal(m.engines.vscode,'^1.85.0');
  assert.deepEqual(m.dependencies,{},'Runtime must have no npm dependencies.');
  assert.equal(m.contributes.customEditors[0].viewType,'inexsu.drakonPreview');
  assert.deepEqual(m.contributes.customEditors[0].selector.map(x=>x.filenamePattern),
    ['*.drakon','*.drakon.json']);
  assert.equal(m.license,'MIT');
  const xml=entries.get('extension.vsixmanifest').toString('utf8');
  assert.match(xml,/<Identity\b[^>]*\bId="vscode-drakon"[^>]*\bPublisher="InExSu"/);
  assert.ok(xml.includes('Version="'+pkg.version+'"'), 'VSIX manifest version differs.');
  assert.ok(xml.includes('<InstallationTarget Id="Microsoft.VisualStudio.Code"'), 'Missing VS Code target.');
  assert.ok(xml.includes('extension/LICENSE.txt'), 'Missing license declaration.');
  assert.match(entries.get('[Content_Types].xml').toString('utf8'), /<Types\b/);
}
async function verify(file=output) {
  const entries=await readEntries(file);
  validateEntries(entries);
  const bytes=fs.readFileSync(file);
  const hash=sha256(bytes);
  console.log('Verified VSIX:',entries.size+' files;',bytes.length+' bytes; SHA-256 '+hash);
  return {hash,size:bytes.length,files:entries.size};
}
if(require.main===module) verify(process.argv[2]||output).catch(error=>{console.error(error);process.exitCode=1;});
module.exports={verify,readEntries,validateEntries,output};
