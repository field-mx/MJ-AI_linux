import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {mountTaskMarket,taskMarketSignature} from '../../src/modules/task-market-controls.js';

const task=(patch={})=>({id:'task-a',title:'Public task',description:'A bounded request',budget:100,deadline:'一周内',category:'project',status:'matching',createdAt:'2026-11-09T00:00:00Z',tags:['AI'],publisher:{id:'publisher',name:'Public publisher'},context:null,journeyContext:null,...patch});
const list=(items=[task()],extra={})=>({items,total:items.length,page:2,pageSize:12,...extra});
const response=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json'}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('task semantic comparison ignores source metadata and object-key order but detects task and page changes',()=>{
 const before=list(undefined,{meta:{revision:1,generatedAt:'yesterday'}});
 const reordered=Object.fromEntries(Object.entries(before.items[0]).reverse());
 assert.equal(taskMarketSignature(before),taskMarketSignature({...before,items:[reordered],meta:{revision:999,lastAttemptAt:'today'}}));
 for(const changed of [list([task({status:'closed'})]),list([task({title:'Revised task'})]),list([task({publisher:{id:'publisher',name:'Changed publisher'}})]),list([]),{...before,total:20},{...before,page:3}])assert.notEqual(taskMarketSignature(before),taskMarketSignature(changed));
 assert.equal(taskMarketSignature({item:task(),meta:{revision:1}},{detail:true}),taskMarketSignature({item:reordered,meta:{revision:2}},{detail:true}));
});

