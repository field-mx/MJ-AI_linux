import test from 'node:test';import assert from 'node:assert/strict';import {setTimeout as delay} from 'node:timers/promises';
import {publicProvider,publicCase,publicProfileList,publicProfileSignature} from '../../src/modules/public-profile-data.js';
import {mountPublicProfiles} from '../../src/modules/public-profile-controls.js';
import {renderProvider,renderCase,renderProviders} from '../../src/pages/providers.js';
const profile=(patch={})=>({id:'provider',displayName:'Voluntary public author',headline:'Public introduction',bio:'Public biography',skills:['Automation'],industries:[],updatedAt:null,...patch});
const material=(patch={})=>({id:'case-one',title:'Authorized material',problem:'Reported problem',approach:'Reported approach',outcome:'Claimed result requiring verification',providerProfileId:'provider',evidenceUrls:['https://example.test/evidence'],updatedAt:null,...patch});
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}}),tick=()=>new Promise(resolve=>setImmediate(resolve));
test('public profile/case response guards reject malformed200 instead of claiming empty and trim non-public fields',()=>{
 assert.deepEqual(publicProfileList({items:[],total:0}),{items:[],total:0});
 for(const bad of [{},{items:null,total:0},{items:[],total:'0'},{items:[profile(),profile()],total:2},{items:[profile({skills:'AI'})],total:1}])assert.throws(()=>publicProfileList(bad));
 assert.throws(()=>publicProvider(profile(),'wrong'));assert.throws(()=>publicCase(material({evidenceUrls:['javascript:alert(1)']})));assert.throws(()=>publicCase(material({evidenceUrls:['https://secret:password@example.test/']})));
 assert.equal(publicProvider({...profile(),email:'PRIVATE'}).email,undefined);assert.equal(publicCase({...material(),consentBasis:'PRIVATE'}).consentBasis,undefined);
 const a={item:publicProvider(profile()),cases:{items:[],total:0},missing:false};assert.equal(publicProfileSignature(a),publicProfileSignature({...a,meta:{check:'now'},casesError:true}));assert.notEqual(publicProfileSignature(a),publicProfileSignature({...a,item:profile({bio:'Edited biography'})}));
 assert.equal(publicProfileSignature({...a,mode:'provider'}),publicProfileSignature({...a,mode:'provider',cases:{items:[material({providerProfileId:'someone-else'})],total:1}}));
});
test('initial independent case failure preserves the public profile and retry remains outside changing status text',async()=>{
 const route={view:'expert',id:'provider'},c={get:async path=>{if(path.endsWith('/cases'))throw Error('PRIVATE_TRANSPORT');return {item:profile({bio:'<script>unsafe</script>'})};}};
 const html=await renderProvider(route,c);assert.match(html,/Voluntary public author/);assert.match(html,/&lt;script&gt;unsafe/);assert.match(html,/材料暂时未能读取/);assert.doesNotMatch(html,/PRIVATE_TRANSPORT|暂无已公开的运营授权/);assert.equal(c.publicResourceSnapshot.casesError,true);
 assert.match(html,/<p data-public-profile-status[^>]*>[^<]*<\/p><button[^>]*data-public-profile-retry/);
});
test('case material has honest labels and only a neutral private provider preference in the editable task context',async()=>{
 const c={get:async()=>({item:material()})},html=await renderCase({view:'case',id:'case-one'},c);assert.match(html,/运营授权展示材料/);assert.match(html,/不是平台已完成交易的证明/);assert.equal(c.context.kind,'guide');assert.deepEqual(c.context.journeyContext,{preferredExpertId:'provider'});assert.doesNotMatch(JSON.stringify(c.context),/Claimed result|Reported approach|case-one|evidence/);
 const directory=await renderProviders({}, {get:async path=>path.includes('/providers')?{items:[profile()],total:1}:Promise.reject(Error('cases failed'))});assert.match(directory,/Voluntary public author/);assert.match(directory,/展示材料读取未完成/);assert.doesNotMatch(directory,/暂无已公开的授权展示材料/);
});
test('a late initial renderer cannot set a new page context after navigation',async()=>{
 const route={view:'case',id:'case-one'};let release;const c={route,get:()=>new Promise(resolve=>release=resolve),context:{keep:'new page'}};const pending=renderCase(route,c);c.route={view:'learn'};release({item:material()});await assert.rejects(pending,e=>e.name==='AbortError');assert.deepEqual(c.context,{keep:'new page'});assert.equal(c.publicResourceSnapshot,undefined);
});

