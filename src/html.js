'use strict';
const {petriBody}=require('./petri-preview');
function makeHtml(webview,media,nonce,joinPath) {
  const local = file => webview.asWebviewUri(joinPath(media,file)).toString();
  const widget = local('vendor/drakonwidget.js');
  const script = local('preview.js');
  const css = local('preview.css');
  const railwayCss=local('railway.css'),railwayLayout=local('railway-layout.js'),railwayView=local('railway-view.js');
  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none';">
<title>ДРАКОН — просмотр</title><link rel="stylesheet" href="${css}"><link rel="stylesheet" href="${railwayCss}"><link rel="stylesheet" href="${local('petri.css')}"></head>
<body><header class="toolbar"><div class="title"><strong id="title">Схема ДРАКОН</strong><span>Только просмотр · <span id="location"></span></span></div><div class="controls" aria-label="Режим и масштаб">
<div class="view-switch" role="group" aria-label="Показать"><button id="diagram-view" aria-pressed="true" title="DRAKON">ДРАКОН</button><button id="railway-view" aria-pressed="false" title="Railway">Железная дорога</button><span id="petri-control" title="Проверяю формальный контракт"><button id="petri-view" aria-pressed="false" aria-describedby="petri-support" title="Проверяю формальный контракт" disabled>Сеть Петри</button></span><span id="petri-support" class="sr-only" aria-live="polite">Проверяю формальный контракт</span><button id="json-view" aria-pressed="false" title="Source" hidden>Исходник</button></div>
<button id="open-native-source" title="Открыть текущий JSON в обычном редакторе VS Code" hidden disabled>Код исходный</button><button id="focus-parent" hidden>← Родитель</button><label class="theme-label"><span>Тема</span><select id="theme" aria-label="Тема диаграммы"><option value="auto">Авто</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label>
<button id="minus" aria-label="Уменьшить" title="Уменьшить">−</button><button id="reset" aria-label="Вернуть 100%" title="Вернуть 100%">100%</button><button id="plus" aria-label="Увеличить" title="Увеличить">+</button><button id="fit-view" title="Fit">Вписать</button><button id="save-png" title="Сохранить выбранную диаграмму целиком" disabled>Сохранить PNG</button><button id="logic-analysis" title="Структурная и ограниченная модельная проверка, без исполнения кода" aria-controls="logic-panel" aria-pressed="false" disabled>Анализ логики</button><button id="home" aria-label="В начало" title="В начало / Home">⌂</button></div></header>
<section id="warning" role="status" hidden></section><details id="notes" hidden><summary>Описание и подсказки</summary><div id="notes-body"></div></details>
<div id="viewport"><main id="area" aria-label="Схема ДРАКОН"></main>
<section id="hierarchy" aria-label="Дочерние схемы" hidden></section>
<section id="railway-panel" aria-label="Железная дорога" hidden>
<div class="railway-toolbar"><strong id="railway-title"></strong><button id="railway-back" hidden>← Родитель</button><button id="railway-wrap" aria-pressed="false" disabled>Змейка</button><span id="railway-columns-controls" role="group" aria-label="Колонки в строке змейки" hidden><span>В строке:</span><button id="railway-columns-minus" aria-label="Меньше колонок" title="Уменьшить число колонок в строке">−</button><output id="railway-columns-count" aria-label="Число колонок" aria-live="polite">1</output><button id="railway-columns-plus" aria-label="Больше колонок" title="Увеличить число колонок в строке">+</button><button id="railway-columns-auto" aria-pressed="true" title="Автоматически выбирать число колонок по ширине карты">Авто</button></span><button id="railway-optimize" aria-pressed="false" disabled>Оптимизировать</button><button id="railway-actions" aria-pressed="false" title="Показывать линейные действия на рельсах, не изменяя схему" disabled>Действия на рельсах</button></div>
<div class="railway-main"><div class="railway-map"><svg id="railway-svg" aria-label="Карта железной дороги"><g id="railway-world"></g></svg><div id="railway-error" role="alert" hidden></div></div>
<aside><h2>Диспетчерская</h2><div id="railway-summary"></div><small id="railway-legend" aria-label="Легенда"></small><h3 id="railway-selection">Выберите станцию или рельсы</h3><div id="railway-details"></div><section id="railway-witness" hidden aria-label="Контрпример"><strong id="railway-witness-label">Контрпример</strong><p id="railway-witness-summary"></p><button id="railway-witness-clear">Снять подсветку</button></section><div id="railway-calls"></div></aside></div></section>
<section id="petri-conversion-panel" class="petri-shell" aria-label="Сеть Петри" hidden>${petriBody(true)}</section><pre id="source-text" aria-label="Исходник, только просмотр" tabindex="0" hidden></pre>
<section id="message" role="status" aria-live="polite">Загрузка схемы…</section>
<section id="logic-panel" aria-label="Анализ логики" hidden>
<header class="logic-heading"><strong id="logic-title">Анализ логики</strong><button id="logic-close" aria-label="Закрыть анализ логики">Закрыть</button></header>
<div class="logic-body"><p id="logic-summary" role="status" aria-live="polite"></p><section id="logic-model" aria-label="Model checking"></section>
<section id="conformance-panel" aria-label="Тесты соответствия">
<h3>Тесты соответствия · метод W</h3><p>Для полной конечной модели: укажите обоснованную верхнюю границу состояний реализации. Для каждого входа тест повторно сбрасывает программу; сравниваются наблюдаемые mode, data, terminal после reset/step.</p>
<label for="conformance-bound">Максимум состояний реализации (1–64)</label> <input id="conformance-bound" type="number" min="1" max="64" step="1" aria-label="Максимум состояний реализации" placeholder="Например, 4" disabled>
<button id="conformance-generate" disabled>Сохранить W-тесты</button> <button id="conformance-compare" disabled>Сравнить наблюдения</button>
<p id="conformance-status" role="status" aria-live="polite">Нет проверенной конечной модели.</p><pre id="conformance-details" hidden></pre><button id="conformance-route" hidden>Показать ожидаемый маршрут расхождения</button></section><div id="logic-findings"></div><details id="logic-limits" open><summary>Границы структурного анализа</summary><ul id="logic-limit-list"></ul></details></div>
</section></div>
<footer><span id="footer-help">Колесо — прокрутка · Shift+колесо — по горизонтали · Ctrl+колесо — масштаб · перетаскивание — панорама</span><span id="status">Ожидание</span></footer>
<script nonce="${nonce}" src="${widget}"></script><script nonce="${nonce}" src="${railwayLayout}"></script><script nonce="${nonce}" src="${local('railway-raster.js')}"></script><script nonce="${nonce}" src="${railwayView}"></script><script nonce="${nonce}" src="${local('petri-model.js')}"></script><script nonce="${nonce}" src="${local('petri-view.js')}"></script><script nonce="${nonce}" src="${local('state-colors.js')}"></script><script nonce="${nonce}" src="${script}"></script></body></html>`;
}
module.exports = {makeHtml};
