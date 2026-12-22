import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {validateNotifications} from '../../src/modules/community-discussion-data.js';

const password='V036SocialPass123!';
const now='2026-12-13T10:00:00.000Z';

function makeUser(id,name,extra={}){
 return {
  id,name,email:`secret-${id}@private.example`,phone:`1380000${String(extra.phoneSuffix||'1111')}`,
  passwordSalt:id,passwordHash:scryptSync(password,id,64).toString('hex'),
  createdAt:extra.createdAt||now,...extra
 };
}

function assertNoSensitiveFields(value,path='root'){
 if(!value||typeof value!=='object')return;
 const forbidden=new Set(['email','phone','passwordHash','passwordSalt','isAdmin','isDemo','isBot','isSystem']);
 for(const [key,child] of Object.entries(value)){
  assert.ok(!forbidden.has(key),`Sensitive field leaked at ${path}.${key}`);
  assertNoSensitiveFields(child,`${path}.${key}`);
 }
}

function buildFixture(){
 return {
  users:[
   makeUser('alice','Astra',{phoneSuffix:'0001',createdAt:'2026-12-01T00:00:00.000Z'}),
   makeUser('bob','AstraLab',{phoneSuffix:'0002',createdAt:'2026-12-02T00:00:00.000Z'}),
   makeUser('carol','6.3Astra',{phoneSuffix:'0003',createdAt:'2026-12-03T00:00:00.000Z'}),
   makeUser('dave','mx',{phoneSuffix:'0004',createdAt:'2026-12-04T00:00:00.000Z'}),
   makeUser('demo1','AstraDemo',{isDemo:true,phoneSuffix:'0005'}),
   makeUser('bot1','AstraBot',{isBot:true,phoneSuffix:'0006'}),
   makeUser('sys1','AstraSystem',{isSystem:true,phoneSuffix:'0007'}),
   makeUser('disabled1','AstraDisabled',{disabledAt:now,phoneSuffix:'0008'}),
   makeUser('suspended1','AstraSuspended',{status:'suspended',phoneSuffix:'0009'}),
   makeUser('inactive1','AstraInactive',{active:false,phoneSuffix:'0010'})
  ],
  creatorProfiles:[
   {userId:'alice',schoolId:'tsinghua',schoolName:'清华大学',major:'计算机科学',headline:'AI 工程师',signature:'只匹配用户名'},
   {userId:'bob',schoolId:'peking',schoolName:'北京大学',major:'人工智能',headline:'私密关键词XYZ',signature:'探索大模型'}
  ],
  creatorWorks:[
   {id:'w1',authorId:'dave',title:'作品1',summary:'简介',type:'app',category:'productivity',status:'published',approvedAt:now,updatedAt:now,currentVersion:1},
   {id:'w2',authorId:'dave',title:'作品2',summary:'简介',type:'app',category:'productivity',status:'published',approvedAt:now,updatedAt:now,currentVersion:1},
   {id:'w3',authorId:'carol',title:'作品3',summary:'简介',type:'app',category:'productivity',status:'published',approvedAt:now,updatedAt:now,currentVersion:1}
  ],
  follows:[
   {id:'bob:carol',followerId:'bob',targetUserId:'carol',createdAt:now},
   {id:'alice:carol',followerId:'alice',targetUserId:'carol',createdAt:now}
  ],
  sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[]
 };
}

function call(server,path,{method='GET',cookie,origin=server.baseUrl,body}={}){
 return fetch(server.baseUrl+path,{
  method,
  headers:{
   ...(cookie?{cookie}:{}),
   ...(method!=='GET'&&origin!==null?{origin}:{}),
   ...(body!==undefined?{'content-type':'application/json'}:{})
  },
  ...(body!==undefined?{body:JSON.stringify(body)}:{})
 });
}

async function login(server,id){
 const res=await call(server,'/api/auth/login',{method:'POST',body:{identifier:`secret-${id}@private.example`,password}});
 assert.equal(res.status,200);
 return res.headers.getSetCookie().map(row=>row.split(';',1)[0]).join('; ');
}

async function json(server,path,options,expectedStatus=200){
 const res=await call(server,path,options);
 const data=await res.json();
 assert.equal(res.status,expectedStatus,JSON.stringify(data));
 assert.match(res.headers.get('cache-control')||'',/no-store/);
 return data;
}

