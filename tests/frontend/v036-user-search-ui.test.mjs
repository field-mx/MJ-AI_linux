import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dockSearchRoute} from '../../src/modules/global-dock.js';
import {isPublic,parseRoute} from '../../src/modules/router.js';
import {routeTitle} from '../../src/modules/section-navigation.js';
import {renderFriendControls,renderFriendRequestsPanel,renderFriendsHubBody,renderUserCard,renderUsersBody} from '../../src/pages/users.js';
import {renderCreatorProfileBody} from '../../src/pages/creator-profile.js';
import {renderNotificationResults} from '../../src/pages/community-discussion.js';
import {validateNotifications} from '../../src/modules/community-discussion-data.js';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('global dock supports users scope and preserves work code routing for non-users scopes',()=>{
 const dock=read('src/modules/global-dock.js');
 assert.match(dock,/users:\s*'users'/);
 assert.match(dock,/users:\s*'用户名'/);
 assert.deepEqual(dockSearchRoute('users','mx'),{view:'users',q:'mx'});
 assert.deepEqual(dockSearchRoute('users',''),{view:'users'});
 assert.deepEqual(dockSearchRoute('users','MJ:2612.00001'),{view:'users',q:'MJ:2612.00001'});
 assert.deepEqual(dockSearchRoute('works','MJ:2612.00001'),{view:'work',id:'MJ:2612.00001'});
 assert.equal(isPublic({view:'users'}),true);
 assert.deepEqual(parseRoute('?view=users&q=Astra'),{view:'users',q:'Astra'});
 assert.equal(routeTitle({view:'users'}),'用户搜索');
});

