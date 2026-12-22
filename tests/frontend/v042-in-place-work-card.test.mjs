import test from 'node:test';
import assert from 'node:assert/strict';
import {mountWorkCard} from '../../src/modules/work-card.js';

const introUrl='?view=work&id=example';
const trialUrl=introUrl+'&mode=try';

function fixture(t,{mode='intro',prepare,leave}={}){
 const abort=new AbortController();
 const history={
  scrollRestoration:'auto',state:{},entries:[],backCount:0,
  pushState(state,_,url){this.state=state;this.entries.push(url);},
  replaceState(state,_,url){this.state=state;this.entries.splice(-1,1,url);},
  back(){this.backCount++;}
 };
 const browser={scrollY:371,getSelection:()=>({isCollapsed:true})};
 for(const [key,value] of Object.entries({history,window:browser})){
  const previous=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
 }
 const focus=opts=>assert.deepEqual(opts,{preventScroll:true});
 const intro={scrollTop:124,querySelector:()=>intro.available,available:true,querySelectorAll:()=>[],focus};
 const trial={focus,scrollTop:27};
 const back={contains:target=>target===back,toggleAttribute(){},setAttribute(){}};
 const card={
  querySelector:key=>key==='[data-work-intro]'?intro:trial,
  contains:target=>target!==back&&target.inside,
  removeAttribute(){this.busy=false;},setAttribute(){this.busy=true;},hasAttribute(){return this.busy;}
 };
 const root={
  isConnected:true,dataset:{workMode:mode},editing:false,
  querySelector:key=>key==='[data-work-card]'?card:back,
  closest:()=>root.editing,addEventListener:(_,callback)=>{root.click=callback;}
 };
 const go=mountWorkCard(root,{introUrl,trialUrl,prepare,leave,signal:abort.signal});
 function click(target,extra={}){
  let prevented=false;
  root.click({button:0,target,preventDefault(){prevented=true;},stopPropagation(){},...extra});
  return prevented;
 }
 const content={inside:true,closest:()=>null};
 const cta={inside:true,closest:key=>key==='[data-work-try]'||key==='a'};
 return {click,content,cta,back,history,root,card,intro,trial,abort,go,browser};
}

test('ordinary card clicks and keyboard links switch panels without scroll or extra history entries',async t=>{
 let started=0,ended=0;
 const f=fixture(t,{prepare:async()=>()=>{started++;},leave:()=>ended++});
 assert.equal(f.history.scrollRestoration,'manual');
 assert.equal(f.back.href,'/?view=works');
 assert.ok(f.click(f.content));
 await Promise.resolve();
 assert.equal(started,1);
 assert.equal(f.intro.hidden,true);
 assert.equal(f.trial.hidden,false);
 assert.equal(f.back.href,introUrl);
 assert.equal(f.back.title,'返回案例介绍');
 assert.deepEqual(f.history.entries,[trialUrl]);
 assert.ok(f.click(f.back));
 assert.equal(f.history.backCount,1);
 await f.go(false,{fromHistory:true});
 assert.equal(ended,1);
 assert.equal(f.back.href,'/?view=works');
 assert.equal(f.intro.hidden,false);
 assert.equal(f.intro.scrollTop,124);
 assert.equal(f.trial.hidden,true);
 assert.equal(f.browser.scrollY,371);
 await f.go(true,{fromHistory:true});
 assert.equal(started,2);
 assert.deepEqual(f.history.entries,[trialUrl]);
 f.abort.abort();
 assert.equal(f.history.scrollRestoration,'auto');
});

test('independent controls, selections, unavailable works and Studio edits do not trigger the card',t=>{
 const f=fixture(t);
 assert.equal(f.click(f.content,{ctrlKey:true}),false);
 assert.equal(f.click({...f.content,inside:false}),false);
 assert.equal(f.click({...f.content,closest:key=>key.includes('summary')}),false);
 f.browser.getSelection=()=>({isCollapsed:false});
 assert.equal(f.click(f.content),false);
 f.browser.getSelection=()=>({isCollapsed:true});
 f.root.editing=true;
 assert.equal(f.click(f.content),false);
 assert.equal(f.click(f.cta),true);
 f.root.editing=false;
 f.intro.available=false;
 assert.equal(f.click(f.content),false);
 assert.equal(f.trial.hidden,true);
 assert.deepEqual(f.history.entries,[]);
 f.intro.available=true;
 assert.equal(f.click(f.cta),true);
 assert.equal(f.trial.hidden,false);
});

test('direct entry returns locally, and denied or superseded navigation never starts a frame',async t=>{
 let resolve,starts=0;
 const f=fixture(t,{mode:'try',prepare:()=>new Promise(done=>{resolve=done;})});
 assert.equal(f.click(f.back),true);
 assert.deepEqual(f.history.entries,[introUrl]);
 assert.equal(f.intro.hidden,false);
 const denied=f.go(true,{fromHistory:true});
 resolve(null);
 await denied;
 assert.equal(f.trial.hidden,true);
 assert.deepEqual(f.history.entries,[introUrl]);
 const stale=f.go(true);
 await f.go(false,{fromHistory:true});
 resolve(()=>{starts++;});
 await stale;
 assert.equal(starts,0);
 assert.equal(f.trial.hidden,true);
 assert.equal(f.card.busy,false);
});
