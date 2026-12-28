'use strict';
const {randomBytes}=require('node:crypto');
const {MAX_SOURCE,parseRailway}=require('../media/railway-programming-engine');
const {createPngSaver,saveImageFile}=require('./png');
const fs=require('node:fs/promises'),path=require('node:path');
const {buildGeometry,frameFromTrace,scene,serialize}=require('../media/railway-programming-diagram');
function buildSvgFrame(source,m){
 if(!Array.isArray(m.events)||m.events.length>512||m.events.some(e=>typeof e!=='string'||e.length>128)||!Number.isSafeInteger(m.at)||m.at<0||m.at>m.events.length||!['light','dark'].includes(m.theme)||!(m.witnessIndex===null||Number.isSafeInteger(m.witnessIndex)&&m.witnessIndex>=0))throw Error('Недопустимый кадр SVG');
 const railway=parseRailway(source),replay=railway.replay(m.events);let witness=null;
 if(m.witnessIndex!==null){witness=railway.check({limit:256}).findings[m.witnessIndex];if(!witness||JSON.stringify(witness.path)!==JSON.stringify(replay.steps))throw Error('Контрпример не подтверждён');}
 const current=m.at?replay.steps[m.at-1].next:railway.initial(),frame=frameFromTrace(railway.initial(),replay.steps,m.at,railway.signals(current),witness),bytes=Buffer.from(serialize(scene(buildGeometry(railway.model),frame,m.theme))+'\n');
 if(bytes.length>4*1024*1024)throw Error('SVG слишком большой');return bytes;
}
function makeRailwayProgrammingHtml(webview,media,nonce,joinPath){
 const local=f=>webview.asWebviewUri(joinPath(media,f)).toString();
 return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource}; connect-src 'none'; img-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none';">
<title>Railway Programming</title><link rel="stylesheet" href="${local('railway-programming.css')}"></head>
<body>
<header><div><strong id="rp-title">Railway Programming</strong><small>Конечная модель · только просмотр</small></div>
<div class="rp-controls"><button id="rp-graph" aria-pressed="true" disabled title="Текущая схема">Схема ЖД</button><button id="rp-open-source" disabled>Код исходный</button><button id="rp-png" disabled>PNG</button><button id="rp-svg" disabled>SVG</button><div class="rp-zoom-controls" role="group" aria-label="Масштаб"><button id="rp-zoom-minus" aria-label="Уменьшить" disabled>−</button><button id="rp-zoom-reset" aria-label="Вернуть 100%" title="Вернуть 100%" disabled>100%</button><button id="rp-zoom-plus" aria-label="Увеличить" disabled>+</button><button id="rp-zoom-fit" disabled>Вписать</button></div><label>Тема <select id="rp-theme"><option value="auto">Авто</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label></div></header>
<p id="rp-mouse-hint" class="rp-map-hint">Колесо / Ctrl+колесо — масштаб · Shift+колесо — по горизонтали · перетаскивание — панорама</p>
<p id="rp-error" role="alert" hidden></p><p id="rp-status" role="status" aria-live="polite">Загрузка…</p>
<main id="rp-main" hidden><section class="rp-map" aria-label="Панорама схемы" tabindex="0"><div id="rp-sheet"><svg id="rp-map" role="img" aria-label="Железная дорога исполняемой модели"></svg></div></section>
<aside><h2>Диспетчерская</h2><label>Событие <select id="rp-event"></select></label><button id="rp-dispatch">Отправить</button>
<p class="rp-muted">Отправка события в локальную модель, не во внешнюю систему.</p>
<div class="rp-controls"><button id="rp-prev">← Назад</button><button id="rp-next">Вперёд →</button><button id="rp-reset">Сначала</button></div>
<div id="rp-step" aria-live="polite"></div><p id="rp-current-station" class="rp-current-label"></p><p id="rp-current-event" class="rp-current-label"></p><details open><summary>Точные данные и ID (JSON)</summary><pre id="rp-state"></pre></details>
<h3>Светофоры текущей станции</h3><ul id="rp-signals"></ul><details><summary>Фактическая трасса</summary><ol id="rp-trace"></ol></details>
<button id="rp-check">Анализ логики</button><section id="rp-analysis" hidden><h3>Model checking</h3><p id="rp-report"></p><ol id="rp-findings"></ol><button id="rp-clear">Закрыть анализ</button></section>

