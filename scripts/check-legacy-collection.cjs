'use strict';
// Read-only audit: no source files copied or modified, no native renderer
// invoked. Geometry is checked for structural/diagnostic railway layouts.
const fs=require('node:fs'),path=require('node:path');
const {parseDiagram}=require('../src/diagram'),{native}=require('../src/railway-graph');
const {diagnostic}=require('../src/legacy-diagnostic'),{layout}=require('../media/railway-layout');
if(process.argv.length!==3){console.error('Usage: node scripts/check-legacy-collection.cjs DIRECTORY');process.exit(2);}
const root=path.resolve(process.argv[2]),summary={total:0,native:0,railway:0,diagnostic:0,unopened:0,layoutFail:0,reasons:{}};
function check(filename){
 summary.total++;
 const source=fs.readFileSync(filename,'utf8');
 let graph;
 try{const d=parseDiagram(source);summary.native++;graph=native(d);summary.railway++;}
 catch(e){
  const key=String(e.message).replace(/\b\d+\b/g,'#').slice(0,200);
  summary.reasons[key]=(summary.reasons[key]||0)+1;
  graph=diagnostic(source,e.message);
  if(!graph){summary.unopened++;return;}
  summary.diagnostic++;
 }
 try{
  for(const wrapped of [false,true]){
   const g=layout(graph,1280,wrapped);
   if(g.positions.size!==graph.nodes.length||[...g.positions.values()].some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw Error('invalid layout');
  }
 }catch{summary.layoutFail++;}
}
function walk(dir){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,e.name);
  if(e.isDirectory())walk(file);
  else if(e.isFile()&&/\.drakon(?:\.json)?$/i.test(e.name))check(file);
 }
}
try{walk(root);console.log(JSON.stringify(summary,null,2));if(!summary.total||summary.unopened||summary.layoutFail)process.exitCode=1;}
catch(e){console.error(e.message);process.exitCode=2;}
