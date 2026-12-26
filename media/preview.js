'use strict';
(() => {
  const api = acquireVsCodeApi();
  const byId = id => document.getElementById(id);
  const area = byId('area'), message = byId('message'), status = byId('status'), title = byId('title');
  const warning = byId('warning'), notes = byId('notes'), notesBody = byId('notes-body');
  let notesData, hoveredId, viewMode='diagram', themeMode='auto', valid=false;
  let sourceText, renderedError=true;
  const sourceView=byId('source-text'), themeSelect=byId('theme');
  const controls = ['minus','reset','plus','home'].map(byId);
  let widget, current, pending, renderedRevision = -1, running = false, layoutDirty = false, zoom = 10000;
  const palette = {
    light:{background:'#f5f6f8',iconBack:'#ffffff',iconBorder:'#53677b',color:'#172b3a',backText:'#172b3a',lineColor:'#33495b',
      branch:['#e2e8f0','#516578'],decision:['#fff0b8','#956400'],loop:['#eee4ff','#7554a8'],call:['#d8f5ee','#287d67'],wait:['#fce0eb','#995576']},
    dark:{background:'#20252c',iconBack:'#303944',iconBorder:'#9baabb',color:'#f4f6fa',backText:'#f4f6fa',lineColor:'#c0cedb',
      branch:['#364659','#9baebb'],decision:['#665216','#f0cf6b'],loop:['#4a356d','#c7a6ff'],call:['#1c5148','#80d9c0'],wait:['#65384d','#eea8cb']}
  };
  const colorGroups={branch:['header','end','branch','address'],decision:['question','select','case'],
    loop:['loopbegin','loopend','arrow-loop'],call:['insertion'],wait:['timer','pause','duration','process','parbegin','parend']};
  function semanticTheme(mode) {
    const p=palette[mode],icons={};
    for (const [group,types] of Object.entries(colorGroups)) {
      const [iconBack,iconBorder]=p[group];
      for (const type of types) icons[type]={iconBack,iconBorder,internalLine:iconBorder,color:p.color};
    }
    const {background,iconBack,iconBorder,color,backText,lineColor}=p;
    return {background,iconBack,iconBorder,color,backText,lines:lineColor,internalLine:lineColor,lineWidth:1,icons};
  }
  function effectiveTheme() {
    if(themeMode!=='auto')return themeMode;
    if(document.body.classList.contains('vscode-high-contrast-light')||document.body.classList.contains('vscode-light'))return 'light';
    if(document.body.classList.contains('vscode-dark')||document.body.classList.contains('vscode-high-contrast'))return 'dark';
    return matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  }
  const config = {
    canSelect:false, allowResize:false, canvasIcons:true, textFormat:'plain',
    yes:'Да', no:'Нет', end:'Конец', exit:'Выход', branch:'Ветка',
    startEditContent(){}, showContextMenu(){},
    getCursorForItem(primitive){hoveredId=primitive?.type==='header'?null:primitive?.id;return 'grab';},
    onZoomChanged(value){zoom=value; byId('reset').textContent=Math.round(value/100)+'%';},
    theme:semanticTheme(effectiveTheme())
  };
  const setStatus = value => { status.textContent = value; };
  const enable = value => { valid=value; for (const b of controls) b.disabled = !valid || viewMode!=='diagram'; };
  function updateView() {
    const json=viewMode==='json';
    area.classList.toggle('not-visible',json);
    area.setAttribute('aria-hidden',String(json));
    sourceView.hidden=!json;
    const text=typeof sourceText==='string'?sourceText:'Исходный текст недоступен.';
    if(sourceView.textContent!==text)sourceView.textContent=text;
    message.hidden=json || !renderedError;
    byId('diagram-view').setAttribute('aria-pressed',String(!json));
    byId('json-view').setAttribute('aria-pressed',String(json));
    enable(valid);
  }
  function applyTheme() {
    const mode=effectiveTheme();
    if(area.dataset.theme===mode)return;
    config.theme=semanticTheme(mode);
    area.dataset.theme=mode;
    document.body.dataset.diagramTheme=mode;
    resize();
  }
  const noEdit = {stop(){},pushEdit(){}};
  function updateNotes(preview,items={}) {
    notesData=preview;
    hoveredId=undefined;
    area.removeAttribute('title');
    warning.textContent=(preview?.warnings||[]).join('\n');
    warning.hidden=!warning.textContent;
    notesBody.replaceChildren();
    if (preview?.description) {
      const paragraph=document.createElement('p');
      paragraph.textContent=preview.description;
      notesBody.append(paragraph);
    }
    for (const [id,hint] of Object.entries(preview?.hints||{})) {
      const row=document.createElement('p'), label=document.createElement('strong');
      label.textContent=(items[id]?.content||id)+': ';
      row.append(label,document.createTextNode(hint));
      notesBody.append(row);
    }
    notes.hidden=!notesBody.childElementCount;
    if (notes.hidden) notes.open=false;
  }
  const errorView = reason => {
    area.replaceChildren(); widget = undefined; current = undefined; updateNotes();
    title.textContent = 'Схема ДРАКОН';
    message.textContent = 'Схема не может быть показана.\n' + reason + '\nИсправьте исходный файл и сохраните его.';
    renderedError=true; setStatus('Ошибка'); enable(false); updateView();
  };
  function measure() {
    const rect=area.getBoundingClientRect();
    return [Math.max(1,Math.floor(rect.width)),Math.max(1,Math.floor(rect.height))];
  }
  function resize() {
    if (running) {layoutDirty=true;return;}
    if (!widget || !current) return;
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
        sourceText=typeof doc.sourceText==='string'?doc.sourceText:undefined;
        updateView();
        if (doc.error) { errorView(doc.error); continue; }
        try {
          const initial = !widget;
          if (initial) {
            widget = createDrakonWidget();
            area.replaceChildren(widget.render(...measure(),config));
          }
          const {preview,...diagram}=doc.diagram;
          await widget.setDiagram('preview',diagram,noEdit,false);
          current = diagram;
          updateNotes(preview,diagram.items);
          title.textContent = doc.diagram.name;
          renderedError=false;
          enable(true); updateView();
          if (initial) { widget.setZoom(zoom); widget.goHome(); }
          byId('reset').textContent=Math.round(widget.getZoom()/100)+'%';
          setStatus(Object.keys(doc.diagram.items).length+' иконок');
        } catch(e) { errorView(e.message); }
      }
    } finally { running=false; if(layoutDirty){layoutDirty=false;resize();} }
  }
  enable(false);
  applyTheme(); updateView();
  for(const [id,mode] of [['diagram-view','diagram'],['json-view','json']])byId(id).addEventListener('click',()=>{viewMode=mode;updateView();});
  themeSelect.addEventListener('change',()=>{themeMode=themeSelect.value;applyTheme();});
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme);
  new MutationObserver(applyTheme).observe(document.body,{attributes:true,attributeFilter:['class']});
  byId('minus').addEventListener('click',()=>updateZoom(Math.round(zoom/1.25)));
  byId('plus').addEventListener('click',()=>updateZoom(Math.round(zoom*1.25)));
  byId('reset').addEventListener('click',()=>updateZoom(10000));
  byId('home').addEventListener('click',()=>widget?.goHome());
  // Defensive link interception: the model never contains active links, and
  // neither source text nor vendor controls can navigate outside the preview.
  document.addEventListener('click',event=>{
    if (event.target.closest?.('a')) {event.preventDefault();event.stopPropagation();}
  },true);
  // Hover notes are plain strings, never HTML or active links. The details
  // panel above the canvas is also available to keyboard-only users.
  area.addEventListener('pointermove',()=>{hoveredId=undefined;},true);
  area.addEventListener('pointermove',()=>{
    const text=hoveredId===undefined?'':hoveredId===null?notesData?.description:notesData?.hints?.[hoveredId];
    area.title=typeof text==='string'?text:'';
  });
  area.addEventListener('pointerleave',()=>{area.removeAttribute('title');hoveredId=undefined;});
  new ResizeObserver(resize).observe(area);
  window.addEventListener('message',event=>{
    const doc=event.data;
    if (doc?.type!=='document' || !Number.isSafeInteger(doc.revision) || doc.revision<=renderedRevision ||
        pending && doc.revision<=pending.revision) return;
    pending=doc; void renderLatest();
  });
  api.postMessage({type:'ready'});
})();