</aside></main><footer>? — развилка с несколькими исходящими рельсами, флаг — конец, колокольчик — обычная станция, домик — начало с одним выходом; зелёный — единственный разрешённый рельс для события; красный — запрещённый или неоднозначный; серый — не из текущей станции. Фиолетовый — выбранный контрпример, золотой — текущая станция, синий — пройденный путь; тонкий пунктир — выноска подписи, не рельс.</footer>
<script nonce="${nonce}" src="${local('railway-programming-engine.js')}"></script><script nonce="${nonce}" src="${local('railway-layout.js')}"></script><script nonce="${nonce}" src="${local('railway-raster.js')}"></script><script nonce="${nonce}" src="${local('railway-programming-diagram.js')}"></script><script nonce="${nonce}" src="${local('railway-programming-view.js')}"></script></body></html>`;
}
function createRailwayProgrammingProvider(vscode,extensionUri){
 return {resolveCustomTextEditor(document,panel){
  const {webview}=panel,media=vscode.Uri.joinPath(extensionUri,'media'),subscriptions=[];
  webview.options={enableScripts:true,enableCommandUris:false,localResourceRoots:[media]};
  let ready=false,disposed=false,revision=0,loadedRevision=-1,timer,loadedSource,svgSaving=false;
  const same=uri=>uri.toString()===document.uri.toString();
  function refresh(disk=false){
   if(!ready||disposed)return;const version=++revision;clearTimeout(timer);
   // Disable the previous model immediately rather than let an event be
   // dispatched against an old document while an external read is pending.
   void Promise.resolve(webview.postMessage({type:'rp-loading',revision:version})).catch(()=>{});
   timer=setTimeout(async()=>{
    let source,error;
    try{
     if(disk&&!document.isDirty){const stat=await vscode.workspace.fs.stat(document.uri);if(stat.size>4*MAX_SOURCE)throw Error('Файл слишком большой');source=new TextDecoder('utf-8',{fatal:true}).decode(await vscode.workspace.fs.readFile(document.uri));}
     else source=document.getText();
     if(source.length>MAX_SOURCE)throw Error('Файл слишком большой');
    }catch(e){error='Не удалось прочитать модель: '+String(e.message).slice(0,200);source=undefined;}
    if(!disposed&&version===revision){loadedRevision=version;loadedSource=source;void Promise.resolve(webview.postMessage({type:'rp-document',revision:version,source,error})).catch(()=>{});}
   },80);
  }
  // Only explicitly user-selected local PNG export and opening this same
  // document in the native editor cross the webview boundary. No arbitrary
  // paths, model execution, writes to source, or command bridge.
  const current=m=>ready&&!disposed&&m.revision===revision&&m.revision===loadedRevision;
  const exportPng=createPngSaver({vscode,document,webview,views:['railway-programming'],suffix:/\.railway(?:\.json)?$/i,isReady:()=>ready,isDisposed:()=>disposed,extraKeys:['revision'],accept:current,confirmOverwrite:true});
  async function saveSvg(m){
   if(svgSaving)return;svgSaving=true;const result={type:'svgSaved',requestId:m.requestId,ok:false};
   try{
    if(!current(m)||!Number.isSafeInteger(m.requestId)||m.requestId<=0||Object.keys(m).some(k=>!['type','requestId','revision','events','at','witnessIndex','theme'].includes(k)))throw Error('Недопустимая команда SVG');
    const bytes=buildSvgFrame(loadedSource,m),base=path.posix.basename(document.uri.path||'diagram').replace(/\.railway(?:\.json)?$/i,''),defaultUri=document.uri.scheme==='file'?vscode.Uri.joinPath(document.uri,'..',base+'-railway-programming.svg'):undefined;
    const uri=await vscode.window.showSaveDialog({defaultUri,filters:{SVG:['svg']},saveLabel:'Сохранить SVG'});
    if(!uri||!current(m)){result.cancelled=true;return;}if(uri.scheme!=='file')throw Error('Выберите локальный SVG-файл');
    let replace=false;try{await fs.lstat(uri.fsPath);replace=true;}catch(e){if(e.code!=='ENOENT')throw e;}
    if(replace){const answer=await vscode.window.showWarningMessage('SVG-файл уже существует. Заменить его?',{modal:true},'Заменить');if(answer!=='Заменить'||!current(m)){result.cancelled=true;return;}}
    if(!current(m)){result.cancelled=true;return;}await saveImageFile(uri.fsPath,bytes,'svg',{replace});result.ok=true;
   }catch(e){result.error=String(e.message).slice(0,300);}finally{svgSaving=false;if(!disposed)void Promise.resolve(webview.postMessage(result)).catch(()=>{});}
  }
  subscriptions.push(webview.onDidReceiveMessage(m=>{
   if(!ready&&m?.type==='ready'&&Object.keys(m).length===1){ready=true;refresh();}
   else if(m?.type==='savePng')void exportPng(m);
   else if(m?.type==='saveSvg')void saveSvg(m);
   else if(m?.type==='openSource'&&Object.keys(m).length===2&&current(m))
    void Promise.resolve(vscode.window.showTextDocument(document,{viewColumn:vscode.ViewColumn.Beside,preserveFocus:false,preview:false})).catch(()=>{});
  }));
  subscriptions.push(vscode.workspace.onDidChangeTextDocument(e=>{if(same(e.document.uri))refresh();}));
  if(document.uri.scheme==='file'){
   const w=vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.joinPath(document.uri,'..'),'*'));
   subscriptions.push(w,w.onDidCreate(u=>{if(same(u))refresh(true);}),w.onDidChange(u=>{if(same(u))refresh(true);}),w.onDidDelete(u=>{if(same(u))refresh(true);}));
  }
  panel.onDidDispose(()=>{disposed=true;clearTimeout(timer);for(const s of subscriptions)s.dispose();});
  webview.html=makeRailwayProgrammingHtml(webview,media,randomBytes(18).toString('base64'),vscode.Uri.joinPath);
 }};
}
module.exports={createRailwayProgrammingProvider,makeRailwayProgrammingHtml,buildSvgFrame};
