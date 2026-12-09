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
  store.follows=rows.filter(row=>row.id!==id);
 }
 return {following,...followCounts(store,{followerId,targetUserId})};
}
