import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';
import {communityNotificationDTO} from '../../server/domain/community-discussion.mjs';
import {validateNotifications} from '../../src/modules/community-discussion-data.js';

const at='2026-12-01T10:00:00.000Z',password='SocialFixture040!';
const actorKeys=['avatarUrl','creatorAvailable','id','isFollowing','isFriend','name'];
const notice=(recipientId,type='community_follow')=>({
  id:recipientId+'-notice',type,recipientId,actorId:'sender',createdAt:at,readAt:null
});
function fixture(){
  const users=['alice','bob','sender'].map(id=>({
    id,name:id,email:id+'@example.test',phone:'private-'+id,emailVerifiedAt:at,
    passwordSalt:id,passwordHash:scryptSync(password,id,64).toString('hex')
  }));
  return {users,sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[],
    friendships:[{id:'sender-alice',userIds:['alice','sender'],createdAt:at}],
    friendRequests:[{id:'private-request',fromUserId:'sender',toUserId:'bob',status:'pending',createdAt:at}],
    follows:[['sender','alice'],['sender','bob'],['bob','sender']].map(([followerId,targetUserId])=>({followerId,targetUserId,createdAt:at})),
    communityNotifications:[notice('alice'),notice('bob')]};
}
function flags(actor,isFriend,isFollowing){
  assert.deepEqual(Object.keys(actor).sort(),actorKeys);
  assert.equal(actor.id,'sender');
  assert.equal(actor.isFriend,isFriend);
  assert.equal(actor.isFollowing,isFollowing);
}

test('one actor, two private inboxes: relationship direction, ownership and live follow changes',async t=>{
  const server=await startTestServer({businessFixture:fixture()});
  t.after(server.stop);
  const inbox='/api/me/community/notifications';
  async function login(id){
    const response=await fetch(server.baseUrl+'/api/auth/login',{method:'POST',
      headers:{origin:server.baseUrl,'content-type':'application/json'},
      body:JSON.stringify({identifier:id+'@example.test',password})});
    assert.equal(response.status,200);
    return response.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
  }
  async function call(cookie,path,method='GET',body,status=200){
    const response=await fetch(server.baseUrl+path,{method,headers:{origin:server.baseUrl,
      'content-type':'application/json',...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});
    assert.equal(response.status,status,method+' '+path);
    const payload=await response.json();
    assert.doesNotMatch(JSON.stringify(payload),/@example\.test|private-request|private-sender|passwordHash|phone|friendRequestId|recipientId/);
    return payload;
  }
  const [alice,bob]=await Promise.all(['alice','bob'].map(login));
  await call(null,inbox,'GET',null,401);
  await call(bob,inbox+'/alice-notice','GET',null,404);
  await call(bob,inbox+'/alice-notice/read','POST',{actorId:'bob',requestId:'wrong-notice-v040-01'},404);
  const list=async cookie=>validateNotifications(await call(cookie,inbox+'?category=follows&limit=1'));
  const a=await list(alice),b=await list(bob);
  assert.equal(a.unreadCount,1);
  assert.equal(b.unreadCount,1);
  flags(a.items[0].actor,true,false);
  flags(b.items[0].actor,false,true);
  const following='/api/me/follows/sender';
  assert.equal((await call(alice,following,'POST')).following,true);
  flags((await call(alice,inbox+'/alice-notice')).item.actor,true,true);
  const marked=await call(alice,inbox+'/alice-notice/read','POST',{actorId:'alice',requestId:'mark-notice-v040-001'});
  flags(marked.item.actor,true,true);
  assert.ok(marked.item.readAt);
  assert.equal((await list(alice)).unreadCount,0);
  assert.equal((await call(alice,following,'DELETE')).following,false);
  flags((await list(alice)).items[0].actor,true,false);
  const untouched=await list(bob);
  flags(untouched.items[0].actor,false,true);
  assert.equal(untouched.unreadCount,1);
});

test('relationship projection stops at visibility boundaries and never expands review notifications',()=>{
  const data=fixture();
  const friend=notice('alice','friend_accepted');
  flags(communityNotificationDTO(data,friend).actor,true,false);
  const hiddenPost=communityNotificationDTO(data,{...notice('alice','community_post_like'),postId:'gone'});
  assert.equal(hiddenPost.available,false);
  assert.equal(hiddenPost.actor,null);
  data.users.find(u=>u.id==='sender').disabledAt=at;
  const disabled=communityNotificationDTO(data,friend);
  assert.equal(disabled.available,false);
  assert.equal(disabled.actor,null);
  const work=communityNotificationDTO(data,{...notice('alice','work_approved'),workId:'work',workTitle:'已发布',workCode:'demo'});
  assert.equal(work.available,true);
  assert.equal('actor' in work,false);
  for(const item of [hiddenPost,disabled,work])assert.doesNotMatch(JSON.stringify(item),/isFriend|isFollowing|private-sender|@example/);
});
