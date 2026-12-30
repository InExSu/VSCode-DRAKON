'use strict';
// A separate visualization of literal source links for teaching examples
// that the strict DRAKON renderer cannot lay out. Never a model/CFG.
const {legacyLabel,MAX_SIZE}=require('./diagram');
const LIMIT=600,MAX_TEXT=8000;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const key=/^[A-Za-z0-9_-]{1,64}$/;
function diagnostic(source,reason){
 if(typeof source!=='string'||source.length>MAX_SIZE)return;
 let doc;
 try{doc=JSON.parse(source.replace(/^\uFEFF/,''));}catch{return;}
 if(!record(doc)||doc.type!=='drakon'||!record(doc.items)||
    typeof doc.id!=='string'||!doc.id.trim()||doc.id.length>MAX_TEXT||
    doc.name!==undefined||Object.values(doc.items).some(n=>n?.type==='header'))return;
 const entries=Object.entries(doc.items);
 if(!entries.length||entries.length>LIMIT||entries.some(([id,n])=>!key.test(id)||Object.hasOwn(Object.prototype,id)||id==='prototype'||!record(n)||
   typeof n.type!=='string'||n.type.length>64||['content','secondary'].some(k=>n[k]!==undefined&&(typeof n[k]!=='string'||n[k].length>MAX_TEXT))))return;
 const nodes=[],edges=[],missing=new Map(),known=new Set(entries.map(([id])=>id));
 const branches=entries.filter(([,n])=>n.type==='branch'&&Number.isInteger(n.branchId)).sort((a,b)=>a[1].branchId-b[1].branchId);
 const title=legacyLabel(doc.id.replace(/\.drakon(?:\.json)?$/i,'')).trim()||'Учебная схема';
 for(const [id,n] of entries){
  const label=legacyLabel(n.content||'')||n.type;
  const kind=n.type==='branch'?'station':n.type==='end'?'terminal':['question','select','case','parbegin'].includes(n.type)?'switch':n.type==='insertion'?'call':'step';
  const details=['#'+id+' · '+n.type,label];
  if(n.secondary)details.push(legacyLabel(n.secondary));
  if(n.type==='branch')details.push('branchId: '+String(n.branchId??'не задан'));
  for(const port of ['one','two','side']){
   if(!Object.hasOwn(n,port)||n[port]==='')continue;
   const target=n[port];
   if(typeof target!=='string'||!key.test(target)){details.push(port+': недопустимая ссылка');continue;}
   let to=target;
   if(!known.has(target)){
    if(!missing.has(target)){
     if(entries.length+missing.size>=LIMIT)return;
     // Synthetic IDs cannot collide with valid input IDs (contains '：').
     missing.set(target,'missing：'+target);
    }
    to=missing.get(target);
   }
   const answer=n.type==='question'&&[0,1].includes(n.flag1)&&port!=='side'?' · '+((port==='one')===(n.flag1===1)?'да':'нет'):'';
   edges.push({from:id,to,label:port+answer+(port==='side'?' · аннотация':''),steps:[]});
   details.push(port+': #'+target+(known.has(target)?'':' (нет иконки)'));
  }
  nodes.push({id,label,kind,details,calls:[]});
 }
 for(const [target,id] of missing)nodes.push({id,label:'Нет иконки #'+target,kind:'terminal',details:['Ссылка отсутствует в исходнике. Это не конечное состояние.'],calls:[]});
 return {title,profile:'diagnostic',nodes,edges,entry:branches.length?[branches[0][0]]:[],
  note:'Учебный диагностический граф: буквальные one/two/side, включая аннотации и ошибочные ссылки. Это не геометрия ДРАКОН и не модель исполнения. Причина: '+String(reason||'строгий формат не поддержан').slice(0,300)};
}
module.exports={diagnostic};
