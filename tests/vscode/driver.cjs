'use strict';
// The VS Code 1.85 extension host runs Node 18; Playwright requires Node 20+.
// Keep Playwright in a separate Node 24 test process. The extension host
// communicates only named test operations via child-process IPC, not network.
const {chromium}=require('playwright');
const {setTimeout:sleep}=require('node:timers/promises');
let browser,frame,page;

async function findFrame(title){
  const deadline=Date.now()+18000;
  while(Date.now()<deadline){
    for(const context of browser.contexts())for(const p of context.pages())for(const f of p.frames()){
      try{
        const toolbar=f.locator('#title');
        if(await toolbar.count()&&await toolbar.textContent()===title&&await f.locator('#diagram-view').count()){
          frame=f;page=p;return true;
        }
      }catch{ /* workbench may replace an iframe during navigation */ }
    }
    await sleep(100);
  }
  throw Error('Timeout: real webview '+title);
}
async function execute(op,value){
  switch(op){
    case 'connect':
      if(!/^\d+$/.test(value))throw Error('Invalid loopback port');
      // Old Electron does not implement Browser.setDownloadBehavior. Our
      // existing workbench context needs no download, focus or media overrides.
      browser=await chromium.connectOverCDP('http://127.0.0.1:'+value,{timeout:30000,noDefaults:true});
      return process.versions.node;
    case 'find':return findFrame(value);
    case 'hasCanvas':return (await frame.locator('#area canvas').count())>0;
    case 'canvas':return frame.locator('#area canvas').first().evaluate(c=>c.toDataURL());
    case 'sourceVisible':return frame.locator('#source-text').isVisible();
    case 'source':return frame.locator('#source-text').textContent();
    case 'json':await frame.getByRole('button',{name:'JSON',exact:true}).click();return true;
    case 'diagram':await frame.getByRole('button',{name:'Схема',exact:true}).click();return true;
    case 'revertIfVisible':{
      const button=page.getByRole('button',{name:'Revert',exact:true});
      if(await button.count()&&await button.first().isVisible()){await button.first().click();return true;}
      return false;
    }
    default:throw Error('Unexpected test operation '+op);
  }
}
process.on('message',async({id,op,value})=>{
  try{const result=await execute(op,value);process.send({id,result});}
  catch(e){process.send({id,error:e.message});}
});
// Parent stops this process, and the official runner then closes the workbench.
// Do not send Browser.close to the desktop under test.