test('user search page and cards escape untrusted input, render school badges, and expose all 4 friend states',()=>{
 const xss='"><script>alert(1)</script><img src=x onerror="alert(2)">';
 const baseUser={
  id:'u-1',name:'林晴',avatarUrl:null,schoolId:'tsinghua',schoolName:'清华大学',schoolEmblemUrl:'/assets/schools/tsinghua.png',
  major:'计算机科学',headline:'AI 工程师',signature:'把研究做成工具',
  stats:{worksCount:3,followersCount:12,followingCount:4},
  viewerState:{isSelf:false,following:false,friendStatus:'none',friendRequestId:null}
 };

 const html=renderUsersBody({
  query:xss,total:2,page:1,pageSize:20,
  items:[
   {...baseUser,name:xss,major:xss,signature:xss},
   {...baseUser,id:'u-self',name:'我自己',viewerState:{isSelf:true,following:false,friendStatus:'none',friendRequestId:null}}
  ]
 },{view:'users',q:xss});

 assert.doesNotMatch(html,/<script|<img\s+src=x|<[^>"]+\sonerror=|\sonclick=/i);
 assert.match(html,/搜索用户名「&quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.match(html,/查看全部活跃创作者/);
 assert.match(html,/school-badge-overlay/);
 assert.match(html,/data-action="user-follow"/);
 assert.match(html,/data-action="user-message"/);
 assert.match(html,/进入我的主页/);

 // 4 friend states
 assert.match(renderFriendControls({userId:'u1',userName:'A',friendStatus:'none'}),/data-action="friend-add-open"[^>]*>加好友/);
 const pending=renderFriendControls({userId:'u1',userName:'A',friendStatus:'outgoing_pending',friendRequestId:'req-1'});
 assert.match(pending,/已申请/);
 assert.match(pending,/data-action="friend-cancel"[^>]*data-request-id="req-1"[^>]*>撤回/);
 const incoming=renderFriendControls({userId:'u1',userName:'A',friendStatus:'incoming_pending',friendRequestId:'req-2'});
 assert.match(incoming,/data-action="friend-accept"[^>]*data-request-id="req-2"[^>]*>同意好友/);
 assert.match(incoming,/data-action="friend-decline"[^>]*data-request-id="req-2"[^>]*>拒绝/);
 const friends=renderFriendControls({userId:'u1',userName:'A',friendStatus:'friends'});
 assert.match(friends,/已是好友/);

 // Empty search state
 const empty=renderUsersBody({query:'不存在用户',total:0,page:1,pageSize:20,items:[]},{view:'users',q:'不存在用户'});
 assert.match(empty,/没有找到用户名包含「不存在用户」的用户/);
 assert.match(empty,/查看全部活跃创作者/);
});

test('friends hub, creator profile, profile entry, and notifications integrate cleanly',()=>{
 const xss='"><script>xss()</script>';
 const friendsPayload={
  pendingCount:1,
  incomingRequests:[{id:'r-in',message:xss,createdAt:'2026-12-13T10:00:00.000Z',user:{id:'u-in',name:'申请人A',schoolId:'peking',schoolName:'北京大学'}}],
  friends:[{id:'alice:bob',createdAt:'2026-12-13T09:00:00.000Z',user:{id:'u-f',name:'好友B',signature:'你好'}}],
  outgoingRequests:[{id:'r-out',message:'请通过',createdAt:'2026-12-13T08:00:00.000Z',user:{id:'u-out',name:'等待C'}}]
 };
 const hub=renderFriendsHubBody(friendsPayload);
 assert.doesNotMatch(hub,/<script|\sonclick=|rooms-mode-bar/i);
 assert.match(hub,/view=profile/);
 assert.match(hub,/view=community-notifications&amp;category=friends/);
 assert.match(hub,/data-action="user-message" data-id="u-f"[^>]*>私聊/);
 assert.match(hub,/data-action="friend-remove-open" data-user-id="u-f"[^>]*>解除好友/);

 const panel=renderFriendRequestsPanel(friendsPayload);
 assert.doesNotMatch(panel,/<script|\sonclick=/i);
 assert.match(panel,/data-action="friend-accept" data-request-id="r-in"/);
 assert.match(panel,/data-action="friend-decline" data-request-id="r-in"/);
 assert.match(panel,/data-action="friend-cancel" data-request-id="r-out"[^>]*>撤回/);

 // Creator profile syncs friend buttons for visitors and omits them for self
 const creatorPayload={
  creator:{id:'author',name:'林晴',stats:{followingCount:1,followersCount:2,likesAndFavoritesCount:3}},
  viewerState:{following:false,friendStatus:'incoming_pending',friendRequestId:'req-9'},
  works:[],posts:[],cases:[],tasks:[]
 };
 const visitorHtml=renderCreatorProfileBody(creatorPayload,{viewerId:'viewer'});
 assert.match(visitorHtml,/data-action="friend-accept"[^>]*data-request-id="req-9"[^>]*>同意好友/);
 const ownHtml=renderCreatorProfileBody(creatorPayload,{viewerId:'author'});
 assert.doesNotMatch(ownHtml,/data-friend-group/);

 // Notifications validate and render friend_request / friend_accepted under friends category
 const noticePayload={
  items:[
   {id:'n1',type:'friend_request',postId:null,replyId:null,createdAt:'2026-12-13T10:00:00.000Z',readAt:null,available:true,actor:{id:'u1',name:'林晴',avatarUrl:null,creatorAvailable:true},postTitle:null,excerpt:'交个朋友',coverUrl:null},
   {id:'n2',type:'friend_accepted',postId:null,replyId:null,createdAt:'2026-12-13T10:01:00.000Z',readAt:null,available:true,actor:{id:'u2',name:'陈默',avatarUrl:null,creatorAvailable:true},postTitle:null,excerpt:null,coverUrl:null}
  ],
  total:2,page:1,pageSize:20,unreadByCategory:{comments:0,likes:0,follows:0,friends:2,works:0},unreadCount:2
 };
 validateNotifications(noticePayload);
 const noticeHtml=renderNotificationResults(noticePayload,{view:'community-notifications',category:'friends'},friendsPayload);
 assert.match(noticeHtml,/向你发送了好友申请/);
 assert.match(noticeHtml,/交个朋友/);
 assert.match(noticeHtml,/已通过你的好友申请/);
 assert.match(noticeHtml,/href="\?view=friends"/);

 // The router owns users.css. The profile menu links to friends.
 const html=read('src/index.html');
 assert.match(read('src/modules/redesign.js'),/styles\/users\.css\?v=0\.64\.0/);
 assert.match(html,/id="profile-friends-entry" href="\?view=friends"/);
 assert.doesNotMatch(html,/\sonclick=/i);
});
