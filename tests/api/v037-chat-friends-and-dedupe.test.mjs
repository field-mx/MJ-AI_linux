import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';
import {validateNotifications} from '../../src/modules/community-discussion-data.js';
import {createDirectRequest,respondDirectRequest} from '../../server/domain/direct-requests.mjs';

const makeUser=(id,name,extras={})=>({
 id,name,
 email:`${id}@example.test`,
 phone:null,
 passwordSalt:id,
 passwordHash:scryptSync('Pass123456!',id,64).toString('hex'),
 company:'测试团队',
 createdAt:'2026-12-01T00:00:00.000Z',
 ...extras
});

function fixture(){
 return {
  users:[
   makeUser('alice','林晴'),
   makeUser('bob','陈默'),
   makeUser('phone-user','手机创作者',{email:null,phone:'+8613900139000'}),
   makeUser('disabled-user','已停用账号',{disabledAt:'2026-12-02T00:00:00.000Z'}),
   makeUser('deleted-user','已删除账号',{deletedAt:'2026-12-02T00:00:00.000Z'})
  ],
  sellers:[],
  demands:[],
  rooms:[
   {id:'legacy-room-1',type:'direct',chatMode:'standard',demandId:null,buyerId:'alice',sellerId:'bob',status:'chatting',createdAt:'2026-12-01T10:00:00.000Z'}
  ],
  messages:[],
  orders:[],
  portfolios:[],
  creatorProfiles:[],
  creatorWorks:[],
  follows:[],
  friendRequests:[],
  friendships:[],
  directRequests:[],
  communityPosts:[],
  communityReplies:[],
  communityNotifications:[]
 };
}

async function login(server,identifier){
 const res=await fetch(server.baseUrl+'/api/auth/login',{
  method:'POST',
  headers:{origin:server.baseUrl,'content-type':'application/json'},
  body:JSON.stringify({identifier,password:'Pass123456!'})
 });
 assert.equal(res.status,200,`login failed for ${identifier}`);
 return res.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
}

async function apiJson(server,path,{cookie,method='GET',body}={},expectedStatus=200){
 const res=await fetch(server.baseUrl+path,{
  method,
  headers:{
   ...(cookie?{cookie}:{}),
   ...(method!=='GET'?{origin:server.baseUrl}:{}),
   ...(body!==undefined?{'content-type':'application/json'}:{})
  },
  ...(body!==undefined?{body:JSON.stringify(body)}:{})
 });
 const payload=await res.json();
 assert.equal(res.status,expectedStatus,`Expected ${expectedStatus} for ${method} ${path}, got ${res.status}: ${JSON.stringify(payload)}`);
 return payload;
}

