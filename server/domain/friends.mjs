import {randomUUID} from 'node:crypto';
import {invalid} from './task-category.mjs';
import {communityAvatarUrl} from './community.mjs';
import {creatorProfile,findCreator,isActiveCreator} from './creator-profile.mjs';
import {isFollowing} from './follows.mjs';
import {isPublicWork} from './works.mjs';
import schools from '../../config/schools.json' with {type:'json'};

const schoolsById=new Map(schools.map(school=>[school.id,school]));
const text=(value,max)=>typeof value==='string'?value.slice(0,max):'';

export function friendshipKey(userA,userB){
 return [String(userA),String(userB)].sort().join(':');
}

function normalizeMessage(value){
 if(value===undefined||value===null)return '';
 if(typeof value!=='string')throw invalid('打招呼附言格式无效',400);
 const cleaned=value.replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim();
 if(Array.from(cleaned).length>120)throw invalid('打招呼附言最多 120 字',400);
 return cleaned;
}

function publicFriendRequest(row){
 return {
  id:row.id,
  fromUserId:row.fromUserId,
  toUserId:row.toUserId,
  message:row.message||'',
  status:row.status,
  createdAt:row.createdAt,
  updatedAt:row.updatedAt
 };
}

function buildDirectoryMetrics(store,easyWriteAuthorId=null){
 const activeUsers=(store.users||[]).filter(isActiveCreator);
 const activeIds=new Set(activeUsers.map(user=>user.id));
 const worksByAuthor=new Map();
 for(const work of store.creatorWorks||[]){
  if(!work||!isPublicWork(work)||!activeIds.has(work.authorId))continue;
  worksByAuthor.set(work.authorId,(worksByAuthor.get(work.authorId)||0)+1);
 }
 if(easyWriteAuthorId&&activeIds.has(easyWriteAuthorId)){
  worksByAuthor.set(easyWriteAuthorId,(worksByAuthor.get(easyWriteAuthorId)||0)+1);
 }
 const followersByTarget=new Map();
 const followingByFollower=new Map();
 for(const row of store.follows||[]){
  if(!row||!activeIds.has(row.followerId)||!activeIds.has(row.targetUserId)||row.followerId===row.targetUserId)continue;
  let followers=followersByTarget.get(row.targetUserId);
  if(!followers){followers=new Set();followersByTarget.set(row.targetUserId,followers);}
  followers.add(row.followerId);
  let following=followingByFollower.get(row.followerId);
  if(!following){following=new Set();followingByFollower.set(row.followerId,following);}
  following.add(row.targetUserId);
 }
 return {activeUsers,activeIds,worksByAuthor,followersByTarget,followingByFollower};
}

function publicUserCard(store,user,{viewerId=null,metrics}={}){
 const profile=creatorProfile(store,user);
 const school=schoolsById.get(profile.schoolId);
 const worksCount=metrics.worksByAuthor.get(user.id)||0;
 const followersCount=metrics.followersByTarget.get(user.id)?.size||0;
 const followingCount=metrics.followingByFollower.get(user.id)?.size||0;
 const relationship=friendRelationship(store,viewerId,user.id);
 return {
  id:user.id,
  name:text(user.name,80),
  avatarUrl:communityAvatarUrl(user),
  schoolId:profile.schoolId,
  schoolName:profile.schoolName,
  schoolEmblemUrl:school?.verified?school.emblemUrl:null,
  major:profile.major,
  headline:profile.headline,
  signature:profile.signature,
  stats:{worksCount,followersCount,followingCount},
  viewerState:{
   isSelf:Boolean(viewerId&&viewerId===user.id),
   following:isFollowing(store,viewerId,user.id),
   friendStatus:relationship.friendStatus,
   friendRequestId:relationship.friendRequestId
  }
 };
}

