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
async function savePngFile(filename,bytes){
  if(typeof filename!=='string'||!path.isAbsolute(filename)||!(/\.png$/i.test(filename)))throw Error('Выберите файл с расширением .png');
  const temp=await fs.mkdtemp(path.join(path.dirname(filename),'.drakon-png-'));
  try{
    const staged=path.join(temp,'image.png');
    await fs.writeFile(staged,bytes,{flag:'wx'});
    await fs.rename(staged,filename);
  }finally{await fs.rm(temp,{recursive:true,force:true});}
}
module.exports={decodePng,savePngFile};
