// Read-only browser regression. Supply an explicit TEST_BASE_URL and Playwright.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const base=process.env.TEST_BASE_URL;
if(!base)throw Error('TEST_BASE_URL is required; use an isolated server for candidate checks.');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const output=process.env.TEST_ARTIFACT_DIR||'/tmp/mijie-rapid-navigation';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),args:['--no-sandbox']});
const results=[];
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:width===390?844:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const ready=async view=>page.waitForFunction(view=>document.body.dataset.view===view&&document.querySelector('#redesign-content')?.dataset.ready==='true',view,{timeout:8000});
  try{
   // Throttle mobile CPU to exercise slow renders, not just fast desktop timing.
   if(width===390){const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});}
   await page.addInitScript(()=>{
    window.__navigationAnimations=[];
    if(document.startViewTransition){const native=document.startViewTransition.bind(document);document.startViewTransition=update=>{const state={};window.__navigationAnimations.push(state);const t=native(update);t.ready.then(()=>state.ready=true,()=>{});t.finished.then(()=>state.finished=true,()=>{});return t;};}
   });
   await page.goto(base+'/?view=info');await ready('info');await page.waitForTimeout(700);
   await page.evaluate(()=>window.__navigationAnimations=[]);
   await page.locator('#global-nav a[href="?view=rankings"]').click();
   const domestic=page.locator('.lb-scope button[data-scope=domestic]');
   await domestic.waitFor({state:'attached'});
   await page.waitForFunction(()=>!window.__navigationAnimations.length||window.__navigationAnimations.some(t=>t.ready));
   const box=await domestic.boundingBox();assert.ok(box,'ranking scope button has a hit area');
   const hit=await page.evaluate(b=>document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')?.dataset.scope,box);
   assert.equal(hit,'domestic','visible scope button must receive clicks during a page transition');
   await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   await page.waitForURL(url=>url.searchParams.get('scope')==='domestic',{timeout:4000});await ready('rankings');
   assert.equal(await page.locator('.lb-scope button[data-scope=domestic]').getAttribute('aria-pressed'),'true');
   // Real pointer input: consecutive navigations must settle on the latest choice.
   for(let i=0;i<18;i++){
    const view=['market','rankings','info'][i%3],target=await page.locator('#global-nav a[href="?view='+view+'"]').boundingBox();
    await page.mouse.click(target.x+target.width/2,target.y+target.height/2);await page.waitForTimeout(30);
   }
   await ready('info');
   await page.locator('.pitch-journey a[href="?view=rankings"]').click();
   await page.locator('.lb-scope button[data-scope=domestic]').waitFor({state:'attached'});
   await page.locator('#site-search').fill('DeepSeek');await page.locator('#global-search button').click();
   await page.waitForURL(url=>url.searchParams.get('q')==='DeepSeek',{timeout:4000});await ready('rankings');
   await page.goBack();await ready('rankings');
   await page.emulateMedia({reducedMotion:'reduce'});await page.goto(base+'/?view=info');await ready('info');
   assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0);
   await page.emulateMedia({reducedMotion:'no-preference'});
   await page.addInitScript(()=>{Element.prototype.animate=undefined;});
   await page.goto(base+'/?view=market');await ready('market');
   await page.locator('#global-nav a[href="?view=info"]').click();await ready('info');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(errors,[]);
   await page.screenshot({path:join(output,'rapid-navigation-'+width+'.png')});
   results.push({width,cpuRate:width===390?4:1,clicks:18,contentHit:hit,latestRoute:'info',scopeAndSearch:true,history:true,reducedMotion:true,noAnimationAPI:true,errors});
  }catch(error){await page.screenshot({path:join(output,'failure-'+width+'.png')}).catch(()=>{});throw error;}
  finally{await context.close();}
 }
 await writeFile(join(output,'result.json'),JSON.stringify({passed:true,results},null,2));
 console.log(JSON.stringify({passed:true,results}));
}finally{await browser.close();}
