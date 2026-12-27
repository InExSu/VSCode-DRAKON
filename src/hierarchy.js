'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
const {parseDiagram,MAX_SIZE}=require('./diagram');
const {parse:parseRailway}=require('./railway-graph');
const nameOK=s=>typeof s==='string'&&/^[a-z][a-z0-9_]*$/.test(s);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const MAX_FILES=64, MAX_TOTAL=4*1024*1024;
function localReader(dir,buffer){
  let remaining=MAX_TOTAL;
  return async function read(filename){
    if(path.basename(filename)!==filename)throw Error('Недопустимый путь');
    const p=path.join(dir,filename),handle=await fs.open(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
      const stat=await handle.stat();
      if(!stat.isFile()||stat.size>MAX_SIZE||stat.size>remaining)throw Error('Файл или комплект слишком большой');
      const text=buffer(p);
      let out;
      if(typeof text==='string')out=text;
      else{
        const bytes=Buffer.alloc(stat.size+1),{bytesRead}=await handle.read(bytes,0,bytes.length,0),after=await handle.stat();
        if(bytesRead!==stat.size||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs||after.ctimeMs!==stat.ctimeMs)throw Error('Файл изменился при чтении');
        out=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,bytesRead));
      }
      remaining-=Buffer.byteLength(out);
      if(remaining<0||out.length>MAX_SIZE)throw Error('Комплект слишком большой');
      return out;
    }finally{await handle.close();}
  };
}
async function readStandaloneModel(rootPath,buffer=()=>undefined){
  if(typeof constants.O_NOFOLLOW!=='number')return undefined;
  const name=path.basename(rootPath).replace(/(?:\.drakon(?:\.json)?|\.dsl)$/,'');
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(name))return undefined;
  const read=localReader(await fs.realpath(path.dirname(rootPath)),buffer);
  try{return JSON.parse(await read(name+'.model.json'));}catch(e){if(e.code==='ENOENT')return undefined;throw e;}
}
// Local sibling files only. No manifest-supplied pathname, symlinks, sockets,
// network URI, shell, code snippets or model expressions are evaluated.
async function resolveHierarchy(rootPath,rootDiagram,buffer=()=>undefined,rootSource,rootGraph){
  const dsl=typeof rootPath==='string'&&rootPath.endsWith('.dsl');
  if(!rootPath||!(rootGraph?.profile==='modes'||(dsl?rootGraph?.nodes.some(n=>n.calls.length):rootDiagram&&Object.values(rootDiagram.items).some(n=>n.type==='insertion'))))return undefined;
  if(typeof constants.O_NOFOLLOW!=='number')return {error:'Безопасное раскрытие ссылок в этой ОС пока недоступно.'};
  const dir=await fs.realpath(path.dirname(rootPath));
  const root=path.basename(rootPath).replace(/(?:\.drakon(?:\.json)?|\.dsl)$/,'');
  if(!nameOK(root))return undefined;
  const read=localReader(dir,buffer);
  let manifest;
  try{manifest=JSON.parse(await read('hierarchy.json'));}
  catch(e){return e.code==='ENOENT'?undefined:{error:'hierarchy.json: '+e.message};}
  if(manifest?.version!==1||!Array.isArray(manifest.machines)||manifest.machines.length>MAX_FILES||
      !manifest.machines.every(nameOK)||new Set(manifest.machines).size!==manifest.machines.length||
      !manifest.machines.includes(manifest.root))
    return {error:'Неподдерживаемый hierarchy.json: ожидается формат 1 и список машин.'};
  if(!manifest.machines.includes(root))return undefined;
  const allowed=new Set(manifest.machines), machines=Object.create(null), failures=new Map();
  async function load(name,diagram,sourceText,graph){
    if(Object.hasOwn(machines,name))return;
    const entry={diagram,sourceText,calls:Object.create(null)};machines[name]=entry;
    try{entry.graph=graph||parseRailway(JSON.stringify(diagram),'.drakon');}
    catch(e){entry.railwayError=e.message;}
    let model;
    try{model=JSON.parse(await read(name+'.model.json'));}
    catch(e){entry.error='Модель '+name+': '+e.message;return;}
    // Static analyzer may use only the same bounded sibling contract.
    // Keep it in the extension host, out of the webview document payload.
    Object.defineProperty(entry,'logicContract',{value:{initialMode:model.initialMode,inputs:model.inputs,rules:model.rules},enumerable:false});
    Object.defineProperty(entry,'modelContract',{value:model,enumerable:false});
    Object.defineProperty(entry,'modelDomains',{value:name===manifest.root?manifest.domains:undefined,enumerable:false});
    const calls=object(model.calls)?model.calls:{};
    if(entry.graph?.profile==='modes'){
      if(entry.graph.nodes.some(n=>n.id===model.initialMode)){entry.graph.entry=[model.initialMode];entry.graph.note='Initial mode from sibling model contract; calls are structural, not executed.';}
      else entry.railwayError='Некорректный initialMode: '+name;
    }
    const insertions=dsl
      ? [...new Set(graph.nodes.flatMap(n=>n.calls))].map((label,i)=>['call'+i,{type:'insertion',content:label}])
      : Object.entries(diagram.items).filter(([,n])=>n.type==='insertion');
    for(const [id,n] of insertions){
      const c=Object.hasOwn(calls,n.content)?calls[n.content]:null;
      const label=n.content;
      if(!object(c)||!nameOK(c.machine)||!allowed.has(c.machine)){
        entry.calls[id]={label,error:'Нет объявленной дочерней машины'};continue;
      }
      entry.calls[id]={label,machine:c.machine};
      if(failures.has(c.machine)){entry.calls[id].error=failures.get(c.machine);continue;}
      if(!Object.hasOwn(machines,c.machine)){
        try{const source=await read(c.machine+(dsl?'.dsl':'.drakon'));await load(c.machine,dsl?undefined:parseDiagram(source),source,dsl?parseRailway(source,'.dsl'):undefined);}
        catch(e){entry.calls[id].error='Не удалось открыть '+c.machine+': '+e.message;failures.set(c.machine,entry.calls[id].error);}
      }
    }
  }
  await load(root,rootDiagram,rootSource,rootGraph);
  return {root,machines};
}
module.exports={resolveHierarchy,readStandaloneModel};
