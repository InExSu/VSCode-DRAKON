'use strict';

// Safe preview projection; stored JSON and code snippets are never executed.
// We validate enough geometry and graph structure to reject unsupported or
// broken documents before passing controlled, plain-text data to DrakonWidget.
// This is not a substitute for drakonhub's full semantic/path/engine checks.
const MAX_SIZE = 2_000_000;
const MAX_ITEMS = 1000;
const MAX_TEXT = 8000;
const SIMPLE = new Set(['action','insertion','address','simpleinput','simpleoutput',
  'input','output','shelf','process','timer','pause','ctrlstart','ctrlend',
  'loopbegin','loopend','arrow-loop','comment','parbegin','parend','junction',
  'branch','case','question','select']);
const STANDALONE = new Set(['header','end','duration','callout','params']);
const SIDE_HOST = new Set(['action','question','select','insertion','simpleinput','simpleoutput','input','output','shelf','process']);
const TWO = new Set(['question','case','parbegin','junction']);
const KEY = /^[A-Za-z0-9_-]{1,64}$/;
const RESERVED = new Set(['__proto__','constructor','prototype','toString','valueOf',
  'hasOwnProperty','isPrototypeOf','propertyIsEnumerable','toLocaleString',
  '__defineGetter__','__defineSetter__','__lookupGetter__','__lookupSetter__']);