export function friendRelationship(store,viewerId,targetUserId){
 if(!viewerId||!targetUserId||viewerId===targetUserId){
  return {friendStatus:'none',friendRequestId:null};
 }
 const pairId=friendshipKey(viewerId,targetUserId);
 const isFriend=(store.friendships||[]).some(row=>row&&(row.id===pairId||(Array.isArray(row.userIds)&&row.userIds.includes(viewerId)&&row.userIds.includes(targetUserId))));
 if(isFriend)return {friendStatus:'friends',friendRequestId:null};
 const requests=store.friendRequests||[];
 const outgoing=requests.find(row=>row&&row.status==='pending'&&row.fromUserId===viewerId&&row.toUserId===targetUserId);
 if(outgoing)return {friendStatus:'outgoing_pending',friendRequestId:outgoing.id};
 const incoming=requests.find(row=>row&&row.status==='pending'&&row.fromUserId===targetUserId&&row.toUserId===viewerId);
 if(incoming)return {friendStatus:'incoming_pending',friendRequestId:incoming.id};
 return {friendStatus:'none',friendRequestId:null};
}

function ensureFriendship(store,userA,userB,createdAt){
 store.friendships??=[];
 const id=friendshipKey(userA,userB);
 let existing=store.friendships.find(row=>row&&(row.id===id||(Array.isArray(row.userIds)&&row.userIds.includes(userA)&&row.userIds.includes(userB))));
 if(!existing){
  existing={id,userIds:[String(userA),String(userB)].sort(),createdAt};
  store.friendships.push(existing);
 }
 return existing;
}

function markFriendRequestNotificationsRead(store,recipientId,{requestId=null,actorId=null}={},now=new Date().toISOString()){
 if(!Array.isArray(store?.communityNotifications)||!recipientId)return 0;
 const readAt=typeof now==='string'&&Number.isFinite(Date.parse(now))?now:new Date().toISOString();
 let updated=0;
 for(const row of store.communityNotifications){
  if(!row||row.recipientId!==recipientId||row.type!=='friend_request'||row.readAt!==null)continue;
  const matchesRequest=Boolean(requestId&&row.requestId===requestId);
  const matchesActor=Boolean(actorId&&row.actorId===actorId);
  if(!matchesRequest&&!matchesActor)continue;
  row.readAt=readAt;
  updated++;
 }
 return updated;
}

export function sendFriendRequest(store,user,input={},now=new Date().toISOString(),{notify=null}={}){
 if(!isActiveCreator(user))throw invalid('当前账号不能使用好友功能',403);
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('好友申请参数无效',400);
 const targetUserId=typeof input.targetUserId==='string'?input.targetUserId.trim():'';
 if(!targetUserId)throw invalid('目标用户编号无效',400);
 const target=findCreator(store,targetUserId);
 if(targetUserId===user.id||target?.id===user.id)throw invalid('不能添加自己为好友',400);
 if(!target)throw invalid('目标用户不存在或已停用',404);
 const message=normalizeMessage(input.message);
 store.friendRequests??=[];
 store.friendships??=[];

 const current=friendRelationship(store,user.id,target.id);
 if(current.friendStatus==='friends'){
  return {status:'friends',friendStatus:'friends',friendRequestId:null,autoAccepted:false,created:false};
 }
 if(current.friendStatus==='outgoing_pending'){
  const existing=store.friendRequests.find(row=>row&&row.id===current.friendRequestId);
  return {status:'pending',friendStatus:'outgoing_pending',friendRequestId:existing.id,request:publicFriendRequest(existing),autoAccepted:false,created:false};
 }
 if(current.friendStatus==='incoming_pending'){
  const incoming=store.friendRequests.find(row=>row&&row.id===current.friendRequestId);
  incoming.status='accepted';
  incoming.updatedAt=now;
  ensureFriendship(store,user.id,target.id,now);
  markFriendRequestNotificationsRead(store,user.id,{requestId:incoming.id,actorId:target.id},now);
  notify?.(store,{type:'friend_accepted',actorId:user.id,recipientId:target.id,requestId:incoming.id,createdAt:now});
  return {status:'friends',friendStatus:'friends',friendRequestId:null,request:publicFriendRequest(incoming),autoAccepted:true,created:true};
 }

 const created={
  id:randomUUID(),
  fromUserId:user.id,
  toUserId:target.id,
  message,
  status:'pending',
  createdAt:now,
  updatedAt:now
 };
 store.friendRequests.push(created);
 notify?.(store,{
  type:'friend_request',
  actorId:user.id,
  recipientId:target.id,
  requestId:created.id,
  excerpt:message||null,
  createdAt:now
 });
 return {status:'pending',friendStatus:'outgoing_pending',friendRequestId:created.id,request:publicFriendRequest(created),autoAccepted:false,created:true};
}