test('malformed successful task responses reject instead of being interpreted as an empty list',()=>{
 for(const payload of [null,[],{},{...list(),items:null},list([],{total:-1}),list([],{total:'0'}),list([],{page:0}),list([],{pageSize:0}),list([],{pageSize:51}),list([task()],{total:0}),list([task({budget:'100'})]),list([task({publisher:null})]),list([task({tags:'AI'})]),list([task({id:''})])])assert.throws(()=>taskMarketSignature(payload));
 for(const item of [null,[],{},task({title:123}),task({description:null})])assert.throws(()=>taskMarketSignature({item},{detail:true}));
 assert.doesNotThrow(()=>taskMarketSignature(list([])));
});
test('public background changes refresh independently of an unchanged task and never disclose private journey intent',async t=>{
 const item=task({context:{kind:'industry',applicationId:'app-one',industryId:null,modelIds:[]},journeyContext:{applicationId:'app-one',preferredExpertId:'PRIVATE_EXPERT',goal:'PRIVATE_GOAL'}});let sourceStatus=200,title='公开背景甲';
 const f=harness(t,{detail:true,fetchImpl:async url=>String(url).includes('/tasks/')?response({item}):response(sourceStatus===200?{item:{title,industryId:'office'}}:{error:'PRIVATE_TRANSPORT'},sourceStatus)});
 await f.fire();assert.match(f.html,/公开背景甲/);assert.equal(f.calls.filter(call=>call.url.includes('/applications/')).length,1);assert.ok(!f.calls.some(call=>call.url.includes('/providers/')));assert.doesNotMatch(f.html,/PRIVATE_|remove-draft-source/);
 sourceStatus=503;await f.fire();assert.match(f.html,/公开背景甲/);assert.match(f.html,/保留上次可读/);const writes=f.writes;await f.fire();assert.equal(f.writes,writes);
 sourceStatus=404;await f.fire();assert.match(f.html,/已撤回或不可访问/);assert.doesNotMatch(f.html,/公开背景甲/);assert.match(f.html,/联系发布者/);
 sourceStatus=200;title='公开背景乙';await f.fire();assert.match(f.html,/公开背景乙/);assert.equal(f.c.task.id,item.id);
});
test('task polling retains post reference query parameters and follows source withdrawal and recovery',async t=>{
 const item=task({journeyContext:{postIds:['post-a'],goal:'PRIVATE_GOAL'}});let status=200;
 const f=harness(t,{detail:true,fetchImpl:async url=>{const parsed=new URL(url,'http://local.test');if(parsed.pathname.includes('/tasks/'))return response({item});assert.equal(parsed.pathname,'/api/public/references');assert.equal(parsed.searchParams.get('kind'),'post');assert.equal(parsed.searchParams.get('id'),'post-a');return response(status===200?{item:{kind:'post',id:'post-a',title:'Current public post',route:{view:'post',id:'post-a'},archived:false,closed:false}}:{error:'not readable'},status);}});
 await f.fire();assert.match(f.html,/Current public post/);assert.doesNotMatch(f.html,/PRIVATE_GOAL/);status=503;await f.fire();assert.match(f.html,/Current public post/);assert.match(f.html,/保留上次可读/);status=404;await f.fire();assert.doesNotMatch(f.html,/Current public post/);assert.match(f.html,/已撤回或不可访问/);status=200;await f.fire();assert.match(f.html,/Current public post/);
});
test('a confirmed source404 arriving after typing starts redacts only that reference and cannot revive its old name on later failure',async t=>{
 const item=task({journeyContext:{postIds:['post-a']}});let release,first=true;
 const f=harness(t,{detail:true,fetchImpl:async url=>{if(String(url).includes('/tasks/'))return response({item});if(first){first=false;return new Promise(resolve=>release=resolve);}return response({error:'temporarily unavailable'},503);}});
 const label={textContent:'Old public name'},state={textContent:'Old check status'},node={dataset:{taskPublicReference:'post:post-a'},querySelector:selector=>selector==='[data-task-reference-label]'?label:selector==='[data-task-reference-state]'?state:null};
 f.region.querySelectorAll=selector=>selector==='[data-task-public-reference]'?[node]:[];f.c.taskReferences={taskId:'task-a',items:[{kind:'post',id:'post-a',title:'Old public name',route:{view:'post',id:'post-a'},status:'available'}]};
 await f.fire();assert.equal(typeof release,'function');const input={matches:()=>true,value:'Unsubmitted writing'};f.doc.activeElement=input;release(response({error:'not public'},404));await tick();
 assert.equal(f.writes,0);assert.equal(label.textContent,'当前无法打开这份公开资料');assert.match(state.textContent,/已撤回或不可访问/);assert.equal(f.doc.activeElement,input);assert.equal(input.value,'Unsubmitted writing');assert.equal(f.c.task.id,'task-a');assert.equal(f.c.taskReferences.items[0].status,'unavailable');assert.equal(f.c.taskReferences.items[0].title,undefined);
 f.doc.activeElement=f.body;f.documentListeners.get('focusout')();await delay(10);await tick();assert.doesNotMatch(f.html,/Old public name/);assert.match(f.html,/未取得新的可靠核对/);
});
test('an interaction started during public-background lookup defers that lookup and obtains fresh data after blur',async t=>{
 const item=task({context:{kind:'model',modelIds:['model-a']}});let release,first=true;
 const f=harness(t,{detail:true,fetchImpl:async url=>{if(String(url).includes('/tasks/'))return response({item});if(first){first=false;return new Promise(resolve=>release=resolve);}return response({item:{displayName:'Fresh background'}});}});
 await f.fire();assert.equal(typeof release,'function');f.doc.activeElement={matches:()=>true};release(response({item:{displayName:'Stale background'}}));await tick();assert.equal(f.writes,0);
 f.doc.activeElement=f.body;f.documentListeners.get('focusout')();await delay(10);await tick();assert.match(f.html,/Fresh background/);assert.doesNotMatch(f.html,/Stale background/);
});