const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = message => { throw new Error(message); };
const requireText = (value,label, fallback='') => {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || value.length > MAX_TEXT) fail(label + ': требуется строка до ' + MAX_TEXT + ' символов');
  return value;
};
// Older DrakonHub exports store a file id, use branch 0 as the title,
// and serialize label formatting as HTML. Decode only a small text subset.
// Never parse HTML into a DOM, load resources, or interpret links/attributes.
function legacyLabel(value) {
  return value
    .replace(/<\/?(?:p|div|ul|ol)\s*>/gi, '\n')
    .replace(/<li\s*>/gi, '\n• ')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/?(?:b|strong|i|em|u|s)\s*>/gi, '')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[0-9a-f]{1,6});/gi, entity => {
      const key=entity.slice(1,-1).toLowerCase();
      const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
      if (own(named,key)) return named[key];
      const cp=key.startsWith('#x')?parseInt(key.slice(2),16):Number(key.slice(1));
      return Number.isInteger(cp)&&cp>=32&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):entity;
    })
    .split('\n').map(line=>line.trim()).filter(Boolean).join('\n');
}
function parseDiagram(input) {
  if (typeof input !== 'string' || input.length > MAX_SIZE) fail('Файл слишком большой для просмотра (предел 2 млн символов).');
  let source;
  try { source = JSON.parse(input.replace(/^\uFEFF/, '')); }
  catch (error) { fail('Некорректный JSON: ' + error.message); }
  if (!object(source) || !object(source.items) ||
      (source.type !== 'drakon' && !(source.type === undefined && typeof source.name === 'string'))) {
    fail('Ожидается JSON-схема DrakonHub: type = "drakon", items — словарь иконок. Формат .drn (SQLite) и произвольный JSON не поддерживаются.');
  }
  const allowedRoot = new Set(['type','id','items','style','name','access','params','description']);
  for (const f of Object.keys(source)) if (!allowedRoot.has(f)) fail('Неизвестное поле схемы: ' + f);
  const fileId = requireText(source.id,'id');
  const legacy = source.type==='drakon' && Boolean(fileId.trim()) && !source.name &&
    !Object.values(source.items).some(n=>n?.type==='header');
  const labelText = (value,label) => legacy ? legacyLabel(requireText(value,label)) : requireText(value,label);
  const keys = Object.keys(source.items);
  if (!keys.length || keys.length > MAX_ITEMS) fail('Ожидается от 1 до ' + MAX_ITEMS + ' иконок.');
  const items = {};
  const hints = {};
  const warnings = [];
  const description = requireText(source.description,'description');
  const known = new Set(keys);
  const branches = [];
  const headers = [];
  const ends = [];
  const durationRefs = new Set();
  for (const id of keys) {
    if (!KEY.test(id) || RESERVED.has(id)) fail('Недопустимый ID иконки: ' + id);
    const raw = source.items[id], label = 'Иконка ' + id;
    if (!object(raw) || (!SIMPLE.has(raw.type) && !STANDALONE.has(raw.type))) {
      fail(label + ': неподдерживаемый тип (в том числе изображения) — ' + String(raw?.type));
    }
    const kind = raw.type;
    const allowed = new Set(['type','style','content','link','hint']);
    if (SIMPLE.has(kind)) allowed.add('one');
    if (TWO.has(kind)) allowed.add('two');
    if (kind === 'question') allowed.add('flag1');
    if (kind === 'branch') { allowed.add('branchId'); allowed.add('margin'); }
    if (kind === 'action' || legacy && SIDE_HOST.has(kind)) allowed.add('side');
    if (['shelf','input','output','process'].includes(kind)) allowed.add('secondary');
    if (kind === 'callout') for (const f of ['left','top','width','height','px','py','zIndex']) allowed.add(f);
    // Empty legacy optional links are serialized as empty strings, not edges.
    const emptyLink = f => legacy && ['two','side'].includes(f) && raw[f]==='';
    for (const f of Object.keys(raw)) if (!allowed.has(f) && !emptyLink(f)) fail(label + ': неизвестное поле ' + f);
    // The viewer deliberately discards source HTML/CSS, links and access flags.
    // Labels are plain canvas text, source bytes are not altered.
    const node = { type: kind, style: '' };
    if (own(raw,'hint')) {
      const hint = requireText(raw.hint,label + '.hint');
      if (hint.trim()) hints[id] = hint;
    }
    if (own(raw,'content')) node.content = labelText(raw.content,label + '.content');
    if (own(raw,'secondary')) node.secondary = labelText(raw.secondary,label + '.secondary');
    if (['question','select','loopbegin'].includes(kind) && !(node.content || '').trim()) fail(label + ': отсутствует текст условия/цикла');
    if (kind === 'arrow-loop' && node.content) fail(label + ': arrow-loop не должен иметь текста');
    for (const f of ['one','two','side']) {
      if (!own(raw,f) || emptyLink(f)) continue;
      if (typeof raw[f] !== 'string' || !known.has(raw[f])) fail(label + ': ' + f + ' указывает на отсутствующую иконку');
      node[f] = raw[f];
    }
    if (SIMPLE.has(kind) && !node.one) fail(label + ': отсутствует переход one');
    if (kind === 'question') {
      if (!node.two || ![0,1].includes(raw.flag1)) fail(label + ': вопрос требует one, two и flag1 = 0 или 1');
      node.flag1 = raw.flag1;
    }
    if (kind === 'branch') {
      if (!Number.isInteger(raw.branchId) || raw.branchId < 0 || raw.branchId > MAX_ITEMS) fail(label + ': недопустимый branchId');
      node.branchId = raw.branchId;
      branches.push(id);
      if (own(raw,'margin')) {
        if (!Number.isInteger(raw.margin) || raw.margin < 0 || raw.margin > 30) fail(label + ': недопустимый margin');
        node.margin = raw.margin;
      }
    }
    if (kind === 'header') headers.push(id);
    if (kind === 'end') ends.push(id);
    if (kind === 'callout') {
      for (const f of ['left','top','width','height','px','py','zIndex']) {
        if (!Number.isFinite(raw[f]) || Math.abs(raw[f]) > 100000) fail(label + ': неверное поле ' + f);
        node[f] = raw[f];
      }
      if (node.width <= 0 || node.height <= 0) fail(label + ': неверный размер выноски');
    }
    items[id] = node;
  }
  if (headers.length > 1 || ends.length !== 1 || branches.length === 0) fail('Нужны один end, хотя бы одна branch и не более одного header.');
  branches.sort((a,b)=>items[a].branchId-items[b].branchId);
  if (new Set(branches.map(id=>items[id].branchId)).size !== branches.length) fail('Дублируются номера branchId.');
  for (let i=1;i<branches.length;i++) if (items[branches[i]].branchId !== items[branches[i-1]].branchId + 1) fail('Разрыв нумерации веток.');
  const end = ends[0];
  for (const [id,n] of Object.entries(items)) {
    for (const target of [n.one,n.two].filter(Boolean)) {
      if (['header','duration','params','callout'].includes(items[target].type)) fail('Иконка ' + id + ': переход в нефункциональную иконку ' + target);
    }
    if (n.type === 'select' && items[n.one].type !== 'case') fail('Выбор ' + id + ' должен вести в case.');
    if (n.type === 'case' && n.two && items[n.two].type !== 'case') fail('case ' + id + ': two должен вести в case.');
    if (n.type === 'parbegin' && n.two && items[n.two].type !== 'parbegin') fail('parbegin ' + id + ': two должен вести в parbegin.');
    if (n.side) {
      if (items[n.side].type !== 'duration' || durationRefs.has(n.side)) fail('Иконка ' + id + ': side требует отдельную duration.');
      durationRefs.add(n.side);
    }
  }
  for (const [id,n] of Object.entries(items)) if (n.type === 'duration' && !durationRefs.has(id)) fail('duration ' + id + ' не привязана к action.');
  const edges = id => [items[id].one,items[id].two].filter(Boolean);
  const reachable = new Set(), stack = [...branches];
  while (stack.length) {
    const id = stack.pop();
    if (reachable.has(id)) continue;
    reachable.add(id); stack.push(...edges(id));
  }
  for (const [id,n] of Object.entries(items)) if ((SIMPLE.has(n.type) && n.type !== 'comment' || n.type === 'end') && !reachable.has(id)) fail('Иконка ' + id + ' недостижима от веток.');
  // Reverse reachability identifies branches that cannot reach the displayed end.
  // Structural errors remain fatal; only a conservative, explicitly named paced
  // loop can be displayed with a warning (viewing is not semantic validation).
  const incoming = new Map(keys.map(id=>[id,[]]));
  for (const id of keys) for (const target of edges(id)) incoming.get(target).push(id);
  const exits = new Set(), todo = [end];
  while (todo.length) {
    const id = todo.pop();
    if (exits.has(id)) continue;
    exits.add(id); todo.push(...incoming.get(id));
  }
  const nonterminating = new Set([...reachable].filter(id=>!exits.has(id)));
  if (nonterminating.size) {
    const entryReachable = new Set(), entryStack = [branches[0]];
    while (entryStack.length) {
      const id = entryStack.pop();
      if (entryReachable.has(id)) continue;
      entryReachable.add(id); entryStack.push(...edges(id));
    }
    const bad = id => fail('Нет пути к end из иконки ' + id + ': допустима только достижимая именованная ветка с паузой в каждом цикле.');
    // An orphaned branch cannot be treated as an intentional ongoing process.
    if (!entryReachable.has(end)) bad(branches[0]);
    for (const id of nonterminating) if (!entryReachable.has(id)) bad(id);
    // Deleting every allowed cycle marker must leave a DAG. Checking two
    // independent markers ensures every closed cycle has BOTH a named branch
    // transfer and a pause, not just a pause somewhere in its component.
    function assertAcyclicExcept(excluded) {
      const visited = new Map();
      function walk(id) {
        if (!nonterminating.has(id) || excluded(id)) return;
        if (visited.get(id)===1) bad(id);
        if (visited.get(id)===2) return;
        visited.set(id,1);
        for (const to of edges(id)) walk(to);
        visited.set(id,2);
      }
      for (const id of nonterminating) walk(id);
    }
    assertAcyclicExcept(id=>items[id].type==='branch' && Boolean((items[id].content||'').trim()));
    assertAcyclicExcept(id=>items[id].type==='pause');
    const names=branches.filter(id=>nonterminating.has(id)).map(id=>items[id].content||id);
    warnings.push('Нет пути к завершению в ветках: '+names.join(', ')+'. Показана бессрочная ветка с паузой; смысл остановки требует отдельной проверки.');
  }
  // Ignore explicit return arrows and branch transfers for a structural DAG.
  // Unmarked cycles, including select/parallel sibling loops, are rejected.
  const colors = new Map();
  function visit(id) {
    if (colors.get(id) === 1) fail('Неструктурированный цикл около иконки ' + id);
    if (colors.get(id) === 2) return;
    colors.set(id,1);
    if (items[id].type !== 'arrow-loop') for (const to of edges(id)) if (items[to].type !== 'branch') visit(to);
    colors.set(id,2);
  }
  for (const id of keys) visit(id);
  for (const first of branches.slice(0,-1)) {
    const seen = new Set(), q = [items[first].one];
    while (q.length) {
      const id = q.pop();
      if (seen.has(id) || items[id].type === 'branch') continue;
      if (id === end) fail('Ранняя ветка ' + first + ' ведёт в end вместо другой ветки.');
      seen.add(id); q.push(...edges(id));
    }
  }
  // Explicit loop brackets are paired on the primary vertical, then checked
  // along every reachable path so a jump cannot enter or escape its interior.
  function loopEnd(id) {
    let depth = 0; const seen = new Set();
    while (id && !seen.has(id)) {
      seen.add(id); const node = items[id];
      if (node.type === 'loopbegin') depth++;
      if (node.type === 'loopend' && --depth === 0) return id;
      if (node.type === 'branch') break;
      id = node.one;
    }
  }
  const loopStackBy = new Map(), ownerBy = new Map(), loopChecks = branches.map(id=>[id,[]]);
  while (loopChecks.length) {
    let [id, open] = loopChecks.pop();
    if (open.length && items[open.at(-1)].one === id) open = open.slice(0,-1);
    if (loopStackBy.has(id)) {
      if (loopStackBy.get(id) !== open.join(',')) fail('Иконка ' + id + ': пересечение границ цикла.');
      continue;
    }
    loopStackBy.set(id,open.join(','));
    const kind = items[id].type;
    if (kind === 'loopbegin') {
      const close = loopEnd(id);
      if (!close || ownerBy.has(close)) fail('loopbegin ' + id + ' не имеет своей пары loopend.');
      ownerBy.set(close,id); open = [...open, close];
    } else if (kind === 'loopend') {
      if (open.at(-1) !== id) fail('loopend ' + id + ' без парного loopbegin.');
      open = open.slice(0,-1);
    } else if (open.length && ['branch','end'].includes(kind)) fail('Иконка ' + id + ': выход в обход loopend.');
    for (const to of edges(id)) loopChecks.push([to,open]);
  }
  const legacyTitle = legacy && items[branches[0]].branchId===0 ? (items[branches[0]].content||'').trim() : '';
  const legacyFileTitle = legacy ? fileId.replace(/\.drakon(?:\.json)?$/i,'').trim() : '';
  const name = requireText(source.name,'name') || items[headers[0]]?.content || legacyTitle || legacyFileTitle || 'Схема ДРАКОН';
  if (legacyFileTitle && !legacyTitle) warnings.push('В старом файле нет отдельного заголовка; название для просмотра взято из ID файла.');
  if (!headers.length && !source.name && !legacyTitle && !legacyFileTitle) fail('Нет заголовка: header, name или именованная ветка 0 старого формата.');
  return {type:'drakon', name, access:'read', style:'', items,
    params:requireText(source.params,'params'), preview:{description,hints,warnings,...(legacy?{legacy:true}:{})}};
}
module.exports = {parseDiagram, legacyLabel, MAX_SIZE, MAX_ITEMS};
