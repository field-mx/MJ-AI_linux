import test from 'node:test';import assert from 'node:assert/strict';
import {renderCommunity,renderPost,renderCommunityPost,renderCommunityResults} from '../../src/pages/community.js';
import {communityTopics,communityPostRoute,communityReturnRoute,communityKey,validateCommunityPayload} from '../../src/modules/community-data.js';
import {mountCommunity} from '../../src/modules/community-controls.js';
import {createCommunityState} from '../../src/modules/community-state.js';
const item=(patch={})=>({id:'post-a',title:'A public question',body:'A bounded discussion',excerpt:'A bounded discussion',topic:'question',topicName:'AI提问',images:[],author:{id:'writer',name:'Public writer'},publishedAt:'2026-11-09T08:00:00Z',updatedAt:null,version:1,isTest:true,...patch});
const list=(items=[item()])=>({items,total:items.length,page:1,pageSize:12,topics:communityTopics,revision:JSON.stringify(items)});
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
test('community share routes retain only local filter values, never an arbitrary return URL',()=>{
 const route={view:'community',q:'AI & 本地',topic:'tools',page:3,limit:24,returnTo:'https://private.test',email:'SECRET'};
 const post=communityPostRoute('post-a',route);assert.deepEqual(communityReturnRoute(post),{view:'community',q:route.q,topic:route.topic,page:3,limit:24});assert.ok(!JSON.stringify(post).includes('SECRET'));assert.equal(communityReturnRoute({returnTo:'https://other.test'}).view,'community');
 assert.equal(communityKey({view:'community'}),communityKey({view:'community',page:'1',limit:'12'}));
});