// A small event/request harness tests lifecycle and commit contracts, not browser layout.
function harness(t,{detail=false,fetchImpl,initialPayload=list()}={}){
 const documentListeners=new Map(),windowListeners=new Map(),rootListeners=new Map();
 const body={matches:()=>false},notice={dataset:{},contains:node=>node===notice||node===retryButton,focus(){doc.activeElement=notice;}};
 let writes=0,html='',interval,signal,cleared=0,noticeWrites=0,noticeHTML='',retryButton=null;
 const scrollCalls=[],noticeViewCalls=[];
 notice.scrollIntoView=options=>noticeViewCalls.push(options);
 Object.defineProperty(notice,'innerHTML',{get:()=>noticeHTML,set(value){
  noticeWrites++;noticeHTML=value;
  if(retryButton&&doc.activeElement===retryButton)doc.activeElement=body;
  retryButton=value.includes('data-task-market-retry')?{focus(){doc.activeElement=this;},matches:()=>false}:null;
 }});
 const region={isConnected:true,contains:()=>false,querySelectorAll:()=>[]};
 Object.defineProperty(region,'innerHTML',{set(value){writes++;html=value;region.onPaint?.();}});
 const view={scrollY:200,innerHeight:800,scrollTo:options=>scrollCalls.push(options),addEventListener:(key,fn)=>windowListeners.set(key,fn),removeEventListener:key=>windowListeners.delete(key)};
 const root={isConnected:true,querySelector(selector){if(selector==='[data-task-refresh-notice]')return notice;if(selector===(detail?'[data-task-detail]':'[data-task-results]'))return region;return null;},addEventListener:(key,fn)=>rootListeners.set(key,fn),removeEventListener:key=>rootListeners.delete(key)};
 const doc={body,documentElement:{},activeElement:body,hidden:false,defaultView:view,querySelector:selector=>selector==='#redesign-content'?root:null,addEventListener:(key,fn)=>documentListeners.set(key,fn),removeEventListener:key=>documentListeners.delete(key)};
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:doc});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;});
 t.mock.method(globalThis,'setInterval',(fn,ms)=>{assert.equal(ms,60000);interval=fn;return 987;});
 t.mock.method(globalThis,'clearInterval',value=>{assert.equal(value,987);cleared++;});
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url:String(url),options});signal=options.signal;return fetchImpl(url,options);});
 const c={route:detail?{view:'task',id:'task-a'}:{view:'market',industry:'commerce',q:'AI',category:'project',sort:'budget_desc',page:2,minBudget:10,maxBudget:1000},task:task(),marketIndustries:[],marketSnapshot:{payload:initialPayload},isFavorite:()=>false,user:null};
 const cleanup=mountTaskMarket(c);t.after(cleanup);
 return {c,doc,body,notice,region,view,calls,scrollCalls,noticeViewCalls,documentListeners,windowListeners,rootListeners,cleanup,fire:async()=>{interval();await tick();},get writes(){return writes;},get html(){return html;},get signal(){return signal;},get cleared(){return cleared;},get noticeWrites(){return noticeWrites;},get retryButton(){return retryButton;}};
}

test('list polling is read-only, ignores unrelated metadata, preserves valid content on failure and accepts a real empty response',async t=>{
 let next=response(list(undefined,{meta:{revision:9999}}));
 const f=harness(t,{fetchImpl:async()=>{if(next instanceof Error)throw next;return next;}});
 await f.fire();assert.equal(f.writes,0);
 const url=new URL(f.calls[0].url,'http://local.test');
 assert.equal(url.pathname,'/api/public/tasks');
 for(const [key,value]of Object.entries({industry:'commerce',q:'AI',category:'project',sort:'budget_desc',page:'2',minBudget:'10',maxBudget:'1000'}))assert.equal(url.searchParams.get(key),value);
 assert.equal(f.calls[0].options.method,undefined);assert.equal(f.calls[0].options.body,undefined);
 next=Error('PRIVATE transport detail');await f.fire();
 assert.equal(f.writes,0);assert.equal(f.notice.dataset.taskRefreshState,'error');
 assert.match(f.notice.innerHTML,/保留当前内容/);assert.match(f.notice.innerHTML,/data-task-market-retry/);assert.doesNotMatch(f.notice.innerHTML,/PRIVATE/);
 next=response({});await f.fire();assert.equal(f.writes,0);
 next=response(list([]));await f.fire();
 assert.equal(f.writes,1);assert.equal(f.c.marketSnapshot.payload.total,0);assert.match(f.html,/暂时没有符合条件/);
 assert.equal(f.notice.dataset.taskRefreshState,'ready');
 next=response(list([],{meta:{revision:12345}}));await f.fire();assert.equal(f.writes,1);
 f.cleanup();assert.equal(f.signal.aborted,true);assert.equal(f.cleared,1);
 assert.equal(f.documentListeners.size,0);assert.equal(f.windowListeners.size,0);assert.equal(f.rootListeners.size,0);
 const count=f.calls.length;await f.fire();assert.equal(f.calls.length,count);
});

