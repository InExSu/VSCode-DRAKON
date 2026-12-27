'use strict';
const {randomBytes}=require('node:crypto');
const {limits}=require('../media/petri-model');
function petriBody(projected=false){return `<header><div><strong id="petri-title">Сеть Петри</strong><small>Только просмотр · локальная конечная модель</small></div>
 <div class="controls">
 <label id="petri-input-label" hidden>Вход <select id="petri-input"></select></label><button id="petri-step" disabled>Шаг</button><button id="petri-play" aria-pressed="false" disabled>Пуск</button><button id="petri-reset" disabled>Сначала</button><label>Тема <select id="petri-theme"><option value="auto">Авто</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label></div></header>
 <p id="petri-error" role="alert" hidden></p><div id="petri-status" role="status" aria-live="polite">Загрузка…</div>
 <main id="petri-main" hidden><div class="map"><svg id="petri-map" role="img" aria-label="Места, переходы и фишки цветной сети Петри"></svg></div>
 <aside><h2>Диспетчерская</h2><label for="petri-choice">Выбранное разрешённое связывание</label><select id="petri-choice"></select><p class="muted">Пуск: выбранное связывание, затем первое разрешённое в порядке файла. Пауза останавливает следующий шаг; текущее срабатывание уже атомарно завершено.</p>
 <h3>Доступность переходов</h3><div id="petri-choices"></div><h3>Цвета / значения</h3><div id="petri-colors"></div>
 <details id="petri-projection-details" hidden open><summary>Соответствие исходной схеме</summary><pre id="petri-projection-refs"></pre></details><h3>Маркировка</h3><div id="petri-marking"></div><h3>История шагов</h3><ol id="petri-history"></ol>
 <details><summary>${projected?'Временная сгенерированная сеть (не исходник ДРАКОН)':'Исходник (точный текст)'}</summary><pre id="petri-source"></pre></details>
 </aside></main>
 <footer>Круг — место · прямоугольник — переход · фишка — типизированное значение · стрелка — входная или выходная дуга; зелёный — разрешён, пунктир — выбран, фиолетовый — последний шаг. Анимация не моделирует длительность.</footer>
`;}
function makePetriHtml(webview,media,nonce,joinPath){
 const local=f=>webview.asWebviewUri(joinPath(media,f)).toString();
 return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none';">
 <title>Цветная сеть Петри</title><link rel="stylesheet" href="${local('petri.css')}"></head>
 <body class="petri-shell" data-standalone-petri="true">${petriBody()} <script nonce="${nonce}" src="${local('petri-model.js')}"></script><script nonce="${nonce}" src="${local('petri-view.js')}"></script></body></html>`;
}
// Separate read-only editor: only one ready message is accepted. The local
// webview operates on a copy of the bounded JSON; no edit/save/run bridge.
function createPetriProvider(vscode,extensionUri){
 return {resolveCustomTextEditor(document,panel){
  const {webview}=panel,media=vscode.Uri.joinPath(extensionUri,'media'),subscriptions=[];
  webview.options={enableScripts:true,enableCommandUris:false,localResourceRoots:[media]};
  let ready=false,disposed=false,revision=0,timer;
  const same=uri=>uri.toString()===document.uri.toString();
  function refresh(disk=false){
   if(!ready||disposed)return;const version=++revision;clearTimeout(timer);
   timer=setTimeout(async()=>{
    let source,error;
    try{
     if(disk&&!document.isDirty){const stat=await vscode.workspace.fs.stat(document.uri);if(stat.size>4*limits.size)throw Error('Файл слишком большой');const bytes=await vscode.workspace.fs.readFile(document.uri);source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
     else source=document.getText();
     if(source.length>limits.size)throw Error('Файл слишком большой');
    }catch(e){error='Не удалось прочитать модель: '+String(e.message).slice(0,200);source=undefined;}
    if(!disposed&&version===revision)void Promise.resolve(webview.postMessage({type:'petri-document',revision:version,source,error})).catch(()=>{});
   },80);
  }
  subscriptions.push(webview.onDidReceiveMessage(m=>{if(!ready&&m?.type==='ready'&&Object.keys(m).length===1){ready=true;refresh();}}));
  subscriptions.push(vscode.workspace.onDidChangeTextDocument(e=>{if(same(e.document.uri))refresh();}));
  if(document.uri.scheme==='file'){
   const w=vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.joinPath(document.uri,'..'),'*'));
   subscriptions.push(w,w.onDidCreate(u=>{if(same(u))refresh(true);}),w.onDidChange(u=>{if(same(u))refresh(true);}),w.onDidDelete(u=>{if(same(u))refresh(true);}));
  }
  panel.onDidDispose(()=>{disposed=true;clearTimeout(timer);for(const s of subscriptions)s.dispose();});
  webview.html=makePetriHtml(webview,media,randomBytes(18).toString('base64'),vscode.Uri.joinPath);
 }};
}
module.exports={createPetriProvider,makePetriHtml,petriBody};
