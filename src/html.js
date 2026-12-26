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
<body><header class="toolbar"><div class="title"><strong id="title">Схема ДРАКОН</strong><span>Только просмотр</span></div><div class="controls" aria-label="Масштаб">
<button id="minus" aria-label="Уменьшить" title="Уменьшить">−</button><button id="reset" aria-label="Вернуть 100%" title="Вернуть 100%">100%</button><button id="plus" aria-label="Увеличить" title="Увеличить">+</button><button id="home" aria-label="В начало" title="В начало">⌂</button></div></header>
<section id="warning" role="status" hidden></section><details id="notes" hidden><summary>Описание и подсказки</summary><div id="notes-body"></div></details>
<main id="area" aria-label="Схема ДРАКОН"></main><section id="message" role="status" aria-live="polite">Загрузка схемы…</section>
<footer><span>Колесо — прокрутка · Shift+колесо — по горизонтали · Ctrl+колесо — масштаб · перетаскивание — панорама</span><span id="status">Ожидание</span></footer>
<script nonce="${nonce}" src="${widget}"></script><script nonce="${nonce}" src="${script}"></script></body></html>`;
}
module.exports = {makeHtml};