test('interaction after an asynchronous response starts discards that response and blur obtains a fresh snapshot',async t=>{
 let resolveFirst;
 const first=new Promise(resolve=>resolveFirst=resolve);
 const latest=task({title:'Latest after interaction'});
 let calls=0;
 const f=harness(t,{detail:true,fetchImpl:async()=>++calls===1?first:response({item:latest})});
 await f.fire();assert.equal(f.calls.length,1);
 f.doc.activeElement={matches:()=>true};
 resolveFirst(response({item:task({title:'Discarded older response',status:'closed'})}));await tick();
 assert.equal(f.writes,0);assert.equal(f.c.task.status,'matching');
 f.doc.activeElement=f.body;f.documentListeners.get('focusout')();await delay(10);await tick();
 assert.equal(f.calls.length,2);assert.equal(f.writes,1);assert.equal(f.c.task.title,latest.title);
 assert.doesNotMatch(f.html,/Discarded older response/);
 f.doc.activeElement={matches:()=>true};await f.fire();assert.equal(f.calls.length,2);
 f.c.route={view:'learn'};f.doc.activeElement=f.body;await f.fire();assert.equal(f.calls.length,2);
});

test('detail 404 removes prior actions, transient or malformed reads retain reliable detail, and a later valid item recovers',async t=>{
 let next=response({});
 const f=harness(t,{detail:true,fetchImpl:async()=>next});
 await f.fire();assert.equal(f.writes,0);assert.equal(f.c.task.id,'task-a');
 next=response({error:'PRIVATE server error'},500);await f.fire();
 assert.equal(f.writes,0);assert.equal(f.c.task.id,'task-a');assert.doesNotMatch(f.notice.innerHTML,/PRIVATE/);
 next=response({error:'not available'},404);await f.fire();
 assert.equal(f.writes,1);assert.equal(f.c.task,null);assert.equal(f.notice.dataset.taskRefreshState,'missing');
 assert.match(f.html,/任务已不可用/);assert.doesNotMatch(f.html,/data-action="(?:contact|close-task|duplicate-task|favorite)"/);
 next=response({error:'still missing'},404);await f.fire();assert.equal(f.writes,1);
 next=response({item:task({id:'different-task'})});await f.fire();assert.equal(f.writes,1);assert.equal(f.c.task,null);
 next=response({item:task({status:'closed'})});await f.fire();
 assert.equal(f.writes,2);assert.equal(f.c.task.status,'closed');assert.match(f.html,/查看已有会话/);assert.equal(f.notice.dataset.taskRefreshState,'ready');
});

test('content editing and hidden documents defer reads, focus resumes, and cleanup discards an in-flight result',async t=>{
 let finish;
 const pending=new Promise(resolve=>finish=resolve);
 const f=harness(t,{detail:true,fetchImpl:async()=>pending});
 f.doc.activeElement={matches:selector=>selector.includes('contenteditable')};
 await f.fire();assert.equal(f.calls.length,0);
 f.doc.activeElement=f.body;f.doc.hidden=true;
 f.windowListeners.get('focus')();await tick();assert.equal(f.calls.length,0);
 f.doc.hidden=false;f.documentListeners.get('visibilitychange')();await tick();assert.equal(f.calls.length,1);
 f.cleanup();assert.equal(f.signal.aborted,true);
 finish(response({item:task({title:'Must not commit after exit'})}));await tick();
 assert.equal(f.writes,0);assert.equal(f.c.task.title,'Public task');
 assert.equal(f.documentListeners.size,0);assert.equal(f.windowListeners.size,0);
});

