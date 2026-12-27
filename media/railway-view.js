'use strict';
// MIT renderer adapted to the common preview toolbar and location controller.
window.createRailwayView=function({onNavigate,onBack,onZoomChanged}){
const by=id=>document.getElementById('railway-'+id),svg=by('svg'),world=by('world'),ns='http://www.w3.org/2000/svg';
let graph,scale=1,x=0,y=0,extent={w:1,h:1},drag=null,location=null,wrapped=false,optimized=false,autoView='fit',selected=null,lastWidth=0,resizeFrame=0;
const {layout,route,optimize,W,H}=window.RailwayLayout;
function element(tag,attrs={},label){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label!==undefined)e.textContent=label;return e;}
function update(){world.setAttribute('transform','translate('+x+' '+y+') scale('+scale+')');onZoomChanged(scale);}
function fit(){autoView='fit';const r=svg.getBoundingClientRect();scale=Math.max(.08,Math.min(1,Math.min((r.width-30)/extent.w,(r.height-30)/extent.h)));x=(r.width-extent.w*scale)/2;y=(r.height-extent.h*scale)/2;update();}
function fitWidth(){autoView='wrap';const r=svg.getBoundingClientRect();scale=Math.max(.08,Math.min(1,(r.width-30)/extent.w));x=(r.width-extent.w*scale)/2;y=18;update();}
function zoom(f,cx,cy){autoView='manual';const r=svg.getBoundingClientRect(),px=cx??r.width/2,py=cy??r.height/2,old=scale;scale=Math.min(4,Math.max(.08,scale*f));x=px-(px-x)*scale/old;y=py-(py-y)*scale/old;update();}
function select(e,title,lines){selected={kind:e.dataset.kind,id:e.dataset.id,key:e.dataset.semanticKey};world.querySelectorAll('.selected').forEach(n=>n.classList.remove('selected'));e.classList.add('selected');by('selection').textContent=title;by('details').textContent=lines.filter(Boolean).join('\n');by('calls').replaceChildren();}
function bind(e,action){e.setAttribute('tabindex','0');e.setAttribute('role','button');e.addEventListener('click',ev=>{ev.stopPropagation();action()});e.addEventListener('keydown',ev=>{if(['Enter',' '].includes(ev.key)){ev.preventDefault();action()}});}
function render(g,preserve=false){
 const previous=preserve?selected:null;selected=null;graph=g;world.replaceChildren();by('title').textContent=(location?.trail?.length?location.trail.join(' / ')+' · ':'')+g.title;by('back').hidden=!location?.hasParent;by('calls').replaceChildren();by('summary').textContent=(g.profile==='modes'?'Управляющие состояния':'Структурный поток')+'\n'+g.nodes.length+' узлов · '+g.edges.length+' связей\n'+g.note;by('selection').textContent='Выберите станцию или рельсы';by('details').textContent='';
 const width=svg.getBoundingClientRect().width,result=optimized?optimize(g,width,wrapped):null;
 const geometry=result?result.geometry:layout(g,width,wrapped),p=geometry.positions;
 by('optimize').disabled=false;by('optimize').textContent=optimized?'Исходный вид':'Оптимизировать';by('optimize').setAttribute('aria-pressed',String(optimized));
 svg.dataset.optimized=String(optimized);
 if(result){
  if(result.reason==='limit')by('summary').textContent+='\nОптимизация: превышен предел 100 узлов / 120 связей.';
  else by('summary').textContent+='\nПересечения: '+result.before.crossings+' → '+result.after.crossings+(result.reason==='improved'?'':result.before.crossings===0?' · уже без пересечений':' · лучший вариант не найден');
 }
 extent=geometry.extent;lastWidth=svg.getBoundingClientRect().width;
 by('wrap').disabled=false;by('wrap').textContent=wrapped?'Выпрямить':'Змейка';by('wrap').setAttribute('aria-pressed',String(wrapped));
 svg.dataset.wrapped=String(wrapped);svg.dataset.columns=String(geometry.columns);svg.dataset.bands=String(geometry.bands);
 if(wrapped)by('summary').textContent+='\nЗмейка: '+geometry.bands+' ряд(ов)';
 for(const [i,e] of g.edges.entries()){
  const a=p.get(e.from),b=p.get(e.to);if(!a||!b)continue;const group=element('g',{class:'edge','aria-label':e.from+' → '+e.to+' '+e.label});
  const {d,labelX,labelY}=route(a,b,i,geometry,wrapped);
  group.dataset.kind='edge';group.dataset.id=String(i);group.dataset.semanticKey=JSON.stringify([e.from,e.to,e.label,e.steps]);group.dataset.from=e.from;group.dataset.to=e.to;
  group.append(element('path',{d,class:'track'}),element('path',{d,class:'hit'}));
  if(e.label){const shown=e.label.includes(' — ')?e.label.split(' — ').at(-1):e.label;group.append(element('text',{x:labelX,y:labelY,'text-anchor':'middle'},shown.length>15?shown.slice(0,14)+'…':shown));}
  bind(group,()=>select(group,'Переход: '+(g.nodes.find(n=>n.id===e.from)?.label||e.from)+' → '+(g.nodes.find(n=>n.id===e.to)?.label||e.to),[e.label,...e.steps]));world.append(group);
 }
 for(const n of g.nodes){const a=p.get(n.id),group=element('g',{class:'node '+n.kind,transform:'translate('+a.x+' '+a.y+')','aria-label':n.label});group.dataset.kind='node';group.dataset.id=n.id;group.dataset.rank=a.rank;group.dataset.band=a.band;group.dataset.x=a.x;group.dataset.y=a.y;
 group.append(element('rect',{width:W,height:H,rx:8}),element('circle',{cx:14,cy:26,r:6}),element('text',{x:28,y:23},n.label.length>21?n.label.slice(0,20)+'…':n.label),element('text',{x:28,y:39,class:'kind'},(g.entry.includes(n.id)?'START · ':n.calls.length?'CALL · ':'')+n.kind.toUpperCase()));
 bind(group,()=>{select(group,n.label,[...n.details,...n.calls.map(s=>'Вставка: '+s)]);for(const label of n.calls){const links=location?.calls?.filter(c=>c.label===label&&!c.error)||[];for(const link of links){const b=document.createElement('button');b.textContent='Открыть '+link.machine+' →'+(links.length>1?' · вставка '+link.id:'');b.onclick=()=>onNavigate(link.id);by('calls').append(b);}}});world.append(group);}
 if(previous){const candidate=[...world.querySelectorAll('.node,.edge')].find(el=>el.dataset.kind===previous.kind&&(previous.kind==='edge'?el.dataset.semanticKey===previous.key:el.dataset.id===previous.id));if(candidate)candidate.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
 if(!preserve){if(wrapped)fitWidth();else fit();}else if(autoView==='wrap')fitWidth();else if(autoView==='fit')fit();else update();
}
by('optimize').onclick=()=>{if(!graph)return;optimized=!optimized;render(graph,true);};
by('wrap').onclick=()=>{if(!graph)return;wrapped=!wrapped;autoView=wrapped?'wrap':'fit';render(graph,true);};
new ResizeObserver(()=>{if(!graph||!wrapped||!svg.getBoundingClientRect().width)return;const w=svg.getBoundingClientRect().width;if(Math.abs(w-lastWidth)<1)return;cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{if(graph&&wrapped)render(graph,true);});}).observe(svg);
by('back').onclick=onBack;
svg.addEventListener('wheel',e=>{e.preventDefault();const r=svg.getBoundingClientRect();zoom(e.deltaY<0?1.15:.87,e.clientX-r.left,e.clientY-r.top)},{passive:false});
svg.addEventListener('pointerdown',e=>{if(e.target.closest('.node,.edge'))return;autoView='manual';drag={px:e.clientX,py:e.clientY,x,y};svg.setPointerCapture(e.pointerId)});
svg.addEventListener('pointermove',e=>{if(drag){x=drag.x+e.clientX-drag.px;y=drag.y+e.clientY-drag.py;update()}});
for(const type of ['pointerup','pointercancel'])svg.addEventListener(type,()=>{drag=null});
function show(g,next,error){
 const same=location?.key===next?.key,unchanged=graph===g&&same;
 location=next;
 by('error').hidden=!error;by('error').textContent=error||'';
 if(!g||error){graph=null;selected=null;world.replaceChildren();by('calls').replaceChildren();by('summary').textContent='';by('title').textContent='Железная дорога';by('back').hidden=!location?.hasParent;by('wrap').disabled=true;by('optimize').disabled=true;return false;}
 if(!unchanged)render(g,same);
 else if(Math.abs(svg.getBoundingClientRect().width-lastWidth)>1&&wrapped)render(g,true);
 else update();
 return true;
}
return {show,zoom,fit,reset:()=>zoom(1/scale),getScale:()=>scale,valid:()=>!!graph};
};