test('public user search strictly matches active creator names, ranks exact>prefix>contains, and leaks zero private fields',async t=>{
 const server=await startTestServer({businessFixture:buildFixture()});
 t.after(()=>server.stop());

 // Empty search returns only the 4 active creators sorted by worksCount desc -> followersCount desc -> createdAt desc
 const all=await json(server,'/api/public/users');
 assert.equal(all.total,4);
 assert.deepEqual(all.items.map(u=>u.id),['dave','carol','bob','alice']);
 assertNoSensitiveFields(all);
 assert.equal(all.items[3].schoolName,'清华大学');
 assert.match(all.items[3].schoolEmblemUrl||'',/^\/assets\/schools\/tsinghua\.png$/);
 assert.deepEqual(all.items[3].viewerState,{isSelf:false,following:false,friendStatus:'none',friendRequestId:null});

 // Search by name: exact (Astra) > prefix (AstraLab) > contains (6.3Astra), hiding demo/bot/system/disabled/suspended/inactive
 const ranked=await json(server,'/api/public/users?q=astra');
 assert.equal(ranked.total,3);
 assert.deepEqual(ranked.items.map(u=>u.id),['alice','bob','carol']);
 assertNoSensitiveFields(ranked);

 // Strictly never match email, phone, user id, or headline
 for(const forbiddenQuery of ['secret-alice','private.example','13800000001','dave','私密关键词XYZ']){
  const res=await json(server,'/api/public/users?q='+encodeURIComponent(forbiddenQuery));
  assert.equal(res.total,0,`Query "${forbiddenQuery}" must return 0 matches`);
  assert.deepEqual(res.items,[]);
 }

 // Pagination works
 const page2=await json(server,'/api/public/users?page=2&pageSize=2');
 assert.equal(page2.total,4);
 assert.equal(page2.page,2);
 assert.equal(page2.pageSize,2);
 assert.deepEqual(page2.items.map(u=>u.id),['bob','alice']);
});

