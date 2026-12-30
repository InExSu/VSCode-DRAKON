'use strict';
// Explicit, local developer command. ONLY the named trusted adapter runs.
// Never used by the VS Code extension. Use an isolated test environment.
const fs=require('node:fs/promises'),path=require('node:path');
const {digest,observation,LIMITS}=require('../src/conformance');
async function run(suite,adapter){
 const {suiteId,...payload}=suite??{};
 if(suite?.format!=='drakon-w-tests-v1'||suite.method!=='W'||suiteId!==digest(payload)||
    !Array.isArray(suite.cases)||suite.cases.length>LIMITS.cases||
    !adapter||typeof adapter.reset!=='function'||typeof adapter.step!=='function')throw Error('Invalid suite or adapter');
 const cases=[],ids=new Set();let steps=0;
 for(const c of suite.cases){
  if(typeof c.id!=='string'||ids.has(c.id)||!Array.isArray(c.events)||!c.events.every(e=>e==='step')||
     (steps+=c.events.length)>LIMITS.steps)throw Error('Invalid test case');
  ids.add(c.id);
  // Adapter receives ONLY stimuli. Expected outputs/route are never arguments.
  let initial=structuredClone(await adapter.reset(structuredClone(c.input)));
  if(!observation(initial))throw Error('Invalid reset observation '+c.id);
  const outputs=[];
  for(const event of c.events){
   const value=structuredClone(await adapter.step(event));
   if(!observation(value))throw Error('Invalid step observation '+c.id);
   outputs.push(value);
  }
  cases.push({id:c.id,initial,outputs});
 }
 return {format:'drakon-w-results-v1',suiteId,cases};
}
async function main(){
 if(process.argv.length!==5)throw Error('Usage: node scripts/run-conformance.cjs suite.w-tests.json trusted-adapter.cjs output.w-results.json');
 const [suitePath,adapterPath,outputPath]=process.argv.slice(2).map(p=>path.resolve(p));
 const stat=await fs.stat(suitePath);if(!stat.isFile()||stat.size>LIMITS.bytes)throw Error('Suite exceeds limit');
 const suite=JSON.parse(await fs.readFile(suitePath,'utf8'));
 const adapter=require(adapterPath); // deliberate CLI-only user code
 const result=await run(suite,adapter);
 const data=JSON.stringify(result,null,2)+'\n';if(Buffer.byteLength(data)>LIMITS.bytes)throw Error('Results exceed limit');
 await fs.writeFile(outputPath,data,{flag:'wx'});
 console.log('Recorded '+result.cases.length+' actual test observations. Compare in VS Code; no equivalence claim here.');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={run};
