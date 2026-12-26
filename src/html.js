'use strict';
function makeHtml(webview,media,nonce,joinPath) {
  const local = file => webview.asWebviewUri(joinPath(media,file)).toString();
  const widget = local('vendor/drakonwidget.js');
  const script = local('preview.js');
  const css = local('preview.css');
  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none';">
<title>ДРАКОН — просмотр</title><link rel="stylesheet" href="${css}"></head>
<body><header class="toolbar"><div class="title"><strong id="title">Схема ДРАКОН</strong><span>Только просмотр</span></div><div class="controls" aria-label="Режим и масштаб">
<div class="view-switch" role="group" aria-label="Показать"><button id="diagram-view" aria-pressed="true">Схема</button><button id="json-view" aria-pressed="false">JSON</button></div>
<label class="theme-label"><span>Тема</span><select id="theme" aria-label="Тема диаграммы"><option value="auto">Авто</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label>
<button id="minus" aria-label="Уменьшить" title="Уменьшить">−</button><button id="reset" aria-label="Вернуть 100%" title="Вернуть 100%">100%</button><button id="plus" aria-label="Увеличить" title="Увеличить">+</button><button id="home" aria-label="В начало" title="В начало">⌂</button></div></header>
<section id="warning" role="status" hidden></section><details id="notes" hidden><summary>Описание и подсказки</summary><div id="notes-body"></div></details>
<div id="viewport"><main id="area" aria-label="Схема ДРАКОН"></main>
<section id="hierarchy" aria-label="Дочерние схемы" hidden></section>
<pre id="source-text" aria-label="Исходный JSON, только просмотр" tabindex="0" hidden></pre>
<section id="message" role="status" aria-live="polite">Загрузка схемы…</section></div>
<footer><span>Колесо — прокрутка · Shift+колесо — по горизонтали · Ctrl+колесо — масштаб · перетаскивание — панорама</span><span id="status">Ожидание</span></footer>
<script nonce="${nonce}" src="${widget}"></script><script nonce="${nonce}" src="${script}"></script></body></html>`;
}
module.exports = {makeHtml};
