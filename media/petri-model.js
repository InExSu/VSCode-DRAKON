'use strict';
// Explicit finite coloured P/T profile. The JSON is data; it never contains
// executable expressions or external effects. Markings are finite multisets.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PetriModel=api;})(typeof window!=='undefined'?window:globalThis,()=>{
 const limits=Object.freeze({size:300000,colors:16,values:16,places:32,transitions:32,arcs:128,capacity:64,bindings:4,combinations:512,expr:1024,steps:128});
 const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const own=(x,k)=>obj(x)&&Object.hasOwn(x,k);
 const validId=s=>typeof s==='string'&&/^[A-Za-z_][A-Za-z0-9_-]{0,47}$/.test(s)&&!['__proto__','prototype','constructor'].includes(s);
 const scalar=x=>typeof x==='boolean'?'bool':Number.isSafeInteger(x)?'int':typeof x==='string'&&x.length<=64?'str':null;
 const must=(v,m)=>{if(!v)throw Error(m);};
 const fields=(o,allowed,where)=>must(obj(o)&&Object.keys(o).every(k=>allowed.includes(k)),where+': неизвестные поля');
 const list=(a,max,where)=>{must(Array.isArray(a)&&a.length<=max,where+': неверный список/предел');return a;};
 const text=(s,where)=>{must(typeof s==='string'&&s.length>0&&s.length<=120,where+': неверная подпись');return s;};
 const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 const equal=(a,b)=>typeof a===typeof b&&a===b;
 function compile(source){
  must(typeof source==='string'&&source.length<=limits.size,'Файл превышает предел 300 000 символов');
  const raw=JSON.parse(source.replace(/^\uFEFF/,''));fields(raw,['type','version','name','colors','places','transitions','final'],'Сеть');
  must(raw.type==='colored-petri'&&raw.version===1,'Ожидается colored-petri, версия 1');
  must(obj(raw.colors)&&Object.keys(raw.colors).length>0&&Object.keys(raw.colors).length<=limits.colors,'Нужны конечные цвета');
  const colors=Object.keys(raw.colors).map(id=>{
   const c=raw.colors[id];must(validId(id),'Неверный ID цвета');fields(c,['type','values'],'Цвет '+id);
   must(['bool','int','str'].includes(c.type)&&Array.isArray(c.values)&&c.values.length>0&&c.values.length<=limits.values&&c.values.every(x=>scalar(x)===c.type)&&new Set(c.values).size===c.values.length,'Неверный конечный домен '+id);
   return {id,type:c.type,values:[...c.values]};
  });
  const colorMap=new Map(colors.map((c,i)=>[c.id,{...c,index:i}]));
  const places=list(raw.places,limits.places,'Позиции').map((p,i)=>{
   fields(p,['id','label','color','capacity','initial'],'Позиция');must(validId(p.id)&&colorMap.has(p.color)&&integer(p.capacity,1,limits.capacity),'Неверная позиция или ёмкость');
   return {id:p.id,label:text(p.label,'Позиция '+p.id),color:p.color,capacity:p.capacity,index:i,initial:p.initial};
  });
  must(places.length>0&&new Set(places.map(p=>p.id)).size===places.length,'Позиции должны иметь уникальные ID');
  const placeMap=new Map(places.map(p=>[p.id,p]));
  function tokenIndex(p,value){const index=colorMap.get(p.color).values.findIndex(v=>equal(v,value));must(index>=0,'Значение вне цвета позиции '+p.id);return index;}
  function zero(){return places.map(p=>colorMap.get(p.color).values.map(()=>0));}
  function add(mark,p,v,n){mark[p.index][v]+=n;}
  function total(counts){return counts.reduce((sum,n)=>sum+n,0);}
  function validateMark(m){must(Array.isArray(m)&&m.length===places.length,'Неверная маркировка');for(const p of places)must(Array.isArray(m[p.index])&&m[p.index].length===colorMap.get(p.color).values.length&&m[p.index].every(n=>integer(n,0,p.capacity))&&total(m[p.index])<=p.capacity,'Неверная маркировка '+p.id);}
  const initial=zero();
  for(const p of places)for(const t of list(p.initial,limits.values,'Начальная маркировка '+p.id)){
   fields(t,['value','count'],'Фишка');must(integer(t.count,1,p.capacity),'Неверная кратность');add(initial,p,tokenIndex(p,t.value),t.count);
  }validateMark(initial);
  let final=null;
  if(own(raw,'final')){
   final=zero();
   for(const t of list(raw.final,limits.arcs,'Конечная маркировка')){fields(t,['place','value','count'],'Конечная фишка');const p=placeMap.get(t.place);must(p&&integer(t.count,1,p.capacity),'Неверная конечная фишка');add(final,p,tokenIndex(p,t.value),t.count);}
   validateMark(final);
  }
  let work=0,arcCount=0,combos=0;
  const transitions=list(raw.transitions,limits.transitions,'Переходы').map((t,i)=>{
   fields(t,['id','label','bindings','guard','consume','produce'],'Переход');
   must(validId(t.id)&&obj(t.bindings)&&Object.keys(t.bindings).length<=limits.bindings,'Неверный переход или bindings');
   const vars=Object.keys(t.bindings).sort();
   for(const v of vars)must(validId(v)&&colorMap.has(t.bindings[v]),'Неверная переменная '+v);
   function expression(e,depth=0){
    must(++work<=limits.expr&&depth<20,'Слишком сложный guard');
    if(typeof e==='string'&&e.startsWith('$')){
     const v=e.slice(1);must(own(t.bindings,v),'Необъявленная переменная '+v);
     return {type:colorMap.get(t.bindings[v]).type,run:b=>b[v]};
    }
    const type=scalar(e);if(type)return {type,run:()=>e};
    must(Array.isArray(e)&&e.length>1,'Неизвестный guard');const [op,...args]=e,cs=args.map(a=>expression(a,depth+1)),types=cs.map(c=>c.type);
    let run;
    if(op==='not'&&types.length===1&&types[0]==='bool')run=([a])=>!a;
    else if(['and','or'].includes(op)&&types.length>=2&&types.every(t=>t==='bool'))run=xs=>op==='and'?xs.every(Boolean):xs.some(Boolean);
    else if(['eq','ne'].includes(op)&&types.length===2&&types[0]===types[1])run=([a,b])=>op==='eq'?equal(a,b):!equal(a,b);
    else if(['lt','le','gt','ge'].includes(op)&&types.length===2&&types.every(t=>t==='int'))run=([a,b])=>op==='lt'?a<b:op==='le'?a<=b:op==='gt'?a>b:a>=b;
    else throw Error('Неподдерживаемый guard '+op);
    return {type:'bool',run:b=>run(cs.map(c=>c.run(b)))};
   }
   const guard=expression(own(t,'guard')?t.guard:true);must(guard.type==='bool','Guard должен быть bool');
   function arc(a,kind,index){
    fields(a,['place','value','count'],'Дуга');const p=placeMap.get(a.place);
    must(p&&integer(a.count,1,p.capacity),'Неверная дуга '+t.id);
    const variable=typeof a.value==='string'&&a.value.startsWith('$')?a.value.slice(1):null;
    if(variable!==null)must(own(t.bindings,variable)&&t.bindings[variable]===p.color,'Цвет переменной не совпадает с позицией '+p.id);else tokenIndex(p,a.value);
    arcCount++;must(arcCount<=limits.arcs,'Предел дуг');
    return {id:t.id+':'+kind+':'+index,place:p.id,value:a.value,count:a.count,variable,kind};
   }
   const consume=list(t.consume,limits.arcs,'Входные дуги').map((a,j)=>arc(a,'consume',j)),produce=list(t.produce,limits.arcs,'Выходные дуги').map((a,j)=>arc(a,'produce',j));
   must(consume.length+produce.length>0,'Переход без дуг');
   const bindings=[];let b=Object.create(null);
   function enumerate(n){
    if(n===vars.length){
     must(++combos<=limits.combinations,'Предел всех bindings');const values={...b};
     const before=zero(),after=zero(),resolved=[];
     for(const a of [...consume,...produce]){
      const p=placeMap.get(a.place),v=a.variable!==null?values[a.variable]:a.value;
      add(a.kind==='consume'?before:after,p,tokenIndex(p,v),a.count);resolved.push({...a,resolved:v,color:p.color});
     }
     bindings.push({id:t.id+':'+bindings.length,transition:t.id,values,guard:guard.run(values),before,after,arcs:resolved});return;
    }
    const v=vars[n];for(const val of colorMap.get(t.bindings[v]).values){b[v]=val;enumerate(n+1);}
   }enumerate(0);
   return {id:t.id,label:text(t.label,'Переход '+t.id),index:i,bindings,consume,produce};
  });
  must(transitions.length>0&&new Set(transitions.map(t=>t.id)).size===transitions.length&&transitions.every(t=>!placeMap.has(t.id)),'ID переходов должны быть уникальны и отличны от позиций');
  const candidates=transitions.flatMap(t=>t.bindings),byId=new Map(candidates.map(b=>[b.id,b]));
  const copy=m=>m.map(a=>[...a]);
  function permission(m,b){
   if(!b.guard)return 'guard = false';
   for(const p of places){
    const i=p.index;for(let v=0;v<m[i].length;v++)if(m[i][v]<b.before[i][v])return 'Ожидание фишки '+p.label+': '+JSON.stringify(colorMap.get(p.color).values[v])+' × '+b.before[i][v];
    if(total(m[i])-total(b.before[i])+total(b.after[i])>p.capacity)return 'Нет места в '+p.label;
   }return null;
  }
  function choices(m){validateMark(m);return candidates.map(b=>{const reason=permission(m,b);return {id:b.id,transition:b.transition,values:{...b.values},enabled:reason===null,reason};});}
  function fire(m,id){
   validateMark(m);const b=byId.get(id);must(b,'Неизвестное связывание');const reason=permission(m,b);must(!reason,reason);
   const next=copy(m);for(const p of places){const i=p.index;for(let v=0;v<next[i].length;v++)next[i][v]=m[i][v]-b.before[i][v]+b.after[i][v];}
   validateMark(next);
   return {mark:next,transition:b.transition,values:{...b.values},arcs:b.arcs.map(a=>({...a}))};
  }
  function status(m){const options=choices(m),enabled=options.filter(b=>b.enabled).length,atFinal=final!==null&&m.every((counts,i)=>counts.every((n,j)=>n===final[i][j]));return {enabled,atFinal,status:enabled?'ready':atFinal?'completed':final===null?'stopped':'blocked'};}
  const presentation=JSON.parse(JSON.stringify({colors,places:places.map(({initial,...p})=>p),transitions:transitions.map(({bindings,...t})=>t)}));
  return {name:text(raw.name,'Название'),...presentation,initial:()=>copy(initial),choices,fire,status,final:final?copy(final):null};
 }
 return {compile,limits};
});
