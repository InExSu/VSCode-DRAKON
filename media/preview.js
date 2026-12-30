'use strict';
(() => {
  const api = acquireVsCodeApi();
  const byId = id => document.getElementById(id);
  const area = byId('area'), message = byId('message'), status = byId('status'), title = byId('title');
  const warning = byId('warning'), notes = byId('notes'), notesBody = byId('notes-body');
  let notesData, hoveredId, viewMode='diagram', themeMode='auto', valid=false;
  let sourceText, renderedError=true,rootGraph,rootRailwayError,rootError,dsl=false,focus=[];
  const hierarchyArea=byId('hierarchy');
  let hierarchy, rootToggles=new Map(),childWidgets=new Map(),hierarchyDirty=true;
  const expanded=new Set();
  const foldStates=new Map(),foldAll=byId('fold-all'),foldList=byId('fold-list'),foldButtons=byId('fold-buttons');
  const foldKey=path=>JSON.stringify(path);
  const sourceView=byId('source-text'), themeSelect=byId('theme');
  const controls = ['minus','reset','plus','fit-view','home'].map(byId);
  let widget, current, pending, renderedRevision = -1, running = false, layoutDirty = false, zoom = 10000;
  const pngButton=byId('save-png'),openSourceButton=byId('open-native-source'),readyWidgets=new WeakSet();let exporting=false,pngWidget,pngRequestId=0;
  pngButton.dataset.exportId='0';pngButton.dataset.exportState='idle';
  // Bound raster allocation; large maps are scaled to fit, never cropped.
  const {rasterScale}=window.RailwayRaster;
  function updateExportButton(){openSourceButton.hidden=dsl;openSourceButton.disabled=running||renderedRevision<0||dsl;const target=focusedWidget();pngButton.disabled=exporting||running||(viewMode==='railway'?!railway.valid():viewMode!=='diagram'||!valid||!target||!readyWidgets.has(target));}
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
    canSelect:false, allowResize:false, canvasIcons:true, textFormat:'plain', compactSkewers:true,stateColors:true,
    yes:'Да', no:'Нет', end:'Конец', exit:'Выход', branch:'Ветка',
    startEditContent(){}, showContextMenu(){},
    getCursorForItem(primitive){hoveredId=primitive?.type==='header'?null:primitive?.id;return foldClickable([],current,primitive)||rootToggles.has(String(primitive?.id))?'pointer':'grab';},
    onItemClick(primitive){if(foldClickable([],current,primitive))void changeFold([],current,String(primitive.id));else rootToggles.get(String(primitive?.id))?.();},
    onZoomChanged(value){zoom=value;if(viewMode==='diagram'&&!focus.length)byId('reset').textContent=Math.round(value/100)+'%';},
    theme:semanticTheme(effectiveTheme())
  };
  const setStatus = value => { status.textContent = value; };
  const logicModel=byId('logic-model');
  const logicButton=byId('logic-analysis'),logicPanel=byId('logic-panel'),logicSummary=byId('logic-summary'),logicFindings=byId('logic-findings'),logicLimits=byId('logic-limit-list');
  let logicOpen=false,logicKey,logicRequest=0,logicMachine=null;
  const wBound=byId('conformance-bound'),wGenerate=byId('conformance-generate'),wCompare=byId('conformance-compare'),wStatus=byId('conformance-status'),wDetails=byId('conformance-details'),wRoute=byId('conformance-route');
  let wRequest=0,wReady=false,wBusy=false,wWitness=null;
  function wControls(){wBound.disabled=!wReady||wBusy;const n=Number(wBound.value);wGenerate.disabled=!wReady||wBusy||!wBound.value||!Number.isInteger(n)||n<1||n>64;wCompare.disabled=wGenerate.disabled;}
  function wReset(reason='Нет проверенной конечной модели.'){wRequest++;wReady=false;wBusy=false;wWitness=null;wRoute.hidden=true;wDetails.hidden=true;wDetails.textContent='';wStatus.textContent=reason;wControls();}
  wBound.addEventListener('input',wControls);
  function wSend(type){if(type==='conformanceGenerate'?wGenerate.disabled:wCompare.disabled)return;
    wBusy=true;wRoute.hidden=true;wWitness=null;wDetails.hidden=true;
    wStatus.textContent=type==='conformanceGenerate'?'Строю полный набор тестов…':'Сравниваю наблюдения…';wControls();
    const m={type,requestId:++wRequest,revision:renderedRevision,machine:logicMachine};
    m.maxStates=Number(wBound.value);
    api.postMessage(m);
  }
  wGenerate.onclick=()=>wSend('conformanceGenerate');wCompare.onclick=()=>wSend('conformanceCompare');
  wRoute.onclick=()=>{if(!wWitness)return;viewMode='railway';updateView();if(railway.setWitness(wWitness)){toggleLogic(false);railway.fit();}};
  function wResult(result){
    wBusy=false;wStatus.textContent=result.reason||'Нет результата.';
    if(result.status==='saved'){wStatus.textContent+=' Тестов: '+result.cases+', шагов: '+result.totalSteps+'.';wDetails.hidden=false;wDetails.textContent=JSON.stringify(result.variants,null,2);}
    if(result.status==='matched')wStatus.textContent+=' Тестов: '+result.cases+'.';
    if(result.status==='mismatch'){wWitness=result.witness;wRoute.hidden=!wWitness;wDetails.hidden=false;wDetails.textContent=JSON.stringify({test:result.caseId,input:result.input,step:result.step,expected:result.expected,actual:result.actual},null,2);}
    wControls();
  }
  function refreshLogic(loc){
    logicButton.disabled=renderedRevision<0||loc.graph?.profile==='diagnostic';
    if(logicButton.disabled&&logicOpen){logicOpen=false;logicPanel.hidden=true;logicButton.setAttribute('aria-pressed','false');}
    if(!logicOpen||logicButton.disabled)return;
    const key=JSON.stringify([renderedRevision,loc.key]);if(key===logicKey)return;
    logicKey=key;logicMachine=loc.path.length?loc.trail.at(-1):null;wReset('Проверяю конечную модель…');
    byId('logic-title').textContent='Анализ логики'+(loc.trail.length?' · '+loc.trail.join(' / '):'');
    logicPanel.dataset.state='loading';logicSummary.textContent='Проверяю текущую схему…';
    logicFindings.replaceChildren();logicLimits.replaceChildren();logicModel.replaceChildren();
    api.postMessage({type:'analyzeLogic',requestId:++logicRequest,revision:renderedRevision,machine:logicMachine});
  }
  function showLogic(report){
    logicPanel.dataset.state=report.status;
    const status={complete:'Проверки в поддерживаемых пределах завершены.',partial:'Частичная проверка: есть непроверенные свойства.',unsupported:'Эта схема пока не поддерживается анализатором.'}[report.status]||'Анализ не завершён.';
    const profile={modes:'Управляющие состояния',flow:'Явные связи иконок','flow-fallback':'Только структура иконок (модель состояний неполна)'}[report.profile]||'';
    logicSummary.textContent=status+(profile?' '+profile+'. Узлы: '+report.nodeCount+', переходы: '+report.edgeCount+'. Начало: '+(report.entry??'не подтверждено')+'.':'');
    showModel(report.modelCheck);
    wReady=report.modelCheck?.status==='complete';wStatus.textContent=wReady?'Укажите доказанную верхнюю границу состояний реализации.':'Тесты W доступны только для полностью проверенной конечной модели.';wControls();
    const groups=[['structural','Структурные факты'],['warning','Предупреждения'],['unknown','Не проверено'],['info','Наблюдения']];
    logicFindings.replaceChildren();
    const findings=Array.isArray(report.findings)?report.findings:[];
    if(report.status!=='unsupported'&&!findings.some(f=>f.level==='structural'||f.level==='warning')){
      const p=document.createElement('p');p.textContent='Структурных замечаний и предупреждений в пределах выполненных проверок нет. Это не доказательство корректности.';logicFindings.append(p);
    }
    for(const [level,label] of groups){
      const records=findings.filter(f=>f.level===level);if(!records.length)continue;
      const section=document.createElement('section'),heading=document.createElement('h3');heading.textContent=label+' ('+records.length+')';section.dataset.level=level;section.append(heading);
      for(const f of records){
        const item=document.createElement('article'),text=document.createElement('p');text.textContent=f.text;item.dataset.code=f.code;item.append(text);
        if(f.refs?.length){const refs=document.createElement('small');refs.textContent='Источник: '+f.refs.join(' • ')+(f.omittedRefs?' • ещё '+f.omittedRefs:'');item.append(refs);}
        section.append(item);
      }
      logicFindings.append(section);
    }
    if(report.omitted){const p=document.createElement('p');p.textContent='Не показано замечаний из-за лимита: '+report.omitted;logicFindings.append(p);}
    logicLimits.replaceChildren();for(const text of report.limitations||[]){const li=document.createElement('li');li.textContent=text;logicLimits.append(li);}
  }
  function showModel(result){
    logicModel.replaceChildren();logicModel.dataset.state=result?.status||'unknown';
    const h=document.createElement('h3');h.textContent='Model checking · конечная модель';logicModel.append(h);
    const p=document.createElement('p'),labels={complete:'Полный перебор объявленной конечной модели.',counterexample:'Найден проверенный контрпример.',incomplete:'Перебор неполный.',unknown:'Модель не проверена.'};
    p.textContent=(labels[result?.status]||labels.unknown)+' '+(result?.reason||'Нет доступного результата.')+(result?' Найдено конфигураций: '+result.configurations+', завершённых переходов: '+result.transitions+', повторов: '+result.cycles+', терминальных проверок: '+result.terminals+'.':'');logicModel.append(p);
    const limits=document.createElement('small');limits.textContent='Только конечная декларативная модель одного автомата; без исполнения программы и проверки реального завершения.';logicModel.append(limits);
    const w=result?.counterexample;if(result?.status!=='counterexample'||!w?.replayed)return;
    const reason=document.createElement('p');reason.textContent='Нарушение: '+w.error.property+' ('+w.error.kind+'). Состояние: '+w.final.mode;logicModel.append(reason);
    const initial=document.createElement('p');initial.textContent='Начало: '+w.initial.mode+'; входы '+JSON.stringify(w.initial.input)+'; данные '+JSON.stringify(w.initial.data);logicModel.append(initial);
    const list=document.createElement('ol');
    for(const s of w.steps){
      const li=document.createElement('li');li.textContent=s.before.mode+(s.edgeKey?' → '+s.after.mode:' · '+(s.terminal?'итог':'проверка внутри обработчика'))+' · #'+s.sourceId+'; данные '+JSON.stringify(s.after.data);
      for(const z of s.steps){const part=document.createElement('small');part.textContent='#'+z.sourceId+(z.port?'.'+z.port+' = '+String(z.answer):' · set '+JSON.stringify(z.data));li.append(part);}
      list.append(li);
    }
    logicModel.append(list);
    const show=document.createElement('button');show.textContent='Показать контрпример на железной дороге';
    show.onclick=()=>{
      viewMode='railway';updateView();
      if(railway.setWitness(w)){toggleLogic(false);railway.fit();}
      else{const failure=document.createElement('p');failure.textContent='Не удалось однозначно сопоставить маршрут текущей схемы.';logicModel.append(failure);}
    };
    logicModel.append(show);
  }
  function toggleLogic(open){
    logicOpen=open;logicPanel.hidden=!open;logicButton.setAttribute('aria-pressed',String(open));logicKey=undefined;
    if(open){refreshLogic(location());byId('logic-close').focus();}else{logicRequest++;wReset();logicButton.focus();}
  }
  logicButton.addEventListener('click',()=>toggleLogic(!logicOpen));
  byId('logic-close').addEventListener('click',()=>toggleLogic(false));
  logicPanel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();toggleLogic(false);}});

  // Rebind the selected path by actual call label + declared machine when
  // a generator renumbers native insertion IDs. Do not guess ambiguous links.
  function rebindFocus(oldBundle,newBundle,path){
    let oldEntry=oldBundle?.machines?.[oldBundle.root],newEntry=newBundle?.machines?.[newBundle.root],rebased=[];
    for(const id of path){
      const old=oldEntry?.calls?.[id];if(!old||old.error)break;
      const matches=Object.entries(newEntry?.calls||{}).filter(([,c])=>!c.error&&c.label===old.label&&c.machine===old.machine);
      const next=matches.find(([key])=>key===id)||(matches.length===1?matches[0]:undefined);
      if(!next||!newBundle.machines[next[1].machine])break;
      rebased.push(next[0]);oldEntry=oldBundle.machines[old.machine];newEntry=newBundle.machines[next[1].machine];
    }
    return rebased;
  }
  function location(){
    let machine=hierarchy?.root,entry=hierarchy?.machines?.[machine],trail=machine?[machine]:[],path=[];
    for(const id of focus){
      const link=entry?.calls?.[id];
      if(!link||link.error||trail.includes(link.machine)||!hierarchy.machines[link.machine]||trail.length>=16)break;
      machine=link.machine;entry=hierarchy.machines[machine];trail.push(machine);path.push(id);
    }
    focus=path;
    const root=!path.length;
    const calls=Object.entries(entry?.calls||{}).filter(([,c])=>c.machine&&!trail.includes(c.machine)&&hierarchy.machines[c.machine]&&trail.length<16).map(([id,c])=>({id,...c}));
    return {key:JSON.stringify([hierarchy?.root||'',...path]),trail,path,hasParent:!root,calls,
      graph:entry?.graph||(root?rootGraph:undefined),error:entry?.railwayError||(root?rootRailwayError||(!rootGraph?rootError:undefined):undefined),
      text:root?sourceText:entry?.sourceText,diagram:root?current:entry?.diagram};
  }
  function foldState(path,diagram){
    if(!diagram)return;
    const key=foldKey(path);let state=foldStates.get(key);
    if(!state||state.source!==diagram){
      state={source:diagram,blocks:window.DrakonFolds.discover(diagram),collapsed:new Set()};
      foldStates.set(key,state);
    }
    return state;
  }
  function foldProjection(path,diagram){
    const state=foldState(path,diagram);
    return state&&window.DrakonFolds.project(diagram,state.blocks,state.collapsed);
  }
  function foldedDiagram(path,diagram,graph){
    const state=foldState(path,diagram);const {preview,...native}=diagram;
    return window.DrakonFolds.project(window.DrakonStateColors.colorize(native,graph),state.blocks,state.collapsed).diagram;
  }
  function foldClickable(path,diagram,primitive){
    const state=foldState(path,diagram);
    return Boolean(state?.blocks.some(b=>b.entry===String(primitive?.id)));
  }
  function updateFoldControls(){
    const loc=location(),state=foldState(loc.path,loc.diagram);
    const available=viewMode==='diagram'&&!dsl&&!renderedError&&Boolean(state?.blocks.length);
    foldAll.hidden=foldList.hidden=!available;foldAll.disabled=running;
    foldButtons.replaceChildren();
    if(!available)return;
    foldAll.textContent=state.collapsed.size?'Развернуть всё':'Свернуть всё';
    const projection=foldProjection(loc.path,loc.diagram);
    byId('fold-summary').textContent='Блоки схемы · '+(state.collapsed.size?state.collapsed.size+' свёрнуто / ':'')+state.blocks.length;
    for(const block of projection.visible){
      const button=document.createElement('button'),closed=state.collapsed.has(block.entry);
      button.id='fold-'+block.entry;button.dataset.block=block.entry;
      button.setAttribute('aria-expanded',String(!closed));button.disabled=running;
      button.textContent=(closed?'⊕ ':'⊖ ')+block.label+' · '+block.nodes.length;
      button.title=(closed?'Развернуть':'Свернуть')+' блок: '+block.label;
      button.addEventListener('click',()=>void changeFold(loc.path,loc.diagram,block.entry));
      foldButtons.append(button);
    }
  }
  async function changeFold(path,diagram,id){
    if(running||renderedError||viewMode!=='diagram'||!diagram)return;
    const state=foldState(path,diagram);if(!state?.blocks.length)return;
    if(id===null){
      if(state.collapsed.size)state.collapsed.clear();
      else for(const b of state.blocks)state.collapsed.add(b.entry);
    }else if(state.collapsed.has(id))state.collapsed.delete(id);
    else state.collapsed.add(id);
    running=true;updateFoldControls();updateExportButton();
    try{
      if(!path.length){
        await widget.setDiagram('preview',foldedDiagram([],current,rootGraph),noEdit,false);
        widget.setZoom(zoom);widget.goHome();widget.redraw();
        const visible=Object.keys(foldProjection([],current).diagram.items).length,total=Object.keys(current.items).length;
        setStatus(visible===total?total+' иконок':visible+' из '+total+' иконок');
      }else renderHierarchy();
    }catch(error){
      // A renderer problem must not destroy the valid original preview.
      state.collapsed.clear();
      if(!path.length)await widget.setDiagram('preview',window.DrakonStateColors.colorize(current,rootGraph),noEdit,false);
      setStatus('Сворачивание недоступно: '+error.message);
    }finally{
      running=false;updateFoldControls();updateExportButton();
      if(layoutDirty){layoutDirty=false;resize();}
      if(pending)void renderLatest();
    }
  }
  foldAll.addEventListener('click',()=>{const loc=location();void changeFold(loc.path,loc.diagram,null);});
  function setFocus(path,scroll=false){
    focus=[...path];const loc=location();
    for(let i=1;i<=loc.path.length;i++){const key=hierarchy.root+'/'+loc.path.slice(0,i).join('/');if(!expanded.has(key))hierarchyDirty=true;expanded.add(key);}
    updateView();
    if(viewMode==='diagram'&&scroll){if(hierarchyDirty)renderHierarchy();scrollFocus();}
  }
  function scrollFocus(){
    if(!focus.length){byId('viewport').scrollTop=0;return;}
    if(focus.length){
      const key=hierarchy.root+'/'+focus.join('/');
      [...hierarchyArea.querySelectorAll('.hierarchy-card')].find(c=>c.dataset.path===key)?.scrollIntoView({block:'nearest'});
    }
  }
  const railZoomLabel=scale=>scale<.01?'<1%':Math.round(scale*100)+'%';
  const railway=createRailwayView({onNavigate:id=>setFocus([...focus,id]),onBack:()=>setFocus(focus.slice(0,-1)),onZoomChanged:scale=>{if(viewMode==='railway')byId('reset').textContent=railZoomLabel(scale);}});
  const petriPanel=byId('petri-conversion-panel'),petriView=createPetriView(petriPanel),petriInput=byId('petri-input');
  let petriKey,petriRequest=0,petriMachine=null,petriSerial=0,petriVariants=[],petriProjection=null,petriDisplayedKey,previousPetriView='diagram';
  const petriButton=byId('petri-view');
  function petriCapability(status,reason){
    const message=status==='ready'?'Открыть проверенную конечную проекцию Петри':status==='loading'?'Проверяю формальный контракт…':'Сеть Петри недоступна: '+(reason||'нет поддерживаемой формальной модели');
    petriButton.disabled=status!=='ready';petriButton.dataset.support=status;petriButton.title=message;byId('petri-control').title=message;byId('petri-support').textContent=message;
  }
  function clearPetriView(){petriView.hide();petriDisplayedKey=undefined;petriVariants=[];byId('petri-input-label').hidden=true;byId('petri-projection-details').hidden=true;}
  function invalidatePetri(){clearPetriView();petriKey=undefined;petriProjection=null;petriCapability('loading');}
  function leaveUnsupportedPetri(){if(viewMode==='petri'){viewMode=previousPetriView==='diagram'&&dsl?'railway':previousPetriView;updateView();}}
  function refreshPetri(loc){
    if(renderedRevision<0){petriCapability('loading');return;}
    if(loc.graph?.profile==='diagnostic'){clearPetriView();petriCapability('unsupported','учебный диагностический граф, не формальная модель');leaveUnsupportedPetri();return;}
    const key=JSON.stringify([renderedRevision,loc.key]);if(petriKey!==key){
      clearPetriView();petriProjection=null;petriKey=key;petriMachine=loc.path.length?loc.trail.at(-1):null;
      petriCapability('loading');
      byId('petri-error').hidden=true;byId('petri-title').textContent='Сеть Петри · преобразование';
      byId('petri-status').textContent='Проверяю формальный контракт...';byId('petri-status').dataset.state='loading';
      api.postMessage({type:'projectPetri',requestId:++petriRequest,revision:renderedRevision,machine:petriMachine});
    }
    if(viewMode!=='petri'){if(petriDisplayedKey!==undefined)clearPetriView();return;}
    if(petriProjection&&petriProjection.status==='ready'&&petriDisplayedKey!==key){petriDisplayedKey=key;showPetriProjection(petriProjection);}
  }
  function choosePetri(){
    const v=petriVariants[Number(petriInput.value)];if(!v)return;
    petriView.load({revision:++petriSerial,source:v.generated});
    byId('petri-projection-details').hidden=false;
    byId('petri-projection-refs').textContent='Одна фишка = одна полная конфигурация; не ресурс.\n'+v.configs.map(c=>c.id+' · '+c.mode+' · вход '+JSON.stringify(c.input)+' · данные '+JSON.stringify(c.data)).join('\n')+'\n\nПереходы: фактические ID исходника\n'+v.steps.map(s=>s.id+' · C'+s.from+' → C'+s.to+' · case #'+s.caseId+' · #'+s.sourceId+' · '+s.ports.map(p=>'#'+p.sourceId+(p.port?'.'+p.port:'')).join(' | ')).join('\n');
  }
  petriInput.onchange=choosePetri;
  function showPetriProjection(p){
    if(p.status!=='ready'||!p.variants?.length)return;
    petriVariants=p.variants;
    petriInput.replaceChildren(...petriVariants.map((v,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=JSON.stringify(v.input);return o;}));
    byId('petri-input-label').hidden=false;petriInput.value='0';choosePetri();
  }
  let lastWitnessLocation;
  const enable = value => { valid=value; for (const b of controls) b.disabled = viewMode==='railway'?!railway.valid():!valid||viewMode!=='diagram'; updateExportButton(); };
  function hasHierarchyContent(){
    const root=hierarchy?.machines?.[hierarchy.root];
    return Boolean(hierarchy?.error||root?.error||Object.keys(root?.calls||{}).length);
  }
  function updateView() {
    // Native JSON already has its real VS Code text editor. Keep the
    // read-only source tab only for optional DSL previews.
    if(!dsl&&viewMode==='json')viewMode='diagram';
    byId('json-view').hidden=!dsl;
    const json=viewMode==='json',rail=viewMode==='railway',petri=viewMode==='petri',diagramView=viewMode==='diagram';
    const loc=location();
    if(lastWitnessLocation!==loc.key){railway.setWitness(null);lastWitnessLocation=loc.key;}
    byId('footer-help').textContent=petri?'Временная проекция формальной модели · исходник не изменяется':rail?'Колесо — масштаб · перетаскивание — панорама · рельсы показывают связи, не симуляцию':json?'Исходный текст — только просмотр':'Колесо — прокрутка · Shift+колесо — по горизонтали · Ctrl+колесо — масштаб · перетаскивание — панорама';
    area.classList.toggle('not-visible',!diagramView);
    area.setAttribute('aria-hidden',String(!diagramView));
    sourceView.hidden=!json;petriPanel.hidden=!petri;themeSelect.closest('label').hidden=petri;
    byId('railway-panel').hidden=!rail;
    byId('location').textContent=loc.trail.join(' / ');
    byId('focus-parent').hidden=!loc.hasParent||rail;byId('home').hidden=rail||petri;
    const text=typeof loc.text==='string'?loc.text:'Исходный текст недоступен.';
    if(sourceView.textContent!==text)sourceView.textContent=text;
    hierarchyArea.hidden=!diagramView||!hasHierarchyContent()||renderedError||dsl;
    byId('viewport').classList.toggle('has-hierarchy',!hierarchyArea.hidden);
    message.hidden=!diagramView||!renderedError;
    warning.hidden=!diagramView||!warning.textContent;
    notes.hidden=!diagramView||!notesBody.childElementCount;
    byId('diagram-view').setAttribute('aria-pressed',String(diagramView));
    byId('railway-view').setAttribute('aria-pressed',String(rail));
    byId('json-view').setAttribute('aria-pressed',String(json));byId('petri-view').setAttribute('aria-pressed',String(petri));
    if(rail){railway.show(loc.graph,loc,loc.error||(!loc.graph?'Железнодорожная проекция недоступна.':undefined));byId('reset').textContent=railZoomLabel(railway.getScale());}
    else byId('reset').textContent=Math.round((focusedWidget()?.getZoom()||zoom)/100)+'%';
    enable(valid);updateFoldControls();refreshLogic(loc);refreshPetri(loc);
  }
  function applyTheme() {
    const mode=effectiveTheme();
    if(area.dataset.theme===mode)return;
    config.theme=semanticTheme(mode);
    area.dataset.theme=mode;
    document.body.dataset.diagramTheme=mode;
    resize(); renderHierarchy();
  }
  const noEdit = {stop(){},pushEdit(){}};
  function renderHierarchy(){
    if(viewMode!=='diagram'){hierarchyDirty=true;return;}
    hierarchyDirty=false;hierarchyArea.replaceChildren();rootToggles=new Map();childWidgets=new Map();updateExportButton();
    if(!hasHierarchyContent()||dsl)return;
    function note(parent,text){const p=document.createElement('p');p.className='hierarchy-note';p.textContent=text;parent.append(p);}
    if(hierarchy.error){note(hierarchyArea,hierarchy.error);return;}
    if(Object.keys(hierarchy.machines?.[hierarchy.root]?.calls||{}).length)
      note(hierarchyArea,'Вставки · нажмите на иконку схемы или раскройте соответствующий блок');

    function cards(parent,name,ancestors,key){
      const machine=hierarchy.machines[name],toggles=new Map();
      if(!machine)return toggles;
      if(machine.error)note(parent,machine.error);
      for(const [id,link] of Object.entries(machine.calls||{})){
        const card=document.createElement('section'),button=document.createElement('button'),body=document.createElement('div');
        card.className='hierarchy-card';button.className='hierarchy-disclosure';body.className='hierarchy-body';
        card.append(button,body);parent.append(card);
        const p=key+'/'+id;card.dataset.path=p;
        const problem=link.error||(!hierarchy.machines[link.machine]?'Дочерняя схема отсутствует':ancestors.includes(link.machine)?'Циклическая ссылка: '+link.machine:null);
        const text=link.label+' · '+(link.machine||'не разрешено');
        function setOpen(open,scroll=false){
          body.replaceChildren();body.hidden=!open;button.setAttribute('aria-expanded',String(open));
          button.textContent=(open?'− ':'+ ')+text;
          if(!open){
            for(const item of [...expanded])if(item===p||item.startsWith(p+'/'))expanded.delete(item);
            for(const key of childWidgets.keys())if(key===p||key.startsWith(p+'/'))childWidgets.delete(key);
            return;
          }
          expanded.add(p);
          if(problem){note(body,problem);return;}
          if(ancestors.length>=16||hierarchyArea.querySelectorAll(".hierarchy-canvas").length>=32){note(body,'Предел открытых схем (32) или глубины (16)');return;}
          const target=hierarchy.machines[link.machine],heading=document.createElement('strong'),canvas=document.createElement('div'),nested=document.createElement('div');
          heading.className='hierarchy-heading';heading.textContent=target.diagram.name;
          canvas.className='hierarchy-canvas';nested.className='hierarchy-nested';
          body.append(heading,canvas,nested);
          const childToggles=cards(nested,link.machine,[...ancestors,link.machine],p);
          const childConfig={...config,canSelect:true,theme:semanticTheme(effectiveTheme()),
            onZoomChanged(value){if(viewMode==='diagram'&&hierarchy?.root+'/'+focus.join('/')===p)byId('reset').textContent=Math.round(value/100)+'%';},getCursorForItem(prim){return foldClickable(p.split('/').slice(1),target.diagram,prim)||childToggles.has(String(prim?.id))?'pointer':'grab';},
            onItemClick(prim){const path=p.split('/').slice(1);if(foldClickable(path,target.diagram,prim))void changeFold(path,target.diagram,String(prim.id));else childToggles.get(String(prim?.id))?.();}};
          try{
            const w=createDrakonWidget(),{preview,...diagram}=target.diagram;
            childWidgets.set(p,w);canvas.append(w.render(Math.max(1,Math.floor(canvas.getBoundingClientRect().width)),420,childConfig));
            Promise.resolve(w.setDiagram('preview',foldedDiagram(p.split('/').slice(1),target.diagram,target.graph),noEdit,false)).then(()=>{if(canvas.isConnected){w.goHome();w.redraw();readyWidgets.add(w);updateExportButton();}}).catch(e=>{if(canvas.isConnected)note(body,e.message);});
          }catch(e){note(body,e.message);}
          if(scroll)card.scrollIntoView({block:'nearest'});
        }
        function toggle(){const open=button.getAttribute('aria-expanded')!=='true';setOpen(open,true);
          const path=p.split('/').slice(1);
          if(open&&!problem){focus=path;updateView();}
          else if(!open&&path.every((id,i)=>focus[i]===id)&&focus.length>=path.length){focus=path.slice(0,-1);updateView();}
        }
        button.addEventListener('click',toggle);toggles.set(id,toggle);
        setOpen(expanded.has(p));
      }
      return toggles;
    }
    rootToggles=cards(hierarchyArea,hierarchy.root,[hierarchy.root],hierarchy.root);
  }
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
    area.replaceChildren(); widget = undefined; current = undefined; hierarchy=undefined;focus=[]; renderHierarchy(); updateNotes();
    title.textContent = 'Схема ДРАКОН';
    message.textContent = (rootGraph?.profile==='diagnostic'?'Нативная схема не может быть показана.\n':'Схема не может быть показана.\n') + reason + (rootGraph?.profile==='diagnostic'?'\nОткройте «Железная дорога»: учебный диагностический граф без проверки корректности.':'\nИсправьте исходный файл и сохраните его.');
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
  function focusedWidget(){return focus.length?childWidgets.get(hierarchy?.root+'/'+focus.join('/')):widget;}
  function updateZoom(value) {
    const target=focusedWidget();if(!target||!current)return;
    const z=Math.max(2500,Math.min(40000,value));target.setZoom(z);
    if(!focus.length)zoom=z;byId('reset').textContent=Math.round(z/100)+'%';
  }
  async function renderLatest() {
    if (running) return;
    running = true;updateExportButton();
    try {
      while (pending) {
        const doc = pending; pending = undefined;
        if (doc.revision <= renderedRevision) continue;
        railway.setWitness(null);invalidatePetri();wReset();foldStates.clear();
        renderedRevision = doc.revision;
        const wasDsl=dsl;dsl=Boolean(doc.dsl);document.body.dataset.sourceFormat=dsl?'dsl':'native';
        sourceText=typeof doc.sourceText==='string'?doc.sourceText:undefined;
        rootGraph=doc.graph;rootRailwayError=doc.railwayError;rootError=doc.error;
        if(dsl&&!wasDsl&&viewMode==='diagram')viewMode='railway';
        if (doc.error) {
          if(rootGraph?.profile==='diagnostic'){viewMode='railway';errorView(doc.error);title.textContent=rootGraph.title;setStatus('Учебный диагностический граф');}
          else errorView(doc.error);
          continue;
        }
        if(wasDsl!==dsl||hierarchy?.root!==doc.hierarchy?.root){expanded.clear();focus=[];}
        else focus=rebindFocus(hierarchy,doc.hierarchy,focus);
        hierarchy=doc.hierarchy;const loc=location();for(let i=1;i<=loc.path.length;i++)expanded.add(hierarchy.root+'/'+loc.path.slice(0,i).join('/'));
        if(dsl){
          area.replaceChildren();widget=undefined;current=undefined;updateNotes();renderHierarchy();
          title.textContent=rootGraph?.title||'ДРАКОН DSL';
          message.textContent='Для DSL нативная геометрия недоступна. Используйте «Железная дорога» или «Исходник»; автоматическая конвертация не выполняется.';
          renderedError=true;enable(false);setStatus((rootGraph?.nodes.length||0)+' узлов');updateView();continue;
        }
        try {
          const initial = !widget;
          const {preview,...diagram}=doc.diagram;current=diagram;
          const select=Boolean(doc.hierarchy?.machines)||Boolean(foldState([],current)?.blocks.length);
          const selectionChanged=config.canSelect!==select; config.canSelect=select;
          if (initial) {
            widget = createDrakonWidget();
            area.replaceChildren(widget.render(...measure(),config));
          }
          if(!initial&&selectionChanged)area.replaceChildren(widget.render(...measure(),config));
          await widget.setDiagram('preview',foldedDiagram([],current,doc.graph),noEdit,false);readyWidgets.add(widget);
          
          updateNotes(preview,diagram.items);
          title.textContent = doc.diagram.name;
          renderedError=false;
          enable(true); updateView(); renderHierarchy();
          if (initial) { widget.setZoom(zoom); widget.goHome(); }
          if(viewMode==='diagram')byId('reset').textContent=Math.round((focusedWidget()?.getZoom()||widget.getZoom())/100)+'%';
          setStatus(Object.keys(doc.diagram.items).length+' иконок');
        } catch(e) { errorView(e.message); }
      }
    } finally {
      running=false;
      // A hierarchy can shrink the canvas, then disappear while an async
      // setDiagram is still in flight. A ResizeObserver notification alone
      // is not sufficient: compare the actual canvas against current area.
      const canvas=area.querySelector('canvas'),[w,h]=measure();
      if(layoutDirty||(canvas&&(canvas.width!==w||canvas.height!==h))){layoutDirty=false;resize();}
      updateFoldControls();updateExportButton();
    }
  }
  enable(false);
  applyTheme(); updateView();
  for(const [id,mode] of [['diagram-view','diagram'],['railway-view','railway'],['petri-view','petri'],['json-view','json']])byId(id).addEventListener('click',()=>{if(mode==='json'&&!dsl)return;if(mode==='petri'){if(petriButton.disabled)return;previousPetriView=viewMode;}viewMode=mode;updateView();if(mode==='diagram'){if(hierarchyDirty)renderHierarchy();scrollFocus();}});
  openSourceButton.addEventListener('click',()=>{if(!openSourceButton.disabled){const loc=location();api.postMessage({type:'openSource',revision:renderedRevision,machine:loc.path.length?loc.trail.at(-1):null});}});
  byId('focus-parent').addEventListener('click',()=>setFocus(focus.slice(0,-1),true));
  themeSelect.addEventListener('change',()=>{themeMode=themeSelect.value;applyTheme();});
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme);
  new MutationObserver(applyTheme).observe(document.body,{attributes:true,attributeFilter:['class']});
  byId('minus').addEventListener('click',()=>viewMode==='railway'?railway.zoom(.8):updateZoom(Math.round((focusedWidget()?.getZoom()||zoom)/1.25)));
  byId('plus').addEventListener('click',()=>viewMode==='railway'?railway.zoom(1.25):updateZoom(Math.round((focusedWidget()?.getZoom()||zoom)*1.25)));
  byId('reset').addEventListener('click',()=>viewMode==='railway'?railway.reset():updateZoom(10000));
  byId('home').addEventListener('click',()=>focusedWidget()?.goHome());
  byId('fit-view').addEventListener('click',()=>{
    if(viewMode==='railway'){railway.fit();return;}
    const target=focusedWidget();
    const card=focus.length?[...hierarchyArea.querySelectorAll('.hierarchy-card')].find(c=>c.dataset.path===hierarchy?.root+'/'+focus.join('/')):area;
    const canvas=card?.querySelector('canvas'),box=target?.getDiagramBox();
    if(!target||!canvas||!box||!(box.width>0&&box.height>0))return;
    // DrakonWidget's supported minimum scale is 25%; very large diagrams
    // still require panning. Preserve its original Home action separately.
    updateZoom(Math.floor(10000*Math.min(1,(canvas.width-40)/box.width,(canvas.height-40)/box.height)));
    target.goHome();
  });
  function finishPng(requestId,state,message){
    // Document refreshes can change the shared footer; keep the export
    // receipt independent, and never let an old reply finish a new export.
    if(!exporting||requestId!==pngRequestId)return;
    exporting=false;pngButton.dataset.exportState=state;updateExportButton();setStatus(message);
  }
  pngButton.addEventListener('click',async()=>{
    if(pngButton.disabled)return;
    const requestId=++pngRequestId;
    exporting=true;pngButton.dataset.exportId=String(requestId);pngButton.dataset.exportState='saving';
    updateExportButton();setStatus('Сохранение PNG…');
    try{
      let canvas;const mode=viewMode;
      if(mode==='railway')canvas=railway.exportCanvas();
      else{
        // Dedicated detached widget at a stable 100% render configuration:
        // the live canvas may be zoomed, panned, hovered or selecting a call.
        const loc=location(),diagram=foldedDiagram(loc.path,loc.diagram,loc.graph);
        pngWidget??=createDrakonWidget();
        pngWidget.render(1,1,{...config,canSelect:false,theme:semanticTheme(effectiveTheme()),onZoomChanged(){},getCursorForItem(){return 'default';},onItemClick(){}});
        await pngWidget.setDiagram('png',diagram,noEdit,false);
        const box=pngWidget.getDiagramBox(),scale=rasterScale(box.width,box.height);
        if(!(scale>0))throw Error('Схема слишком большая для PNG');
        canvas=pngWidget.exportCanvas(Math.floor(scale*10000+0.5));
      }
      if(!canvas.width||!canvas.height)throw Error('Изображение пустое');
      const data=canvas.toDataURL('image/png');
      if(!data.startsWith('data:image/png;base64,')||data.length>33554432)throw Error('Изображение слишком большое для PNG');
      api.postMessage({type:'savePng',requestId,view:mode,data});
    }catch(e){finishPng(requestId,'error','PNG: '+e.message);}
  });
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
    if(doc?.type==='petriProjection'){
      if(doc.requestId===petriRequest&&doc.revision===renderedRevision&&doc.machine===petriMachine&&doc.projection){
        petriProjection=doc.projection;
        if(petriProjection.status==='ready'&&petriProjection.variants?.length){petriCapability('ready');refreshPetri(location());}
        else{petriCapability('unsupported',petriProjection.reason);clearPetriView();leaveUnsupportedPetri();}
      }
      return;
    }
    if(doc?.type==='conformanceResult'){
      if(logicOpen&&doc.requestId===wRequest&&doc.revision===renderedRevision&&doc.machine===logicMachine&&doc.result)wResult(doc.result);
      return;
    }
    if(doc?.type==='logicResult'){
      if(logicOpen&&doc.requestId===logicRequest&&doc.revision===renderedRevision&&doc.machine===logicMachine&&doc.report)showLogic(doc.report);
      return;
    }
    if(doc?.type==='pngSaved'){
      finishPng(doc.requestId,doc.ok?'saved':doc.cancelled?'cancelled':'error',doc.ok?'PNG сохранён':doc.cancelled?'Сохранение отменено':'PNG: '+(doc.error||'Ошибка сохранения'));
      return;
    }
    if (doc?.type!=='document' || !Number.isSafeInteger(doc.revision) || doc.revision<=renderedRevision ||
        pending && doc.revision<=pending.revision) return;
    pending=doc; void renderLatest();
  });
  api.postMessage({type:'ready'});
})();
