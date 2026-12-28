'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {decodePng,savePngFile}=require('../src/png');
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jh/oAAAAASUVORK5CYII=';
test('accept only bounded, complete PNG data',()=>{
 const b=decodePng(image);assert.equal(b.readUInt32BE(16),1);assert.equal(b.readUInt32BE(20),1);
 for(const data of ['data:image/svg+xml;base64,AA==',image+'garbage',image.slice(0,-12),55,'data:image/png;base64,'+'A'.repeat(33554433)])assert.throws(()=>decodePng(data));
 const oversized=Buffer.from(b);oversized.writeUInt32BE(8193,16);assert.throws(()=>decodePng('data:image/png;base64,'+oversized.toString('base64')));
});
test('save only a selected PNG and atomically replace a symlink without touching the source',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'drakon-png-test-'));
 try {
  const png=path.join(dir,'render.png'),txt=path.join(dir,'source.drakon'),bytes=decodePng(image);
  await fs.writeFile(txt,'source');await assert.rejects(savePngFile(txt,bytes));
  await fs.symlink(txt,png);await savePngFile(png,bytes);
  assert.equal(await fs.readFile(txt,'utf8'),'source');assert.deepEqual(await fs.readFile(png),bytes);
  assert.deepEqual((await fs.readdir(dir)).sort(),['render.png','source.drakon']);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('no-clobber PNG commit rejects a destination that appeared without confirmation',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'drakon-png-no-clobber-'));
 try{const filename=path.join(dir,'map.png');await fs.writeFile(filename,'existing');
  await assert.rejects(savePngFile(filename,decodePng(image),{replace:false}),/EEXIST/);
  assert.equal(await fs.readFile(filename,'utf8'),'existing');assert.deepEqual(await fs.readdir(dir),['map.png']);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
