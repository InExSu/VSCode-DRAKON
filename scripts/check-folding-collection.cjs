'use strict';
// Read-only audit of a private .drakon collection; no filenames/content in output.
const {readdirSync,readFileSync}=require('node:fs'),path=require('node:path');
const {parseDiagram}=require('../src/diagram'),{discover,project}=require('../media/diagram-folds');
const dir=process.argv[2];if(!dir)throw Error('Usage: node scripts/check-folding-collection.cjs DIRECTORY');
const counts={total:0,strict:0,diagnostic:0,foldable:0,blocks:0,variants:0,failures:0};
function walk(folder){
  for(const entry of readdirSync(folder,{withFileTypes:true})){
    const file=path.join(folder,entry.name);
    if(entry.isDirectory())walk(file);
    else if(entry.isFile()&&entry.name.endsWith('.drakon')){
      counts.total++;const source=readFileSync(file,'utf8');let diagram;
      try{diagram=parseDiagram(source);}catch{counts.diagnostic++;continue;}
      counts.strict++;
      const blocks=discover(diagram);if(!blocks.length)continue;
      counts.foldable++;counts.blocks+=blocks.length;
      const snapshot=JSON.stringify(diagram),raw=JSON.parse(source.replace(/^\uFEFF/,''));
      const variants=[new Set(blocks.map(b=>b.entry)),...blocks.map(b=>new Set([b.entry]))];
      for(const collapsed of variants){
        counts.variants++;
        try{
          const view=project(diagram,blocks,collapsed).diagram;
          parseDiagram(JSON.stringify({type:'drakon',...(diagram.preview.legacy?{id:raw.id}:{name:diagram.name}),items:view.items}));
          if(snapshot!==JSON.stringify(diagram))throw Error('Input changed');
        }catch{counts.failures++;}
      }
    }
  }
}
walk(dir);console.log(JSON.stringify(counts,null,2));if(counts.failures)process.exitCode=1;
