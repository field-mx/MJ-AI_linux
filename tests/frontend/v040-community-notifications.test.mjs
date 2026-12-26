import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateNotifications, notificationCategories} from '../../src/modules/community-discussion-data.js';
import {renderCommunityNotifications, renderNotificationResults} from '../../src/pages/community-discussion.js';
import {mountNotificationActions} from '../../src/modules/notification-actions.js';

const route = {view:'community-notifications',category:'comments'};
const notice = () => ({
  id:'row1',type:'community_reply',replyId:'reply1',postId:'post1',postTitle:'测试帖子',
  actor:{id:'sender',name:'<Jack>',isFriend:true,isFollowing:false},
  available:true,excerpt:'<script>评论</script>',coverUrl:'/api/public/community/media/cover',
  createdAt:new Date(Date.now()-14*60000).toISOString(),readAt:null
});
const list = item => ({items:[item],page:1,pageSize:20,total:1,unreadCount:1});

test('the shared community rail and five tabs surround the inline comment actions',async () => {
  const html=await renderCommunityNotifications(route,{user:{id:'owner'},get:async()=>list(notice())});
  assert.match(html,/class="community-stream">\s*<aside class="community-sidebar">/);
  assert.match(html,/aria-current="page">讨论通知/);
  assert.doesNotMatch(html,/返回社区|notification-heading|>标为已读</);
  for(const [,label] of notificationCategories)assert.ok(html.includes(label));
  assert.match(html,/data-notification-read="row1" aria-label="标为已读"/);
  assert.match(html,/你的好友/);
  assert.match(html,/评论了你的帖子/);
  assert.match(html,/14分钟前/);
  assert.match(html,/width="48" height="48"/);
  assert.match(html,/data-notification-like="reply1"/);
  assert.match(html,/data-notification-reply="reply1"/);
  assert.match(html,/data-notification-reply-form hidden/);
  assert.match(html,/&lt;Jack&gt;/);
  assert.doesNotMatch(html,/<script>|<Jack>/);
});

test('relationship fields accept only optional booleans and hidden rows have no actions',()=>{
  for(const key of ['isFriend','isFollowing']){
    const n=notice();
    delete n.actor[key];
    validateNotifications(list(n));
    for(const invalid of [1,null,'false']){
      n.actor[key]=invalid;
      assert.throws(()=>validateNotifications(list(n)));
    }
  }
  const hidden={...notice(),available:false,actor:null,readAt:new Date().toISOString()};
  const html=renderNotificationResults(list(hidden),route);
  assert.match(html,/通知内容已不可见/);
  assert.doesNotMatch(html,/notification-cover|data-notification-(?:like|reply|follow|read)|你的好友/);
});

function fixture(t,item,fetch){
  const original=globalThis.fetch;
  globalThis.fetch=fetch;
  t.after(()=>{globalThis.fetch=original;});
  const events={},messages=[],controller=new AbortController();
  const region={addEventListener:(name,handler)=>{events[name]=handler;},querySelector:()=>null};
  const c={route,user:{id:'owner'},toast:text=>messages.push(text)};
  mountNotificationActions(region,c,{current:()=>true,lookup:id=>id===item.id?item:null,signal:controller.signal,resume:()=>{}});
  return {events,messages,row:{dataset:{notificationId:item.id}}};
}

test('a failed inline reply retains the input and retries the same operation without navigating',async t=>{
  const item=notice(),calls=[];
  const {events,messages,row}=fixture(t,item,async (url,options)=>{
    const body=JSON.parse(options.body);
    calls.push({url,body,method:options.method});
    if(calls.length===1)return Response.json({error:'连接中断'},{status:503});
    return Response.json({item:{...body,id:url.split('/').at(-1),authorId:'owner',version:1,
      publishedAt:item.createdAt,updatedAt:item.createdAt,isPublic:true,moderationHidden:false,canPublish:true}});
  });
  const send={},cancel={},toggle={setAttribute(){},focus(){}},error={},field={value:'  收到了  '};
  const form={hidden:false,isConnected:true,elements:{body:field},reset(){field.value='';},
    closest:s=>s==='[data-notification-id]'?row:form,
    querySelector:s=>s==='[data-notification-send]'?send:s==='[data-notification-cancel]'?cancel:error};
  row.querySelector=()=>toggle;
  const event={target:form,preventDefault(){}};
  await events.submit(event);
  assert.equal(error.textContent,'连接中断');
  assert.equal(field.value,'  收到了  ');
  assert.equal(form.hidden,false);
  assert.equal(send.disabled,false);
  await events.submit(event);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],calls[0]);
  assert.equal(calls[0].method,'PUT');
  assert.equal(calls[0].body.replyToId,item.replyId);
  assert.equal(calls[0].body.postId,item.postId);
  assert.equal(calls[0].body.actorId,'owner');
  assert.equal(calls[0].body.body,'收到了');
  assert.equal(form.hidden,true);
  assert.equal(field.value,'');
  assert.deepEqual(messages,['回复已发布']);
});

test('follow toggles only on confirmed POST and DELETE without leaving the notification',async t=>{
  const item={...notice(),type:'community_follow',postId:null,replyId:null,coverUrl:null};
  const calls=[];
  const {events,row}=fixture(t,item,async (url,options)=>{
    assert.equal(url,'/api/me/follows/sender');
    calls.push(options.method);
    return calls.length===1?Response.json({error:'重试'},{status:503}):Response.json({following:options.method==='POST'});
  });
  const button={dataset:{notificationFollow:'sender'},textContent:'回关',hasAttribute:()=>true,setAttribute(){},
    closest:s=>s==='[data-notification-id]'?row:button};
  const click=()=>events.click({target:button});
  await click();
  assert.equal(button.textContent,'回关');
  await click();
  assert.equal(button.textContent,'已关注');
  assert.equal(item.actor.isFollowing,true);
  await click();
  assert.equal(button.textContent,'回关');
  assert.deepEqual(calls,['POST','POST','DELETE']);
});

test('inbox pills override portal controls, and mobile feedback uses one high-contrast toast',()=>{
  const css=readFileSync(new URL('../../src/styles/community.css',import.meta.url),'utf8');
  const inbox=readFileSync(new URL('../../src/styles/inbox.css',import.meta.url),'utf8');
  assert.match(inbox,/#redesign-content \.notification-inbox :is\(\.notification-pill, \.friend-row-actions button,[^{]+\{\s*border-radius: 999px;/);
  assert.match(css,/body\[data-view="community-notifications"\] \.toast:not\(\.error\) \{\s*color: var\(--site-surface\);\s*background: var\(--site-text\)/);
  assert.match(css,/body\[data-view="community-notifications"\] \.toast:not\(:last-child\) \{ display: none; \}/);
});
