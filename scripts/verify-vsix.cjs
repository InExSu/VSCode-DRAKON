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
  'package.json','src/diagram.js','src/legacy-diagnostic.js','src/conformance.js','src/extension.js','src/html.js','src/hierarchy.js','src/png.js','src/logic-analysis.js','src/model-check.js','src/petri-projection.js','src/petri-preview.js','media/petri-model.js','media/petri-view.js','media/petri.css',
  'media/preview.js','media/diagram-folds.js','media/state-colors.js','media/preview.css','media/vendor/drakonwidget.js',
  'src/railway-programming-preview.js','media/railway-programming-engine.js','media/railway-programming-diagram.js','media/railway-programming-view.js','media/railway-programming.css','railway-programming/LICENSE','railway-programming/NOTICE.md',
  'src/railway-graph.js','media/railway-layout.js','media/railway-raster.js','media/railway-view.js','media/railway.css','media/railway-LICENSE.txt','media/railway-NOTICE.md',
  'media/vendor/NOTICE.md','media/vendor/UNLICENSE',
  'assets/drakon-hero.png','assets/icon.png','assets/NOTICE.md','schemas/railway.schema.json'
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
        if(entry.uncompressedSize>(name==='extension/assets/drakon-hero.png'?4_000_000:2_000_000))return stop(Error('Oversized VSIX entry: '+name));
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
  const base='https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/HEAD/';
  return raw.replace(/\]\((LICENSE|package\.json|README\.en\.md|media\/vendor\/NOTICE\.md|assets\/NOTICE\.md|examples\/w-order\/order\.drakon|examples\/w-order\/adapter\.cjs)\)/g,
    (_,file)=>']('+base+file+')').replace('src="assets/drakon-hero.png"','src="https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/raw/HEAD/assets/drakon-hero.png"');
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
    'f70fa95eb8057261cfb0e9f0ca4110869157c65d2501480137fed12814cfc3d9',
    'Pinned DrakonWidget derivative bytes changed');
  const m = JSON.parse(entries.get('extension/package.json').toString('utf8'));
  assert.equal(m.name,'vscode-drakon-railway-petri-model-checker');
  assert.equal(m.displayName,'DRAKON Railway, Petri & Model Checker');
  assert.equal(m.repository.url,'https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker.git');
  assert.equal(m.version,pkg.version);
  assert.equal(m.publisher,pkg.publisher);
  assert.equal(m.main,'./src/extension.js');
  assert.equal(m.engines.vscode,'^1.85.0');
  assert.deepEqual(m.dependencies,{},'Runtime must have no npm dependencies.');
  assert.equal(m.contributes.customEditors[0].viewType,'inexsu.drakonRailwayPetriModelChecker.nativePreview');
  assert.deepEqual(m.contributes.customEditors[0].selector.map(x=>x.filenamePattern),
    ['*.drakon','*.drakon.json']);
  assert.deepEqual(m.contributes.customEditors[1],{viewType:'inexsu.drakonRailwayPetriModelChecker.dslPreview',displayName:'DRAKON Preview',selector:[{filenamePattern:'*.dsl'}],priority:'option'});
  assert.deepEqual(m.contributes.customEditors[2],{viewType:'inexsu.drakonRailwayPetriModelChecker.petriPreview',displayName:'DRAKON Preview — Сеть Петри',selector:[{filenamePattern:'*.petri.json'}],priority:'option'});
  assert.deepEqual(m.contributes.customEditors[3],{viewType:'inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview',displayName:'DRAKON Preview — Railway Programming',selector:[{filenamePattern:'*.railway.json'}],priority:'option'});
  assert.deepEqual(m.contributes.customEditors[4],{viewType:'inexsu.drakonRailwayPetriModelChecker.railwayFilePreview',displayName:'DRAKON Preview — Railway Programming',selector:[{filenamePattern:'*.railway'}],priority:'default'});
  assert.deepEqual(m.activationEvents,[...m.contributes.customEditors.map(e=>'onCustomEditor:'+e.viewType),'onCommand:inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram','onCommand:inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram'],'Activation events must exactly match five editors and scoped return commands');
  assert.deepEqual(m.contributes.configurationDefaults,{'files.associations':{'*.railway':'json','*.drakon':'json'}});
  assert.deepEqual(m.contributes.jsonValidation,[{fileMatch:['*.railway','*.railway.json'],url:'./schemas/railway.schema.json'}]);
  assert.equal(new Set(m.contributes.customEditors.map(e=>e.viewType)).size,5);
  assert.equal(m.license,'MIT');
  assert.equal(m.icon,'assets/icon.png');
  assert.equal(sha256(entries.get('extension/assets/drakon-hero.png')), '40f2ab1a6611132bfa156731bb9a439f444e5d6cb759f25866aa2650450c75c0');
  const icon=entries.get('extension/assets/icon.png');
  assert.equal(icon.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(icon.readUInt32BE(16),256);
  assert.equal(icon.readUInt32BE(20),256);
  const xml=entries.get('extension.vsixmanifest').toString('utf8');
  assert.match(xml,/<Identity\b[^>]*\bId="vscode-drakon-railway-petri-model-checker"[^>]*\bPublisher="InExSu"/);
  assert.ok(xml.includes('Version="'+pkg.version+'"'), 'VSIX manifest version differs.');
  assert.ok(xml.includes('<DisplayName>DRAKON Railway, Petri &amp; Model Checker</DisplayName>'));
  assert.ok(xml.includes('Value="https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker.git"'));
  assert.ok(xml.includes('<InstallationTarget Id="Microsoft.VisualStudio.Code"'), 'Missing VS Code target.');
  assert.ok(xml.includes('extension/assets/icon.png'), 'Missing icon declaration.');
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
