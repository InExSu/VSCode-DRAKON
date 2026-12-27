'use strict';
// Unfold only a formally interpreted finite, deterministic, single machine.
// A place names a mode; one typed token names an entire configuration.
// No resource or concurrency semantics are inferred from graph geometry.
const {compileModel}=require('./model-check');
const {compile:compilePetri,limits}=require('../media/petri-model');
function projectPetri(source,options={}){
 let work=0;const spend=()=>{if(++work>50000)throw Error('Превышен бюджет преобразования');};
 try{
  const engine=compileModel(source,options,spend),variants=[];
  if(engine.samples.length>16)throw Error('Предел преобразования: 16 комбинаций входов');
  for(const input of engine.samples){
   const configs=[],seen=new Map(),steps=[],terminal=new Set();
   function add(c){
    const k=engine.key(c);if(seen.has(k))return seen.get(k);
    if(configs.length>=limits.values)throw Error('Предел преобразования: 16 достижимых конфигураций на вход');
    const i=configs.length;seen.set(k,i);configs.push({id:'C'+i,...c});return i;
   }
   add(engine.initial(input));
   for(let i=0;i<configs.length;i++){
    const c=configs[i];spend();
    const step=engine.step({mode:c.mode,input:c.input,data:c.data},spend,{checkProperties:false});
    if(step.terminal){terminal.add(i);continue;}
    const edge=engine.g.edges.find(e=>e.sourceKey===step.edgeKey);
    if(!edge)throw Error('Не найдено точное исходное ребро');
    steps.push({from:i,to:add(step.after),sourceId:step.sourceId,edgeKey:step.edgeKey,caseId:edge.source.caseId,ports:step.steps});
   }
   if(!steps.length)throw Error('Начальный режим уже терминальный; пустая сеть пока не поддерживается');
   const modes=[...new Set(configs.map(c=>c.mode))];
   if(modes.length>limits.places||steps.length>limits.transitions||steps.length*2>limits.arcs||terminal.size>1)throw Error('Превышены пределы конечной сети');
   const place=mode=>'p'+modes.indexOf(mode),token=i=>'C'+i;
   const net={type:'colored-petri',version:1,name:(engine.g.title+' · проекция').slice(0,120),colors:{Configuration:{type:'str',values:configs.map(c=>c.id)}},
    places:modes.map(mode=>({id:place(mode),label:mode.slice(0,120),color:'Configuration',capacity:1,initial:mode===configs[0].mode?[{value:'C0',count:1}]:[]})),
    transitions:steps.map((s,i)=>({id:'t'+i,label:(configs[s.from].mode+' → '+configs[s.to].mode+' · #'+s.sourceId).slice(0,120),bindings:{},consume:[{place:place(configs[s.from].mode),value:token(s.from),count:1}],produce:[{place:place(configs[s.to].mode),value:token(s.to),count:1}]}))};
   if(terminal.size===1){const i=[...terminal][0];net.final=[{place:place(configs[i].mode),value:token(i),count:1}];}
   const generated=JSON.stringify(net,null,2),petri=compilePetri(generated);
   const marking=i=>modes.map(mode=>configs.map((c,j)=>mode===configs[i].mode&&j===i?1:0));
   // Exhaustively check the correspondence at every reachable configuration:
   // exactly the interpreter's transition is enabled and firing maps to its
   // successor, including a repeated configuration/cycle. Check initial/final.
   if(JSON.stringify(petri.initial())!==JSON.stringify(marking(0)))throw Error('Начальная маркировка расходится');
   for(let i=0;i<configs.length;i++){
    const m=marking(i),enabled=petri.choices(m).filter(x=>x.enabled),index=steps.findIndex(s=>s.from===i);
    if(index<0){if(enabled.length||petri.status(m).status!=='completed')throw Error('Несовпадение терминальной маркировки');}
    else if(enabled.length!==1||enabled[0].transition!=='t'+index||JSON.stringify(petri.fire(m,enabled[0].id).mark)!==JSON.stringify(marking(steps[index].to)))throw Error('Несовпадение шагов автомата и сети');
   }
   variants.push({input,generated,configs,steps:steps.map((s,i)=>({...s,id:'t'+i})),terminal:[...terminal]});
  }
  return {status:'ready',variants};
 }catch(e){return {status:'unsupported',reason:String(e.message).slice(0,300),variants:[]};}
}
module.exports={projectPetri};
