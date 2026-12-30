'use strict';
// W-method for finite deterministic complete Mealy machines. The native
// adapter uses ONLY the declared DRAKON step model, never the implementation.
// Bounds are assumptions about the independently tested black box, not proof.
const {createHash}=require('node:crypto');
const {compileModel}=require('./model-check');
const LIMITS=Object.freeze({states:64,alphabet:16,cases:4096,steps:50000,work:1500000,bytes:2_000_000,variants:32});
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':record(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const digest=x=>createHash('sha256').update(canon(x)).digest('hex');
const assert=(test,msg)=>{if(!test)throw Error(msg);};
const bound=m=>assert(Number.isInteger(m)&&m>=1&&m<=LIMITS.states,'Укажите обоснованную верхнюю границу состояний реализации (1–64).');
function wWords(machine,maxStates,spend=()=>{}){
 bound(maxStates);
 const {alphabet,states,initial,transition}=machine;
 assert(Array.isArray(alphabet)&&alphabet.length>0&&alphabet.length<=LIMITS.alphabet&&new Set(alphabet).size===alphabet.length&&alphabet.every(x=>typeof x==='string'),'Некорректный конечный алфавит');
 assert(Array.isArray(states)&&states.length>0&&states.length<=LIMITS.states&&new Set(states).size===states.length&&states.includes(initial),'Некорректное конечное множество состояний');
 // Restrict to reachable states; validate every transition at each state.
 const known=new Set(states),reach=[initial],seen=new Set(reach),table=new Map();
 for(let i=0;i<reach.length;i++){
  const q=reach[i],row=alphabet.map(a=>{spend();const t=transition(q,a);assert(t&&known.has(t.to)&&t.output!==undefined,'Модель не полна или недетерминирована');if(!seen.has(t.to)){seen.add(t.to);reach.push(t.to);}return t;});table.set(q,row);
 }
 // Mealy minimization by refining equal output + target-class signatures.
 let classes=reach.map(()=>0);const index=new Map(reach.map((q,i)=>[q,i]));
 while(true){
  const tags=new Map(),next=reach.map(q=>{
   spend();const key=canon(table.get(q).map(t=>[t.output,classes[index.get(t.to)]]));
   if(!tags.has(key))tags.set(key,tags.size);return tags.get(key);
  });
  if(next.every((c,i)=>c===classes[i]))break;classes=next;
 }
 const minimal=1+Math.max(...classes),representatives=Array.from({length:minimal},(_,i)=>reach[classes.indexOf(i)]);
 assert(maxStates>=minimal,'Граница реализации меньше минимального числа состояний спецификации');
 const delta=(i,k)=>{const t=table.get(representatives[i])[k];return {to:classes[index.get(t.to)],output:t.output};};
 // Breadth-first state cover (initial class is numbered zero).
 const cover=new Map([[classes[0],[]]]),queue=[classes[0]];
 for(let i=0;i<queue.length;i++)for(let k=0;k<alphabet.length;k++){
  spend();const t=delta(queue[i],k);if(!cover.has(t.to)){cover.set(t.to,[...cover.get(queue[i]),alphabet[k]]);queue.push(t.to);}
 }
 const W=new Map([[canon([]),[]]]);
 for(let a=0;a<minimal;a++)for(let b=a+1;b<minimal;b++){
  const pairQueue=[[a,b,[]]],pairs=new Set([a+','+b]);let found;
  for(let i=0;i<pairQueue.length&&!found;i++){
   const [q,r,word]=pairQueue[i];
   for(let k=0;k<alphabet.length;k++){
    spend();const l=delta(q,k),v=delta(r,k),w=[...word,alphabet[k]];
    if(canon(l.output)!==canon(v.output)){found=w;break;}
    if(l.to===v.to)continue;
    const pair=l.to+','+v.to;if(!pairs.has(pair)){pairs.add(pair);pairQueue.push([l.to,v.to,w]);}
   }
  }
  assert(found,'Минимизация не дала различающий суффикс');W.set(canon(found),found);
 }
 // Transition cover P·(epsilon ∪ A), bridge A^{<=m-n}, suffix W.
 // Include epsilon so output checks and resets are never omitted.
 const transitions=[...cover.values()].flatMap(w=>[w,...alphabet.map(a=>[...w,a])]);
 const middle=[[]],depth=maxStates-minimal;
 for(let i=0;i<middle.length;i++)if(middle[i].length<depth)for(const a of alphabet){
  spend();assert(middle.length<LIMITS.cases,'Набор промежуточных слов превышает лимит');middle.push([...middle[i],a]);
 }
 const words=new Map();let totalSteps=0;
 for(const p of transitions)for(const m of middle)for(const w of W.values()){
  spend();const word=[...p,...m,...w],key=canon(word);
  if(!words.has(key)){totalSteps+=word.length;assert(words.size<LIMITS.cases&&totalSteps<=LIMITS.steps,'Полный набор тестов превышает бюджет; доказательство не заявлено');words.set(key,word);}
 }
 return {minimal,reachable:reach.length,words:[...words.values()].sort((a,b)=>a.length-b.length||canon(a).localeCompare(canon(b),'en'))};
}
function generate(source,{dsl=false,contract=null,domains=null,maxStates}={}){
 let work=0;
 const spend=()=>assert(++work<=LIMITS.work,'Превышен бюджет, полный набор не построен');
 try{
  bound(maxStates);
  const engine=compileModel(source,{dsl,contract,domains},spend),cases=[],traces=new Map(),variants=[];
  assert(engine.samples.length<=LIMITS.variants,'Слишком много комбинаций входов');
  const terminal=new Set(engine.g.nodes.filter(n=>n.kind==='terminal').map(n=>n.id));
  const observe=c=>({mode:c.mode,data:{...c.data},terminal:terminal.has(c.mode)});
  let steps=0;
  for(const input of engine.samples){
   const initial=engine.initial(input),states=[initial],index=new Map([[engine.key(initial),0]]),transition=[];
   assert(!engine.checkedConfig(initial),'Начальная конфигурация нарушает спецификацию');
   function add(c){const k=engine.key(c);if(!index.has(k)){assert(states.length<LIMITS.states,'Превышен предел 64 конфигураций на вход');index.set(k,states.length);states.push(c);}return index.get(k);}
   for(let i=0;i<states.length;i++){
    spend();const s=engine.step(states[i],spend);assert(!s.error,'Спецификация сама нарушает свойство: '+s.error?.property);
    transition[i]={to:add(s.after),output:observe(s.after),trace:s};
   }
   const w=wWords({alphabet:['step'],states:states.map((_,i)=>i),initial:0,transition:q=>transition[q]},maxStates,spend);
   variants.push({input,reachable:w.reachable,minimal:w.minimal,testCount:w.words.length});
   for(const events of w.words){
    assert(cases.length<LIMITS.cases&&(steps+=events.length)<=LIMITS.steps,'Полный набор тестов превышает бюджет');
    let q=0;const outputs=[],route=[];
    for(const event of events){const t=transition[q];outputs.push(t.output);route.push(t.trace);q=t.to;}
    const id='T'+String(cases.length+1).padStart(4,'0');
    cases.push({id,input:{...input},events,initial:observe(initial),outputs});
    traces.set(id,{initial,route});
   }
  }
  const specHash=digest({source,dsl,contract,domains});
  const payload={format:'drakon-w-tests-v1',method:'W',specHash,implementationStateBound:maxStates,alphabet:['step'],variants,cases};
  const suite={...payload,suiteId:digest(payload)};
  assert(Buffer.byteLength(JSON.stringify(suite))<=LIMITS.bytes,'Файл полного набора превышает 2 МБ');
  return {status:'ready',suite,traces,totalSteps:steps};
 }catch(e){return {status:'unsupported',reason:String(e.message).slice(0,300)};}
}
// Only JSON snapshots with the declared observable interface are accepted.
// No arbitrary data, path, source code, or unbounded nested object is read.
const primitive=x=>typeof x==='boolean'||Number.isSafeInteger(x)||typeof x==='string'&&x.length<=256;
function observation(x){
 return record(x)&&Object.keys(x).length===3&&typeof x.mode==='string'&&x.mode.length<=256&&typeof x.terminal==='boolean'&&record(x.data)&&Object.keys(x.data).length<=16&&Object.entries(x.data).every(([k,v])=>/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k)&&primitive(v));
}
function compare(plan,result){
 const incomplete=reason=>({status:'incomplete',reason});
 if(plan?.status!=='ready'||!record(result)||result.format!=='drakon-w-results-v1'||result.suiteId!==plan.suite.suiteId||!Array.isArray(result.cases)||result.cases.length!==plan.suite.cases.length)return incomplete('Нет полного набора наблюдений для этой точной версии тестов');
 const byId=new Map();
 for(const x of result.cases){
  if(!record(x)||typeof x.id!=='string'||byId.has(x.id)||!observation(x.initial)||!Array.isArray(x.outputs)||x.outputs.length>LIMITS.steps||!x.outputs.every(observation))return incomplete('Некорректный или дублированный результат теста');
  byId.set(x.id,x);
 }
 // Verify exact IDs and full lengths before reporting a pass or first mismatch.
 for(const c of plan.suite.cases)if(!byId.has(c.id)||byId.get(c.id).outputs.length!==c.outputs.length)return incomplete('Не выполнены все тесты или шаги');
 for(const c of plan.suite.cases){
  const r=byId.get(c.id),observations=[r.initial,...r.outputs],expected=[c.initial,...c.outputs];
  for(let i=0;i<expected.length;i++)if(canon(expected[i])!==canon(observations[i])){
   const trace=plan.traces.get(c.id),steps=trace.route.slice(0,i);
   return {status:'mismatch',caseId:c.id,input:c.input,step:i,expected:expected[i],actual:observations[i],
    reason:i===0?'Расхождение при сбросе':'Расхождение на шаге '+i,
    witness:{kind:'conformance',initial:trace.initial,steps,final:steps.at(-1)?.after??trace.initial}};
  }
 }
 return {status:'matched',cases:plan.suite.cases.length,totalSteps:plan.totalSteps,
  reason:'Все предоставленные наблюдения совпали. Эквивалентность условна: достоверный адаптер, детерминизм, сброс, объявленный интерфейс и доказанная граница состояний реализации.'};
}
module.exports={generate,compare,wWords,canon,digest,observation,LIMITS};