test('v0.37 notification 5 categories route friend notices to friends and auto-mark read on accept/decline/cancel',async t=>{
 const server=await startTestServer({businessFixture:fixture()});
 t.after(()=>server.stop());

 const alice=await login(server,'alice@example.test');
 const bob=await login(server,'bob@example.test');
 const phone=await login(server,'+8613900139000');

 // 1) Alice sends friend request to Bob -> appears under friends (not follows), unreadCount=1
 const req1=await apiJson(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob',message:'请多指教'}},201);
 const bobFriendsTab=await apiJson(server,'/api/me/community/notifications?category=friends',{cookie:bob});
 validateNotifications(bobFriendsTab);
 assert.deepEqual(bobFriendsTab.unreadByCategory,{comments:0,likes:0,follows:0,friends:1,works:0});
 assert.equal(bobFriendsTab.unreadCount,1);
 assert.equal(bobFriendsTab.items.length,1);
 assert.equal(bobFriendsTab.items[0].type,'friend_request');
 assert.equal(bobFriendsTab.items[0].readAt,null);

 const bobFollowsTab=await apiJson(server,'/api/me/community/notifications?category=follows',{cookie:bob});
 assert.equal(bobFollowsTab.items.length,0);
 assert.equal(bobFollowsTab.unreadByCategory.follows,0);

 const bobSessionBefore=await apiJson(server,'/api/me/session',{cookie:bob});
 assert.equal(bobSessionBefore.discussionUnread,1);

 // 2) Bob declines req1 -> friend_request notification auto-marked read, discussionUnread drops to 0
 await apiJson(server,`/api/me/friends/requests/${req1.friendRequestId}/decline`,{method:'POST',cookie:bob},200);
 const bobAfterDecline=await apiJson(server,'/api/me/community/notifications?category=friends',{cookie:bob});
 validateNotifications(bobAfterDecline);
 assert.equal(bobAfterDecline.unreadByCategory.friends,0);
 assert.equal(bobAfterDecline.unreadCount,0);
 assert.ok(bobAfterDecline.items[0].readAt);
 assert.equal((await apiJson(server,'/api/me/session',{cookie:bob})).discussionUnread,0);

 // 3) Alice sends req2 to Bob -> Bob accepts -> Bob's friend_request notice auto-marked read, Alice gets unread friend_accepted in friends
 const req2=await apiJson(server,'/api/me/friends/requests',{method:'POST',cookie:alice,body:{targetUserId:'bob',message:'再次申请'}},201);
 assert.equal((await apiJson(server,'/api/me/session',{cookie:bob})).discussionUnread,1);
 await apiJson(server,`/api/me/friends/requests/${req2.friendRequestId}/accept`,{method:'POST',cookie:bob},200);

 const bobAfterAccept=await apiJson(server,'/api/me/community/notifications?category=friends',{cookie:bob});
 assert.equal(bobAfterAccept.unreadByCategory.friends,0);
 assert.equal((await apiJson(server,'/api/me/session',{cookie:bob})).discussionUnread,0);

 const aliceAfterAccept=await apiJson(server,'/api/me/community/notifications?category=friends',{cookie:alice});
 validateNotifications(aliceAfterAccept);
 assert.equal(aliceAfterAccept.unreadByCategory.friends,1);
 assert.equal(aliceAfterAccept.items[0].type,'friend_accepted');
 assert.equal((await apiJson(server,'/api/me/session',{cookie:alice})).discussionUnread,1);

 // 4) Phone user sends request to Bob then cancels -> Bob's unread notice auto-cleared
 const req3=await apiJson(server,'/api/me/friends/requests',{method:'POST',cookie:phone,body:{targetUserId:'bob',message:'撤回测试'}},201);
 assert.equal((await apiJson(server,'/api/me/session',{cookie:bob})).discussionUnread,1);
 await apiJson(server,`/api/me/friends/requests/${req3.friendRequestId}`,{method:'DELETE',cookie:phone},200);
 assert.equal((await apiJson(server,'/api/me/session',{cookie:bob})).discussionUnread,0);
});

test('v0.37 POST /api/direct-rooms & createDirectMessage deduplicate across entries and allow phone-registered users',async t=>{
 const server=await startTestServer({businessFixture:fixture()});
 t.after(()=>server.stop());
 const disk=()=>JSON.parse(readFileSync(server.paths.business,'utf8'));

 const alice=await login(server,'alice@example.test');
 const bob=await login(server,'bob@example.test');
 const phone=await login(server,'+8613900139000');

 // 1) Legacy direct room (alice <-> bob) is reused & upgraded by BOTH POST /api/direct-rooms and POST /api/me/direct-messages
 const viaDirectRooms=await apiJson(server,'/api/direct-rooms',{method:'POST',cookie:bob,body:{peerId:'alice',chatMode:'standard'}},201);
 assert.equal(viaDirectRooms.id,'legacy-room-1');
 assert.equal(viaDirectRooms.kind,'direct_dm');
 assert.equal(viaDirectRooms.directKey,'alice:bob');

 const viaCreatorDm=await apiJson(server,'/api/me/direct-messages',{method:'POST',cookie:alice,body:{targetUserId:'bob'}},200);
 assert.equal(viaCreatorDm.room.id,'legacy-room-1');
 assert.equal(disk().rooms.filter(r=>[r.buyerId,r.sellerId].includes('alice')&&[r.buyerId,r.sellerId].includes('bob')).length,1);

 // 2) Phone-only user can be targeted by POST /api/direct-rooms (no email required), and cross-entry dedupe holds
 const phoneRoom1=await apiJson(server,'/api/direct-rooms',{method:'POST',cookie:alice,body:{peerId:'phone-user',chatMode:'standard'}},201);
 assert.equal(phoneRoom1.kind,'direct_dm');
 assert.equal(phoneRoom1.directKey,'alice:phone-user');
 const phoneRoom2=await apiJson(server,'/api/me/direct-messages',{method:'POST',cookie:phone,body:{targetUserId:'alice'}},200);
 assert.equal(phoneRoom2.room.id,phoneRoom1.id);

 // Reverse entry order: createDirectMessage first, then POST /api/direct-rooms
 const bobPhone1=await apiJson(server,'/api/me/direct-messages',{method:'POST',cookie:bob,body:{targetUserId:'phone-user'}},201);
 const bobPhone2=await apiJson(server,'/api/direct-rooms',{method:'POST',cookie:phone,body:{peerId:'bob',chatMode:'standard'}},201);
 assert.equal(bobPhone2.id,bobPhone1.room.id);

 // 3) Disabled and deleted accounts are rejected by POST /api/direct-rooms
 await apiJson(server,'/api/direct-rooms',{method:'POST',cookie:alice,body:{peerId:'disabled-user',chatMode:'standard'}},404);
 await apiJson(server,'/api/direct-rooms',{method:'POST',cookie:alice,body:{peerId:'deleted-user',chatMode:'standard'}},404);

 // 4) E2EE direct rooms stay separate from standard direct rooms
 const e2eeRoom=await apiJson(server,'/api/direct-rooms',{method:'POST',cookie:alice,body:{peerId:'bob',chatMode:'e2ee'}},201);
 assert.notEqual(e2eeRoom.id,'legacy-room-1');
 assert.equal(e2eeRoom.chatMode,'e2ee');
});

test('v0.37 direct-requests accept reuses legacy standard direct room without duplicating',()=>{
 const store=fixture();
 const dr=createDirectRequest(store,'alice',{
  targetUserId:'bob',
  title:'排查模型推理延迟',
  description:'需要定位延迟瓶颈并优化吞吐量。',
  budget:300,
  deadline:'一周内'
 });
 const accepted=respondDirectRequest(store,'bob',dr.id,{action:'accept',note:'可以一起看'});
 assert.equal(accepted.room.id,'legacy-room-1');
 assert.equal(accepted.room.kind,'direct_dm');
 assert.equal(accepted.room.directKey,'alice:bob');
 assert.equal(store.rooms.length,1);
});
