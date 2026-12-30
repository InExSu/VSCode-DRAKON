'use strict';
// The VS Code 1.85 extension host runs Node 18; Playwright requires Node 20+.
// Keep Playwright in a separate Node 24 test process. The extension host
// communicates only named test operations via child-process IPC, not network.
const {chromium}=require('playwright');
const {setTimeout:sleep}=require('node:timers/promises');
let browser,frame,page;

async function findFrame(title,format){
  const deadline=Date.now()+18000;
  while(Date.now()<deadline){
    for(const context of browser.contexts())for(const p of context.pages())for(const f of p.frames()){
      try{
        const toolbar=f.locator('#title');
        if(await toolbar.count()&&await toolbar.textContent()===title&&await f.locator('#diagram-view').count()&&(!format||await f.locator('body').getAttribute('data-source-format')===format)){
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
    case 'findDsl':return findFrame(value,'dsl');
    case 'findNative':return findFrame(value,'native');
    case 'findRailwayProgramming':{
      const deadline=Date.now()+18000;
      while(Date.now()<deadline){for(const context of browser.contexts())for(const p of context.pages())for(const f of p.frames())try{const title=f.locator('#rp-title');if(await title.count()&&await title.textContent()===value&&await f.locator('#rp-map').count()){frame=f;page=p;return true;}}catch{}await sleep(100);}
      throw Error('Timeout: actual Railway Programming editor '+value);
    }
    case 'rpEvent':await frame.locator('#rp-event').selectOption(value);await frame.locator('#rp-dispatch').press('Enter');return true;
    case 'rpZoom':return frame.locator('#rp-zoom-reset').textContent();
    case 'rpWheelZoom':{
      const rect=await frame.locator('.rp-map').boundingBox();await page.mouse.move(rect.x+Math.min(80,rect.width/2),rect.y+Math.min(80,rect.height/2));await page.mouse.wheel(0,-60);return true;
    }
    case 'rpZoomPlus':await frame.locator('#rp-zoom-plus').press('Enter');return true;
    case 'rpZoomMinus':await frame.locator('#rp-zoom-minus').press('Enter');return true;
    case 'rpZoomReset':await frame.locator('#rp-zoom-reset').press('Enter');return true;
    case 'rpZoomFit':await frame.locator('#rp-zoom-fit').press('Enter');return true;
    case 'rpLabels':return frame.locator('#rp-event').evaluate(el=>({options:[...el.options].map(o=>[o.value,o.textContent]),station:document.querySelector('#rp-current-station').textContent,event:document.querySelector('#rp-current-event').textContent,signals:document.querySelector('#rp-signals').textContent,trace:document.querySelector('#rp-trace').textContent}));
    case 'rpState':return frame.locator('#rp-state').evaluate(el=>({value:JSON.parse(el.textContent),step:document.querySelector('#rp-step').textContent}));
    case 'rpOpenSource':await frame.locator('#rp-open-source').press('Enter');return true;
    case 'rpError':return frame.locator('#rp-error').textContent();
    case 'nativeOpenSource':await frame.locator('#open-native-source').press('Enter');return true;
    case 'rpCheck':await frame.locator('#rp-check').press('Enter');return frame.locator('#rp-report').textContent();
    case 'rpNext':await frame.locator('#rp-next').press('Enter');return true;
    case 'rpPrev':await frame.locator('#rp-prev').press('Enter');return true;
    case 'findPetri':{
      const deadline=Date.now()+18000;
      while(Date.now()<deadline){
        for(const context of browser.contexts())for(const p of context.pages())for(const f of p.frames())try{
          const title=f.locator('#petri-title');if(await title.count()&&await title.textContent()===value&&await f.locator('#petri-map').count()){frame=f;page=p;return true;}
        }catch{}
        await sleep(100);
      }throw Error('Timeout: actual Petri editor '+value);
    }
    case 'petriState':return frame.locator('#petri-status').evaluate(s=>({state:s.dataset.state,steps:Number(s.dataset.steps),revision:Number(s.dataset.revision),running:document.querySelector('#petri-play').getAttribute('aria-pressed'),playDisabled:document.querySelector('#petri-play').disabled,stepDisabled:document.querySelector('#petri-step').disabled,selected:document.querySelector('#petri-choice').value,visibility:document.visibilityState,marking:document.querySelector('#petri-marking').textContent,source:document.querySelector('#petri-source').textContent}));
    case 'petriCapability':return frame.locator('#petri-view').evaluate(b=>({disabled:b.disabled,state:b.dataset.support,title:b.title}));
    case 'petriProjection':{const b=frame.getByRole('button',{name:'Сеть Петри',exact:true});await b.press('Enter');return true;}
    case 'petriInput':await frame.locator('#petri-input').selectOption(value);return true;
    case 'petriRefs':return frame.locator('#petri-projection-refs').textContent();
    case 'petriSelect':await frame.locator('#petri-choice').selectOption(value);return true;
    case 'petriStep':await frame.locator('#petri-step').click();return true;
    case 'petriPlay':{
      const b=frame.locator('#petri-play');
      // A single real keyboard activation (no force click, simulated DOM
      // action, retries or arbitrary delay). Observe readiness first.
      await frame.waitForFunction(()=>{const b=document.querySelector('#petri-play');return b&&!b.disabled&&b.getAttribute('aria-pressed')==='false';});
      const before=await frame.locator('#petri-status').getAttribute('data-steps');
      await b.press('Enter');
      return frame.locator('#petri-status').evaluate((s,before)=>({before:Number(before),steps:Number(s.dataset.steps),revision:Number(s.dataset.revision),playing:document.querySelector('#petri-play').getAttribute('aria-pressed')==='true'}),before);
    }
    case 'petriReset':await frame.locator('#petri-reset').click();return true;

    case 'hasCanvas':return (await frame.locator('#area canvas').count())>0;
    case 'canvas':return frame.locator('#area canvas').first().evaluate(c=>c.toDataURL());
    case 'clickInsertion':{
      const canvas=frame.locator('#area canvas').first();
      const p=await canvas.evaluate(c=>{
        const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let left=c.width,right=-1,top=c.height,bottom=-1;
        for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
          const i=(y*c.width+x)*4,r=pixels[i],g=pixels[i+1],b=pixels[i+2];
          if((r===216&&g===245&&b===238)||(r===28&&g===81&&b===72)){
            left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
          }
        }
        if(right<left)throw Error('No visible native insertion pixels');
        return {x:(left+right)/2/c.width,y:(top+bottom)/2/c.height};
      });
      const r=await canvas.boundingBox();await page.mouse.click(r.x+p.x*r.width,r.y+p.y*r.height);return true;
    }
    case 'hierarchyCount':return frame.locator('.hierarchy-canvas canvas').count();
    // A VS Code 1.85 notification toast can obscure the lower editor.
    // Exercise real keyboard activation of the accessible disclosure, not a
    // forced click. The native insertion itself still uses physical mouse.
    case 'hierarchyButton':await frame.getByRole('button',{name:value,exact:true}).press('Enter');return true;
    case 'hierarchyText':return frame.locator('#hierarchy').textContent();
    case 'nativeSourceControls':return {duplicate:await frame.locator('#json-view').isVisible(),editor:await frame.locator('#open-native-source').isVisible()};
    case 'sourceVisible':return frame.locator('#source-text').isVisible();
    case 'source':return frame.locator('#source-text').textContent();
    case 'json':await frame.getByRole('button',{name:'Исходник',exact:true}).click();return true;
    case 'diagram':await frame.getByRole('button',{name:'ДРАКОН',exact:true}).click();return true;
    case 'railway':await frame.getByRole('button',{name:'Железная дорога',exact:true}).click();return true;
    case 'railPress':await frame.getByRole('button',{name:value,exact:true}).press('Enter');return true;
    case 'railTitle':return frame.locator('#railway-title').textContent();
    case 'railSummary':return frame.locator('#railway-summary').textContent();
    case 'railEdges':return frame.locator('#railway-world .edge').evaluateAll(es=>es.map(e=>[e.dataset.from,e.dataset.to,e.getAttribute('aria-label'),e.querySelector('.track').getAttribute('d')]));
    case 'railArrowIds':return frame.locator('#railway-world .edge:has(.track-arrow)').evaluateAll(es=>es.map(e=>e.dataset.id));
    case 'railColumns':return frame.locator('#railway-svg').evaluate(s=>({n:+s.dataset.columns,max:+s.dataset.maxColumns,mode:s.dataset.columnMode,width:s.getBoundingClientRect().width,hidden:document.querySelector('#railway-columns-controls').hidden,auto:document.querySelector('#railway-columns-auto').getAttribute('aria-pressed'),count:document.querySelector('#railway-columns-count').textContent,minus:document.querySelector('#railway-columns-minus').disabled,plus:document.querySelector('#railway-columns-plus').disabled}));
    case 'railMetrics':return frame.locator('#railway-svg').evaluate(svg=>{const rect=e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,top:r.top}};return {svg:rect(svg),toolbar:rect(document.querySelector('.toolbar')),railbar:rect(document.querySelector('.railway-toolbar')),footer:rect(document.querySelector('footer')),viewport:rect(document.querySelector('#viewport')),extent:{w:Number(svg.dataset.extentWidth),h:Number(svg.dataset.extentHeight)},transform:document.querySelector('#railway-world').getAttribute('transform'),label:document.querySelector('#reset').textContent,buttons:[...document.querySelectorAll('.controls button')].filter(b=>!b.hidden).map(b=>[b.id,rect(b)])};});
    case 'railZoom':return {label:await frame.locator('#reset').textContent(),transform:await frame.locator('#railway-world').getAttribute('transform')};
    case 'fit':await frame.locator('#fit-view').click();return true;
    case 'zoomPlus':await frame.locator('#plus').click();return true;
    case 'rpSaveSvg':
    case 'rpSavePng':
    case 'savePng':{
      const save=frame.locator(op==='rpSaveSvg'?'#rp-svg':op==='rpSavePng'?'#rp-png':'#save-png'),before=Number(await save.getAttribute('data-export-id'));
      // A receipt can arrive before VS Code finishes closing the previous
      // QuickInput overlay. Never type into that first (stale) visible input.
      const input=page.locator('.quick-input-widget input:visible').first();
      await input.waitFor({state:'hidden',timeout:15000});
      await save.click();
      const requestId=Number(await save.getAttribute('data-export-id'));
      if(requestId!==before+1||await save.getAttribute('data-export-state')!=='saving')throw Error('No new image export request');
      await input.waitFor({state:'visible',timeout:15000});
      await input.focus();
      if(value===null)await input.press('Escape');
      else{
        await input.fill(value);
        if(await input.inputValue()!==value)throw Error('Save dialog did not retain requested destination');
        await input.press('End');
        if(await input.inputValue()!==value)throw Error('Save destination changed before confirmation');
        await input.press('Enter');
      }
      // Fresh overlay must close; the suite still requires the exact receipt
      // and independently checks the bytes at the requested filesystem path.
      await input.waitFor({state:'hidden',timeout:15000});
      return requestId;
    }
    case 'logic':await frame.locator('#logic-analysis').click();return true;
    case 'modelReport':return frame.locator('#logic-model').evaluate(el=>({state:el.dataset.state,text:el.textContent,steps:el.querySelectorAll('ol li').length}));
    case 'showWitness':await frame.getByRole('button',{name:'Показать контрпример на железной дороге',exact:true}).press('Enter');return true;
    case 'witness':return frame.locator('#railway-svg').evaluate(s=>({start:s.querySelector('.witness-start')?.dataset.id??null,end:s.querySelector('.witness-end')?.dataset.id??null,edges:[...s.querySelectorAll('.witness-track')].map(e=>[e.dataset.from,e.dataset.to,e.dataset.sourceKey]),hidden:document.querySelector('#railway-witness').hidden}));
    case 'logicClose':await frame.locator('#logic-close').click();return true;
    case 'logicReport':return frame.locator('#logic-panel').evaluate(el=>({hidden:el.hidden,state:el.dataset.state,title:el.querySelector('#logic-title').textContent,summary:el.querySelector('#logic-summary').textContent,codes:[...el.querySelectorAll('[data-code]')].map(n=>n.dataset.code),text:el.querySelector('#logic-findings').textContent}));
    case 'rpSvgStatus':return frame.locator('#rp-svg').evaluate(el=>({requestId:Number(el.dataset.exportId),state:el.dataset.exportState,footer:document.querySelector('#rp-status').textContent}));
    case 'rpPngStatus':return frame.locator('#rp-png').evaluate(el=>({requestId:Number(el.dataset.exportId),state:el.dataset.exportState,footer:document.querySelector('#rp-status').textContent}));
    case 'pngStatus':return frame.locator('#save-png').evaluate(el=>({requestId:Number(el.dataset.exportId),state:el.dataset.exportState,footer:document.querySelector('#status').textContent}));
    case 'railBands':return Number(await frame.locator('#railway-svg').getAttribute('data-bands'));
    case 'location':return frame.locator('#location').textContent();
    case 'message':return frame.locator('#message').textContent();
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
