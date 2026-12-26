'use strict';
(() => {
  const api = acquireVsCodeApi();
  const byId = id => document.getElementById(id);
  const area = byId('area'), message = byId('message'), status = byId('status'), title = byId('title');
  const controls = ['minus','reset','plus','home'].map(byId);
  let widget, current, pending, renderedRevision = -1, running = false, zoom = 10000;
  const config = {
    canSelect:false, allowResize:false, canvasIcons:true, textFormat:'plain',
    yes:'Да', no:'Нет', end:'Конец', exit:'Выход', branch:'Ветка',
    startEditContent(){}, showContextMenu(){},
    onZoomChanged(value){zoom=value; byId('reset').textContent=Math.round(value/100)+'%';},
    theme:{background:'#f5f6f8', iconBack:'#fff', iconBorder:'#495a6c', color:'#172b3a',
      backText:'#172b3a', lineColor:'#33495b', lineWidth:1}
  };
  const setStatus = value => { status.textContent = value; };
  const enable = value => { for (const b of controls) b.disabled = !value; };
  const noEdit = {stop(){},pushEdit(){}};
  const errorView = reason => {
    area.replaceChildren(); widget = undefined; current = undefined;
    title.textContent = 'Схема ДРАКОН';
    message.textContent = 'Схема не может быть показана.\n' + reason + '\nИсправьте исходный файл и сохраните его.';
    message.hidden = false; setStatus('Ошибка'); enable(false);
  };
  function measure() {
    const rect=area.getBoundingClientRect();
    return [Math.max(1,Math.floor(rect.width)),Math.max(1,Math.floor(rect.height))];
  }
  function resize() {
    if (!widget || !current || running) return;
    try { area.replaceChildren(widget.render(...measure(),config)); widget.redraw(); }
    catch(error){errorView(error.message);}
  }
  function updateZoom(value) {
    if (!widget || !current) return;
    zoom=Math.max(2500,Math.min(40000,value)); widget.setZoom(zoom);
    byId('reset').textContent=Math.round(zoom/100)+'%';
  }
  async function renderLatest() {
    if (running) return;
    running = true;
    try {
      while (pending) {
        const doc = pending; pending = undefined;
        if (doc.revision <= renderedRevision) continue;
        renderedRevision = doc.revision;
        if (doc.error) { errorView(doc.error); continue; }
        try {
          const initial = !widget;
          if (initial) {
            widget = createDrakonWidget();
            area.replaceChildren(widget.render(...measure(),config));
          }
          await widget.setDiagram('preview',doc.diagram,noEdit,false);
          current = doc.diagram;
          title.textContent = doc.diagram.name;
          message.hidden=true;
          enable(true);
          if (initial) { widget.setZoom(zoom); widget.goHome(); }
          byId('reset').textContent=Math.round(widget.getZoom()/100)+'%';
          setStatus(Object.keys(doc.diagram.items).length+' иконок');
        } catch(e) { errorView(e.message); }
      }
    } finally { running=false; }
  }
  enable(false);
  byId('minus').addEventListener('click',()=>updateZoom(Math.round(zoom/1.25)));
  byId('plus').addEventListener('click',()=>updateZoom(Math.round(zoom*1.25)));
  byId('reset').addEventListener('click',()=>updateZoom(10000));
  byId('home').addEventListener('click',()=>widget?.goHome());
  // Defensive link interception: the model never contains active links, and
  // neither source text nor vendor controls can navigate outside the preview.
  document.addEventListener('click',event=>{
    if (event.target.closest?.('a')) {event.preventDefault();event.stopPropagation();}
  },true);
  new ResizeObserver(resize).observe(area);
  window.addEventListener('message',event=>{
    const doc=event.data;
    if (doc?.type!=='document' || !Number.isSafeInteger(doc.revision) || doc.revision<=renderedRevision ||
        pending && doc.revision<=pending.revision) return;
    pending=doc; void renderLatest();
  });
  api.postMessage({type:'ready'});
})();