export function respondFriendRequest(store,user,requestId,decision,now=new Date().toISOString(),{notify=null}={}){
 if(!isActiveCreator(user))throw invalid('当前账号不能使用好友功能',403);
 if(decision!=='accept'&&decision!=='decline')throw invalid('不支持的好友审批操作',400);
 const row=(store.friendRequests||[]).find(item=>item&&item.id===requestId);
 if(!row)throw invalid('好友申请不存在',404);
 if(row.toUserId!==user.id)throw invalid('无权处理他人的好友申请',403);
 if(row.status!=='pending')throw invalid('该好友申请已处理或已撤回',409);

 if(decision==='accept'){
  const sender=findCreator(store,row.fromUserId);
  if(!sender)throw invalid('申请方账号不存在或已停用',404);
  row.status='accepted';
  row.updatedAt=now;
  ensureFriendship(store,row.fromUserId,row.toUserId,now);
  for(const reverse of store.friendRequests||[]){
   if(reverse&&reverse.status==='pending'&&reverse.fromUserId===user.id&&reverse.toUserId===sender.id){
    reverse.status='accepted';
    reverse.updatedAt=now;
   }
  }
  markFriendRequestNotificationsRead(store,user.id,{requestId:row.id,actorId:row.fromUserId},now);
  notify?.(store,{type:'friend_accepted',actorId:user.id,recipientId:sender.id,requestId:row.id,createdAt:now});
  return {status:'accepted',friendStatus:'friends',friendRequestId:null,request:publicFriendRequest(row)};
 }

 row.status='declined';
 row.updatedAt=now;
 markFriendRequestNotificationsRead(store,user.id,{requestId:row.id,actorId:row.fromUserId},now);
 return {status:'declined',friendStatus:'none',friendRequestId:null,request:publicFriendRequest(row)};
}

export function cancelFriendRequest(store,user,requestId,now=new Date().toISOString()){
 if(!isActiveCreator(user))throw invalid('当前账号不能使用好友功能',403);
 const row=(store.friendRequests||[]).find(item=>item&&item.id===requestId);
 if(!row)throw invalid('好友申请不存在',404);
 if(row.fromUserId!==user.id)throw invalid('只能撤回自己发出的好友申请',403);
 if(row.status!=='pending')throw invalid('该好友申请已处理，无法撤回',409);
 row.status='canceled';
 row.updatedAt=now;
 markFriendRequestNotificationsRead(store,row.toUserId,{requestId:row.id},now);
 return {status:'canceled',friendStatus:'none',friendRequestId:null,request:publicFriendRequest(row)};
}

export function removeFriendship(store,user,targetUserId){
 if(!isActiveCreator(user))throw invalid('当前账号不能使用好友功能',403);
 const targetId=typeof targetUserId==='string'?targetUserId.trim():'';
 if(!targetId)throw invalid('目标用户编号无效',400);
 if(targetId===user.id)throw invalid('不能解除与自己的关系',400);
 const pairId=friendshipKey(user.id,targetId);
 const before=(store.friendships||[]).length;
 if(Array.isArray(store.friendships)){
  store.friendships=store.friendships.filter(row=>row&&row.id!==pairId&&!(Array.isArray(row.userIds)&&row.userIds.includes(user.id)&&row.userIds.includes(targetId)));
 }
 const removed=(store.friendships||[]).length<before;
 return {removed,friendStatus:'none',friendRequestId:null};
}

