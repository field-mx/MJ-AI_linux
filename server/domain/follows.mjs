import {findCreator,isActiveCreator} from './creator-profile.mjs';
import {invalid} from './task-category.mjs';

export function followCounts(store,{followerId,targetUserId}){
 const activeIds=new Set((store.users||[]).filter(isActiveCreator).map(user=>user.id));
 const followers=new Set(),following=new Set();
 for(const row of store.follows||[]){
  if(!activeIds.has(row.followerId)||!activeIds.has(row.targetUserId)||row.followerId===row.targetUserId)continue;
  if(row.targetUserId===targetUserId)followers.add(row.followerId);
  if(row.followerId===followerId)following.add(row.targetUserId);
 }
 return {followersCount:followers.size,followingCount:following.size};
}

export function isFollowing(store,viewerId,targetUserId){
 return Boolean(viewerId&&(store.follows||[]).some(row=>row.followerId===viewerId&&row.targetUserId===targetUserId));
}

export function followedCommunityAuthorIds(store,viewerId){
 const ids=new Set();
 if(!viewerId)return ids;
 const legacy=Array.isArray(store.communityFollows)?store.communityFollows:[];
 for(const row of legacy)if(row?.actorId===viewerId)ids.add(row.targetId);
 for(const row of store.follows||[])if(row?.followerId===viewerId)ids.add(row.targetUserId);
 return ids;
}

export function removeFollow(store,followerId,targetUserId){
 if(Array.isArray(store.follows)){
  store.follows=store.follows.filter(row=>row?.followerId!==followerId||row?.targetUserId!==targetUserId);
 }
 if(Array.isArray(store.communityFollows)){
  store.communityFollows=store.communityFollows.filter(row=>row?.actorId!==followerId||row?.targetId!==targetUserId);
 }
}

export function setFollow(store,user,targetId,following,createdAt=new Date().toISOString()){
 const target=findCreator(store,targetId);
 const targetUserId=target?.id??targetId;
 const followerId=user.id;
 const id=followerId+':'+targetUserId;
 const rows=store.follows??=[];
 if(following){
  if(!isActiveCreator(user))throw invalid('当前账号不能关注创作者',403);
  if(targetUserId===followerId)throw invalid('不能关注自己',400);
  if(!target)throw invalid('作者不存在或已停用',404);
  if(!rows.some(row=>row.id===id))rows.push({id,followerId,targetUserId,createdAt});
 }else{
  removeFollow(store,followerId,targetUserId);
 }
 return {following,...followCounts(store,{followerId,targetUserId})};
}
