'use strict';
// MIT renderer adapted to the common preview toolbar and location controller.
window.createRailwayView=function({onNavigate,onBack,onZoomChanged}){
const by=id=>document.getElementById('railway-'+id),svg=by('svg'),world=by('world'),ns='http://www.w3.org/2000/svg';
let graph,scale=1,x=0,y=0,extent={w:1,h:1},drag=null,location=null,wrapped=false,optimized=false,autoView='fit',selected=null,lastWidth=0,resizeFrame=0,manualColumns=null,currentGeometry=null,witness=null;
const {layout,route,optimize,polyline,needsArrow,arrowPath,W,H}=window.RailwayLayout;
function element(tag,attrs={},label){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label!==undefined)e.textContent=label;return e;}
// Five deliberately distinct, font-independent pictograms. Every
// silhouette is made of local SVG paths so the PNG rasterizer paints the
// same geometry as the screen. They never replace the graph's node kind.
const symbols={
 station:[['M8 27 C8 21 10 18 14 18 C18 18 20 21 20 27 L23 31 H5 L8 27 Z',true],['M11 33 Q14 38 17 33 M14 15 V18',false]],
 switch:[['M8 16 Q21 26 8 36 L8 16 M5 26 H23 M18 22 L23 26 L18 30',false]],
 step:[['M15 14 L6 28 H13 L11 38 L23 23 H16 Z',true]],
 call:[['M6 18 H11 C9 13 18 13 16 18 H22 V23 C17 21 17 31 22 29 V35 H17 C19 30 9 30 11 35 H6 V29 C1 31 1 21 6 23 Z',true]],
 terminal:[['M7 16 V37 M9 16 H24 V31 H9 Z',false],['M9 16 H14 V21 H9 Z M19 16 H24 V21 H19 Z M14 21 H19 V26 H14 Z M9 26 H14 V31 H9 Z M19 26 H24 V31 H19 Z',true]]
};
function symbol(parent,kind){
 const key=Object.hasOwn(symbols,kind)?kind:'step';
 for(const [d,filled] of symbols[key])parent.append(element('path',{d,class:'railway-icon '+(filled?'icon-fill':'icon-stroke'),'data-symbol':key,'aria-hidden':'true'}));
}
for(const [kind,label] of [['station','Станция'],['switch','Стрелка (условие)'],['step','Действие'],['call','Вызов'],['terminal','Конечная']]){
 const item=document.createElement('span'),icon=element('svg',{viewBox:'0 12 28 28',width:18,height:18,'aria-hidden':'true'});
 symbol(icon,kind);item.append(icon,document.createTextNode(label));by('legend').append(item);
}
const directionLegend=document.createElement('span'),directionIcon=element('svg',{viewBox:'0 0 24 18',width:24,height:18,'aria-hidden':'true'});
directionIcon.append(element('path',{d:'M1 9 H20 M12 4 L20 9 L12 14',class:'track-arrow'}));directionLegend.append(directionIcon,document.createTextNode('Направление обратного / неясного перехода'));by('legend').append(directionLegend);
function update(){world.setAttribute('transform','translate('+x+' '+y+') scale('+scale+')');onZoomChanged(scale);}
function fit(){autoView='fit';const r=svg.getBoundingClientRect();scale=Math.max(.08,Math.min(1,Math.min((r.width-30)/extent.w,(r.height-30)/extent.h)));x=(r.width-extent.w*scale)/2;y=(r.height-extent.h*scale)/2;update();}
function fitWidth(){
 autoView='wrap';const r=svg.getBoundingClientRect(),box=world.getBBox();
 // The gutter and text bounds consume real width. Retain the full world's
 // station/track dimensions (including 18px lanes) and fit by view scaling.
 const left=Math.min(0,box.x-4),right=Math.max(extent.w,box.x+box.width+4),width=Math.max(1,right-left);
 scale=Math.min(1,Math.max(1,r.width-30)/width);x=(r.width-width*scale)/2-left*scale;y=18;
 svg.dataset.fitWorldWidth=String(width);update();
}
function zoom(f,cx,cy){autoView='manual';const r=svg.getBoundingClientRect(),px=cx??r.width/2,py=cy??r.height/2,old=scale;scale=Math.min(4,Math.max(Math.min(.08,old),scale*f));x=px-(px-x)*scale/old;y=py-(py-y)*scale/old;update();}
function select(e,title,lines){selected={kind:e.dataset.kind,id:e.dataset.id,key:e.dataset.semanticKey};world.querySelectorAll('.selected').forEach(n=>n.classList.remove('selected'));e.classList.add('selected');by('selection').textContent=title;by('details').textContent=lines.filter(Boolean).join('\n');by('calls').replaceChildren();}
function bind(e,action){e.setAttribute('tabindex','0');e.setAttribute('role','button');e.addEventListener('click',ev=>{ev.stopPropagation();action()});e.addEventListener('keydown',ev=>{if(['Enter',' '].includes(ev.key)){ev.preventDefault();action()}});}
function render(g,preserve=false){
 const previous=preserve?selected:null;selected=null;graph=g;world.replaceChildren();by('title').textContent=(location?.trail?.length?location.trail.join(' / ')+' · ':'')+g.title;by('back').hidden=!location?.hasParent;by('calls').replaceChildren();by('summary').textContent=(g.profile==='modes'?'Управляющие состояния':'Структурный поток')+'\n'+g.nodes.length+' узлов · '+g.edges.length+' связей\n'+g.note;by('selection').textContent='Выберите станцию или рельсы';by('details').textContent='';
 const width=svg.getBoundingClientRect().width,result=optimized?optimize(g,width,wrapped,manualColumns):null;
 const geometry=result?result.geometry:layout(g,width,wrapped,null,manualColumns),p=geometry.positions;currentGeometry=geometry;
 by('optimize').disabled=false;by('optimize').textContent=optimized?'Исходный вид':'Оптимизировать';by('optimize').setAttribute('aria-pressed',String(optimized));
 svg.dataset.optimized=String(optimized);
 if(result){
  if(result.reason==='limit')by('summary').textContent+='\nОптимизация: превышен предел 100 узлов / 120 связей.';
  else by('summary').textContent+='\nПересечения: '+result.before.crossings+' → '+result.after.crossings+(result.reason==='improved'?'':result.before.crossings===0?' · уже без пересечений':' · лучший вариант не найден');
 }
 extent=geometry.extent;lastWidth=svg.getBoundingClientRect().width;
 by('wrap').disabled=false;by('wrap').textContent=wrapped?'Выпрямить':'Змейка';by('wrap').setAttribute('aria-pressed',String(wrapped));
 svg.dataset.wrapped=String(wrapped);svg.dataset.columns=String(geometry.columns);svg.dataset.bands=String(geometry.bands);svg.dataset.maxColumns=String(geometry.maxColumns);svg.dataset.columnMode=manualColumns===null?'auto':'manual';
 by('columns-controls').hidden=!wrapped;by('columns-count').textContent=String(geometry.columns);
 by('columns-minus').disabled=!wrapped||geometry.columns<=1;by('columns-plus').disabled=!wrapped||geometry.columns>=geometry.maxColumns;
 by('columns-auto').disabled=!wrapped;by('columns-auto').setAttribute('aria-pressed',String(manualColumns===null));
 if(wrapped)by('summary').textContent+='\nЗмейка: '+geometry.bands+' ряд(ов), '+geometry.columns+' колонок · '+(manualColumns===null?'Авто':'вручную');
 for(const [i,e] of g.edges.entries()){
  const a=p.get(e.from),b=p.get(e.to);if(!a||!b)continue;const group=element('g',{class:'edge','aria-label':e.from+' → '+e.to+' '+e.label});
  const {d,labelX,labelY}=route(a,b,i,geometry,wrapped);
  group.dataset.kind='edge';group.dataset.id=String(i);group.dataset.semanticKey=JSON.stringify([e.from,e.to,e.label,e.steps]);group.dataset.from=e.from;group.dataset.to=e.to;if(e.sourceKey)group.dataset.sourceKey=e.sourceKey;
  group.append(element('path',{d,class:'track'}),element('path',{d,class:'hit'}));
  if(needsArrow(e,geometry)){const arrow=arrowPath(d);if(arrow)group.append(element('path',{d:arrow,class:'track-arrow','aria-hidden':'true'}));}
  if(e.label){const shown=e.label.includes(' — ')?e.label.split(' — ').at(-1):e.label;group.append(element('text',{x:labelX,y:labelY,'text-anchor':'middle'},shown.length>15?shown.slice(0,14)+'…':shown));}
  bind(group,()=>select(group,'Переход: '+(g.nodes.find(n=>n.id===e.from)?.label||e.from)+' → '+(g.nodes.find(n=>n.id===e.to)?.label||e.to),[e.label,...e.steps]));world.append(group);
 }
 for(const n of g.nodes){const a=p.get(n.id),group=element('g',{class:'node '+n.kind,transform:'translate('+a.x+' '+a.y+')','aria-label':n.label});group.dataset.kind='node';group.dataset.id=n.id;group.dataset.rank=a.rank;group.dataset.band=a.band;group.dataset.x=a.x;group.dataset.y=a.y;
 group.append(element('rect',{width:W,height:H,rx:8}));symbol(group,n.kind);
 const notes=[...(g.entry.includes(n.id)?['START']:[]),n.kind.toUpperCase(),...(n.calls.length&&n.kind!=='call'?['CALL']:[])];
 group.append(element('text',{x:28,y:23},n.label.length>21?n.label.slice(0,20)+'…':n.label),element('text',{x:28,y:39,class:'kind'},notes.join(' · ')));
 bind(group,()=>{select(group,n.label,[...n.details,...n.calls.map(s=>'Вставка: '+s)]);for(const label of n.calls){const links=location?.calls?.filter(c=>c.label===label&&!c.error)||[];for(const link of links){const b=document.createElement('button');b.textContent='Открыть '+link.machine+' →'+(links.length>1?' · вставка '+link.id:'');b.onclick=()=>onNavigate(link.id);by('calls').append(b);}}});world.append(group);}
 paintWitness();
 if(previous){const candidate=[...world.querySelectorAll('.node,.edge')].find(el=>el.dataset.kind===previous.kind&&(previous.kind==='edge'?el.dataset.semanticKey===previous.key:el.dataset.id===previous.id));if(candidate)candidate.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
 if(!preserve){if(wrapped)fitWidth();else fit();}else if(autoView==='wrap')fitWidth();else if(autoView==='fit')fit();else update();
}
by('optimize').onclick=()=>{if(!graph)return;optimized=!optimized;render(graph,true);};
by('wrap').onclick=()=>{if(!graph)return;wrapped=!wrapped;autoView=wrapped?'wrap':'fit';render(graph,true);};
function adjustColumns(delta){
 if(!graph||!wrapped||!currentGeometry)return;
 const next=Math.max(1,Math.min(currentGeometry.maxColumns,currentGeometry.columns+delta));if(next===currentGeometry.columns)return;
 manualColumns=next;autoView='wrap';render(graph,true);
}
by('columns-minus').onclick=()=>adjustColumns(-1);
by('columns-plus').onclick=()=>adjustColumns(1);
by('columns-auto').onclick=()=>{if(!graph||!wrapped)return;manualColumns=null;autoView='wrap';render(graph,true);};
function resizeWrapped(){
 const width=svg.getBoundingClientRect().width;if(!graph||!wrapped||!width||Math.abs(width-lastWidth)<1)return;
 if(manualColumns===null)render(graph,true);
 else{lastWidth=width;if(autoView==='wrap')fitWidth();else if(autoView==='fit')fit();else update();}
}
new ResizeObserver(()=>{if(!graph||!wrapped||!svg.getBoundingClientRect().width)return;cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(resizeWrapped);}).observe(svg);
by('back').onclick=onBack;
svg.addEventListener('wheel',e=>{e.preventDefault();const r=svg.getBoundingClientRect();zoom(e.deltaY<0?1.15:.87,e.clientX-r.left,e.clientY-r.top)},{passive:false});
svg.addEventListener('pointerdown',e=>{if(e.target.closest('.node,.edge'))return;autoView='manual';drag={px:e.clientX,py:e.clientY,x,y};svg.setPointerCapture(e.pointerId)});
svg.addEventListener('pointermove',e=>{if(drag){x=drag.x+e.clientX-drag.px;y=drag.y+e.clientY-drag.py;update()}});
for(const type of ['pointerup','pointercancel'])svg.addEventListener(type,()=>{drag=null});
function paintWitness(){
 for(const n of world.querySelectorAll('.witness-start,.witness-end,.witness-node,.witness-track'))n.classList.remove('witness-start','witness-end','witness-node','witness-track');
 by('witness').hidden=true;
 if(!witness||!graph)return;
 const nodes=new Map([...world.querySelectorAll('.node')].map(n=>[n.dataset.id,n])),edges=new Map([...world.querySelectorAll('.edge[data-source-key]')].map(n=>[n.dataset.sourceKey,n]));
 if(!nodes.has(witness.initial.mode)||!nodes.has(witness.final.mode))return;
 for(const s of witness.steps){
  if(!nodes.has(s.before.mode)||!nodes.has(s.after.mode))return;
  if(s.edgeKey){const e=edges.get(s.edgeKey);if(!e||e.dataset.from!==s.before.mode||e.dataset.to!==s.after.mode)return;}
 }
 for(const s of witness.steps){
  nodes.get(s.before.mode).classList.add('witness-node');nodes.get(s.after.mode).classList.add('witness-node');
  if(s.edgeKey)edges.get(s.edgeKey).classList.add('witness-track');
 }
 nodes.get(witness.initial.mode).classList.add('witness-start');
 nodes.get(witness.final.mode).classList.add('witness-end');
 by('witness').hidden=false;by('witness-summary').textContent=(witness.initial.mode===witness.final.mode?'Красная пунктирная рамка: '+witness.final.mode+' (начало и нарушение).':'Зелёная рамка: '+witness.initial.mode+' (начало). Красная рамка: '+witness.final.mode+' (нарушение).')+' Фиолетовые рельсы: пройденный путь. Шаги и значения — в «Анализе логики».';
}
function setWitness(value){witness=value;paintWitness();return !by('witness').hidden;}
by('witness-clear').onclick=()=>setWitness(null);
function show(g,next,error){
 const same=location?.key===next?.key,unchanged=graph===g&&same;
 if(!same||graph!==g)setWitness(null);
 location=next;
 by('error').hidden=!error;by('error').textContent=error||'';
 if(!g||error){graph=null;selected=null;world.replaceChildren();by('calls').replaceChildren();by('summary').textContent='';by('title').textContent='Железная дорога';by('back').hidden=!location?.hasParent;by('wrap').disabled=true;by('optimize').disabled=true;by('columns-controls').hidden=true;currentGeometry=null;return false;}
 if(!unchanged)render(g,same);
 else if(Math.abs(svg.getBoundingClientRect().width-lastWidth)>1&&wrapped)resizeWrapped();
 else update();
 return true;
}
function exportCanvas(rasterScale){
 // Compute bounds in world space from the same primitive positions and
 // text metrics used for painting. SVG getBBox() can vary by subpixel
 // rounding when its parent is zoomed; the PNG must not depend on it.
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),margin=24;
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 const include=(x,y)=>{left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);};
 const textStyle=el=>{const s=getComputedStyle(el);ctx.font=s.fontSize+' '+s.fontFamily;ctx.textAlign=el.getAttribute('text-anchor')==='middle'?'center':'left';ctx.textBaseline='alphabetic';if('letterSpacing' in ctx)ctx.letterSpacing=s.letterSpacing==='normal'?'0px':s.letterSpacing;return s;};
 for(const group of world.querySelectorAll('.edge,.node')){
  const x=Number(group.dataset.x||0),y=Number(group.dataset.y||0);
  for(const el of group.children){
   if(el.classList.contains('hit')||el.classList.contains('railway-icon'))continue;
   const n=key=>Number(el.getAttribute(key));
   if(el.tagName==='path')for(const [px,py] of polyline(el.getAttribute('d')))include(x+px,y+py);
   else if(el.tagName==='rect'){include(x+n('x'),y+n('y'));include(x+n('x')+n('width'),y+n('y')+n('height'));}
   else if(el.tagName==='circle'){include(x+n('cx')-n('r'),y+n('cy')-n('r'));include(x+n('cx')+n('r'),y+n('cy')+n('r'));}
   else if(el.tagName==='text'){
    const style=textStyle(el),m=ctx.measureText(el.textContent),size=parseFloat(style.fontSize)||12;
    // Actual metrics are supported by the minimum VS Code Chromium; keep
    // a conservative fallback for browsers that lack a metric.
    const tx=x+n('x'),ty=y+n('y'),ml=m.actualBoundingBoxLeft??(ctx.textAlign==='center'?m.width/2:0),mr=m.actualBoundingBoxRight??(ctx.textAlign==='center'?m.width/2:m.width);
    include(tx-ml,ty-(m.actualBoundingBoxAscent??size));include(tx+mr,ty+(m.actualBoundingBoxDescent??size/3));
   }
  }
 }
 const w=Math.ceil(right-left+2*margin),h=Math.ceil(bottom-top+2*margin),factor=rasterScale(w,h);
 if(!(w>0&&h>0&&factor>0))throw Error('Схема слишком большая для PNG');
 canvas.width=Math.floor(w*factor);canvas.height=Math.floor(h*factor);
 if(!canvas.width||!canvas.height)throw Error('Изображение пустое');
 ctx.fillStyle=getComputedStyle(by('panel')).getPropertyValue('--bg').trim();ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.scale(factor,factor);ctx.translate(margin-left,margin-top);
 // Paint only the known, inert railway primitives. No SVG/image URL,
 // external fonts, HTML rasterizer, or loosened CSP.
 function ink(el,p,strokeFirst=false){
  const s=getComputedStyle(el);ctx.fillStyle=s.fill==='none'?'transparent':s.fill;ctx.strokeStyle=s.stroke==='none'?'transparent':s.stroke;
  ctx.lineWidth=parseFloat(s.strokeWidth)||1;ctx.lineCap=s.strokeLinecap;ctx.lineJoin=s.strokeLinejoin;ctx.setLineDash(s.strokeDasharray==='none'?[]:s.strokeDasharray.split(/[,\s]+/).map(parseFloat).filter(Number.isFinite));
  const fill=()=>{if(s.fill!=='none')ctx.fill(p);},stroke=()=>{if(s.stroke!=='none')ctx.stroke(p);};
  if(strokeFirst){stroke();fill();}else{fill();stroke();}
 }
 function text(el){
  const s=textStyle(el);ctx.fillStyle=s.fill;ctx.strokeStyle=s.stroke==='none'?'transparent':s.stroke;ctx.lineWidth=parseFloat(s.strokeWidth)||1;
  const x=Number(el.getAttribute('x')),y=Number(el.getAttribute('y'));
  if(s.stroke!=='none')ctx.strokeText(el.textContent,x,y);ctx.fillText(el.textContent,x,y);
 }
 for(const group of world.querySelectorAll('.edge,.node')){
  ctx.save();
  if(group.classList.contains('node'))ctx.translate(Number(group.dataset.x),Number(group.dataset.y));
  for(const el of group.children){
   if(el.classList.contains('hit'))continue;
   const n=key=>Number(el.getAttribute(key));
   if(el.tagName==='path')ink(el,new Path2D(el.getAttribute('d')));
   else if(el.tagName==='rect'){const p=new Path2D();p.roundRect(n('x'),n('y'),n('width'),n('height'),n('rx'));ink(el,p);}
   else if(el.tagName==='circle'){const p=new Path2D();p.arc(n('cx'),n('cy'),n('r'),0,2*Math.PI);ink(el,p);}
   else if(el.tagName==='text')text(el);
  }
  ctx.restore();
 }
 return canvas;
}
return {show,zoom,fit,exportCanvas,setWitness,reset:()=>zoom(1/scale),getScale:()=>scale,valid:()=>!!graph};
};
