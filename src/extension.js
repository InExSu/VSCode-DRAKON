'use strict';
const vscode = require('vscode');
const {randomBytes} = require('node:crypto');
const {parseDiagram, MAX_SIZE} = require('./diagram');
const {makeHtml} = require('./html');
const {diagnostic}=require('./legacy-diagnostic');
const {parse:parseRailway} = require('./railway-graph');
const {resolveHierarchy,readStandaloneModel} = require('./hierarchy');
const {createPngSaver}=require('./png');
const {analyzeLogic}=require('./logic-analysis');
const {checkModel}=require('./model-check');
const {generate:generateConformance,compare:compareConformance,LIMITS:conformanceLimits}=require('./conformance');
const {projectPetri}=require('./petri-projection');
const {createPetriProvider}=require('./petri-preview');
const {createRailwayProgrammingProvider}=require('./railway-programming-preview');

function activate(context) {
  const provider = new DrakonPreviewProvider(context.extensionUri);
  context.subscriptions.push(vscode.window.registerCustomEditorProvider(
    'inexsu.drakonRailwayPetriModelChecker.nativePreview', provider,
    {supportsMultipleEditorsPerDocument:true, webviewOptions:{retainContextWhenHidden:true}}));
  context.subscriptions.push(vscode.window.registerCustomEditorProvider('inexsu.drakonRailwayPetriModelChecker.dslPreview',provider,{supportsMultipleEditorsPerDocument:true,webviewOptions:{retainContextWhenHidden:true}}));
  context.subscriptions.push(vscode.window.registerCustomEditorProvider('inexsu.drakonRailwayPetriModelChecker.petriPreview',createPetriProvider(vscode,context.extensionUri),{supportsMultipleEditorsPerDocument:true,webviewOptions:{retainContextWhenHidden:true}}));
  const railwayProvider=createRailwayProgrammingProvider(vscode,context.extensionUri);
  context.subscriptions.push(vscode.window.registerCustomEditorProvider('inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview',railwayProvider,{supportsMultipleEditorsPerDocument:true,webviewOptions:{retainContextWhenHidden:true}}));
  context.subscriptions.push(vscode.window.registerCustomEditorProvider('inexsu.drakonRailwayPetriModelChecker.railwayFilePreview',railwayProvider,{supportsMultipleEditorsPerDocument:true,webviewOptions:{retainContextWhenHidden:true}}));
  async function focusDiagram(target,viewType){
    const existing=vscode.window.tabGroups.all.find(group=>group.tabs.some(tab=>tab.input?.viewType===viewType&&tab.input.uri?.toString()===target.toString()));
    await vscode.commands.executeCommand('vscode.openWith',target,viewType,{viewColumn:existing?.viewColumn??vscode.ViewColumn.Active,preview:false});
  }
  context.subscriptions.push(vscode.commands.registerCommand('inexsu.drakonRailwayPetriModelChecker.openRailwayDiagram',async uri=>{
    const target=uri??vscode.window.activeTextEditor?.document.uri,filename=target?.path||target?.fsPath||'';
    if(!/\.railway(?:\.json)?$/i.test(filename))return;
    await focusDiagram(target,/\.railway$/i.test(filename)?'inexsu.drakonRailwayPetriModelChecker.railwayFilePreview':'inexsu.drakonRailwayPetriModelChecker.railwayProgrammingPreview');
  }));
  context.subscriptions.push(vscode.commands.registerCommand('inexsu.drakonRailwayPetriModelChecker.openDrakonDiagram',async uri=>{
    const target=uri??vscode.window.activeTextEditor?.document.uri,filename=target?.path||target?.fsPath||'';
    if(!/\.drakon(?:\.json)?$/i.test(filename))return;
    await focusDiagram(target,'inexsu.drakonRailwayPetriModelChecker.nativePreview');
  }));
}

