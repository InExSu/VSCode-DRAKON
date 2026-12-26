'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {verify,output} = require('./verify-vsix.cjs');

async function build(){
  fs.mkdirSync(path.dirname(output),{recursive:true});
  // Use the version installed by npm ci, never npx/download during packaging.
  const vsce=path.resolve(__dirname,'../node_modules/@vscode/vsce/vsce');
  const result=spawnSync(process.execPath,[vsce,'package','--no-dependencies','--out',output],{
    cwd:path.resolve(__dirname,'..'),stdio:'inherit'
  });
  if(result.error) throw result.error;
  if(result.status!==0) throw Error('VSCE packaging failed: '+(result.status??result.signal));
  const {hash}=await verify(output);
  fs.writeFileSync(output+'.sha256',hash+'  '+path.basename(output)+'\n','utf8');
}
build().catch(error=>{console.error(error);process.exitCode=1;});
