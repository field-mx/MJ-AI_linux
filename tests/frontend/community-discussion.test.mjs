import test from 'node:test';import assert from 'node:assert/strict';
import {createReplyDraftStore,newReplyDraft,prepareReplyPublication,canFinalizeReply} from '../../src/modules/community-reply-drafts.js';
import {validateReply,validateDiscussion,validateNotifications} from '../../src/modules/community-discussion-data.js';
import {renderReplies,renderNotificationResults,prepareReplyEditor} from '../../src/pages/community-discussion.js';
import {validateCommunityReportItem} from '../../src/modules/community-authoring-data.js';
import {parseRoute,isPublic} from '../../src/modules/router.js';import {sectionFor} from '../../src/modules/section-navigation.js';
import {mountDiscussionPrivate} from '../../src/modules/community-discussion.js';
const at='2026-11-11T00:00:00.000Z',postId='post-000000000000001',owner='writer-a';
const reply=(patch={})=>({id:'reply-000000000000001',postId,body:'A real answer',author:{id:owner,name:'Writer A'},replyTo:null,publishedAt:at,updatedAt:at,version:1,...patch});
const own=(patch={})=>({...reply(),authorId:owner,replyToId:null,status:'published',isPublic:true,moderationHidden:false,canPublish:true,...patch});
const page=items=>({items,total:items.length,page:1,pageSize:30});
function disk(){const values=new Map();let fail=false;const storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>{if(fail)throw Error('denied');values.set(k,v);}};return{storage,values,set failed(v){fail=v;},create:()=>createReplyDraftStore({storage:()=>storage})};}
test('reply drafts reload only for their owner and a denied disk write retains the newest memory',()=>{
 const d=disk(),s=d.create(),draft={...newReplyDraft(owner,postId),body:'Old disk'};s.save(owner,draft);assert.equal(d.create().get(owner,postId).body,'Old disk');assert.equal(s.get('writer-b',postId),null);
 d.failed=true;assert.equal(s.save(owner,{...draft,body:'Latest private input'}).persisted,false);assert.equal(s.get(owner,postId).body,'Latest private input');assert.equal(d.create().get(owner,postId).body,'Old disk');assert.throws(()=>s.save('writer-b',draft),/账号/);
 d.failed=false;assert.equal(s.save(owner,s.get(owner,postId)).persisted,true);assert.equal(d.create().get(owner,postId).body,'Latest private input');
});
test('reply drafts refuse silent eviction and preserve other owners on explicit removal',()=>{
 const s=disk().create();for(let n=0;n<20;n++)s.save(owner,newReplyDraft(owner,'post-'+n));assert.throws(()=>s.save(owner,newReplyDraft(owner,'post-extra')),/20份/);s.save('writer-b',newReplyDraft('writer-b',postId));s.remove(owner,'post-0');assert.equal(s.list(owner).length,19);assert.equal(s.list('writer-b').length,1);
});
test('fixed reply identity and exact request survive uncertain publication; changed body/base creates a new key',()=>{
 const draft={...newReplyDraft(owner,postId),body:'  Answer\n'},first=prepareReplyPublication(draft),retry={...draft,requestId:first.payload.requestId,requestFingerprint:first.fingerprint};assert.equal(first.payload.body,'Answer');assert.equal(prepareReplyPublication(retry).payload.requestId,first.payload.requestId);
 assert.notEqual(prepareReplyPublication({...retry,body:'Other'}).payload.requestId,first.payload.requestId);assert.notEqual(prepareReplyPublication({...retry,baseVersion:1}).payload.requestId,first.payload.requestId);assert.equal(prepareReplyPublication(retry,'withdrawn').payload.body,undefined);
 const published=own({id:draft.id,body:'Answer'});assert.equal(canFinalizeReply(draft,retry,published),true);assert.equal(canFinalizeReply(draft,{...retry,body:'New typing after submit'},published),false);assert.equal(canFinalizeReply(draft,{...retry,ownerId:'writer-b'},published),false);assert.equal(canFinalizeReply(draft,retry,{...published,isPublic:false}),false);assert.equal(canFinalizeReply(draft,retry,{...published,version:3}),false);
});
test('reply target references never render historical quoted body; unavailable notifications render no preview or link',()=>{
 const data=page([reply({body:'<script>unsafe()</script>',replyTo:{id:'old',available:false,author:null,body:'OLD_PRIVATE_TEXT'}})]),html=renderReplies(data,{view:'post',id:postId},owner);assert.match(html,/&lt;script&gt;/);assert.match(html,/被回复内容已不可公开/);assert.doesNotMatch(html,/OLD_PRIVATE_TEXT|<script>/);
 const notices={...page([{id:'note-a',postId,replyId:'reply-a',createdAt:at,readAt:null,available:false,actor:{id:owner,name:'OLD_NAME'},postTitle:'OLD_TITLE',excerpt:'OLD_PRIVATE_TEXT'}]),unreadCount:1};validateNotifications(notices);const out=renderNotificationResults(notices,{view:'community-notifications'});assert.doesNotMatch(out,/OLD_NAME|OLD_TITLE|OLD_PRIVATE_TEXT|打开这条回复/);assert.match(out,/标为已读/);
});
test('malformed public/owned replies and impossible unread counts fail without inventing empty data',()=>{
 validateReply(reply());validateReply(own(),{ownerId:owner,owned:true});assert.throws(()=>validateReply(own(),{ownerId:'other',owned:true}));assert.throws(()=>validateReply(reply({replyTo:{id:'old',available:true,author:null}})));assert.throws(()=>validateNotifications({...page([]),unreadCount:1}));assert.throws(()=>validateDiscussion({item:{id:postId},replies:page([]),revision:'a'},postId));
});
test('opening a different owned reply cannot replace an existing unsent local draft',async()=>{
 const s=disk().create(),draft={...newReplyDraft(owner,postId),body:'Private existing text'};s.save(owner,draft);const c={user:{id:owner},replyDrafts:s,get:async()=>({item:own()})};const w=await prepareReplyEditor({view:'post',id:postId,editReply:'reply-000000000000001'},c);assert.equal(w.draft.body,draft.body);assert.match(w.error,/已有另一份/);assert.equal(s.get(owner,postId).id,draft.id);
});
test('reply management remains private and report validation distinguishes the actual target',()=>{
 for(const view of ['my-replies','community-notifications']){assert.equal(parseRoute('?view='+view).view,view);assert.equal(isPublic({view}),false);assert.equal(sectionFor({view}),'community');}
 const report={id:'report-a',postId,targetType:'reply',replyId:'reply-a',status:'pending',version:1,reporter:{id:'reporter',name:'Reporter'},reason:'other',detail:'Private report',currentPost:{id:postId,title:'Parent',version:2,moderationHidden:false},currentReply:{id:'reply-a',postId,version:1,moderationHidden:false},snapshot:{id:'reply-a',postId,parent:{id:postId,title:'Parent'},body:'Public at report time'},events:[]};assert.equal(validateCommunityReportItem(report),report);assert.throws(()=>validateCommunityReportItem({...report,targetType:'post'}));assert.throws(()=>validateCommunityReportItem({...report,currentReply:{...report.currentReply,id:'wrong'}}));
});
test('keyboard marking read restores focus to the same notification card when its action disappears',async t=>{
 const body={},listeners=new Map(),dl=new Map(),wl=new Map(),route={view:'community-notifications'},n={id:'notification-a',postId,replyId:'reply-a',createdAt:at,readAt:null,available:true,actor:{id:'other',name:'Other'},postTitle:'A question',excerpt:'A reply'},first={...page([n]),unreadCount:1,revision:'before'},next={...page([{...n,readAt:at}]),unreadCount:0,revision:'after'};
 const attributes=new Map(),freshCard={getAttribute:k=>k==='data-notification-id'?n.id:attributes.get(k),setAttribute:(k,v)=>attributes.set(k,v),matches:()=>false,querySelectorAll:()=>[],focus(){doc.activeElement=this;},getBoundingClientRect:()=>({top:80})};
 const oldCard={hasAttribute:k=>k==='data-notification-id',getAttribute:()=>n.id};
 const button={isConnected:true,setAttribute(){},removeAttribute(){},matches:()=>false,hasAttribute:k=>k==='data-notification-read',getAttribute:k=>k==='data-notification-read'?n.id:null,dataset:{notificationRead:n.id},getBoundingClientRect:()=>({top:130}),closest:s=>s==='[data-notification-read]'?button:s==='[data-discussion-private-retry]'||s==='[data-reply-discard]'||s==='[data-reply-withdraw]'?null:oldCard};
 const status={textContent:''},region={ownerDocument:null,contains:n=>n===button,getBoundingClientRect:()=>({top:20}),querySelectorAll:s=>s==='[data-notification-id]'?[freshCard]:[],closest:()=>root};
 Object.defineProperty(region,'innerHTML',{set:html=>{assert.match(html,/已读/);assert.doesNotMatch(html,/data-notification-read/);doc.activeElement=body;button.isConnected=false;}});
 const view={scrollY:467,scrollTo:o=>view.scrollY=o.top,addEventListener:(k,f)=>wl.set(k,f),removeEventListener:k=>wl.delete(k)};
 const root={isConnected:true,querySelector:s=>s==='[data-discussion-private-results]'?region:status,addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k)};
 const doc={body,documentElement:{},activeElement:button,hidden:false,defaultView:view,querySelector:s=>s==='#redesign-content'?root:null,addEventListener:(k,f)=>dl.set(k,f),removeEventListener:k=>dl.delete(k)};region.ownerDocument=doc;Object.defineProperty(button,'disabled',{set(value){if(value)doc.activeElement=body;}});
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{configurable:true,value:doc});t.after(()=>descriptor?Object.defineProperty(globalThis,'document',descriptor):delete globalThis.document);
 t.mock.method(globalThis,'setInterval',()=>7);t.mock.method(globalThis,'clearInterval',()=>{});const requests=[];t.mock.method(globalThis,'fetch',async(path,options)=>{requests.push({path,method:options.method||'GET'});return new Response(JSON.stringify(options.method==='POST'?{item:{...n,readAt:at}}:next),{status:200});});
 const close=mountDiscussionPrivate({route,user:{id:owner},discussionNotificationsSnapshot:first});await listeners.get('click')({target:button});assert.equal(doc.activeElement,freshCard);assert.equal(view.scrollY,467);assert.equal(attributes.get('tabindex'),'-1');assert.deepEqual(requests.map(r=>r.method),['POST','GET']);assert.match(requests[0].path,/notification-a\/read$/);close();assert.equal(listeners.size+dl.size+wl.size,0);
});
