'use strict';
// Pure, bounded structural projection. No expressions or source code are evaluated.
const LIMIT=600, MAX_TEXT=8000;
const fail=m=>{throw new Error(m)};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bounded=s=>typeof s==='string'&&s.length<=MAX_TEXT?s:fail('Invalid or oversized label');
const excluded=new Set(['header','comment','duration','callout','params','drakon-image']);
const kinds=new Set(['action','question','select','case','branch','end','loopbegin','loopend','arrow-loop','insertion','address','simpleinput','simpleoutput','input','output','shelf','process','timer','pause','ctrlstart','ctrlend','junction','parbegin','parend',...excluded]);
function native(doc,{evidence=false}={}){
 if(!record(doc)||doc.type!=='drakon'||!record(doc.items))fail('Expected native DrakonHub type: drakon and items');
 const entries=Object.entries(doc.items);if(!entries.length||entries.length>LIMIT)fail('Node limit: '+LIMIT);
 const map=new Map(),headers=[],ends=[],branches=[];
 for(const [id,n] of entries){
  if(!record(n)||!kinds.has(n.type))fail('Unknown icon '+id);
  const content=bounded(n.content??'');const item={id,type:n.type,content};
  for(const k of ['one','two','side'])if(Object.hasOwn(n,k)){
   if(typeof n[k]!=='string'||!Object.hasOwn(doc.items,n[k]))fail('Unknown reference '+id+'.'+k);item[k]=n[k];
  }
  if(n.type==='question'){if(![0,1].includes(n.flag1)||!item.one||!item.two)fail('Question requires flag1, one and two: '+id);item.flag1=n.flag1;}
  if(n.type==='branch'){if(!Number.isInteger(n.branchId))fail('Missing branchId: '+id);item.branchId=n.branchId;branches.push(item);}
  if(n.type==='header')headers.push(item);
  if(n.type==='end')ends.push(item);
  if(!excluded.has(n.type)&&n.type!=='end'&&!item.one)fail('Missing successor: '+id);
  if(item.two&&!['question','case','parbegin','junction'].includes(n.type))fail('Unexpected second link: '+id);
  map.set(id,item);
 }
 if(headers.length>1||(!headers.length&&!(typeof doc.name==='string'&&doc.name.trim()))||ends.length!==1||!branches.length)fail('Expected header or name, one end, and branches');
 branches.sort((a,b)=>a.branchId-b.branchId);
 if(new Set(branches.map(x=>x.branchId)).size!==branches.length)fail('Duplicate branchId');
 function target(id){const seen=new Set();while(map.get(id)?.type==='comment'){if(seen.has(id))fail('Comment cycle');seen.add(id);id=map.get(id).one;}if(!map.has(id)||excluded.has(map.get(id).type))fail('Invalid flow target: '+id);return id;}
 function links(n){
  if(n.type==='end')return [];
  if(n.type==='select'){const out=[],seen=new Set();let id=n.one;while(id){if(seen.has(id)||map.get(id)?.type!=='case')fail('Invalid case chain');seen.add(id);const c=map.get(id);out.push({to:target(c.one),label:c.content||'else',via:[id]});id=c.two;}return out;}
  if(n.type==='parbegin'){const out=[],seen=new Set();let id=n.id;while(id){const c=map.get(id);if(seen.has(id)||c?.type!=='parbegin')fail('Invalid parallel chain');seen.add(id);out.push({to:target(c.one),label:'parallel '+out.length,via:[id]});id=c.two;}return out;}
  return ['one','two'].filter(k=>n[k]).map(k=>({to:target(n[k]),label:n.type==='question'?(k==='one')===(n.flag1===1)?'да':'нет':n.type==='arrow-loop'?'↶':'',via:[],port:k,answer:n.type==='question'?(k==='one')===(n.flag1===1):undefined}));
 }
 const title=bounded(doc.name??headers[0]?.content??'DRAKON');
 const dispatcher=branches.length===1?map.get(target(branches[0].one)):null;
 if(!doc.preview?.legacy&&dispatcher?.type==='select'&&dispatcher.content==='Управляющее состояние'){
  const modes=links(dispatcher);const modeNames=new Set(modes.map(x=>x.label));
  if(modes.some(x=>!/^[_\p{L}][_\p{L}\p{N}]*$/u.test(x.label))||modeNames.size!==modes.length)fail('Invalid mode name');
  const nodes=modes.map(m=>({id:m.label,label:m.label,kind:'station',details:[],calls:[],...(evidence?{sourceId:m.via[0]}:{})}));
  const edges=[];let work=0;
  for(const mode of modes){
   const station=nodes.find(n=>n.id===mode.label);
   const walk=(id,path,seen)=>{
    if(++work>12000||seen.size>LIMIT)fail('Too many mode paths');
    if(seen.has(id))fail('Cyclic handler: '+mode.label);
    const n=map.get(id),nextSeen=new Set(seen).add(id);
    if(n.type==='action'&&/^(Переход|Итог):\s*/u.test(n.content)){
     if(target(n.one)!==ends[0].id)fail('Transition/outcome must end handler');
     const [tag,...rest]=n.content.split(':'),value=rest.join(':').trim();
     if(tag==='Переход'){if(!modeNames.has(value))fail('Unknown mode '+value);edges.push({from:mode.label,to:value,label:path.filter(x=>x.kind==='guard').map(x=>x.text).join(' · '),steps:path.map(x=>x.text),sourceKey:JSON.stringify([mode.via[0],n.id,path.map(x=>[x.nodeId,x.port??null])]),...(evidence?{source:{caseId:mode.via[0],transitionId:n.id,path:path.map(x=>({...x}))}}:{})});}
     else {if(path.length||station.kind==='terminal')fail('Outcome must be a single terminal handler: '+mode.label);station.kind='terminal';station.details.push('Итог: '+value);if(evidence)station.terminalId=n.id;}
     return;
    }
    if(n.type==='end'||!['action','insertion','question'].includes(n.type))fail('Unsupported mode handler node: '+n.type);
    if(n.type==='insertion'&&!station.calls.includes(n.content))station.calls.push(n.content);
    if(n.type!=='question'&&!station.details.includes(n.content))station.details.push(n.content);
    for(const l of links(n)){const step=n.type==='question'?{kind:'guard',text:n.content+' — '+l.label,condition:n.content,nodeId:n.id,port:l.port,answer:l.answer}:{kind:'step',text:n.content,nodeId:n.id,nodeType:n.type};walk(l.to,[...path,step],nextSeen);}
   };walk(mode.to,[],new Set());
  }
  return {title,profile:'modes',nodes,edges,entry:[],note:'Initial mode is only known from a model contract.'};
 }
 const nodes=[],edges=[],seen=new Set(),todo=branches.map(n=>n.id);
 while(todo.length){
  const id=todo.shift();if(seen.has(id))continue;seen.add(id);const n=map.get(id);
  const kind=n.type==='branch'?'station':n.type==='end'?'terminal':['question','select','parbegin'].includes(n.type)?'switch':n.type==='insertion'?'call':'step';
  nodes.push({id,label:n.content||({'branch':'Start','end':'End','loopend':'Loop end','parbegin':'Parallel','parend':'Join','arrow-loop':'Return'}[n.type]||n.type),kind,details:[n.type],calls:n.type==='insertion'?[n.content]:[]});
  for(const l of links(n)){edges.push({from:id,to:l.to,label:l.label,steps:[]});todo.push(l.to);}
 }
 return {title,profile:'flow',nodes,edges,entry:[branches[0].id],note:'Structural graph; loop brackets and parallel joins are not execution or timing.'};
}
// Canonical indented subset: @ phases, ? yes/no, $ =, action, insertion,
// input/output, explicit branch jump & is a native address (not a jump).
function dslDocument(source){
 const lines=[];for(const [index,text] of source.split(/\r?\n/).entries()){if(!text.trim())continue;if(lines.length>LIMIT)fail('DSL size/depth limit');lines.push({text,line:index+1});}
 if(!lines[0]?.text.trim().startsWith('# '))fail('DSL requires # title');
 const titleLine=lines.shift(),title=bounded(titleLine.text.trim().slice(2)),root={indent:-1,children:[]},stack=[root];
 for(const {text:line,line:lineNumber} of lines){
  if(line.includes('\t'))fail('Use spaces for indentation');
  const indent=line.length-line.trimStart().length,raw=bounded(line.trim());
  if(raw.startsWith('*')||raw.startsWith('\\'))fail('Unsupported DSL annotation/escape at line '+lineNumber+'; open native .drakon instead');
  while(stack.at(-1).indent>=indent)stack.pop();
  const node={indent,raw,children:[],line:lineNumber};stack.at(-1).children.push(node);stack.push(node);
  if(stack.length>80||lines.length>LIMIT)fail('DSL size/depth limit');
 }
 const items=Object.create(null),sourceLines=Object.create(null);let next=0;const make=(type,content,fields={},line)=>{const id=String(++next);items[id]={type,content,...fields};if(line)sourceLines[id]=line;return id;};
 const end=make('end',''),header=make('header',title,{},titleLine.line),loopStack=[];
 function block(nodes,tail){
  let dest=tail;
  for(let i=nodes.length-1;i>=0;i--){const {raw,children,line}=nodes[i];
   if(raw.startsWith('? ')){
    const yes=children.find(x=>['да:','yes:'].includes(x.raw)),no=children.find(x=>['нет:','no:'].includes(x.raw));
    if(children.length!==2||!yes||!no)fail('Question requires both answers: '+raw);
    dest=make('question',raw.slice(2),{flag1:1,one:block(yes.children,dest),two:block(no.children,dest)},line);
   }else if(raw.startsWith('$ ')){
    if(!children.length||children.some(x=>!/^=( |$)/.test(x.raw)))fail('Select requires = cases');
    let first;for(const c of [...children].reverse()){first=make('case',c.raw.slice(1).trim(),{one:block(c.children,dest),...(first?{two:first}:{})},c.line);}
    dest=make('select',raw.slice(2),{one:first},line);
   }else if(raw.startsWith('@ ')){
    dest=make('branch',raw.slice(2),{branchId:0,one:block(children,dest)},line);
   }else if(raw.startsWith('~ ')){
    const e=make('loopend','',{one:dest},line),b=make('loopbegin',raw.slice(2),{one:e},line);
    loopStack.push([e,b]);items[b].one=block(children,e);loopStack.pop();dest=b;
   }else if(raw==='^'){
    const loop=loopStack.at(-1),target=children.length?(loop?.[1]||dest):(loop&&dest===loop[0]?loop[1]:dest);
    dest=make('arrow-loop','',{one:block(children,target)},line);
   }else if(raw==='!par'||raw.startsWith('!par ')){
    if(children.length<2||children.some(x=>!['ветка:','branch:'].includes(x.raw)))fail('Parallel requires at least two branch blocks');
    const join=make('parend','',{one:dest},line);let first;
    for(const [i,c] of [...children].reverse().entries())first=make('parbegin',i===children.length-1?raw.slice(4).trim():'',{one:block(c.children,join),...(first?{two:first}:{})},c.line);
    dest=first;
   }else if(raw.startsWith('> ')){
    if(children.length)fail('Comment cannot have children');dest=make('comment',raw.slice(2),{one:dest},line);
   }else{
    if(children.some(n=>!n.raw.startsWith('% ')||n.children.length)||children.length>1||/^(?:@|=|\?|[$]|да:|нет:|yes:|no:|\\|%)/u.test(raw))fail('Unsupported/misplaced DSL element: '+raw);
    const prefix=[['+ ','insertion'],['& ','address'],['<< ','simpleinput'],['>> ','simpleoutput'],['!pause ','pause'],['!timer ','timer'],['!endctrl ','ctrlend'],['!ctrl ','ctrlstart']].find(([p])=>raw.startsWith(p));
    if(raw.startsWith('!')&&!prefix)fail('Unsupported DSL marker: '+raw);if(prefix&&children.length)fail('Only actions may have duration');const side=children.length?make('duration',children[0].raw.slice(2),{},children[0].line):null;dest=make(prefix?.[1]||'action',prefix?raw.slice(prefix[0].length):raw,{one:dest,...(side?{side}:{})},line);
   }
  }return dest;
 }
 const phases=root.children;
 if(phases.some(n=>n.raw.startsWith('@ '))){if(phases.some(n=>!n.raw.startsWith('@ ')))fail('Mixed top-level phases');let tail=block(phases,end);}
 else make('branch','',{branchId:0,one:block(phases,end)},titleLine.line);
 Object.values(items).filter(n=>n.type==='branch').reverse().forEach((n,i)=>n.branchId=i);return {doc:{type:'drakon',name:title,items},sourceLines};
}
function dsl(source){return native(dslDocument(source).doc);}
function parse(source,extension){if(typeof source!=='string'||source.length>1000000)fail('File size limit');if(extension==='.dsl')return dsl(source);const doc=JSON.parse(source.replace(/^\uFEFF/,''));
 return native(doc?.id!==undefined&&!doc.name?require('./diagram').parseDiagram(source):doc);}
module.exports={parse,native,dsl,dslDocument};
