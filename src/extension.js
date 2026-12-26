'use strict';
const vscode = require('vscode');
const {randomBytes} = require('node:crypto');
const {parseDiagram, MAX_SIZE} = require('./diagram');
const {makeHtml} = require('./html');

function activate(context) {
  const provider = new DrakonPreviewProvider(context.extensionUri);
  context.subscriptions.push(vscode.window.registerCustomEditorProvider(
    'inexsu.drakonPreview', provider,
    {supportsMultipleEditorsPerDocument:true, webviewOptions:{retainContextWhenHidden:true}}));
}

class DrakonPreviewProvider {
  constructor(extensionUri) { this.extensionUri = extensionUri; }
  resolveCustomTextEditor(document,panel) {
    const {webview} = panel;
    const media = vscode.Uri.joinPath(this.extensionUri,'media');
    webview.options = {enableScripts:true,localResourceRoots:[media],enableCommandUris:false};
    let disposed = false, ready = false, revision = 0, timer;
    const same = uri => uri.toString() === document.uri.toString();
    const subscriptions = [];
    const send = (text,error,version) => {
      if (disposed || !ready || version !== revision) return;
      let diagram;
      try { if (!error) diagram = parseDiagram(text); }
      catch (e) { error = e.message; }
      // The JSON tab displays exactly this bounded document as inert text.
      // It is never executed, parsed by the webview, or sent outside the editor.
      const sourceText = typeof text === 'string' && text.length <= MAX_SIZE ? text : undefined;
      void Promise.resolve(webview.postMessage(error ? {type:'document',revision:version,error,sourceText}
        : {type:'document',revision:version,diagram,sourceText})).catch(()=>{});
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
    subscriptions.push(webview.onDidReceiveMessage(message=>{
      if (message?.type === 'ready') { ready = true; refresh(); }
      // No bridge for writes, execution, URLs, clipboard or commands.
    }));
    subscriptions.push(vscode.workspace.onDidChangeTextDocument(event=>{
      if (same(event.document.uri)) refresh();
    }));
    // Explicit disk changes cover agent writes, including atomic rename/recreate.
    // Dirty buffers win over disk changes; no write is ever performed.
    if (document.uri.scheme === 'file') {
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.joinPath(document.uri,'..'),'*'));
      subscriptions.push(watcher, watcher.onDidCreate(uri=>{if(same(uri)) refresh(true);}),
        watcher.onDidChange(uri=>{if(same(uri)) refresh(true);}),
        watcher.onDidDelete(uri=>{if(same(uri)) refresh(true);}));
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
