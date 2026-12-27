'use strict';
// Local finite model of one canonical mode dispatcher. No user code is
// evaluated. The raw native ports, not railway geometry or a second table,
// select each action/transition. Model expressions are a closed typed AST.
const {native,dslDocument}=require('./railway-graph');
const {parseDiagram}=require('./diagram');
const LIMITS=Object.freeze({inputs:256,configs:4096,work:50000,depth:128,expr:4096,domain:64,variables:16,handler:256});
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const own=(x,k)=>object(x)&&Object.hasOwn(x,k);
const id=/^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const type=x=>typeof x==='boolean'?'bool':Number.isSafeInteger(x)?'int':typeof x==='string'&&x.length<=256?'str':null;
const equal=(a,b)=>typeof a===typeof b&&a===b;
const dict=x=>Object.assign(Object.create(null),x);
class Unknown extends Error{}
class Incomplete extends Error{}
function requireRule(test,message){if(!test)throw new Unknown(message);}
function fieldMap(x,name){
 requireRule(object(x)&&Object.keys(x).length<=LIMITS.variables,name+': ожидается ограниченный словарь');
 return x;
}
function keysOnly(x,allowed,name){requireRule(object(x)&&Object.keys(x).every(k=>allowed.includes(k)),name+': неизвестное поле');}
function compile(source,{dsl=false,contract=null,domains=null}={},meter=()=>{}){
 requireRule(typeof source==='string'&&source.length<=1000000,'Исходник недоступен или слишком велик');
 requireRule(object(contract),'Нет доступного локального model.json');
 keysOnly(contract,['initialMode','inputs','data','domains','dataDomains','calls','rules','outputs','invariants','post'],'Модель');
 for(const k of ['calls','outputs'])requireRule(!own(contract,k)||(object(contract[k])&&!Object.keys(contract[k]).length),'Вызовы и выходные выражения пока не поддерживаются');
 const doc=dsl?dslDocument(source).doc:parseDiagram(source),g=native(doc,{evidence:true});
 requireRule(g.profile==='modes','Поддерживается только канонический диспетчер «Управляющее состояние»');
 requireRule(Object.values(doc.items).every(n=>['header','branch','select','case','question','action','end','comment'].includes(n.type)),'Вызовы, паузы, таймеры, аннотации времени и другие эффекты не поддерживаются');
 requireRule(g.nodes.some(n=>n.id===contract.initialMode),'Нет корректного initialMode');
 requireRule(new Set(g.edges.map(e=>e.sourceKey)).size===g.edges.length,'Неоднозначные идентификаторы переходов');
 const inputs=fieldMap(contract.inputs,'inputs'),data=fieldMap(contract.data,'data'),rules=contract.rules;
 const inputNames=Object.keys(inputs).sort(),dataNames=Object.keys(data).sort(),types=Object.create(null);
 for(const n of [...inputNames,...dataNames]){
  requireRule(id.test(n)&&!['mode','events','results','__proto__','constructor','prototype'].includes(n)&&!own(types,n),'Некорректное либо повторное имя: '+n);
  const t=own(inputs,n)?inputs[n]:type(data[n]);requireRule(['bool','int','str'].includes(t),'Неподдерживаемый тип: '+n);types[n]=t;
 }
 types.mode='str';
 function domain(spec,names,label){
  requireRule(object(spec)&&Object.keys(spec).length===names.length&&names.every(n=>own(spec,n)),label+': явные конечные домены для всех переменных');
  const d=Object.create(null);
  for(const n of names){const xs=spec[n];requireRule(Array.isArray(xs)&&xs.length>0&&xs.length<=LIMITS.domain&&xs.every(v=>type(v)===types[n])&&new Set(xs).size===xs.length,label+': некорректный домен '+n);d[n]=xs.slice();}
  return d;
 }
 const inputDomains=domain(own(contract,'domains')?contract.domains:domains,inputNames,'domains'),dataDomains=domain(own(contract,'dataDomains')?contract.dataDomains:(dataNames.length?null:{}),dataNames,'dataDomains');
 if(own(contract,'domains')&&domains!==null&&domains!==undefined){
  const other=domain(domains,inputNames,'domains манифеста');
  requireRule(inputNames.every(n=>inputDomains[n].length===other[n].length&&inputDomains[n].every(v=>other[n].some(w=>equal(v,w)))),'Домены модели и манифеста различаются');
 }
 for(const n of dataNames)requireRule(dataDomains[n].some(v=>equal(v,data[n])),'Начальное значение вне dataDomains: '+n);
 let exprCount=0;
 function expression(value,depth=0){
  if(++exprCount>LIMITS.expr||depth>24)throw new Incomplete('Слишком сложные выражения');
  if(typeof value==='string'&&value.startsWith('$')){
   const k=value.slice(1);requireRule(own(types,k),'Необъявленная переменная '+value);
   return {t:types[k],read:c=>{meter();return k==='mode'?c.mode:own(c.input,k)?c.input[k]:c.data[k];}};
  }
  const literal=type(value);if(literal)return {t:literal,read:()=>{meter();return value;}};
  requireRule(Array.isArray(value)&&typeof value[0]==='string','Ожидается декларативное выражение');
  const [op,...args]=value,children=args.map(a=>expression(a,depth+1)),ts=children.map(a=>a.t);
  let out,calc;
  if(op==='not'&&ts.length===1&&ts[0]==='bool'){out='bool';calc=([a])=>!a;}
  else if(['and','or'].includes(op)&&ts.length>=2&&ts.every(t=>t==='bool')){out='bool';calc=xs=>op==='and'?xs.every(Boolean):xs.some(Boolean);}
  else if(['eq','ne'].includes(op)&&ts.length===2&&ts[0]===ts[1]){out='bool';calc=([a,b])=>op==='eq'?equal(a,b):!equal(a,b);}
  else if(['lt','le','gt','ge','add','sub'].includes(op)&&ts.length===2&&ts.every(t=>t==='int')){
   out=['add','sub'].includes(op)?'int':'bool';
   calc=([a,b])=>op==='lt'?a<b:op==='le'?a<=b:op==='gt'?a>b:op==='ge'?a>=b:op==='add'?a+b:a-b;
  }else throw new Unknown('Неподдерживаемый оператор или тип: '+op);
  return {t:out,read:c=>{meter();const result=calc(children.map(e=>e.read(c)));if(type(result)!==out)throw new Incomplete('Выход за предел безопасного целого');return result;}};
 }
 function predicate(x,label){const e=expression(x);requireRule(e.t==='bool',label+': требуется bool');return e;}
 function properties(x,label,mandatory){
  requireRule(object(x)&&Object.keys(x).length<=64&&(!mandatory||Object.keys(x).length>0),label+': нужны явно заданные именованные свойства');
  return Object.entries(x).map(([name,e])=>{requireRule(name.length>0&&name.length<=256,'Недопустимое имя свойства');return [name,predicate(e,label)];});
 }
 const invariants=properties(contract.invariants,'invariants',true),post=properties(own(contract,'post')?contract.post:{},'post',false);
 requireRule(object(rules)&&Object.keys(rules).length<=600,'rules: ожидается словарь');
 const handlers=new Map(),usedRules=new Set();
 // Compile EVERY reachable path of each locally declared handler, not
 // merely the branches observed in one execution. Reject unsupported rules.
 for(const e of g.edges){
  const p=e.source.path;
  if(p.length>LIMITS.handler)throw new Incomplete('Слишком длинный обработчик');
  for(const step of p){
   const n=doc.items[step.nodeId],label=n.content??'';
   if(handlers.has(step.nodeId))continue;
   usedRules.add(label);
   requireRule(own(rules,label),'Нет декларативного правила для #'+step.nodeId);
   const rule=rules[label];
   if(n.type==='question'){
    keysOnly(rule,['test'],'Вопрос #'+step.nodeId);requireRule(own(rule,'test'),'Нет test #'+step.nodeId);
    handlers.set(step.nodeId,{test:predicate(rule.test,'test #'+step.nodeId)});
   }else{
    keysOnly(rule,['set'],'Действие #'+step.nodeId);requireRule(object(rule.set),'Действие должно иметь только set #'+step.nodeId);
    const set=Object.entries(rule.set).map(([key,v])=>{requireRule(own(data,key),'set может менять только локальные данные: '+key);const e=expression(v);requireRule(e.t===types[key],'Изменение типа '+key);return [key,e];});
    handlers.set(step.nodeId,{set});
   }
  }
 }
 requireRule(Object.keys(rules).every(k=>usedRules.has(k)),'Есть правила, не соответствующие обработчикам схемы');
 const states=new Map(g.nodes.map(n=>[n.id,n])),edgeByKey=new Map(g.edges.map(e=>[e.sourceKey,e]));
 let cardinality=1;
 for(const n of inputNames){cardinality*=inputDomains[n].length;if(cardinality>LIMITS.inputs)throw new Incomplete('Превышен предел комбинаций входов: '+LIMITS.inputs);}
 const samples=[];
 function fill(i,input){if(i===inputNames.length){samples.push(dict(input));return;}const n=inputNames[i];for(const v of inputDomains[n]){input[n]=v;fill(i+1,input);}}
 fill(0,Object.create(null));
 function config(mode,input,values){return {mode,input:dict(input),data:dict(values)};}
 function initial(input){return config(contract.initialMode,input,data);}
 function key(c){return JSON.stringify([c.mode,inputNames.map(n=>c.input[n]),dataNames.map(n=>c.data[n])]);}
 function property(c,checks,kind){for(const [name,test] of checks)if(!test.read(c))return {kind,property:name,mode:c.mode};return null;}
 function checkedConfig(c){return property(c,invariants,'invariant');}
 function target(pointer){const seen=new Set();while(doc.items[pointer]?.type==='comment'){if(seen.has(pointer))throw new Unknown('Цикл комментариев');seen.add(pointer);pointer=doc.items[pointer].one;}return pointer;}
 // Walk the actual ports independently of the enumerated railway paths.
 function step(c,consume,{checkProperties=true}={}){
  const current=states.get(c.mode),caseId=current.sourceId,trace=[],ports=[];
  let next=config(c.mode,c.input,c.data);
  if(current.kind==='terminal'){
   const error=checkProperties?property(next,post,'post'):null;
   return {before:c,after:next,edgeKey:null,sourceId:current.terminalId,steps:trace,terminal:true,error};
  }
  let pointer=target(doc.items[caseId].one),visits=0;
  while(++visits<=LIMITS.handler){
   consume();const n=doc.items[pointer];
   requireRule(n,'Отсутствующий узел обработчика');
   if(n.type==='action'&&n.content.startsWith('Переход:')){
    const to=n.content.slice('Переход:'.length).trim(),edgeKey=JSON.stringify([caseId,pointer,ports]),edge=edgeByKey.get(edgeKey);
    requireRule(edge&&edge.from===c.mode&&edge.to===to,'Маршрут не сопоставлен однозначно с рельсами');
    next=config(to,next.input,next.data);
    return {before:c,after:next,edgeKey,sourceId:pointer,steps:trace,terminal:false,error:checkProperties?checkedConfig(next):null};
   }
   const h=handlers.get(pointer);requireRule(h,'Неподдерживаемый узел #'+pointer);
   if(n.type==='question'){
    const answer=h.test.read(next),port=answer===(n.flag1===1)?'one':'two';
    ports.push([pointer,port]);trace.push({sourceId:pointer,port,answer});pointer=target(n[port]);
   }else{
    const changes=h.set.map(([name,e])=>[name,e.read(next)]);
    const updated=dict(next.data);
    for(const [name,value] of changes){if(!dataDomains[name].some(v=>equal(v,value)))throw new Incomplete('Значение вне объявленного dataDomains: '+name);updated[name]=value;}
    next=config(next.mode,next.input,updated);ports.push([pointer,null]);trace.push({sourceId:pointer,data:dict(next.data)});
    const error=checkProperties?checkedConfig(next):null;
    if(error)return {before:c,after:next,edgeKey:null,sourceId:pointer,steps:trace,terminal:false,error};
    pointer=target(n.one);
   }
  }
  throw new Incomplete('Превышен предел шагов обработчика');
 }
 return {initial,samples,key,checkedConfig,step,g};
}

