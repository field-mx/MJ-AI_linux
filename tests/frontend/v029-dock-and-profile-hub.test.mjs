import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';
import {renderNotificationResults} from '../../src/pages/community-discussion.js';

const source = path => readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('the shared Dock has three account controls and the search stays in the middle desktop track', () => {
  const dock=source('src/modules/global-dock.js');
  const account=dock.match(/<nav class="global-account"[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(account,/管理|发布任务|我的主页|我的作品|我的求助|我的订单|>个人中心</);
  assert.equal((account.match(/<a /g)||[]).length,3);
  assert.match(account,/view=rooms" aria-label="消息" title="消息"/);
  assert.match(account,/view=community-notifications" aria-label="讨论通知" title="讨论通知"/);
  assert.match(account,/id="identity-button" data-route href="[^"]+view=profile"/);
  assert.match(account,/type="button" aria-haspopup="dialog">登录/);
  assert.doesNotMatch(dock,/dialog id=|mobile-account-drawer/);
  const css=source('src/styles/global-dock.css');
  assert.match(css,/grid-template-columns: minmax\(0, 1fr\) minmax\(280px,[^;]+minmax\(0, 1fr\);/);
  assert.match(css,/#global-search \{\s*grid-area: 1 \/ 2;/);
  assert.match(css,/@media \(width <= 1024px\)[\s\S]+#global-search \{ grid-area: 1 \/ 3;[^}]*\}[\s\S]+> #global-nav \{\s*position: fixed;/);
  assert.doesNotMatch(source('src/styles/news-feed.css'),/#global-search|1439px/);
});

test('personal center retains the private workspace and the review exception is limited to the works desk', () => {
  const html=source('src/index.html'),redesign=source('src/modules/redesign.js');
  for(const text of ['创作与发布','协作与资产','查看我的公开主页','编辑个人资料与学校','我的收藏','已发布任务','账号设置','退出登录']){
    assert.ok(html.includes(text),text);
  }
  for(const view of ['creator','provider-edit','my-works','publish','post-edit','my-helps','orders']){
    assert.ok(html.includes('href="?view='+view+'"'),view);
  }
  assert.match(redesign,/canReviewWorks=c.route.view==='profile'&&c.user\?\.isAdmin===true&&!c.user.isDemo/);
  assert.match(redesign,/view=work-admin">作品审核<\/a>\s*\$\{c.user.emailVerified\?/);
  for(const view of ['work-admin','editorial','trade-admin','community-admin']){
    assert.match(redesign,new RegExp('id="profile-admin"[\\s\\S]+?href="\\?view='+view+'"'));
  }
  assert.match(source('src/pages/work-admin.js'),/easywrite\b[\s\S]+绑定上传者/);
  assert.match(redesign,/renderSchoolBadge\(profile/);
  assert.match(redesign,/ownedEasyWrite/);
  assert.doesNotMatch(redesign,/#operator-menu|global-account.*insertAdjacentHTML/);
});

const now='2026-12-12T02:30:00.000Z',password='V029FixtureOnly12!';
function actor(id) {
  return {id,name:id,email:id+'@example.test',emailVerifiedAt:now,
    passwordSalt:id,passwordHash:scryptSync(password,id,64).toString('hex')};
}

test('real replies, likes and follows use private, deduplicated notification inboxes',async t=>{
  const fixture={
    users:['owner','sender','other'].map(actor),sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[],
    friendships:[{id:'owner-sender',userIds:['owner','sender'],createdAt:now}],
    communityMedia:[{id:'cover',ownerId:'owner',mimeType:'image/png',width:2,height:2,byteSize:24,status:'ready'}],
    communityPosts:[{id:'post-one',authorId:'owner',title:'本地讨论',body:'帖子正文',topic:'general',imageIds:['cover'],
      status:'published',visibility:'public',version:1,createdAt:now,publishedAt:now,updatedAt:now}]
  };
  const server=await startTestServer({businessFixture:fixture});
  t.after(()=>server.stop());
  const call=(path,{method='GET',body,cookie}={})=>fetch(server.baseUrl+path,{
    method,headers:{...(method==='GET'?{}:{origin:server.baseUrl}),...(cookie?{cookie}:{}),
      ...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined
  });
  async function login(id){
    const response=await call('/api/auth/login',{method:'POST',body:{identifier:id+'@example.test',password}});
    assert.equal(response.status,200);
    return response.headers.getSetCookie().map(row=>row.split(';')[0]).join('; ');
  }
  const [owner,sender,other]=await Promise.all(['owner','sender','other'].map(login));
  const inbox='/api/me/community/notifications',post='/api/me/community/posts/post-one';
  const reply='/api/me/community/replies/owner-reply-v029-1';
  const submit=(path,cookie,body,method='PUT')=>call(path,{cookie,body,method});
  const publish=(cookie,path,actorId,body,replyToId)=>submit(path,cookie,{actorId,body,replyToId,postId:'post-one',
    requestId:'save-'+actorId+'-reply-2026',status:'published',expectedVersion:0});
  assert.equal((await publish(owner,reply,'owner','我的评论')).status,200);
  assert.equal((await publish(sender,'/api/me/community/replies/sender-reply-v029-1','sender','实际回复', 'owner-reply-v029-1')).status,200);
  for(const liked of [true,true,false,true]){
    assert.equal((await submit(post+'/like',sender,{liked})).status,200);
  }
  assert.equal((await submit(post+'/like',owner,{liked:true})).status,200);
  assert.equal((await submit(reply+'/like',sender,{liked:true})).status,200);
  assert.equal((await submit(post+'/bookmark',sender,{bookmarked:true})).status,200);
  assert.equal((await submit('/api/me/community/follows/owner',sender,{following:true})).status,200);
  assert.equal((await submit('/api/me/follows/owner',sender,undefined,'POST')).status,200);
  assert.equal((await submit('/api/me/follows/owner',other,undefined,'POST')).status,200);
  assert.equal((await call(inbox)).status,401);
  const comments=await (await call(inbox+'?category=comments',{cookie:owner})).json();
  assert.equal(comments.total,1);
  assert.equal(comments.items[0].excerpt,'实际回复');
  assert.equal(comments.items[0].coverUrl,'/api/public/community/media/cover');
  assert.deepEqual(comments.unreadByCategory,{comments:1,likes:2,follows:2,friends:0,works:0});
  assert.equal(comments.unreadCount,5);
  assert.equal((await (await call('/api/me/session',{cookie:owner})).json()).discussionUnread,5);
  const likes=await (await call(inbox+'?category=likes&limit=1',{cookie:owner})).json();
  assert.equal(likes.total,2);
  assert.equal(likes.items.length,1);
  assert.deepEqual(Object.keys(likes.items[0].actor).sort(),['avatarUrl','creatorAvailable','id','isFollowing','isFriend','name']);
  assert.equal((await call(inbox+'/'+likes.items[0].id,{cookie:other})).status,404);
  assert.equal((await submit(inbox+'/'+likes.items[0].id+'/read',owner,
    {actorId:'owner',requestId:'read-notification-v029'},'POST')).status,200);
  const follows=await (await call(inbox+'?category=follows',{cookie:owner})).json();
  assert.equal(follows.total,2);
  assert.equal(follows.unreadCount,4);
  assert.equal(follows.items[0].postTitle,null);
  assert.equal(comments.items[0].actor.isFriend,true);
  assert.equal(comments.items[0].actor.isFollowing,false);
  const fromSender=follows.items.find(n=>n.actor.id==='sender');
  const fromOther=follows.items.find(n=>n.actor.id==='other');
  assert.equal(fromSender.actor.isFriend,true);
  assert.equal(fromOther.actor.isFriend,false);
  assert.equal((await submit('/api/me/follows/sender',owner,undefined,'POST')).status,200);
  const ownNotice=async id=>(await (await call(inbox+'/'+id,{cookie:owner})).json()).item;
  assert.equal((await ownNotice(fromSender.id)).actor.isFollowing,true);
  assert.equal((await ownNotice(fromOther.id)).actor.isFollowing,false);
  assert.equal((await submit('/api/me/follows/sender',owner,undefined,'DELETE')).status,200);
  assert.equal((await ownNotice(fromSender.id)).actor.isFollowing,false);
  const archived=await submit(post,owner,{actorId:'owner',requestId:'withdraw-post-v029',expectedVersion:1,status:'withdrawn'});
  assert.equal(archived.status,200);
  const hidden=(await (await call(inbox+'/'+comments.items[0].id,{cookie:owner})).json()).item;
  assert.equal(hidden.available,false);
  assert.equal(hidden.actor,null);
  assert.equal(hidden.excerpt,null);
  assert.equal(hidden.coverUrl,null);
});

test('notification capsules and activity rows render escaped live data and matching actions',()=>{
  const notification={id:'n',available:true,type:'community_reply',postId:'post',replyId:'reply',
    createdAt:now,readAt:null,actor:{id:'user',name:'<img>'},postTitle:'<script>',excerpt:'<b>正文</b>',
    coverUrl:'/api/public/community/media/cover'};
  const html=renderNotificationResults({items:[notification],total:1,page:1,pageSize:20},{view:'community-notifications'});
  for(const label of ['评论和@','赞和收藏','新增关注','回复','标为已读']) assert.ok(html.includes(label));
  assert.match(html,/data-notification-reply="reply"/);
  assert.match(html,/data-notification-reply-form/);
  assert.match(html,/&lt;b&gt;正文&lt;\/b&gt;/);
  assert.doesNotMatch(html,/<script>|<b>正文<\/b>/);
  const empty=renderNotificationResults({items:[],total:0,page:1,pageSize:20},{category:'likes'});
  assert.match(empty,/暂无点赞通知/);
  assert.doesNotMatch(empty,/data-notification-read|notification-cover/);
});