class DrakonPreviewProvider {
  constructor(extensionUri) { this.extensionUri = extensionUri; }
  resolveCustomTextEditor(document,panel) {
    const {webview} = panel;
    const media = vscode.Uri.joinPath(this.extensionUri,'media');
    webview.options = {enableScripts:true,localResourceRoots:[media],enableCommandUris:false};
    let disposed = false, ready = false, revision = 0, timer, analysisSnapshot, conformanceSnapshot, conformanceBusy=false;
    const same = uri => uri.toString() === document.uri.toString();
    const subscriptions = [];
    const related=uri=>document.uri.fsPath&&uri.scheme==='file'&&uri.fsPath&&require('node:path').dirname(uri.fsPath)===require('node:path').dirname(document.uri.fsPath)&&/(?:\.drakon(?:\.json)?|\.dsl|\.model\.json|[\\/]hierarchy\.json)$/.test(uri.fsPath);
    const send = async (text,error,version) => {
      if (disposed || !ready || version !== revision) return;
      let diagram,graph,railwayError;
      const dsl=/\.dsl$/i.test(document.uri.fsPath||document.uri.toString());
      try { if (!error&&!dsl) diagram = parseDiagram(text); }
      catch (e) { error = e.message; }
      if(!error||(!dsl&&typeof text==='string'&&text.length<=MAX_SIZE)){
        try{if(typeof text!=='string'||text.length>MAX_SIZE)throw Error('Файл слишком большой.');graph=parseRailway(dsl?text:diagram?JSON.stringify(diagram):text,dsl?'.dsl':'.drakon');}
        catch(e){railwayError=e.message;if(dsl)error=e.message;}
      }
      // The JSON tab displays exactly this bounded document as inert text.
      // It is never executed, parsed by the webview, or sent outside the editor.
      const sourceText = typeof text === 'string' && text.length <= MAX_SIZE ? text : undefined;
      if(!dsl&&!graph&&(error||railwayError)&&sourceText){
        graph=diagnostic(sourceText,error||railwayError);
        if(graph)railwayError=undefined;
      }
      let hierarchy,standaloneModel,modelError;
      if(!error&&document.uri.scheme==='file'&&document.uri.fsPath){
        const buffer=p=>vscode.workspace.textDocuments?.find(x=>x.uri.scheme==='file'&&x.uri.fsPath===p&&x.isDirty)?.getText();
        try{hierarchy=await resolveHierarchy(document.uri.fsPath,diagram,buffer,sourceText,graph);}catch(e){hierarchy={error:e.message};}
        if(graph?.profile==='modes'&&!hierarchy?.machines){
          try{standaloneModel=await readStandaloneModel(document.uri.fsPath,buffer);
            if(graph.nodes.some(n=>n.id===standaloneModel?.initialMode)){graph.entry=[standaloneModel.initialMode];graph.note='Initial mode from sibling model contract; no user code executed.';}
          }catch(e){modelError=String(e.message).slice(0,200);}
        }
      }
      if(disposed||version!==revision)return;
      conformanceSnapshot=undefined;
      analysisSnapshot={revision:version,sourceText,dsl,hierarchy,standaloneModel,modelError,diagnostic:graph?.profile==='diagnostic'};
      void Promise.resolve(webview.postMessage(error ? {type:'document',revision:version,error,sourceText,dsl,railwayError,graph}
        : {type:'document',revision:version,diagram,sourceText,hierarchy,graph,dsl,railwayError})).catch(()=>{});
    };
    const refresh = (disk=false) => {
      if (disposed || !ready) return;
      clearTimeout(timer);
      const version = ++revision;
      timer = setTimeout(async () => {
        if (disposed || version !== revision) return;
        try {
          if (disk && !document.isDirty) {
            const stat = await vscode.workspace.fs.stat(document.uri);
            if (stat.size > MAX_SIZE * 4) throw Error('Файл слишком большой.');
            const bytes = await vscode.workspace.fs.readFile(document.uri);
            send(new TextDecoder('utf-8',{fatal:true}).decode(bytes),null,version);
          } else send(document.getText(),null,version);
        } catch (e) {
          send(undefined, 'Не удалось прочитать файл: ' + e.message,version);
        }
      },80);
    };
    const exportPng=createPngSaver({vscode,document,webview,views:['diagram','railway'],suffix:/(?:\.drakon(?:\.json)?|\.dsl)$/i,isReady:()=>ready,isDisposed:()=>disposed});
    function analyzeSelected(message){
      // The button selects only a machine already present in the current
      // document snapshot. The message contains no paths, source or code.
      if(!ready||disposed||!analysisSnapshot||message.revision!==revision||message.revision!==analysisSnapshot.revision||
        !Number.isSafeInteger(message.requestId)||message.requestId<=0||Object.keys(message).some(k=>!['type','requestId','revision','machine'].includes(k)))return;
      const {hierarchy,sourceText,dsl,standaloneModel,modelError,diagnostic:diagnosticOnly}=analysisSnapshot;
      if(diagnosticOnly)return; // diagnostic geometry has no formal model
      const root=message.machine===null;
      if(!root&&(typeof message.machine!=='string'||!hierarchy?.machines||!Object.hasOwn(hierarchy.machines,message.machine)))return;
      const entry=hierarchy?.machines?.[root?hierarchy?.root:message.machine];
      if(message.type==='projectPetri'){
        const selected=root?sourceText:entry?.sourceText,contract=entry?.modelContract??(root?standaloneModel:undefined);
        const projection=projectPetri(selected,{dsl,contract,domains:entry?.modelDomains});
        if(!disposed&&message.revision===revision)void Promise.resolve(webview.postMessage({type:'petriProjection',revision:message.revision,requestId:message.requestId,machine:message.machine,projection})).catch(()=>{});
        return;
      }
      let report;
      try{const selected=root?sourceText:entry?.sourceText,contract=entry?.modelContract??(root?standaloneModel:undefined);
        report=analyzeLogic(selected,{dsl,contract:entry?.logicContract??contract});
        report.modelCheck=checkModel(selected,{dsl,contract,domains:entry?.modelDomains});
        if(modelError&&root&&report.modelCheck.status==='unknown')report.modelCheck.reason='Модель: '+modelError;
      }
      catch(e){report={status:'unsupported',profile:'unknown',title:'Схема',entry:null,nodeCount:0,edgeCount:0,findings:[{level:'unknown',code:'analysis-error',text:'Не удалось завершить анализ: '+String(e.message).slice(0,200),refs:[]}],omitted:0,limitations:['Отсутствие замечаний не доказывает правильность программы.']};}
      if(!disposed&&message.revision===revision)void Promise.resolve(webview.postMessage({type:'logicResult',revision:message.revision,requestId:message.requestId,machine:message.machine,report})).catch(()=>{});
    }
    async function conformanceSelected(message){
      // User chooses each file via native dialogs. The webview never supplies
      // paths, expected results, source, executable code or arbitrary bytes.
      if(!ready||disposed||conformanceBusy||!analysisSnapshot||message.revision!==revision||message.revision!==analysisSnapshot.revision||
        analysisSnapshot.diagnostic||!Number.isSafeInteger(message.requestId)||message.requestId<=0||
        Object.keys(message).some(k=>!['type','requestId','revision','machine','maxStates'].includes(k)))return;
      const generate=message.type==='conformanceGenerate',root=message.machine===null;
      if(!Number.isInteger(message.maxStates)||Object.keys(message).length!==5)return;
      const {hierarchy,sourceText,dsl,standaloneModel}=analysisSnapshot;
      if(!root&&(typeof message.machine!=='string'||!hierarchy?.machines||!Object.hasOwn(hierarchy.machines,message.machine)))return;
      const entry=hierarchy?.machines?.[root?hierarchy?.root:message.machine];
      const current=()=>!disposed&&message.revision===revision;
      const send=result=>{if(current())void Promise.resolve(webview.postMessage({type:'conformanceResult',revision:message.revision,requestId:message.requestId,machine:message.machine,result})).catch(()=>{});};
      const fs=require('node:fs/promises'),path=require('node:path');
      conformanceBusy=true;
      try{
        if(generate){
          conformanceSnapshot=undefined;
          const plan=generateConformance(root?sourceText:entry?.sourceText,{dsl,contract:entry?.modelContract??(root?standaloneModel:undefined),domains:entry?.modelDomains,maxStates:message.maxStates});
          if(plan.status!=='ready'){send(plan);return;}
          if(document.uri.scheme!=='file'||!document.uri.fsPath){send({status:'unsupported',reason:'Для сохранения нужен локальный файл схемы.'});return;}
          const base=path.basename(document.uri.fsPath).replace(/\.drakon(?:\.json)?$|\.dsl$/i,'');
          const uri=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.joinPath(document.uri,'..',base+'.w-tests.json'),filters:{'W tests':['json']},saveLabel:'Сохранить W-тесты'});
          if(!current())return;
          if(!uri){send({status:'cancelled',reason:'Сохранение отменено.'});return;}
          if(uri.scheme!=='file'||!uri.fsPath||!uri.fsPath.endsWith('.w-tests.json'))throw Error('Выберите новый локальный файл *.w-tests.json');
          // Exclusive create: never overwrite a model, source or existing test.
          const data=JSON.stringify(plan.suite)+'\n';
          if(Buffer.byteLength(data)>conformanceLimits.bytes)throw Error('Набор превышает предел размера.');
          await fs.writeFile(uri.fsPath,data,{flag:'wx'});
          if(!current())return;
          conformanceSnapshot={revision,messageMachine:message.machine,plan};
          send({status:'saved',reason:'Набор сохранён. Запустите доверенный адаптер отдельно и импортируйте наблюдения.',cases:plan.suite.cases.length,totalSteps:plan.totalSteps,bound:plan.suite.implementationStateBound,variants:plan.suite.variants});
        }else{
          if(!conformanceSnapshot||conformanceSnapshot.revision!==revision||conformanceSnapshot.messageMachine!==message.machine||conformanceSnapshot.plan.suite.implementationStateBound!==message.maxStates){
            const plan=generateConformance(root?sourceText:entry?.sourceText,{dsl,contract:entry?.modelContract??(root?standaloneModel:undefined),domains:entry?.modelDomains,maxStates:message.maxStates});
            if(plan.status!=='ready'){send(plan);return;}
            conformanceSnapshot={revision,messageMachine:message.machine,plan};
          }
          const uris=await vscode.window.showOpenDialog({canSelectMany:false,canSelectFiles:true,canSelectFolders:false,filters:{'W results':['json']},openLabel:'Сравнить наблюдения'});
          if(!current())return;
          const uri=uris?.[0];if(!uri){send({status:'cancelled',reason:'Сравнение отменено.'});return;}
          if(uri.scheme!=='file'||!uri.fsPath||!uri.fsPath.endsWith('.w-results.json'))throw Error('Выберите локальный файл *.w-results.json');
          const st=await fs.lstat(uri.fsPath);
          if(!st.isFile()||st.size>conformanceLimits.bytes)throw Error('Недопустимый размер файла наблюдений.');
          const data=await fs.readFile(uri.fsPath);if(data.length>conformanceLimits.bytes)throw Error('Размер файла изменился.');
          if(!current())return;
          send(compareConformance(conformanceSnapshot.plan,JSON.parse(data.toString('utf8'))));
        }
      }catch(e){send({status:'incomplete',reason:String(e.message).slice(0,250)});}
      finally{conformanceBusy=false;}
    }
    async function openNativeSource(message){
      if(!ready||disposed||!analysisSnapshot||analysisSnapshot.dsl||message.revision!==revision||message.revision!==analysisSnapshot.revision||
        Object.keys(message).length!==3||!Object.hasOwn(message,'machine'))return;
      let target=document;
      if(message.machine!==null){
        const name=message.machine,h=analysisSnapshot.hierarchy;
        if(document.uri.scheme!=='file'||typeof name!=='string'||! /^[a-z][a-z0-9_]*$/.test(name)||!h?.machines||!Object.hasOwn(h.machines,name))return;
        if(name!==h.root){
          // Only the already resolved native sibling of this validated
          // hierarchy, never an arbitrary path supplied by the webview.
          const fs=require('node:fs/promises'),path=require('node:path'),dir=await fs.realpath(path.dirname(document.uri.fsPath)),filename=path.join(dir,name+'.drakon');
          const stat=await fs.lstat(filename);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>MAX_SIZE||await fs.realpath(filename)!==filename)return;
          target=await vscode.workspace.openTextDocument(vscode.Uri.file(filename));
        }
      }
      if(!disposed&&message.revision===revision)await vscode.window.showTextDocument(target,{viewColumn:vscode.ViewColumn.Beside,preserveFocus:false,preview:false});
    }
    subscriptions.push(webview.onDidReceiveMessage(message=>{
      if (message?.type === 'ready') { ready = true; refresh(); }
      else if(message?.type==='savePng')void exportPng(message);
      else if(message?.type==='openSource')void openNativeSource(message).catch(()=>{});
      else if(message?.type==='analyzeLogic'||message?.type==='projectPetri')analyzeSelected(message);
      else if(message?.type==='conformanceGenerate'||message?.type==='conformanceCompare')void conformanceSelected(message);
      // No source writes, execution, URLs, clipboard or arbitrary commands.
    }));
    subscriptions.push(vscode.workspace.onDidChangeTextDocument(event=>{
      if (same(event.document.uri)) refresh();
      else if (related(event.document.uri)) refresh(true);
    }));
    // Explicit disk changes cover agent writes, including atomic rename/recreate.
    // Dirty buffers win over disk changes; no write is ever performed.
    if (document.uri.scheme === 'file') {
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.joinPath(document.uri,'..'),'*'));
      subscriptions.push(watcher, watcher.onDidCreate(uri=>{if(same(uri)||related(uri)) refresh(true);}),
        watcher.onDidChange(uri=>{if(same(uri)||related(uri)) refresh(true);}),
        watcher.onDidDelete(uri=>{if(same(uri)||related(uri)) refresh(true);}));
    }
    panel.onDidDispose(()=>{
      disposed = true; clearTimeout(timer);
      for (const sub of subscriptions) sub.dispose();
    });
    webview.html = makeHtml(webview, media, randomBytes(18).toString('base64'),vscode.Uri.joinPath);
  }
}
function deactivate() {}
module.exports = {activate,deactivate,DrakonPreviewProvider};