function checkModel(source,options={}){
 let count=0,transitions=0,cycles=0,terminals=0,work=0;
 const summary=(status,reason,counterexample=null)=>({status,reason,configurations:count,transitions,cycles,terminals,limits:LIMITS,counterexample});
 const consume=()=>{if(++work>LIMITS.work)throw new Incomplete('Превышен бюджет операций');};
 try{
  const engine=compile(source,options,consume),queue=[],seen=new Map();
  for(const input of engine.samples){const c=engine.initial(input),key=engine.key(c);seen.set(key,{c,prev:null,step:null,depth:0});queue.push(key);}
  count=seen.size;
  function witness(key,last,error){
   const steps=[];let item=seen.get(key);while(item.prev!==null){steps.push(item.step);item=seen.get(item.prev);}steps.reverse();if(last)steps.push(last);
   const result={initial:item.c,steps,error,final:last?.after??item.c};
   // Replay from a fresh compiled interpreter, original initial input and
   // actual ports. A mismatch is not reported as a counterexample.
   const replay=compile(source,options,consume),start=replay.initial(item.c.input);let c=start,replayed=[],failure=replay.checkedConfig(c);
   for(let i=0;i<steps.length&&!failure;i++){const s=replay.step(c,consume);replayed.push(s);c=s.after;failure=s.error;}
   if(JSON.stringify({initial:start,steps:replayed,error:failure,final:c})!==JSON.stringify(result))throw new Incomplete('Контрпример не совпал при независимом повторе');
   return summary('counterexample','Нарушено объявленное свойство; кратчайшая трасса воспроизведена.',{...result,replayed:true});
  }
  for(const k of queue){const err=engine.checkedConfig(seen.get(k).c);if(err)return witness(k,null,err);}
  for(let i=0;i<queue.length;i++){
   consume();const key=queue[i],item=seen.get(key),c=item.c;
   const err=engine.checkedConfig(c);if(err)return witness(key,null,err);
   const s=engine.step(c,consume);if(s.error)return witness(key,s,s.error);
   if(s.terminal){terminals++;continue;}
   transitions++;
   const k=engine.key(s.after);
   if(seen.has(k)){cycles++;continue;}
   if(count>=LIMITS.configs||item.depth>=LIMITS.depth)throw new Incomplete('Превышен предел конфигураций или длины трассы');
   seen.set(k,{c:s.after,prev:key,step:s,depth:item.depth+1});queue.push(k);count++;
  }
  return summary('complete','В пределах явных доменов проверены все достижимые конфигурации и объявленные свойства. Повторы конфигурации не считаются ошибкой; завершение не доказано.');
 }catch(e){
  return summary(e instanceof Incomplete?'incomplete':'unknown',String(e.message).slice(0,300));
 }
}
module.exports={checkModel,compileModel:compile,LIMITS};
