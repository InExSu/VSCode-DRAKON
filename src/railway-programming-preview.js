'use strict';
const {randomBytes}=require('node:crypto');
const {MAX_SOURCE}=require('../media/railway-programming-engine');
const {createPngSaver}=require('./png');
function makeRailwayProgrammingHtml(webview,media,nonce,joinPath){
 const local=f=>webview.asWebviewUri(joinPath(media,f)).toString();
 return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource}; connect-src 'none'; img-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none';">
<title>Railway Programming</title><link rel="stylesheet" href="${local('railway-programming.css')}"></head>
<body>
<header><div><strong id="rp-title">Railway Programming</strong><small>Конечная модель · только просмотр</small></div>
<div class="rp-controls"><button id="rp-graph" aria-pressed="true" disabled title="Текущая схема">Схема ЖД</button><button id="rp-open-source" disabled>Код исходный</button><button id="rp-png" disabled>PNG</button><label>Тема <select id="rp-theme"><option value="auto">Авто</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label></div></header>
<p id="rp-error" role="alert" hidden></p><p id="rp-status" role="status" aria-live="polite">Загрузка…</p>
<main id="rp-main" hidden><section class="rp-map"><svg id="rp-map" role="img" aria-label="Железная дорога исполняемой модели"></svg></section>
<aside><h2>Диспетчерская</h2><label>Событие <select id="rp-event"></select></label><button id="rp-dispatch">Отправить</button>
<p class="rp-muted">Отправка события в локальную модель, не во внешнюю систему. Прокрутка схемы не влияет на состояние.</p>
<div class="rp-controls"><button id="rp-prev">← Назад</button><button id="rp-next">Вперёд →</button><button id="rp-reset">Сначала</button></div>
<div id="rp-step" aria-live="polite"></div><pre id="rp-state"></pre>
<h3>Светофоры текущей станции</h3><ul id="rp-signals"></ul><details><summary>Фактическая трасса</summary><ol id="rp-trace"></ol></details>
<button id="rp-check">Анализ логики</button><section id="rp-analysis" hidden><h3>Model checking</h3><p id="rp-report"></p><ol id="rp-findings"></ol><button id="rp-clear">Закрыть анализ</button></section>

</aside></main><footer>Зелёный — единственный разрешённый рельс для события; красный — запрещённый или неоднозначный; серый — не из текущей станции. Фиолетовый — выбранный контрпример, золотой — текущая станция, синий — пройденный путь.</footer>
<script nonce="${nonce}" src="${local('railway-programming-engine.js')}"></script><script nonce="${nonce}" src="${local('railway-layout.js')}"></script><script nonce="${nonce}" src="${local('railway-raster.js')}"></script><script nonce="${nonce}" src="${local('railway-programming-view.js')}"></script></body></html>`;
}
function createRailwayProgrammingProvider(vscode,extensionUri){
 return {resolveCustomTextEditor(document,panel){
  const {webview}=panel,media=vscode.Uri.joinPath(extensionUri,'media'),subscriptions=[];
  webview.options={enableScripts:true,enableCommandUris:false,localResourceRoots:[media]};
  let ready=false,disposed=false,revision=0,loadedRevision=-1,timer;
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
    if(!disposed&&version===revision){loadedRevision=version;void Promise.resolve(webview.postMessage({type:'rp-document',revision:version,source,error})).catch(()=>{});}
   },80);
  }
  // Only explicitly user-selected local PNG export and opening this same
  // document in the native editor cross the webview boundary. No arbitrary
  // paths, model execution, writes to source, or command bridge.
  const current=m=>ready&&!disposed&&m.revision===revision&&m.revision===loadedRevision;
  const exportPng=createPngSaver({vscode,document,webview,views:['railway-programming'],suffix:/\.railway(?:\.json)?$/i,isReady:()=>ready,isDisposed:()=>disposed,extraKeys:['revision'],accept:current,confirmOverwrite:true});
  subscriptions.push(webview.onDidReceiveMessage(m=>{
   if(!ready&&m?.type==='ready'&&Object.keys(m).length===1){ready=true;refresh();}
   else if(m?.type==='savePng')void exportPng(m);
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
module.exports={createRailwayProgrammingProvider,makeRailwayProgrammingHtml};
