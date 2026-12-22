import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderWorkDetailBody,mountWorkFullscreen,handleWorkDetailAction} from '../../src/pages/work-detail.js';

test('v035 trial and legacy media keep comments outside the stage and the iframe isolated',()=>{
 const id='work_35353535-3535-4353-8353-353535353535';
 const render=(fields,mode)=>renderWorkDetailBody({work:{id,title:'<trial>',...fields},versions:[],otherWorks:[]},{mode});
 const trial=render({runtimeStatus:'static_sandbox',canTryOnPlatform:true,starRank:5,sandboxUrl:'/sandbox/works/'+id+'/index.html'},'try');
 const video=render({videoUrl:'https://example.test/video.mp4'});
 assert.match(trial,/全屏试用<\/span>/);
 assert.match(trial,/class="work-stage-scroll"><iframe class="work-sandbox-iframe"[^>]+sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"[^>]+><\/iframe><\/div>\s*<\/div><\/div>\s*<\/div>\s*<section class="work-comments"/);
 assert.match(video,/class="work-detail-demo-media"/);
 for(const html of [trial,video]){
  const prefix=html.split('<section class="work-comments"')[0].split('<section class="work-detail-main"')[1];
  assert.equal(prefix.match(/<div\b/g).length,prefix.match(/<\/div>/g).length);
  assert.doesNotMatch(html,/allow-same-origin|onclick=|<trial>/);
 }
 const css=readFileSync(new URL('../../src/styles/work-theme-frames.css',import.meta.url),'utf8');
 assert.match(css,/\.work-direct-stage\.is-sandbox,\s*\.work-stage-scroll,\s*\.work-sandbox-iframe\s*\{\s*overscroll-behavior:\s*contain/);
 assert.match(css,/\.work-stage-scroll\s*\{[^}]*overflow:\s*auto/);
 assert.match(css,/\.is-pseudo-fullscreen\)\s*\{[^}]*position:\s*fixed;[^}]*height:\s*100dvh/);
});

for(const mode of ['native','disabled','rejected']){
 test('v035 fullscreen '+mode+' supports exit, exact scroll restore and route cleanup',async t=>{
  const classes=()=>{
   const tokens=new Set();
   return {add:k=>tokens.add(k),remove:k=>tokens.delete(k),contains:k=>tokens.has(k),toggle:(k,on)=>on?tokens.add(k):tokens.delete(k)};
  };
  const doc=new EventTarget(),controller=new AbortController();
  const html={classList:classes()},span={},attrs={};
  const button={dataset:{action:'work-fullscreen'},focus(){},closest:s=>s==='[data-work-detail]'?{}:stage,
   setAttribute:(k,v)=>{attrs[k]=v;},querySelector:s=>s==='span'?span:{setAttribute(){}}};
  const stage={isConnected:true,classList:classes(),querySelector:()=>button};
  const restored=[];
  const setNative=element=>{doc.fullscreenElement=element;doc.dispatchEvent(new Event('fullscreenchange'));};
  Object.assign(doc,{documentElement:html,fullscreenEnabled:mode!=='disabled',exitFullscreen:async()=>setNative(null)});
  if(mode!=='disabled')stage.requestFullscreen=async()=>{
   if(mode==='rejected')throw Error('Unavailable');
   setNative(stage);
  };
  for(const [name,value] of Object.entries({document:doc,window:{scrollTo:position=>restored.push(position)},scrollX:0,scrollY:173})){
   const previous=Object.getOwnPropertyDescriptor(globalThis,name);
   t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name]);
   Object.defineProperty(globalThis,name,{configurable:true,value});
  }
  mountWorkFullscreen(stage,controller.signal);
  const click=()=>handleWorkDetailAction(button,{});
  for(const exit of ['button','escape','abort']){
   await click();
   assert.equal(doc.fullscreenElement===stage,mode==='native');
   assert.equal(stage.classList.contains('is-pseudo-fullscreen'),mode!=='native');
   assert.equal(html.classList.contains('work-stage-open'),true);
   assert.equal(span.textContent,'退出全屏');
   assert.equal(attrs['aria-pressed'],'true');
   if(exit==='abort')controller.abort();
   else if(exit==='button')await click();
   else doc.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
   assert.equal(html.classList.contains('work-stage-open'),false);
   assert.equal(stage.classList.contains('is-pseudo-fullscreen'),false);
   assert.equal(span.textContent,'全屏试用');
   assert.equal(attrs['aria-pressed'],'false');
   if(exit!=='abort')assert.deepEqual(restored.pop(),{left:0,top:173,behavior:'instant'});
   assert.equal(restored.length,0);
  }
 });
}