test('bidirectional friend requests enforce auth, CSRF, ownership, idempotency, notifications, and mutual auto-accept',async t=>{
 const server=await startTestServer({businessFixture:buildFixture()});
 t.after(()=>server.stop());
 const disk=()=>JSON.parse(readFileSync(server.paths.business,'utf8'));

 const [alice,bob,carol,demo1,inactive1]=await Promise.all(
  ['alice','bob','carol','demo1','inactive1'].map(id=>login(server,id))
 );

 // Unauthenticated rejected with 401
 await json(server,'/api/me/friends',{},401);
 await json(server,'/api/me/friends/requests',{method:'POST',body:{targetUserId:'bob'}},401);

 // Demo & inactive accounts rejected with 403
 await json(server,'/api/me/friends',{cookie:demo1},403);
 await json(server,'/api/me/friends',{cookie:inactive1},403);
 await json(server,'/api/me/friends/requests',{method:'POST',cookie:demo1,body:{targetUserId:'bob'}},403);

 // CSRF / cross-origin rejected with 403
 await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,origin:'https://evil.example',body:{targetUserId:'bob'}},403);

 // Self-friend rejected with 400; demo/disabled/missing rejected with 404; >120 char message rejected with 400
 await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'alice'}},400);
 await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'demo1'}},404);
 await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'disabled1'}},404);
 await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'nonexistent'}},404);
 await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob',message:'a'.repeat(121)}},400);

 // 1) Alice sends request to Bob with greeting -> 201
 const req1=await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob',message:'你好，想一起做 AI 项目'}},201);
 assert.equal(req1.status,'pending');
 assert.equal(req1.friendStatus,'outgoing_pending');
 assert.equal(req1.autoAccepted,false);
 assert.ok(req1.friendRequestId);

 // Duplicate request is idempotent -> 200, same request id
 const dup=await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob',message:'重复发送'}},200);
 assert.equal(dup.friendRequestId,req1.friendRequestId);
 assert.equal(disk().friendRequests.length,1);

 // Search & creator profile reflect outgoing_pending for Alice and incoming_pending for Bob
 const aliceSearch=await json(server,'/api/public/users?q=AstraLab',{cookie:alice});
 assert.equal(aliceSearch.items[0].viewerState.friendStatus,'outgoing_pending');
 assert.equal(aliceSearch.items[0].viewerState.friendRequestId,req1.friendRequestId);
 const bobProfileFromAlice=await json(server,'/api/public/creators/bob',{cookie:alice});
 assert.equal(bobProfileFromAlice.viewerState.friendStatus,'outgoing_pending');
 const aliceProfileFromBob=await json(server,'/api/public/creators/alice',{cookie:bob});
 assert.equal(aliceProfileFromBob.viewerState.friendStatus,'incoming_pending');
 assert.equal(aliceProfileFromBob.viewerState.friendRequestId,req1.friendRequestId);

 // Bob received a valid friend_request notification in friends category
 const bobNotices=await json(server,'/api/me/community/notifications?category=friends',{cookie:bob});
 validateNotifications(bobNotices);
 assert.equal(bobNotices.items[0].type,'friend_request');
 assert.equal(bobNotices.items[0].actor.id,'alice');
 assert.equal(bobNotices.items[0].actor.isFriend,false);
 assert.equal(bobNotices.items[0].excerpt,'你好，想一起做 AI 项目');
 assert.equal(bobNotices.unreadByCategory.friends,1);
 assert.equal(bobNotices.unreadByCategory.follows,0);

 // Unauthorized actions rejected with 403
 await json(server,`/api/me/friends/requests/${req1.friendRequestId}/accept`,{method:'POST',cookie:carol},403);
 await json(server,`/api/me/friends/requests/${req1.friendRequestId}/decline`,{method:'POST',cookie:carol},403);
 await json(server,`/api/me/friends/requests/${req1.friendRequestId}/accept`,{method:'POST',cookie:alice},403);
 await json(server,`/api/me/friends/requests/${req1.friendRequestId}`,{method:'DELETE',cookie:carol},403);
 await json(server,`/api/me/friends/requests/${req1.friendRequestId}`,{method:'DELETE',cookie:bob},403);

 // Bob declines -> status becomes declined, then 409 on retry
 const declined=await json(server,`/api/me/friends/requests/${req1.friendRequestId}/decline`,{method:'POST',cookie:bob},200);
 assert.equal(declined.status,'declined');
 assert.equal(declined.friendStatus,'none');
 await json(server,`/api/me/friends/requests/${req1.friendRequestId}/accept`,{method:'POST',cookie:bob},409);

 // Alice sends again, then cancels (withdraws)
 const req2=await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob',message:'再来一次'}},201);
 const canceled=await json(server,`/api/me/friends/requests/${req2.friendRequestId}`,{method:'DELETE',cookie:alice},200);
 assert.equal(canceled.status,'canceled');
 assert.equal(canceled.friendStatus,'none');
 await json(server,`/api/me/friends/requests/${req2.friendRequestId}`,{method:'DELETE',cookie:alice},409);

 // 2) Alice sends req3 -> Bob accepts -> canonical friendship + notification
 const req3=await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob',message:'加个好友吧'}},201);
 const accepted=await json(server,`/api/me/friends/requests/${req3.friendRequestId}/accept`,{method:'POST',cookie:bob},200);
 assert.equal(accepted.status,'accepted');
 assert.equal(accepted.friendStatus,'friends');
 assert.equal(disk().friendships.length,1);
 assert.equal(disk().friendships[0].id,'alice:bob');

 const aliceFriends=await json(server,'/api/me/friends',{cookie:alice});
 const bobFriends=await json(server,'/api/me/friends',{cookie:bob});
 assertNoSensitiveFields(aliceFriends);
 assertNoSensitiveFields(bobFriends);
 assert.deepEqual(aliceFriends.friends.map(f=>f.user.id),['bob']);
 assert.deepEqual(bobFriends.friends.map(f=>f.user.id),['alice']);
 assert.equal(aliceFriends.pendingCount,0);
 assert.equal(bobFriends.pendingCount,0);

 // Alice received friend_accepted notification in friends category
 const aliceNotices=await json(server,'/api/me/community/notifications?category=friends',{cookie:alice});
 validateNotifications(aliceNotices);
 assert.equal(aliceNotices.items[0].type,'friend_accepted');
 assert.equal(aliceNotices.items[0].actor.id,'bob');
 assert.equal(aliceNotices.items[0].actor.isFriend,true);
 // Bob's friend_request notification was auto-marked read on accept
 const bobAfterAccept=await json(server,'/api/me/community/notifications?category=friends',{cookie:bob});
 assert.equal(bobAfterAccept.unreadByCategory.friends,0);
 assert.equal(bobAfterAccept.items[0].actor.isFriend,true);

 // Re-requesting an existing friend is idempotent
 const already=await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob'}},200);
 assert.equal(already.friendStatus,'friends');
 assert.equal(already.autoAccepted,false);
 assert.equal(disk().friendships.length,1);

 // Third-party delete does not remove Alice-Bob friendship
 const carolDel=await json(server,'/api/me/friends/alice',{method:'DELETE',cookie:carol},200);
 assert.equal(carolDel.removed,false);
 assert.equal(disk().friendships.length,1);

 // Alice removes Bob -> both return to none
 const removed=await json(server,'/api/me/friends/bob',{method:'DELETE',cookie:alice},200);
 assert.equal(removed.removed,true);
 assert.equal(removed.friendStatus,'none');
 assert.equal(disk().friendships.length,0);
 assert.equal((await json(server,'/api/public/creators/bob',{cookie:alice})).viewerState.friendStatus,'none');

 // 3) Mutual simultaneous request auto-accepts with zero deadlock and single canonical record
 const mutualA=await json(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'carol',message:'Hi Carol'}},201);
 assert.equal(mutualA.friendStatus,'outgoing_pending');
 const mutualB=await json(server,'/api/me/friends/requests',{method:'POST',cookie:carol,body:{targetUserId:'alice',message:'Hi Alice'}},201);
 assert.equal(mutualB.friendStatus,'friends');
 assert.equal(mutualB.autoAccepted,true);
 assert.equal(disk().friendships.length,1);
 assert.equal(disk().friendships[0].id,'alice:carol');
 assert.deepEqual((await json(server,'/api/me/friends',{cookie:alice})).friends.map(f=>f.user.id),['carol']);
 assert.deepEqual((await json(server,'/api/me/friends',{cookie:carol})).friends.map(f=>f.user.id),['alice']);
});
