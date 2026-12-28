'use strict';
// Shared deterministic rasterization of the two local railway SVG maps.
// Never load or serialize arbitrary SVG/HTML, links, images or scripts.
window.RailwayRaster=(()=>{
 const rasterScale=(w,h)=>Math.floor(10000*Math.min(1,8192/w,8192/h,Math.sqrt(24000000/(w*h))))/10000;
 function exportCanvas(world,background){
  const {polyline}=window.RailwayLayout,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),margin=world.querySelector(':scope > .rp-background')?0:24,items=[];
  function walk(parent,x,y){
   for(const el of parent.children){
    if(el.classList.contains('hit')||getComputedStyle(el).display==='none')continue;
    if(el.tagName==='g'){
     // Only our locally rendered translate groups are accepted; ignore
     // the root viewport pan/zoom and no other SVG transform is evaluated.
     const tr=el.getAttribute('transform');let dx=0,dy=0;
     if(tr){const m=/^translate\((-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\)$/.exec(tr);if(!m)throw Error('Неизвестное преобразование схемы');dx=+m[1];dy=+m[2];}
     walk(el,x+dx,y+dy);
    }else if(['path','rect','circle','text'].includes(el.tagName))items.push({el,x,y});
   }
  }
  walk(world,0,0);
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  const include=(x,y)=>{left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);};
  const textStyle=el=>{const s=getComputedStyle(el);ctx.font=s.fontSize+' '+s.fontFamily;ctx.textAlign=el.getAttribute('text-anchor')==='middle'?'center':'left';ctx.textBaseline='alphabetic';if('letterSpacing' in ctx)ctx.letterSpacing=s.letterSpacing==='normal'?'0px':s.letterSpacing;return s;};
  for(const {el,x,y} of items){
   if(el.closest('.railway-icon')||el.closest('.rp-train'))continue; // glyphs stay inside a station
   const n=k=>Number(el.getAttribute(k));
   if(el.tagName==='path')for(const [px,py] of polyline(el.getAttribute('d')))include(x+px,y+py);
   else if(el.tagName==='rect'){include(x+n('x'),y+n('y'));include(x+n('x')+n('width'),y+n('y')+n('height'));}
   else if(el.tagName==='circle'){include(x+n('cx')-n('r'),y+n('cy')-n('r'));include(x+n('cx')+n('r'),y+n('cy')+n('r'));}
   else if(el.tagName==='text'){
    const style=textStyle(el),m=ctx.measureText(el.textContent),size=parseFloat(style.fontSize)||12;
    const tx=x+n('x'),ty=y+n('y'),ml=m.actualBoundingBoxLeft??(ctx.textAlign==='center'?m.width/2:0),mr=m.actualBoundingBoxRight??(ctx.textAlign==='center'?m.width/2:m.width);
    include(tx-ml,ty-(m.actualBoundingBoxAscent??size));include(tx+mr,ty+(m.actualBoundingBoxDescent??size/3));
   }
  }
  if(margin===0){const box=world.viewBox.baseVal;left=box.x;top=box.y;right=box.x+box.width;bottom=box.y+box.height;}
  const w=Math.ceil(right-left+2*margin),h=Math.ceil(bottom-top+2*margin),factor=rasterScale(w,h);
  if(!(w>0&&h>0&&factor>0))throw Error('Схема слишком большая для PNG');
  canvas.width=Math.floor(w*factor);canvas.height=Math.floor(h*factor);
  if(!canvas.width||!canvas.height)throw Error('Изображение пустое');
  ctx.fillStyle=background;ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.scale(factor,factor);ctx.translate(margin-left,margin-top);
  function ink(el,p){
   const s=getComputedStyle(el);ctx.fillStyle=s.fill==='none'?'transparent':s.fill;ctx.strokeStyle=s.stroke==='none'?'transparent':s.stroke;
   ctx.lineWidth=parseFloat(s.strokeWidth)||1;ctx.lineCap=s.strokeLinecap;ctx.lineJoin=s.strokeLinejoin;ctx.setLineDash(s.strokeDasharray==='none'?[]:s.strokeDasharray.split(/[,\s]+/).map(parseFloat).filter(Number.isFinite));
   if(s.fill!=='none')ctx.fill(p);if(s.stroke!=='none')ctx.stroke(p);
  }
  function text(el){
   const s=textStyle(el);ctx.fillStyle=s.fill;ctx.strokeStyle=s.stroke==='none'?'transparent':s.stroke;ctx.lineWidth=parseFloat(s.strokeWidth)||1;
   const x=Number(el.getAttribute('x')),y=Number(el.getAttribute('y'));
   if(s.stroke!=='none')ctx.strokeText(el.textContent,x,y);ctx.fillText(el.textContent,x,y);
  }
  for(const {el,x,y} of items){
   ctx.save();ctx.translate(x,y);const n=k=>Number(el.getAttribute(k));
   if(el.tagName==='path')ink(el,new Path2D(el.getAttribute('d')));
   else if(el.tagName==='rect'){const p=new Path2D();p.roundRect(n('x'),n('y'),n('width'),n('height'),n('rx'));ink(el,p);}
   else if(el.tagName==='circle'){const p=new Path2D();p.arc(n('cx'),n('cy'),n('r'),0,2*Math.PI);ink(el,p);}
   else if(el.tagName==='text')text(el);
   ctx.restore();
  }
  return canvas;
 }
 return Object.freeze({rasterScale,exportCanvas});
})();
