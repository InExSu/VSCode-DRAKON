'use strict';
// Read-only, bounded static analysis. No code, model actions, expressions
// outside the finite Boolean subset, or external files are executed/read.
const {native,dslDocument}=require('./railway-graph');
const MAX_SOURCE=1000000,MAX_NODES=600,MAX_EDGES=12000,MAX_FINDINGS=120,MAX_WORK=12000,MAX_VALUATIONS=250000;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),own=(o,k)=>object(o)&&Object.hasOwn(o,k);
const CONTROL=new Set(['action','question','select','case','branch','end','loopbegin','loopend','arrow-loop','insertion','address','simpleinput','simpleoutput','input','output','shelf','process','timer','pause','ctrlstart','ctrlend','junction','parbegin','parend','comment']);
const ANNOTATION=new Set(['header','duration','params','callout']);
const TWO=new Set(['question','case','parbegin','junction']);
const ROOT_FIELDS=new Set(['type','id','name','items','style','access','params','description']);
const ICON_FIELDS=new Set(['type','style','content','link','hint','one','two','side','flag1','branchId','margin','secondary','left','top','width','height','px','py','zIndex']);
const identifier=/^[A-Za-z0-9_-]{1,64}$/;
const ordered=xs=>[...new Set(xs)];
const limits=[
 'Только статические связи и поддерживаемое булево подмножество; отсутствие замечаний не доказывает правильность программы.',
 'Код, действия, вызовы дочерних машин, данные, тайминги и реальное завершение не исполняются и не проверяются.',
 'Достижимость — только по явным переходам без фильтрации условий. Неявные шаги циклов и параллельных ветвей не моделируются; это структура, не модель выполнения.',
 'Булевы условия: буквальные true/false либо test из существующего model.json с объявленными bool-входами и операторами not/and/or/eq/ne; до 8 переменных на проверку. Произвольный текст и код остаются неизвестными.'
];
function analyzeLogic(source,{dsl=false,contract=null}={}){
 const findings=[],unknownGuards=new Set(),budget={work:0,valuations:0,limited:false},sourceLines=Object.create(null);
 let title='Схема',profile='flow',nodeCount=0,edgeCount=0,entry=null,partial=false,unsupported=false,omitted=0;
 const ref=id=>sourceLines[id]?'#'+id+' (стр. '+sourceLines[id]+')':'#'+id;
 const add=(level,code,text,refs=[])=>{
  if(level==='unknown')partial=true;
  const items=ordered(refs);
  if(findings.length>=MAX_FINDINGS){omitted++;partial=true;return;}
  findings.push({level,code,text,refs:items.slice(0,80),omittedRefs:Math.max(0,items.length-80)});
 };
 function finish(){
  if(unknownGuards.size)add('unknown','unknown-guard','Условия вне строгого булева подмножества: истинность и совместимость не установлены.',[...unknownGuards]);
  if(budget.limited)add('unknown','budget','Достигнут предел перебора условий или путей; оставшиеся проверки не завершены.');
  if(omitted)partial=true;
  return {title,profile,status:unsupported?'unsupported':partial?'partial':'complete',entry,nodeCount,edgeCount,findings,omitted,limitations:limits};
 }
 function cannot(message){
  unsupported=true;add('unknown','unsupported',message);return finish();
 }
 if(typeof source!=='string'||source.length>MAX_SOURCE)return cannot('Исходник недоступен или превышает предел 1 млн символов.');
 let doc;
 try{
  if(dsl){const parsed=dslDocument(source);doc=parsed.doc;Object.assign(sourceLines,parsed.sourceLines);}
  else doc=JSON.parse(source.replace(/^\uFEFF/,''));
 }catch(e){return cannot('Не удалось разобрать исходник: '+String(e.message).slice(0,300));}
 if(!object(doc)||!object(doc.items)||(doc.type!=='drakon'&&!(doc.type===undefined&&typeof doc.name==='string')))return cannot('Нужен нативный JSON ДРАКОН или поддерживаемый канонический DSL.');
 const rawItems=Object.entries(doc.items);if(!rawItems.length||rawItems.length>MAX_NODES)return cannot('Предел анализа: от 1 до '+MAX_NODES+' иконок.');
 const map=new Map(),branches=[],headers=[],ends=[];
 if(typeof doc.name==='string')title=doc.name.slice(0,300);
 for(const [id,n] of rawItems){
  if(!identifier.test(id)||!object(n)||(!CONTROL.has(n.type)&&!ANNOTATION.has(n.type)))return cannot('Неподдерживаемый тип или идентификатор иконки '+String(id).slice(0,64)+'.');
  if(n.content!==undefined&&(typeof n.content!=='string'||n.content.length>8000))return cannot('Недопустимая подпись '+ref(id)+'.');
  const item={id,type:n.type,content:n.content??'',one:n.one,two:n.two,hasOne:Object.hasOwn(n,'one'),hasTwo:Object.hasOwn(n,'two'),flag1:n.flag1,branchId:n.branchId};
  map.set(id,item);
  if(n.type==='header'){headers.push(id);if(!doc.name&&item.content)title=item.content.slice(0,300);}
  if(n.type==='branch')branches.push(item);
  if(n.type==='end')ends.push(id);
 }
 branches.sort((a,b)=>(a.branchId??0)-(b.branchId??0));
 let completeLinks=true;
 const unknownFields=Object.keys(doc).filter(k=>!ROOT_FIELDS.has(k));
 // Legacy file IDs are inert metadata; retain raw guard labels for analysis.
 if(own(doc,'id')&&(typeof doc.id!=='string'||doc.id.length>8000))unknownFields.push('id');
 if(!doc.name&&!headers.length&&typeof doc.id==='string'&&doc.id.trim()){
  try{title=require('./diagram').parseDiagram(source).name.slice(0,300);}catch{/* invalid documents stay diagnosable */}
 }

 const unknownIcons=rawItems.filter(([,n])=>Object.keys(n).some(k=>!ICON_FIELDS.has(k))).map(([id])=>ref(id));
 if(unknownFields.length||unknownIcons.length){add('unknown','unsupported-metadata','Есть неподдерживаемые поля схемы/иконок; полнота явных связей не подтверждена.',unknownIcons);completeLinks=false;}
 const rawNodes=[...map.values()].filter(n=>CONTROL.has(n.type)),rawEdges=[];
 for(const n of rawNodes){
  if(n.type!=='end'&&!n.hasOne){add('structural','missing-successor','Незавершающая иконка не имеет обязательного перехода one.',[ref(n.id),ref(n.id)+'.one']);completeLinks=false;}
  if(n.type==='question'&&(!n.hasTwo||![0,1].includes(n.flag1))){add('structural','bad-question','У вопроса отсутствует two или допустимый flag1; смысл ветвления не установлен.',[ref(n.id)]);completeLinks=false;}
  if(n.type==='select'&&n.hasOne&&map.get(n.one)?.type!=='case'||n.type==='case'&&n.hasTwo&&map.get(n.two)?.type!=='case'||n.type==='parbegin'&&n.hasTwo&&map.get(n.two)?.type!=='parbegin'){
   add('structural','bad-structure','Неверная цепочка case/parallel; смысл маршрута не установлен.',[ref(n.id)]);completeLinks=false;
  }
  for(const port of ['one','two']){
   if(!n[port==='one'?'hasOne':'hasTwo'])continue;
   if(n.type==='end'||port==='two'&&!TWO.has(n.type)||typeof n[port]!=='string'||!CONTROL.has(map.get(n[port])?.type)){
    add('structural','bad-link','Некорректная явная ссылка; нельзя утверждать полноту маршрута.',[ref(n.id)+'.'+port]);completeLinks=false;continue;
   }
   rawEdges.push({id:ref(n.id)+'.'+port,from:n.id,to:n[port],port,answer:n.type==='question'&&[0,1].includes(n.flag1)?(port==='one')===(n.flag1===1):undefined});
  }
 }
 if(rawEdges.length>MAX_EDGES)return cannot('Предел анализа переходов превышен.');
 const entryOK=branches.length>0&&branches.every(b=>Number.isSafeInteger(b.branchId)&&b.branchId>=0)&&new Set(branches.map(b=>b.branchId)).size===branches.length;
 if(!entryOK||ends.length!==1||headers.length>1){add('structural','bad-root','Неоднозначные ветки, заголовок или завершение; начальный маршрут требует исправления.',branches.map(b=>ref(b.id)).concat(ends.map(ref)));completeLinks=false;}
 // Recognize the supported state-dispatcher profile via the existing
 // Railway semantic projection, but request source IDs independently of
 // its visual layout. It must not guess an initial mode.
 let first=map.get(branches[0]?.one),seenComments=new Set();
 while(first?.type==='comment'&&!seenComments.has(first.id)){seenComments.add(first.id);first=map.get(first.one);}
 const modePattern=branches.length===1&&first?.type==='select'&&first.content==='Управляющее состояние';
 let modeGraph;
 if(modePattern){
  profile='modes';
  if(completeLinks)try{
   // A compatible name-only DrakonWidget source has no explicit header.
   const items=Object.assign(Object.create(null),doc.items);
   if(!headers.length){let id='analysis-header';while(Object.hasOwn(items,id))id+='-';items[id]={type:'header',content:title};}
   modeGraph=native({type:'drakon',name:title,items},{evidence:true});
   if(modeGraph.profile!=='modes')throw Error('Профиль управляющих состояний не распознан.');
  }catch(e){add('unknown','mode-unsupported','Неполный или неподдерживаемый обработчик состояния: '+String(e.message).slice(0,260));}
  else add('unknown','mode-unsupported','Из-за некорректных ссылок полная модель переходов состояний не построена.');
 }
 // Boolean atoms are only declared bool inputs in a version-1 hierarchy
 // model contract, never free-form variables read from source code.
 const boolInput=name=>typeof name==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name)&&own(contract?.inputs,name)&&contract.inputs[name]==='bool';
 function formula(value,depth=0,work={n:0}){
  if(depth>8||++work.n>32)return null;
  if(typeof value==='boolean')return value;
  if(typeof value==='string'&&value.startsWith('$')&&boolInput(value.slice(1)))return ['var',value.slice(1)];
  if(!Array.isArray(value)||value.length<2||value.length>9)return null;
  const [op,...args]=value;
  if(!((op==='not'&&args.length===1)||(['eq','ne'].includes(op)&&args.length===2)||(['and','or'].includes(op)&&args.length>=2&&args.length<=8)))return null;
  const children=args.map(x=>formula(x,depth+1,work));
  return children.includes(null)?null:[op,...children];
 }
 const conditionCache=new Map();
 function guard(n){
  if(conditionCache.has(n.id))return conditionCache.get(n.id);
  let f=null;
  if(contract){
   if(own(contract.rules,n.content)&&own(contract.rules[n.content],'test'))f=formula(contract.rules[n.content].test);
  }else if(n.content.trim()==='true'||n.content.trim()==='false')f=n.content.trim()==='true';
  if(f===null)unknownGuards.add(ref(n.id));conditionCache.set(n.id,f);return f;
 }
 // Finite propositional satisfiability, not source evaluation. Conditions
 // only combine over contiguous guard-only paths; any action/call breaks
 // the segment even if it appears harmless.
 function satisfiable(guards){
  const vars=new Set();
  function collect(f){if(typeof f==='boolean')return;if(f[0]==='var')vars.add(f[1]);else f.slice(1).forEach(collect);}
  guards.forEach(g=>collect(g.formula));
  if(vars.size>8){budget.limited=true;return null;}
  const names=[...vars],idx=new Map(names.map((v,i)=>[v,i]));
  function truth(f,mask){
   if(typeof f==='boolean')return f;
   const [op,...args]=f;
   if(op==='var')return !!(mask&(1<<idx.get(args[0])));
   if(op==='not')return !truth(args[0],mask);
   if(op==='and')return args.every(a=>truth(a,mask));
   if(op==='or')return args.some(a=>truth(a,mask));
   const equal=truth(args[0],mask)===truth(args[1],mask);
   return op==='eq'?equal:!equal;
  }
  for(let mask=0;mask<2**names.length;mask++){
   if((budget.valuations+=Math.max(1,guards.length))>MAX_VALUATIONS){budget.limited=true;return null;}
   if(guards.every(g=>truth(g.formula,mask)===g.answer))return true;
  }
  return false;
 }
 function analyzeGraph(nodes,edges,initial,healthy){
  nodeCount=nodes.length;edgeCount=edges.length;entry=initial??null;
  const byId=new Map(nodes.map(n=>[n.id,n])),out=new Map(nodes.map(n=>[n.id,[]]));
  for(const e of edges)if(out.has(e.from)&&byId.has(e.to))out.get(e.from).push(e);
  const reachable=new Set();
  if(healthy&&initial&&byId.has(initial)){
   const todo=[initial];while(todo.length){const id=todo.pop();if(reachable.has(id))continue;reachable.add(id);for(const e of out.get(id))todo.push(e.to);}
   const unreachable=nodes.filter(n=>!reachable.has(n.id)&&n.type!=='comment');
   if(unreachable.length)add('structural','unreachable','Нет пути по объявленным связям от начальной точки к этим узлам (даже без фильтрации условий).',unreachable.map(n=>n.ref));
  }else add('unknown','reachability-unknown',initial?'Полнота связей не установлена; недостижимость не доказывается.':'Начальное состояние не объявлено или не подтверждено; недостижимость не доказывается.');
  const dead=nodes.filter(n=>!n.terminal&&n.type!=='comment'&&!out.get(n.id).length);
  if(dead.length)add('structural','dead-end','В этих незавершающих узлах нет объявленного исходящего перехода. Это структурный тупик, не доказательство runtime deadlock.',dead.map(n=>n.ref));
  // Tarjan SCC; at most 600 declared control nodes. A loop is not a bug.
  let serial=0;const index=new Map(),low=new Map(),stack=[],active=new Set(),components=[];
  function visit(id){
   index.set(id,serial);low.set(id,serial++);stack.push(id);active.add(id);
   for(const {to} of out.get(id)){if(!index.has(to)){visit(to);low.set(id,Math.min(low.get(id),low.get(to)));}else if(active.has(to))low.set(id,Math.min(low.get(id),index.get(to)));}
   if(low.get(id)===index.get(id)){const group=[];let n;do{n=stack.pop();active.delete(n);group.push(n);}while(n!==id);components.push(group);}
  }
  nodes.forEach(n=>{if(!index.has(n.id))visit(n.id);});
  for(const group of components){
   const inside=new Set(group),internal=group.flatMap(id=>out.get(id).filter(e=>inside.has(e.to)));
   if(group.length===1&&!internal.some(e=>e.from===e.to))continue;
   const hasExit=group.some(id=>out.get(id).some(e=>!inside.has(e.to))),hasWait=group.some(id=>byId.get(id).type==='pause');
   const refs=group.map(id=>byId.get(id).ref).concat(internal.map(e=>e.id));
   if(hasExit){add('info','cycle-exit','Структурный цикл с объявленным выходом; это не ошибка и не доказательство завершения.',refs);continue;}
   if(!healthy){add('info','cycle-partial','Цикл в неполном графе; наличие выхода не установлено.',refs);continue;}
   if(hasWait){
    const colors=new Map();
    function unpaced(id){if(byId.get(id).type==='pause')return false;if(colors.get(id)===1)return true;if(colors.get(id)===2)return false;colors.set(id,1);
     for(const {to} of out.get(id))if(inside.has(to)&&unpaced(to))return true;colors.set(id,2);return false;}
    if(!group.some(unpaced)){add('info','paced-cycle','Замкнутый цикл, каждый структурный обход проходит через pause; возможен штатный опрос. Завершение не проверено.',refs);continue;}
   }
   add('warning','closed-cycle','Объявленного выхода из цикла нет; он может быть штатным ожиданием. Проверьте условие выхода/ожидания, остановку не считаем доказанной.',refs);
  }
 }
 if(modeGraph){
  const nodes=modeGraph.nodes.map(n=>({id:n.id,ref:n.id+' ['+ref(n.sourceId)+']',terminal:n.kind==='terminal',type:'mode'}));
  const edges=modeGraph.edges.map((e,i)=>({...e,id:'e'+(i+1)+': '+e.from+' → '+e.to+' ['+ref(e.source.transitionId)+']'}));
  if(edges.length>MAX_EDGES)return cannot('Предел анализа переходов состояний превышен.');
  const initial=typeof contract?.initialMode==='string'&&nodes.some(n=>n.id===contract.initialMode)?contract.initialMode:null;
  analyzeGraph(nodes,edges,initial,true);
  const duplicates=new Map();
  for(const e of edges){
   let pure=true,segment=[],all=[],contradiction=false,proved=true;
   for(const s of e.source.path){
    if(++budget.work>MAX_WORK){budget.limited=true;proved=false;break;}
    if(s.kind!=='guard'){pure=false;segment=[];continue;}
    const f=guard(map.get(s.nodeId));
    if(f===null){proved=false;segment=[];continue;}
    const g={formula:f,answer:s.answer,nodeId:s.nodeId,port:s.port};segment.push(g);all.push(g);
    if(satisfiable(segment)===false){add('structural','contradiction','На объявленном переходе несовместимы условия одного непрерывного булева участка (по поддерживаемой модели).',[e.id,...segment.map(x=>ref(x.nodeId)+'.'+x.port)]);contradiction=true;break;}
   }
   if(!pure||!proved||contradiction||satisfiable(all)!==true)continue;
   // Exact, action-free declarations only. Never infer duplicate runtime
   // behavior from identical text of effectful actions or arbitrary code.
   const key=JSON.stringify([e.from,e.to,all.map(g=>[g.formula,g.answer])]),old=duplicates.get(key);
   if(old)add('structural','duplicate','Повтор точной декларации перехода: тот же источник, цель и последовательность доказуемых булевых условий без действий/вызовов.',[old.id,e.id]);else duplicates.set(key,e);
  }
  return finish();
 }
 // A malformed mode machine is not silently analyzed as a complete mode
 // graph. Report only its explicit icon structure and mark the profile partial.
 if(modePattern)profile='flow-fallback';
 const nodes=rawNodes.map(n=>({id:n.id,ref:ref(n.id),type:n.type,terminal:n.type==='end'}));
 analyzeGraph(nodes,rawEdges,entryOK?branches[0]?.id:null,completeLinks&&!modePattern);
 if(unknownFields.length||unknownIcons.length)return finish(); // unknown format may carry different guard/branch semantics
 const out=new Map(nodes.map(n=>[n.id,[]]));for(const e of rawEdges)out.get(e.from).push(e);
 // Duplicate *literal* case declarations with the exact same target only.
 // Plain labels, yes/no convergence, parallel branches and arbitrary
 // expressions do not qualify as duplicates.
 function literal(text){
  const v=text.trim();if(v==='true'||v==='false')return v;
  if(/^-?(0|[1-9][0-9]*)$/.test(v)&&Number.isSafeInteger(Number(v)))return JSON.stringify(Number(v));
  if(v.length<=128&&v.startsWith('"'))try{const x=JSON.parse(v);if(typeof x==='string')return JSON.stringify(x);}catch{}
  return null;
 }
 for(const n of rawNodes.filter(n=>n.type==='select')){
  unknownGuards.add(ref(n.id)); // selector semantics are not inferred from case labels
  const used=new Map(),seen=new Set();let id=n.one;
  while(typeof id==='string'&&!seen.has(id)&&map.get(id)?.type==='case'){
   seen.add(id);const c=map.get(id),val=literal(c.content);
   if(val!==null&&typeof c.one==='string'&&CONTROL.has(map.get(c.one)?.type)){
    const key=JSON.stringify([val,c.one]),old=used.get(key);
    if(old)add('structural','duplicate','Совпадают буквальный case и его целевая иконка у одного select; это повтор декларации, не оценка селектора.',[ref(n.id),ref(old)+'.one',ref(c.id)+'.one']);else used.set(key,c.id);
   }
   if(val===null)unknownGuards.add(ref(c.id));
   id=c.two;
  }
 }
 for(const n of rawNodes.filter(n=>n.type==='loopbegin'))unknownGuards.add(ref(n.id));
 // Analyze only consecutive questions. Unknown guards and effects end a
 // segment. Begin at every question, so a literal contradiction after any
 // action is still reported without assuming anything about earlier values.
 const reported=new Set();
 for(const n of rawNodes.filter(n=>n.type==='question')){
  guard(n);
  const todo=[{id:n.id,guards:[],seen:new Set()}];
  while(todo.length){
   if(++budget.work>MAX_WORK){budget.limited=true;break;}
   const {id,guards,seen}=todo.pop(),q=map.get(id);
   if(q?.type!=='question'||seen.has(id))continue;
   if(guards.length>=64){budget.limited=true;continue;}
   const f=guard(q);if(f===null)continue;
   const nextSeen=new Set(seen).add(id);
   for(const e of out.get(id)){
    if(e.answer===undefined)continue;
    const next=[...guards,{formula:f,answer:e.answer,edge:e.id}];
    const sat=satisfiable(next);
    if(sat===false){
     const key=JSON.stringify(next.map(x=>x.edge));
     if(!reported.has(key)){reported.add(key);add('structural','contradiction','Условия этого непрерывного пути несовместимы (по строгой булевой модели); другие пути не исключаются.',next.map(x=>x.edge));}
    }else if(sat===true&&map.get(e.to)?.type==='question')todo.push({id:e.to,guards:next,seen:nextSeen});
   }
  }
  if(budget.work>MAX_WORK)break;
 }
 return finish();
}
module.exports={analyzeLogic};