test('recommended feed reuses all public topics and channel changes retain applied search and page size',async()=>{
 const requests=[],context={get:async(path,query)=>{requests.push({path,query});return list();}};
 const html=await renderCommunity({view:'community',q:'AI & 图片',limit:'24',page:'3'},context);
 assert.deepEqual(requests,[{path:'/api/public/community/posts',query:{q:'AI & 图片',topic:'all',page:'3',limit:'24'}}]);
 const channels=[...html.matchAll(/<a data-route class="community-topic-link[^>]*href="([^"]+)"([^>]*)>([^<]+)<\/a>/g)].map(([,href,attributes,name])=>({route:new URLSearchParams(href.replaceAll('&amp;','&').slice(1)),attributes,name}));
 assert.deepEqual(channels.map(c=>c.name),['推荐',...communityTopics.map(t=>t.name)]);
 assert.equal(channels[0].route.has('topic'),false);assert.match(channels[0].attributes,/aria-current="page"/);
 for(const channel of channels){assert.equal(channel.route.get('q'),'AI & 图片');assert.equal(channel.route.get('limit'),'24');assert.equal(channel.route.get('page'),'1');assert.equal(channel.route.get('view'),'community');}
 assert.deepEqual(channels.slice(1).map(c=>c.route.get('topic')),communityTopics.map(t=>t.id));
 const defaults=await renderCommunity({view:'community'},context);assert.equal(requests.at(-1).query.topic,'all');assert.equal(requests.at(-1).query.page,1);
 assert.doesNotMatch(defaults,/class="community-stream-search" open/);
 for(const view of ['post-edit','my-posts','my-replies','community-notifications','market','guide'])assert.ok(defaults.includes('view='+view),view);
});

test('feed cards keep real public images and text excerpts without fabricating interaction counts',()=>{
 const image={id:'photo-1',url:'/api/public/community/media/photo-1',alt:'作者自己的配图',width:400,height:700};
 const html=renderCommunityResults(list([item({id:'text-post',excerpt:'Only the real public excerpt'}),item({id:'image-post',title:'Actual image title',images:[image],excerpt:'Not extra image-card copy'})]),{view:'community',topic:'tools',q:'hello',page:2,limit:12});
 assert.match(html,/Only the real public excerpt/);assert.match(html,/Actual image title/);assert.match(html,/src="\/api\/public\/community\/media\/photo-1"/);assert.match(html,/width="400" height="700"/);
 assert.doesNotMatch(html,/Not extra image-card copy|点赞|收藏|likeCount|favoriteCount/);
 assert.match(html,/communityTopic=tools/);assert.match(html,/communityQ=hello/);assert.match(html,/communityPage=2/);
});
test('public text is escaped and an image cannot inject an external address or markup',()=>{
 const html=renderCommunityPost(item({title:'<script>bad()</script>',body:'<img src=x onerror=bad()>\nprivate is not HTML',author:{id:'writer',name:'<svg onload=bad()>'}}));
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img src=x'));assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;svg/);
 for(const data of [{},{...list(),total:-1},list([item({images:[{id:'image-a',url:'https://other.test/file',alt:'x',width:20,height:30}]})]),list([item({author:{id:'writer',name:null}})])])assert.throws(()=>validateCommunityPayload(data));
});
test('detail return restores the unsubmitted form and reading anchor without stealing new outside focus',()=>{
 const state=createCommunityState(),route={view:'community'},scrolls=[],body={},form={elements:{q:{value:'unsent keyword'},topic:{value:'tools'}},contains:()=>false};
 const doc={body,documentElement:{},activeElement:body,querySelector:()=>null,defaultView:{scrollY:350,scrollTo:o=>scrolls.push(o.top)}};
 let top=40;const link={focus(){doc.activeElement=this;},matches:()=>false},card={dataset:{postId:'post-a'},getBoundingClientRect:()=>({top,bottom:top+300}),querySelector:()=>link};link.closest=()=>card;
 const root={ownerDocument:doc,querySelector:s=>s==='#community-filters'?form:null,querySelectorAll:()=>[card]};
 doc.activeElement=link;state.capture(root,route);form.elements.q.value='applied';form.elements.topic.value='all';doc.activeElement=body;doc.defaultView.scrollY=0;top=120;
 state.restore(root,{view:'community',page:'1',limit:'12'},{initialFocus:body});assert.equal(form.elements.q.value,'unsent keyword');assert.equal(form.elements.topic.value,'tools');assert.equal(doc.activeElement,link);assert.equal(scrolls.at(-1),80);
 const external={matches:()=>false};doc.activeElement=external;state.restore(root,route,{initialFocus:body});assert.equal(doc.activeElement,external);assert.equal(scrolls.length,1);
});

test('community return restores expanded tools and horizontal channel position together with unsent search',()=>{
 const state=createCommunityState(),route={view:'community',topic:'industry'},body={},search={open:true},personal={open:true},channels={scrollLeft:260};
 const doc={body,documentElement:{},activeElement:body,querySelector:()=>null,defaultView:{scrollY:0,scrollTo(){}}};
 const form={elements:{q:{value:'unsent query'},topic:{value:'tools'}},contains:()=>false};
 const nodes={'#community-filters':form,'.community-stream-search':search,'.community-stream-personal':personal,'.community-topics':channels};
 const root={ownerDocument:doc,querySelector:selector=>nodes[selector],querySelectorAll:()=>[]};
 state.capture(root,route);search.open=false;personal.open=false;channels.scrollLeft=0;form.elements.q.value='';
 state.restore(root,route,{initialFocus:body});assert.equal(search.open,true);assert.equal(personal.open,true);assert.equal(channels.scrollLeft,260);assert.equal(form.elements.q.value,'unsent query');assert.equal(form.elements.topic.value,'tools');
});
test('initial failed, malformed, private/missing and empty reads remain distinct without private error messages',async()=>{
 for(const fail of [async()=>{throw Error('PRIVATE_PATH');},async()=>({})]){const c={get:fail};const html=await renderCommunity({},c);assert.match(html,/读取失败/);assert.doesNotMatch(html,/PRIVATE_PATH|暂时没有符合/);}
 const c={get:async()=>list([])};assert.match(await renderCommunity({},c),/暂时没有符合条件/);
 const html=await renderPost({view:'post',id:'missing'},{get:async()=>{throw Object.assign(Error('SECRET'),{status:404});}});assert.match(html,/尚未公开、已撤回/);assert.doesNotMatch(html,/SECRET/);
 assert.match(await renderPost({id:'post-a'},{get:async()=>({item:item(),revision:'one'})}),/讨论/);
});
function harness(t,{detail=false,fetchImpl,initial=list(),cards=[],composer=false}={}){
 const dl=new Map(),wl=new Map(),rl=new Map(),body={matches:()=>false};let interval,signal,html='',writes=0,noticeHtml='';
 const notice={contains:()=>false,focus(){doc.activeElement=this;},scrollIntoView(){}};Object.defineProperty(notice,'innerHTML',{get:()=>noticeHtml,set:v=>noticeHtml=v});Object.defineProperty(notice,'textContent',{get:()=>noticeHtml,set:v=>noticeHtml=v});
 let formDocumentY=300;
 const region={isConnected:true,contains:()=>false,getBoundingClientRect:()=>({top:100}),querySelectorAll:s=>s==='[data-post-id]'?cards:s==='[data-community-image-id]'?cards.flatMap(c=>c.querySelectorAll(s)):[]};Object.defineProperty(region,'innerHTML',{set:v=>{html=v;writes++;if(composer==='reading')formDocumentY+=300;}});
 const replies={isConnected:true,contains:()=>false,getBoundingClientRect:()=>({top:200}),querySelectorAll:()=>[]};
 const view={scrollY:100,innerHeight:844,scrollTo:o=>view.scrollY=o.top,addEventListener:(k,f)=>wl.set(k,f),removeEventListener:k=>wl.delete(k)};
 const publishButton={matches:()=>false},form={isConnected:true,contains:node=>node===publishButton,getBoundingClientRect:()=>({top:formDocumentY-view.scrollY,bottom:formDocumentY-view.scrollY+600})};
 const root={isConnected:true,querySelectorAll:()=>[],querySelector:s=>s==='[data-community-content]'?region:s==='[data-discussion-replies]'?replies:s==='[data-community-notice]'?notice:s==='#community-reply-form'&&composer?form:null,addEventListener:(k,f)=>rl.set(k,f),removeEventListener:k=>rl.delete(k)};
 const doc={body,documentElement:{},activeElement:body,hidden:false,defaultView:view,querySelector:s=>s==='#redesign-content'?root:null,addEventListener:(k,f)=>dl.set(k,f),removeEventListener:k=>dl.delete(k)};
 region.ownerDocument=doc;replies.ownerDocument=doc;
 const old=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:doc});t.after(()=>old?Object.defineProperty(globalThis,'document',old):delete globalThis.document);
 t.mock.method(globalThis,'setInterval',(f,ms)=>{assert.equal(ms,detail?20000:60000);interval=f;return 2;});t.mock.method(globalThis,'clearInterval',()=>{});
 const bundle=data=>detail&&data.item?{...data,replies:{items:[],total:0,page:1,pageSize:30,selectedReplyId:null,selectedReplyMissing:false}}:data;
 let calls=0;t.mock.method(globalThis,'fetch',async(url,o)=>{calls++;signal=o.signal;const res=await fetchImpl(url,o);return detail?response(bundle(await res.json()),res.status):res;});
 const c={route:detail?{view:'post',id:'post-a'}:{view:'community',q:'AI',topic:'tools'},communitySnapshot:{payload:initial}};if(detail)c.discussionSnapshot={route:c.route,payload:bundle(initial)};const close=mountCommunity(c);
 return {c,doc,dl,wl,rl,region,body,close,publishButton,form,fire:()=>interval(),get calls(){return calls;},get signal(){return signal;},get html(){return html;},get notice(){return noticeHtml;},get writes(){return writes;}};
}
test('public reading retains reliable content on malformed/error responses, applies true empty recovery and cancels on exit',async t=>{
 let next=response({});const f=harness(t,{fetchImpl:async()=>next.clone()});await f.fire();assert.equal(f.writes,0);assert.match(f.notice,/尚未重新核验/);
 next=response({error:'SECRET'},503);await f.fire();assert.equal(f.writes,0);assert.doesNotMatch(f.notice,/SECRET/);
 next=response(list([]));await f.fire();assert.equal(f.writes,1);assert.match(f.html,/暂时没有符合/);await f.fire();assert.equal(f.writes,1);
 f.close();assert.equal(f.signal.aborted,true);assert.equal(f.dl.size+f.wl.size+f.rl.size,0);const count=f.calls;await f.fire();assert.equal(f.calls,count);
});
test('a known private/withdrawn detail is removed even while the visitor types in a global input',async t=>{
 const initial={item:item(),revision:'old'};let next=response({error:'not public'},404);const f=harness(t,{detail:true,initial,fetchImpl:async()=>next.clone()});f.doc.activeElement={matches:()=>true};await f.fire();assert.equal(f.writes,1);assert.match(f.html,/无法查看/);assert.doesNotMatch(f.html,/A bounded discussion/);assert.equal(f.c.communitySnapshot.payload,null);
 f.doc.activeElement=f.body;next=response({item:item({body:'New public body'}),revision:'new'});await f.fire();assert.match(f.html,/New public body/);f.close();
});
test('ordinary updates wait for interaction to end and re-read instead of painting a queued body',async t=>{
 let next=response({item:item({body:'Queued older body'}),revision:'queued'});const f=harness(t,{detail:true,initial:{item:item(),revision:'old'},fetchImpl:async()=>next.clone()});
 f.doc.activeElement={matches:()=>true};await f.fire();assert.equal(f.writes,0);next=response({item:item({body:'Fresh after blur'}),revision:'fresh'});f.doc.activeElement=f.body;f.dl.get('focusout')();await new Promise(r=>setTimeout(r,12));assert.equal(f.calls,2);assert.match(f.html,/Fresh after blur/);assert.doesNotMatch(f.html,/Queued older body/);f.close();
});
test('Tab to the composer publish action still protects its position until the user leaves the whole form',async t=>{
 let next=response({item:item({body:'Update while preparing to publish'}),revision:'new'});const f=harness(t,{detail:true,composer:true,initial:{item:item(),revision:'old'},fetchImpl:async()=>next.clone()});f.doc.activeElement=f.publishButton;await f.fire();assert.equal(f.writes,0);assert.equal(f.doc.activeElement,f.publishButton);assert.match(f.notice,/输入保持/);
 next=response({item:item({body:'Fresh after leaving the whole composer'}),revision:'latest'});f.doc.activeElement=f.body;f.dl.get('focusout')();await new Promise(resolve=>setTimeout(resolve,12));assert.equal(f.writes,1);assert.match(f.html,/Fresh after leaving the whole composer/);assert.doesNotMatch(f.html,/Update while preparing/);f.close();
});
test('while reading an unfocused saved composer, growth above it updates content and preserves its viewport position',async t=>{
 const f=harness(t,{detail:true,composer:'reading',initial:{item:item(),revision:'old'},fetchImpl:async()=>response({item:item({body:'New longer public content above the saved composer'}),revision:'new'})});const top=f.form.getBoundingClientRect().top;await f.fire();assert.equal(f.writes,1);assert.match(f.html,/New longer public content/);assert.equal(f.doc.activeElement,f.body);assert.equal(f.form.getBoundingClientRect().top,top);assert.equal(f.doc.defaultView.scrollY,400);f.close();
});
for(const detail of [false,true])test(`a known withdrawn image is removed during input in ${detail?'detail':'feed'} without repainting body or adding new media`,async t=>{
 let removed=false;const image={dataset:{communityImageId:'old-image'},remove(){removed=true;}},card={dataset:{postId:'post-a'},contains:()=>false,querySelectorAll:()=>[image]};
 const current=item({images:[{id:'old-image',url:'/api/public/community/media/old-image',alt:'Own image',width:20,height:30}]}),fresh=item({body:'Queued changed body',images:[]});
 const f=harness(t,{detail,cards:[card],initial:detail?{item:current,revision:'before'}:list([current]),fetchImpl:async()=>response(detail?{item:fresh,revision:'after'}:list([fresh]))});
 f.doc.activeElement={matches:()=>true};await f.fire();assert.equal(removed,true);assert.equal(f.writes,0);assert.match(f.notice,/配图已移除/);f.close();
});
test('a public post pushed off a full page remains during input; only confirmed404 removes it and verification failure stays honest',async t=>{
 let removed=0,status=200;const card={dataset:{postId:'post-a'},contains:()=>false,querySelectorAll:()=>[],remove(){removed++;}};
 const fresh=list([item({id:'new-post'})]),f=harness(t,{cards:[card],fetchImpl:async url=>String(url).includes('/posts/post-a')?response(status===200?{item:item(),revision:'still-public'}:{error:'Not readable'},status):response(fresh)});
 f.doc.activeElement={matches:()=>true};await f.fire();assert.equal(removed,0);assert.equal(f.writes,0);assert.equal(f.calls,2);
 status=503;await f.fire();assert.equal(removed,0);assert.match(f.notice,/暂未重新核验/);
 status=404;await f.fire();assert.equal(removed,1);assert.equal(f.writes,0);f.close();
});
test('media restored to the identical original projection before blur recovers after a partial privacy prune',async t=>{
 let removed=false;const image={dataset:{communityImageId:'old-image'},remove(){removed=true;}},card={dataset:{postId:'post-a'},contains:()=>false,querySelectorAll:()=>removed?[]:[image],getBoundingClientRect:()=>({top:100,bottom:300})};
 const original=item({images:[{id:'old-image',url:'/api/public/community/media/old-image',alt:'Own image',width:20,height:30}]}),before={item:original,revision:'A'};
 let next={item:{...original,images:[]},revision:'B'};
 const f=harness(t,{detail:true,cards:[card],initial:before,fetchImpl:async()=>response(next)});
 f.doc.activeElement={matches:()=>true};await f.fire();assert.equal(removed,true);assert.equal(f.writes,0);
 next=before;await f.fire();assert.equal(f.writes,0);f.doc.activeElement=f.body;f.dl.get('focusout')();await new Promise(r=>setTimeout(r,12));assert.equal(f.writes,1);assert.match(f.html,/data-community-image-id="old-image"/);f.close();
});
