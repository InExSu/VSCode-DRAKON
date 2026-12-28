'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const MAX_DATA_URL=33554432;
const SIGNATURE=Buffer.from('89504e470d0a1a0a','hex');
function decodePng(data){
  const prefix='data:image/png;base64,';
  if(typeof data!=='string'||data.length>MAX_DATA_URL||!data.startsWith(prefix))throw Error('Недопустимый PNG');
  const encoded=data.slice(prefix.length),bytes=Buffer.from(encoded,'base64');
  if(bytes.toString('base64')!==encoded||bytes.length<45||!bytes.subarray(0,8).equals(SIGNATURE))throw Error('Недопустимый PNG');
  if(bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')throw Error('Недопустимый заголовок PNG');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  if(!width||!height||width>8192||height>8192||width*height>24000000)throw Error('PNG превышает допустимый размер');
  let pos=8,hasImage=false,ended=false;
  while(pos+12<=bytes.length){
    const n=bytes.readUInt32BE(pos),type=bytes.toString('ascii',pos+4,pos+8),next=pos+12+n;
    if(next>bytes.length)break;
    if(type==='IDAT'&&n)hasImage=true;
    if(type==='IEND'){ended=n===0&&next===bytes.length;break;}
    pos=next;
  }
  if(!hasImage||!ended)throw Error('Неполный PNG');
  return bytes;
}
// Only the file selected in VS Code's Save dialog is passed here.
// A sibling temp file + rename never follows a final-component symlink
// or truncates a linked .drakon file. Failure leaves the destination intact.
async function saveImageFile(filename,bytes,extension,{replace=true}={}){
  if(!['png','svg'].includes(extension)||typeof filename!=='string'||!path.isAbsolute(filename)||path.extname(filename).toLowerCase()!=='.'+extension)throw Error('Выберите файл с расширением .'+extension);
  const temp=await fs.mkdtemp(path.join(path.dirname(filename),'.drakon-image-'));
  try{
    const staged=path.join(temp,'image.'+extension);
    await fs.writeFile(staged,bytes,{flag:'wx'});
    if(replace)await fs.rename(staged,filename);
    else await fs.link(staged,filename); // atomic no-clobber on same filesystem
  }finally{await fs.rm(temp,{recursive:true,force:true});}
}
const savePngFile=(filename,bytes,options)=>saveImageFile(filename,bytes,'png',options);
// Shared host bridge. The receiver accepts image data and a whitelisted
// view only; the destination always comes from the user's Save dialog.
function createPngSaver({vscode,document,webview,views,suffix,isReady,isDisposed,extraKeys=[],accept=()=>true,confirmOverwrite=false}){
  let saving=false;
  return async message=>{
    if(!isReady()||isDisposed()||saving)return;
    saving=true;const result={type:'pngSaved',requestId:message.requestId,ok:false};
    try{
      if(!Number.isSafeInteger(message.requestId)||message.requestId<=0||!views.includes(message.view)||!accept(message)||
        Object.keys(message).some(k=>!['type','requestId','view','data',...extraKeys].includes(k)))throw Error('Недопустимая команда PNG');
      const bytes=decodePng(message.data);
      const base=path.posix.basename(document.uri.path||'diagram').replace(suffix,'');
      const defaultUri=document.uri.scheme==='file'?vscode.Uri.joinPath(document.uri,'..',base+'-'+message.view+'.png'):undefined;
      const uri=await vscode.window.showSaveDialog({defaultUri,filters:{PNG:['png']},saveLabel:'Сохранить PNG'});
      if(!uri||isDisposed()||!accept(message))result.cancelled=true;
      else{
        if(uri.scheme!=='file')throw Error('Выберите локальный PNG-файл');
        let replace=!confirmOverwrite;
        if(confirmOverwrite){
          let exists=false;
          try{await fs.lstat(uri.fsPath);exists=true;}catch(e){if(e.code!=='ENOENT')throw e;}
          if(exists){
            const answer=await vscode.window.showWarningMessage('PNG-файл уже существует. Заменить его?',{modal:true},'Заменить');
            if(answer!=='Заменить'||isDisposed()||!accept(message)){result.cancelled=true;return;}
            replace=true;
          }
        }
        if(isDisposed()||!accept(message)){result.cancelled=true;return;}
        await savePngFile(uri.fsPath,bytes,{replace});result.ok=true;
      }
    }catch(e){result.error=e.message;}
    finally{saving=false;if(!isDisposed())void Promise.resolve(webview.postMessage(result)).catch(()=>{});}
  };
}
module.exports={decodePng,savePngFile,saveImageFile,createPngSaver};
