'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
const {parseDiagram,MAX_SIZE}=require('./diagram');
const nameOK=s=>typeof s==='string'&&/^[a-z][a-z0-9_]*$/.test(s);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const MAX_FILES=64, MAX_TOTAL=4*1024*1024;
// Local sibling files only. No manifest-supplied pathname, symlinks, sockets,
// network URI, shell, code snippets or model expressions are evaluated.
async function resolveHierarchy(rootPath,rootDiagram,buffer=()=>undefined){
  if(!rootPath||!Object.values(rootDiagram.items).some(n=>n.type==='insertion'))return undefined;
  if(typeof constants.O_NOFOLLOW!=='number')return {error:'Безопасное раскрытие ссылок в этой ОС пока недоступно.'};
  const dir=await fs.realpath(path.dirname(rootPath));
  const root=path.basename(rootPath).replace(/\.drakon(?:\.json)?$/,'');
  if(!nameOK(root))return undefined;
  let remaining=MAX_TOTAL;
  async function read(filename){
    if(path.basename(filename)!==filename)throw Error('Недопустимый путь');
    const p=path.join(dir,filename);
    const handle=await fs.open(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
      const stat=await handle.stat();
      if(!stat.isFile()||stat.size>MAX_SIZE||stat.size>remaining)throw Error('Файл или комплект слишком большой');
      const text=buffer(p);
      let out;
      if(typeof text==='string')out=text;
      else{
        const bytes=Buffer.alloc(stat.size+1);
        const {bytesRead}=await handle.read(bytes,0,bytes.length,0);
        if(bytesRead>stat.size)throw Error('Файл изменился при чтении');
        out=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,bytesRead));
      }
      remaining-=Buffer.byteLength(out);
      if(remaining<0||out.length>MAX_SIZE)throw Error('Комплект слишком большой');
      return out;
    }finally{await handle.close();}
  }
  let manifest;
  try{manifest=JSON.parse(await read('hierarchy.json'));}
  catch(e){return e.code==='ENOENT'?undefined:{error:'hierarchy.json: '+e.message};}
  if(manifest?.version!==1||!Array.isArray(manifest.machines)||manifest.machines.length>MAX_FILES||
      !manifest.machines.every(nameOK)||new Set(manifest.machines).size!==manifest.machines.length||
      !manifest.machines.includes(manifest.root)||!manifest.machines.includes(root))
    return {error:'Неподдерживаемый hierarchy.json: ожидается формат 1 и список машин.'};
  const allowed=new Set(manifest.machines), machines=Object.create(null), failures=new Map();
  async function load(name,diagram){
    if(Object.hasOwn(machines,name))return;
    const entry={diagram,calls:Object.create(null)};machines[name]=entry;
    let model;
    try{model=JSON.parse(await read(name+'.model.json'));}
    catch(e){entry.error='Модель '+name+': '+e.message;return;}
    const calls=object(model.calls)?model.calls:{};
    for(const [id,n] of Object.entries(diagram.items)){
      if(n.type!=='insertion')continue;
      const c=Object.hasOwn(calls,n.content)?calls[n.content]:null;
      const label=n.content;
      if(!object(c)||!nameOK(c.machine)||!allowed.has(c.machine)){
        entry.calls[id]={label,error:'Нет объявленной дочерней машины'};continue;
      }
      entry.calls[id]={label,machine:c.machine};
      if(failures.has(c.machine)){entry.calls[id].error=failures.get(c.machine);continue;}
      if(!Object.hasOwn(machines,c.machine)){
        try{await load(c.machine,parseDiagram(await read(c.machine+'.drakon')));}
        catch(e){entry.calls[id].error='Не удалось открыть '+c.machine+': '+e.message;failures.set(c.machine,entry.calls[id].error);}
      }
    }
  }
  await load(root,rootDiagram);
  return {root,machines};
}
module.exports={resolveHierarchy};
