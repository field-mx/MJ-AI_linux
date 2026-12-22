import {validateCommunityPayload} from './community-data.js';
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x),text=x=>typeof x==='string',date=x=>text(x)&&Number.isFinite(Date.parse(x));
export function validateReply(item,{ownerId,postId,replyId,owned=false}={}){
 if(!item||!id(item.id)||replyId&&item.id!==replyId||!id(item.postId)||postId&&item.postId!==postId||!text(item.body)||item.body.length>5000||!Number.isSafeInteger(item.version)||item.version<1||!date(item.publishedAt)||!date(item.updatedAt))throw Error('回复内容暂时无法确认。');
 if(item.likeCount!==undefined&&(!Number.isSafeInteger(item.likeCount)||item.likeCount<0))throw Error('回复点赞数异常。');
 if(item.liked!==undefined&&typeof item.liked!=='boolean'||item.canDelete!==undefined&&typeof item.canDelete!=='boolean')throw Error('回复状态暂时无法确认。');
 if(owned){if(!id(item.authorId)||ownerId&&item.authorId!==ownerId||!['published','withdrawn'].includes(item.status)||typeof item.isPublic!=='boolean'||typeof item.moderationHidden!=='boolean'||typeof item.canPublish!=='boolean'||!(item.replyToId===null||id(item.replyToId)))throw Error('本人回复状态暂时无法确认。');}
 else if(!item.author||!(item.deleted===true?item.author.id==='deleted'&&text(item.author.name):id(item.author.id)&&text(item.author.name))||!(item.replyTo===null||item.replyTo&&id(item.replyTo.id)&&typeof item.replyTo.available==='boolean'&&(!item.replyTo.available||item.replyTo.author&&id(item.replyTo.author.id)&&text(item.replyTo.author.name))))throw Error('公开回复关系暂时无法确认。');return item;
}
export function validateReplyPage(data,options={}){if(!data||!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||data.total<0||!Number.isSafeInteger(data.page)||data.page<1||!Number.isSafeInteger(data.pageSize)||data.pageSize<1||data.pageSize>40||data.items.length>data.pageSize||data.items.length>data.total)throw Error('讨论列表暂时无法确认。');const seen=new Set();for(const item of data.items){validateReply(item,options);if(seen.has(item.id))throw Error('重复回复标识。');seen.add(item.id);}return data;}
export function validateDiscussion(data,postId){validateCommunityPayload(data,{detail:true,postId});validateReplyPage(data.replies,{postId});
 if(data.replies.threads!==undefined){
  if(!Array.isArray(data.replies.threads)||data.replies.threads.some(thread=>!data.replies.items.some(item=>item.id===thread.id)||typeof thread.open!=='boolean'))throw Error('评论串暂时无法确认。');
  for(const thread of data.replies.threads){
   validateReplyPage(thread,{postId});
   if(thread.preview!==undefined)validateReply(thread.preview,{postId});
  }
 }
 return data;}
export const notificationCategories = Object.freeze([
 ['comments','评论和@'], ['likes','赞和收藏'], ['follows','新增关注'], ['friends','好友申请'], ['works','作品审核']
]);
export function notificationCategory(route) {
 return notificationCategories.some(([id])=>id===route.category)?route.category:'comments';
}
export function validateNotifications(data){
 const unread=data?.unreadByCategory;
 if(!data||!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||data.total<0||
  !Number.isSafeInteger(data.unreadCount)||data.unreadCount<0||
  (unread?notificationCategories.some(([key])=>!Number.isSafeInteger(unread[key])||unread[key]<0)||
   notificationCategories.reduce((total,[key])=>total+unread[key],0)!==data.unreadCount:data.unreadCount>data.total)||
  !Number.isSafeInteger(data.page)||data.page<1||!Number.isSafeInteger(data.pageSize)||data.pageSize<1||
  data.pageSize>40||data.items.length>data.pageSize||data.items.length>data.total){
  throw Error('通知列表暂时无法确认。');
 }
 for(const n of data.items){
  if(n?.type==='work_approved'||n?.type==='work_rejected'){
   if(!id(n.id)||!id(n.workId)||!text(n.workTitle)||!date(n.createdAt)||!(n.readAt===null||date(n.readAt))||
    n.available!==true||(n.type==='work_approved'?!text(n.workCode):!text(n.reason))){
    throw Error('作品审核通知暂时无法确认。');
   }
   continue;
  }
  const social=['community_follow','friend_request','friend_accepted'].includes(n?.type),reply=['community_reply','community_reply_like'].includes(n?.type);
  if(!n||!id(n.id)||!['community_reply','community_post_like','community_reply_like','community_follow','friend_request','friend_accepted'].includes(n.type)||
   (!social&&!id(n.postId))||(reply&&!id(n.replyId))||!date(n.createdAt)||!(n.readAt===null||date(n.readAt))||
   (n.liked!==undefined&&typeof n.liked!=='boolean')||(n.likeCount!==undefined&&(!Number.isSafeInteger(n.likeCount)||n.likeCount<0))||
   (n.actor?.isFriend!==undefined&&typeof n.actor.isFriend!=='boolean')||
   (n.actor?.isFollowing!==undefined&&typeof n.actor.isFollowing!=='boolean')||
   typeof n.available!=='boolean'||(n.available&&(!n.actor||!id(n.actor.id)||!text(n.actor.name)||
   (!social&&!text(n.postTitle))||(n.type==='community_reply'&&!text(n.excerpt))))||
   (n.coverUrl!=null&&(!text(n.coverUrl)||!/^\/api\/public\/community\/media\/[A-Za-z0-9_-]{1,80}$/.test(n.coverUrl)))){
   throw Error('通知内容暂时无法确认。');
  }
 }
 return data;
}

export const discussionReplies = data => [...data.items,...(data.threads||[]).flatMap(thread=>thread.preview?[thread.preview,...thread.items]:thread.items)];
