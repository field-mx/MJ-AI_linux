import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isPublic,parseRoute} from '../../src/modules/router.js';
import {routeTitle} from '../../src/modules/section-navigation.js';
import {notificationCategories,notificationCategory,validateNotifications} from '../../src/modules/community-discussion-data.js';
import {renderNotificationResults} from '../../src/pages/community-discussion.js';
import {renderFriendRequestsPanel,renderFriendsHubBody} from '../../src/pages/users.js';
import {dedupeDirectRooms} from '../../src/modules/chat-message-view.js';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('v0.37 chat page removes rooms-friends-bar and locks flex column geometry so Chrome never clips composer',()=>{
 const redesign=read('src/modules/redesign.js');
 const collaborationCss=read('src/styles/collaboration.css');
 const usersCss=read('src/styles/users.css');

 assert.doesNotMatch(redesign,/rooms-friends-bar|renderRoomsModeBar|syncRoomsFriendsBar/);
 assert.doesNotMatch(usersCss,/#rooms-friends-bar|\.rooms-mode-bar/);

 assert.match(collaborationCss,/body\[data-view=rooms\] \.app-shell > \.main\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-direction:\s*column;[\s\S]*min-height:\s*0;[\s\S]*overflow:\s*hidden;/);
 assert.match(collaborationCss,/body\[data-view=rooms\] #workspace\s*\{[\s\S]*grid-template-rows:\s*minmax\(0,\s*1fr\);[\s\S]*flex:\s*1 1 auto;[\s\S]*height:\s*100%;[\s\S]*max-height:\s*100%;[\s\S]*min-height:\s*0;/);
 assert.match(collaborationCss,/body\[data-view=rooms\] #workspace > :is\(\.demand-column,\s*\.deal-column\)\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-direction:\s*column;[\s\S]*min-height:\s*0;/);
 assert.match(collaborationCss,/body\[data-view=rooms\] \.deal-room\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-direction:\s*column;[\s\S]*min-height:\s*0;/);
 assert.match(collaborationCss,/body\[data-view=rooms\] \.chat-log\s*\{[\s\S]*flex:\s*1 1 auto;[\s\S]*min-height:\s*0;[\s\S]*overflow-y:\s*auto;/);
 assert.match(collaborationCss,/body\[data-view=rooms\] \.composer\s*\{[\s\S]*flex:\s*none;/);
 assert.match(collaborationCss,/@media \(width < 900px\)\s*\{[\s\S]*body\[data-view=rooms\] #workspace\s*\{[\s\S]*height:\s*100%;[\s\S]*max-height:\s*100%;/);
});

test('v0.37 topbar message bubble and bell unread badges stay separated and reliable across views',()=>{
 const dock=read('src/modules/global-dock.js');
 const app=read('src/app.js');
 const redesign=read('src/modules/redesign.js');

 assert.match(dock,/data-dock-messages href="\$\{prefix\}\?view=rooms"/);
 assert.match(dock,/id="message-unread-dot"/);
 assert.match(dock,/href="\$\{prefix\}\?view=community-notifications"/);
 assert.match(dock,/id="discussion-unread-count"/);
 assert.match(app,/function renderUnreadIndicator\(\)\s*\{[\s\S]*state\.notificationsEnabled && state\.unreadRoomIds\.size > 0/);
 assert.doesNotMatch(app,/function renderUnreadIndicator\(\)[\s\S]{0,220}view !== "rooms"/);
 assert.match(app,/syncUnreadIndicator:\s*renderUnreadIndicator/);
 assert.match(redesign,/bridge\.syncUnreadIndicator\?\.\(\)/);
});

test('v0.37 notification center has 5 categories with inline Friends approval panel and accurate tab counts',()=>{
 assert.deepEqual(
  notificationCategories.map(([id,label])=>[id,label]),
  [['comments','评论和@'],['likes','赞和收藏'],['follows','新增关注'],['friends','好友申请'],['works','作品审核']]
 );
 assert.equal(notificationCategory({category:'friends'}),'friends');

 const xss='"><script>alert(1)</script>';
 const noticeData=validateNotifications({
  items:[
   {id:'n-acc',type:'friend_accepted',postId:null,replyId:null,createdAt:'2026-12-14T08:00:00.000Z',readAt:null,available:true,actor:{id:'u-bob',name:'陈默',avatarUrl:null,creatorAvailable:true},postTitle:null,excerpt:null,coverUrl:null}
  ],
  total:1,page:1,pageSize:20,
  unreadByCategory:{comments:0,likes:0,follows:0,friends:1,works:0},
  unreadCount:1
 });
 const friendsData={
  pendingCount:1,
  incomingRequests:[{id:'req-1',message:xss,createdAt:'2026-12-14T07:50:00.000Z',user:{id:'u-alice',name:'林晴',schoolId:'tsinghua',schoolName:'清华大学'}}],
  outgoingRequests:[{id:'req-2',message:'合作交流',createdAt:'2026-12-14T07:40:00.000Z',user:{id:'u-carol',name:'周明'}}],
  friends:[]
 };

 const html=renderNotificationResults(noticeData,{view:'community-notifications',category:'friends'},friendsData);
 assert.doesNotMatch(html,/<script|\sonclick=/i);
 assert.match(html,/好友申请<span class="notification-tab-count" aria-label="1 条未读">1<\/span>/);
 assert.match(html,/收到的好友申请（1）/);
 assert.match(html,/data-action="friend-accept" data-request-id="req-1" data-user-id="u-alice">同意/);
 assert.match(html,/data-action="friend-decline" data-request-id="req-1" data-user-id="u-alice">拒绝/);
 assert.match(html,/我发出的申请（1）/);
 assert.match(html,/data-action="friend-cancel" data-request-id="req-2" data-user-id="u-carol">撤回/);
 assert.match(html,/href="\?view=friends"[^>]*>查看好友/);
 assert.match(html,/school-badge-overlay/);

 // Demo & error graceful degradation
 assert.match(renderFriendRequestsPanel({isDemo:true}),/演示账号暂不支持好友申请功能/);
 assert.match(renderFriendRequestsPanel({error:true}),/好友申请列表暂时读取失败/);
});

test('v0.37 My Friends lives in Profile (?view=friends) with legacy ?view=rooms&tab=friends compatibility',()=>{
 assert.deepEqual(parseRoute('?view=friends'),{view:'friends'});
 assert.deepEqual(parseRoute('?view=rooms&tab=friends'),{view:'friends'});
 assert.equal(isPublic({view:'friends'}),false);
 assert.equal(routeTitle({view:'friends'}),'我的好友');

 const indexHtml=read('src/index.html');
 assert.match(indexHtml,/id="profile-friends-entry" href="\?view=friends"/);
 assert.doesNotMatch(indexHtml,/profile-friends-badge|friends-pending-badge/);

 const hubWithPending=renderFriendsHubBody({
  pendingCount:2,
  friends:[{id:'a:b',createdAt:'2026-12-14T01:00:00.000Z',user:{id:'u-b',name:'陈默',signature:'AI 开发者'}}]
 });
 assert.doesNotMatch(hubWithPending,/rooms-mode-bar|rooms-friends-bar/i);
 assert.match(hubWithPending,/href="\?view=profile"[^>]*>返回个人中心/);
 assert.match(hubWithPending,/href="\?view=users"[^>]*>搜索用户/);
 assert.match(hubWithPending,/你有 <strong>2<\/strong> 条待处理的好友申请/);
 assert.match(hubWithPending,/href="\?view=community-notifications&amp;category=friends"/);
 assert.match(hubWithPending,/我的好友（1）/);
 assert.match(hubWithPending,/data-action="user-message" data-id="u-b">私聊/);
 assert.match(hubWithPending,/data-action="friend-remove-open" data-user-id="u-b">解除好友/);

 const hubNoPending=renderFriendsHubBody({pendingCount:0,friends:[]});
 assert.doesNotMatch(hubNoPending,/friends-pending-banner/);
});

test('v0.37 dedupeDirectRooms collapses duplicate legacy direct rooms for the same peer while preserving selected, task, and e2ee rooms',()=>{
 const rooms=[
  {id:'dup-empty',type:'direct',chatMode:'standard',demandId:null,buyerId:'me',sellerId:'liuxingy',createdAt:'2026-12-14T08:00:00.000Z',latestMessageAt:null},
  {id:'other-peer',type:'direct',chatMode:'standard',demandId:null,kind:'direct_dm',buyerId:'me',sellerId:'bob',createdAt:'2026-12-13T08:00:00.000Z',latestMessageAt:'2026-12-13T09:00:00.000Z'},
  {id:'dup-active',type:'direct',chatMode:'standard',demandId:null,kind:'direct_dm',buyerId:'liuxingy',sellerId:'me',createdAt:'2026-12-12T08:00:00.000Z',latestMessageAt:'2026-12-12T10:00:00.000Z'},
  {id:'task-room',type:'demand',chatMode:'standard',demandId:'d-1',buyerId:'me',sellerId:'liuxingy',createdAt:'2026-12-11T08:00:00.000Z',latestMessageAt:'2026-12-11T09:00:00.000Z'},
  {id:'e2ee-room',type:'direct',chatMode:'e2ee',demandId:null,buyerId:'me',sellerId:'liuxingy',createdAt:'2026-12-10T08:00:00.000Z',latestMessageAt:'2026-12-10T09:00:00.000Z'}
 ];

 // Default: prefers dup-active (has message) over dup-empty, preserves task-room and e2ee-room
 const deduped=dedupeDirectRooms(rooms,'me',null);
 assert.deepEqual(deduped.map(r=>r.id),['other-peer','dup-active','task-room','e2ee-room']);

 // Explicit URL selection of dup-empty keeps dup-empty visible and active
 const withSelected=dedupeDirectRooms(rooms,'me','dup-empty');
 assert.deepEqual(withSelected.map(r=>r.id),['dup-empty','other-peer','task-room','e2ee-room']);
});