export function listMyFriends(store,user,{easyWriteAuthorId=null}={}){
 if(!isActiveCreator(user))throw invalid('当前账号不能使用好友功能',403);
 const metrics=buildDirectoryMetrics(store,easyWriteAuthorId);
 const usersById=new Map(metrics.activeUsers.map(item=>[item.id,item]));

 const seenFriends=new Set();
 const friends=[];
 for(const row of store.friendships||[]){
  if(!row||!Array.isArray(row.userIds)||!row.userIds.includes(user.id))continue;
  const peerId=row.userIds.find(id=>id!==user.id);
  if(!peerId||seenFriends.has(peerId))continue;
  const peer=usersById.get(peerId);
  if(!peer)continue;
  seenFriends.add(peerId);
  friends.push({
   id:row.id,
   createdAt:row.createdAt||null,
   user:publicUserCard(store,peer,{viewerId:user.id,metrics})
  });
 }
 friends.sort((a,b)=>(Date.parse(b.createdAt||0)||0)-(Date.parse(a.createdAt||0)||0)||a.user.id.localeCompare(b.user.id));

 const incomingRequests=[];
 const outgoingRequests=[];
 for(const row of store.friendRequests||[]){
  if(!row||row.status!=='pending')continue;
  if(row.toUserId===user.id){
   const sender=usersById.get(row.fromUserId);
   if(!sender)continue;
   incomingRequests.push({
    id:row.id,
    message:row.message||'',
    status:row.status,
    createdAt:row.createdAt||null,
    updatedAt:row.updatedAt||null,
    user:publicUserCard(store,sender,{viewerId:user.id,metrics})
   });
  }else if(row.fromUserId===user.id){
   const recipient=usersById.get(row.toUserId);
   if(!recipient)continue;
   outgoingRequests.push({
    id:row.id,
    message:row.message||'',
    status:row.status,
    createdAt:row.createdAt||null,
    updatedAt:row.updatedAt||null,
    user:publicUserCard(store,recipient,{viewerId:user.id,metrics})
   });
  }
 }
 const byRecent=(a,b)=>(Date.parse(b.createdAt||0)||0)-(Date.parse(a.createdAt||0)||0)||a.id.localeCompare(b.id);
 incomingRequests.sort(byRecent);
 outgoingRequests.sort(byRecent);

 return {
  friends,
  incomingRequests,
  outgoingRequests,
  pendingCount:incomingRequests.length
 };
}

export function searchPublicUsers(store,{q='',page=1,pageSize=20,viewerId=null,easyWriteAuthorId=null}={}){
 const normalized=typeof q==='string'?q.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim().slice(0,80):'';
 const needle=normalized.toLowerCase();
 const parsedPage=Number.parseInt(String(page??1),10);
 const safePage=Number.isSafeInteger(parsedPage)&&parsedPage>=1?parsedPage:1;
 const parsedSize=Number.parseInt(String(pageSize??20),10);
 const safePageSize=Number.isSafeInteger(parsedSize)?Math.min(50,Math.max(1,parsedSize)):20;

 const metrics=buildDirectoryMetrics(store,easyWriteAuthorId);
 const matched=[];
 for(const user of metrics.activeUsers){
  const nameNorm=String(user.name||'').normalize('NFKC').trim().toLowerCase();
  if(!nameNorm)continue;
  let matchWeight=0;
  if(needle){
   if(nameNorm===needle)matchWeight=3;
   else if(nameNorm.startsWith(needle))matchWeight=2;
   else if(nameNorm.includes(needle))matchWeight=1;
   else continue;
  }
  const worksCount=metrics.worksByAuthor.get(user.id)||0;
  const followersCount=metrics.followersByTarget.get(user.id)?.size||0;
  const createdMs=Date.parse(user.createdAt||0)||0;
  matched.push({user,matchWeight,worksCount,followersCount,createdMs});
 }

 matched.sort((a,b)=>(
  b.matchWeight-a.matchWeight
  ||b.worksCount-a.worksCount
  ||b.followersCount-a.followersCount
  ||b.createdMs-a.createdMs
  ||a.user.id.localeCompare(b.user.id)
 ));

 const total=matched.length;
 const start=(safePage-1)*safePageSize;
 const items=matched.slice(start,start+safePageSize).map(entry=>publicUserCard(store,entry.user,{viewerId,metrics}));
 return {query:normalized,total,page:safePage,pageSize:safePageSize,items};
}