function harness(t,{mode='provider',fetchImpl,snapshot}={}){
 const docListeners=new Map(),viewListeners=new Map(),rootListeners=new Map(),body={matches:()=>false};let html='',writes=0,interval,cleared=0;
 const notice={textContent:'',focus(){doc.activeElement=notice;},scrollIntoView(options){fallbackScroll.push(options);}},retry={connected:true},scrolls=[],fallbackScroll=[];
 const region={isConnected:true,contains:node=>node?.inside===true,querySelectorAll:()=>[],get innerHTML(){return html;},set innerHTML(value){writes++;html=value;}};
 const view={scrollY:200,innerHeight:800,scrollTo:options=>scrolls.push(options),addEventListener:(key,fn)=>viewListeners.set(key,fn),removeEventListener:key=>viewListeners.delete(key)};
 const root={isConnected:true,querySelector:selector=>selector==='[data-public-profile-content]'?region:selector==='[data-public-profile-status]'?notice:null,addEventListener:(key,fn)=>rootListeners.set(key,fn),removeEventListener:key=>rootListeners.delete(key)};
 const doc={body,documentElement:{},activeElement:body,hidden:false,defaultView:view,querySelector:selector=>selector==='#redesign-content'?root:null,addEventListener:(key,fn)=>docListeners.set(key,fn),removeEventListener:key=>docListeners.delete(key)};
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:doc});t.after(()=>{if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;});
 t.mock.method(globalThis,'setInterval',(fn,ms)=>{assert.equal(ms,60000);interval=fn;return 871;});t.mock.method(globalThis,'clearInterval',id=>{assert.equal(id,871);cleared++;});
 const calls=[];t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url:String(url),options});return fetchImpl(String(url),options);});
 const route={view:mode==='provider'?'expert':'case',id:mode==='provider'?'provider':'case-one'},c={route};c.publicResourceSnapshot={route,mode,item:mode==='provider'?publicProvider(profile()):publicCase(material()),cases:mode==='provider'?{items:[],total:0}:null,missing:false,error:false,casesError:false,...snapshot};
 const cleanup=mountPublicProfiles(c);t.after(cleanup);return {c,doc,body,region,notice,retry,calls,scrolls,fallbackScroll,docListeners,viewListeners,rootListeners,cleanup,fire:()=>interval(),get writes(){return writes;},get html(){return html;},get cleared(){return cleared;}};
}
test('normal material changes are deferred for a header input and blur reads fresh rather than applying queued content',async t=>{
 let current='Old material';const f=harness(t,{fetchImpl:async url=>url.endsWith('/providers/provider')?response({item:profile()}):response({items:[material({title:current})],total:1})});
 f.doc.activeElement={matches:()=>true,value:'UNSUBMITTED_GLOBAL'};await f.fire();assert.equal(f.writes,0);assert.match(f.notice.textContent,/输入或操作结束/);
 current='Latest material';f.doc.activeElement=f.body;f.docListeners.get('focusout')();await delay(5);await tick();assert.match(f.html,/Latest material/);assert.doesNotMatch(f.html,/Old material/);assert.equal(f.calls.filter(c=>c.url.endsWith('/cases')).length,2);
});
test('profile404 immediately clears stale biography and invite actions during input; temporary failures and malformed200 retain reliable content',async t=>{
 let status=503,payload={error:'PRIVATE_FAULT'};const f=harness(t,{fetchImpl:async()=>response(payload,status)});f.doc.activeElement={matches:()=>true,value:'KEEP_INPUT'};
 await f.fire();assert.equal(f.writes,0);assert.match(f.notice.textContent,/尚未重新核验/);assert.equal(f.retry.connected,true);
 status=200;payload={};await f.fire();assert.equal(f.writes,0);assert.match(f.notice.textContent,/读取未完成/);
 status=404;await f.fire();assert.equal(f.writes,1);assert.match(f.html,/目前不可公开读取/);assert.doesNotMatch(f.html,/Public biography|provider-invite/);assert.equal(f.doc.activeElement.value,'KEEP_INPUT');assert.equal(f.c.publicResourceSnapshot.missing,true);
 status=200;payload={item:profile()};f.doc.activeElement=f.body;await f.fire();assert.match(f.html,/Public biography/);assert.match(f.html,/provider-invite/);
});
test('case read failures never erase valid provider; successful empty material response remains an honest empty state',async t=>{
 let casesFail=true;const f=harness(t,{fetchImpl:async url=>url.includes('/providers/')?response({item:profile({bio:'Current public biography'})}):casesFail?response({error:'PRIVATE_ERROR'},503):response({items:[],total:0})});
 await f.fire();assert.match(f.html,/Current public biography/);assert.match(f.notice.textContent,/项目材料本次未能核对/);assert.equal(f.c.publicResourceSnapshot.casesError,true);
 casesFail=false;await f.fire();assert.equal(f.c.publicResourceSnapshot.casesError,false);assert.match(f.html,/暂无已公开的运营授权展示材料/);assert.equal(f.retry.connected,true);
});
test('a focused removed case falls back visibly only after a404 detail confirmation; a listing gap200 keeps it',async t=>{
 let detailStatus=200,removed=false;const f=harness(t,{snapshot:{cases:{items:[publicCase(material())],total:1}},fetchImpl:async url=>url.includes('/providers/')?response({item:profile()}):url.endsWith('/cases')?response({items:[],total:0}):response(detailStatus===200?{item:material()}:{error:'missing'},detailStatus)});
 const node={dataset:{publicCaseId:'case-one'},contains:x=>x===focus,remove(){removed=true;f.doc.activeElement=f.body;}};const focus={inside:true,matches:()=>true};f.region.querySelectorAll=selector=>selector==='[data-public-case-id]'?[node]:[];f.doc.activeElement=focus;
 await f.fire();assert.equal(removed,false);assert.equal(f.writes,0);detailStatus=404;await f.fire();assert.equal(removed,true);assert.equal(f.doc.activeElement,f.notice);assert.deepEqual(f.fallbackScroll[0],{block:'nearest'});
});
test('a new interaction after a request began defers the late response, and cleanup aborts/removes all lifecycle hooks',async t=>{
 let release,first=true;const f=harness(t,{mode:'case',fetchImpl:async()=>{if(first){first=false;return new Promise(resolve=>release=resolve);}return response({item:material({title:'Latest title'})});}});
 const pending=f.fire();f.doc.activeElement={matches:()=>true,value:'KEEP'};release(response({item:material({title:'Queued old title'})}));await pending;assert.equal(f.writes,0);f.doc.activeElement=f.body;f.docListeners.get('focusout')();await delay(5);await tick();assert.match(f.html,/Latest title/);assert.doesNotMatch(f.html,/Queued old title/);
 const signal=f.calls[0].options.signal;f.cleanup();assert.equal(signal.aborted,true);assert.equal(f.cleared,1);assert.equal(f.docListeners.size,0);assert.equal(f.viewListeners.size,0);assert.equal(f.rootListeners.size,0);await f.fire();assert.equal(f.calls.length,2);
});