test('repeated identical failure and 404 notices retain the actual retry node and its focus',async t=>{
 let status=500;
 const f=harness(t,{detail:true,fetchImpl:async()=>response({error:'not readable'},status)});
 await f.fire();
 const failedRetry=f.retryButton;failedRetry.focus();
 const before=f.noticeWrites;
 await f.fire();
 assert.equal(f.noticeWrites,before);assert.equal(f.retryButton,failedRetry);assert.equal(f.doc.activeElement,failedRetry);
 status=404;await f.fire();
 assert.equal(f.doc.activeElement,f.notice); // The previous error retry was actually replaced.
 const missingRetry=f.retryButton;missingRetry.focus();
 const afterMissing=f.noticeWrites;
 await f.fire();
 assert.equal(f.noticeWrites,afterMissing);assert.equal(f.retryButton,missingRetry);assert.equal(f.doc.activeElement,missingRetry);
});

test('restored focus uses its own viewport offset ahead of an earlier visible card anchor',async t=>{
 const before=list([task(),task({id:'task-b'})]);
 const f=harness(t,{initialPayload:before,fetchImpl:async()=>response(list([task({title:'Updated first task'}),task({id:'task-b'})]))});
 let painted=false;
 const firstCard={dataset:{taskId:'task-a'},getBoundingClientRect:()=>({top:painted?-50:-100,bottom:200})};
 const secondCard={dataset:{taskId:'task-b'},getBoundingClientRect:()=>({top:painted?650:300,bottom:1000}),querySelectorAll:()=>[newFocus]};
 const focusNode=top=>({id:'',tagName:'A',textContent:'Second task',matches:()=>false,hasAttribute:key=>key==='href',getAttribute:key=>key==='href'?'?view=task&id=task-b':null,closest:()=>secondCard,getBoundingClientRect:()=>({top}),focus(){f.doc.activeElement=this;}});
 const oldFocus=focusNode(350),newFocus=focusNode(700);
 f.region.contains=node=>node===oldFocus||node===newFocus;
 f.region.querySelectorAll=selector=>selector.includes('.task-card')?[firstCard,secondCard]:[];
 f.region.onPaint=()=>{painted=true;f.doc.activeElement=f.body;};
 f.doc.activeElement=oldFocus;
 await f.fire();
 assert.equal(f.doc.activeElement,newFocus);
 assert.deepEqual(f.scrollCalls,[{top:550,behavior:'instant'}]); //200+(700-350), not the first card's250.
 assert.equal(f.noticeViewCalls.length,0);
});

test('a removed focused task scrolls only its stable fallback into view and skips stale scroll restoration',async t=>{
 const f=harness(t,{fetchImpl:async()=>response(list([]))});
 let painted=false;
 const card={dataset:{taskId:'task-a'},getBoundingClientRect:()=>({top:50,bottom:350})};
 const removed={id:'',tagName:'A',textContent:'Removed task',matches:()=>false,hasAttribute:key=>key==='href',getAttribute:key=>key==='href'?'?view=task&id=task-a':null,closest:()=>card,getBoundingClientRect:()=>({top:100})};
 f.region.contains=node=>!painted&&node===removed;
 f.region.querySelectorAll=selector=>selector.includes('.task-card')&&!painted?[card]:[];
 f.region.onPaint=()=>{painted=true;f.doc.activeElement=f.body;};
 f.doc.activeElement=removed;
 await f.fire();
 assert.equal(f.doc.activeElement,f.notice);
 assert.deepEqual(f.noticeViewCalls,[{block:'nearest'}]);
 assert.equal(f.scrollCalls.length,0);
 assert.match(f.notice.innerHTML,/先前聚焦的任务入口已变化/);
});
