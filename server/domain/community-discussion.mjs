import {createHash,randomUUID} from 'node:crypto';
import {checkedCommentImageIds,commentImageFields,publicCommunityPost,publicCommunityAuthors,communityCommentCounts} from './community.mjs';
import {friendRelationship} from './friends.mjs';
import {isFollowing} from './follows.mjs';
import {isActiveCreator} from './creator-profile.mjs';
import {communityPlatformRole} from './community-editorial-identity.mjs';
import {communityReplyRows,communityReplyNameValid,publicCommunityReply,publicCommunityReplyReference,discussionPage,communityReplyDateValid} from './community-discussion-public.mjs';
import {communityError,enabledCommunityActor,communityCanModerate,requireCommunityRequestActor,previousCommunityOperation,checkCommunityQuota,recordCommunityOperation} from './community-authoring.mjs';

const ids=/^[a-zA-Z0-9_-]{1,80}$/,randomIds=/^[a-zA-Z0-9_-]{16,80}$/;
const fail=(message,status=400)=>{throw communityError(message,status);};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function identity(value,high=false){if(typeof value!=='string'||!(high?randomIds:ids).test(value))fail('回复或通知标识无效。');return value;}
function shape(input,allowed){if(!object(input)||Object.keys(input).some(k=>!allowed.includes(k)))fail('回复或通知字段无效。');}
function version(value){if(!Number.isSafeInteger(value)||value<0)fail('回复版本无效。');return value;}
function time(now){const n=typeof now==='string'?Date.parse(now):Number(now);if(!Number.isFinite(n))fail('社区时间暂时不可用。',503);return new Date(n).toISOString();}
function notificationRows(store){const rows=store.communityNotifications;if(rows===undefined)return[];if(!Array.isArray(rows)||rows.some(x=>!object(x)))fail('社区通知暂时不可读取。',503);const seen=new Set();for(const row of rows){if(typeof row.id==='string'&&seen.has(row.id))fail('社区通知暂时不可读取。',503);seen.add(row.id);}return rows;}
function ownReply(store,actorId,replyId){identity(replyId);const row=communityReplyRows(store).find(x=>x.id===replyId);if(!row||row.deletedAt)fail('本人回复不存在。',404);if(row.authorId!==actorId)fail('只能管理本人的回复。',403);return row;}
function parentOrNull(store,postId){try{return publicCommunityPost(store,postId).item;}catch(error){if(error.status===404)return null;throw error;}}
export function ownCommunityReplyDTO(store,row){
 const parent=parentOrNull(store,row.postId),users=Array.isArray(store.users)?store.users:[],authors=users.filter(x=>x.id===row.authorId),author=authors.length===1?authors[0]:null,nameValid=author&&!author.disabledAt&&!author.isDemo&&communityReplyNameValid(author.name);
 const parentAvailable=!!parent,canPublish=parentAvailable&&!row.moderationHidden&&!!nameValid;
 return {id:row.id,postId:row.postId,authorId:row.authorId,body:row.body,...commentImageFields(store,row,'me'),replyToId:row.replyToId||null,replyTo:publicCommunityReplyReference(store,row.postId,row.replyToId),status:row.status,version:row.version,createdAt:row.createdAt,publishedAt:row.publishedAt,updatedAt:row.updatedAt,moderationHidden:row.moderationHidden===true,moderationNote:typeof row.moderationNote==='string'?row.moderationNote:null,parentAvailable,canPublish,isPublic:canPublish&&row.status==='published'};
}
export function ownCommunityReplies(store,actorId,query={},replyId){
 enabledCommunityActor(store,actorId);if(replyId)return {item:ownCommunityReplyDTO(store,ownReply(store,actorId,replyId))};
 const status=query.status||'all';if(!['all','published','withdrawn'].includes(status))fail('回复状态无效。');if(query.postId!==undefined)identity(query.postId);
 const {page,pageSize}=discussionPage(query,20),rows=communityReplyRows(store).filter(x=>x.authorId===actorId&&!x.deletedAt&&(status==='all'||x.status===status)&&(!query.postId||x.postId===query.postId)).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))||b.id.localeCompare(a.id));
 return {items:rows.slice((page-1)*pageSize,page*pageSize).map(x=>ownCommunityReplyDTO(store,x)),total:rows.length,page,pageSize,limits:{body:5000}};
}
export function deleteCommunityReply(store,actorId,replyId,now=Date.now()){
 const actor=enabledCommunityActor(store,actorId);identity(replyId);
 const row=communityReplyRows(store).find(x=>x.id===replyId);
 if(!row)fail('评论不存在。',404);
 const post=(Array.isArray(store.communityPosts)?store.communityPosts:[]).find(p=>p&&p.id===row.postId);
 const isAuthor=row.authorId===actor.id;
 const isPostOwner=Boolean(post&&post.authorId===actor.id);
 if(!isAuthor&&!isPostOwner&&!communityCanModerate(store,actor.id))fail('仅评论作者、帖主或管理员可删除此评论。',403);
 if(!row.deletedAt){
  const at=time(now);
  row.status='withdrawn';
  row.deletedAt=at;
  row.deletedBy=actor.id;
  row.version=(row.version||0)+1;
  row.updatedAt=at;
 }
 const counts=communityCommentCounts(store);
 return {deleted:true,id:row.id,postId:row.postId,commentCount:counts.get(row.postId)||0};
}
function notifyFirstPublication(store,reply,parent,replyTo,at){
 const recipients=new Set([parent.author.id,replyTo?.author.id].filter(Boolean)),users=store.users||[],existing=notificationRows(store),created=[];
 for(const recipientId of recipients){if(recipientId===reply.authorId)continue;const matches=users.filter(x=>x.id===recipientId),recipient=matches.length===1?matches[0]:null;if(!recipient||recipient.disabledAt||recipient.isDemo||communityPlatformRole(recipient))continue;if(existing.some(x=>x.type==='community_reply'&&x.replyId===reply.id&&x.recipientId===recipientId))continue;
  created.push({id:randomUUID(),type:'community_reply',recipientId,actorId:reply.authorId,postId:reply.postId,replyId:reply.id,createdAt:at,readAt:null});
 }
 store.communityNotifications=[...existing,...created];
}
export function saveCommunityReply(store,actorId,replyId,input,now=Date.now()){
 shape(input,['actorId','requestId','expectedVersion','postId','body','imageIds','replyToId','status']);const actor=requireCommunityRequestActor(store,actorId,input),at=time(now);identity(replyId);version(input.expectedVersion);
 if(!['published','withdrawn'].includes(input.status))fail('仅支持明确发布或撤回回复。');
 const existing=communityReplyRows(store).find(x=>x.id===replyId);if(existing&&existing.authorId!==actor.id)fail('只能管理本人的回复。',403);
 const postId=identity(input.postId??existing?.postId),replyToId=input.replyToId===undefined?existing?.replyToId||null:input.replyToId===null?null:identity(input.replyToId);
 if(replyToId===replyId)fail('不能回复自身。');if(existing&&(existing.postId!==postId||(existing.replyToId||null)!==replyToId))fail('已建立的回复关系不可修改。');
 const patch={};
 if('imageIds'in input)patch.imageIds=checkedCommentImageIds(store,actor.id,input.imageIds);
 if('body'in input||input.status==='published'){
  if(input.body!==undefined&&(typeof input.body!=='string'||input.body.length>5000))fail('回复正文最多 5000 字。');
  patch.body=(input.body||'').trim();
 }
 const hasImages=Boolean((patch.imageIds??existing?.imageIds)?.length);
 if(input.status==='published'&&(!communityReplyNameValid(actor.name)||(!patch.body&&!hasImages)))fail('请填写回复或上传图片，并先完善公开称呼。');
 const fingerprint=hash({actorId,action:'reply',replyId,postId,replyToId,expectedVersion:input.expectedVersion,status:input.status,...patch}),previous=previousCommunityOperation(store,actorId,input.requestId,fingerprint,at);
 if(previous)return {item:ownCommunityReplyDTO(store,ownReply(store,actorId,previous.targetId)),changed:false,replayed:true};
 if((existing?.version||0)!==input.expectedVersion)fail('回复版本已变化，请保留输入并重新读取。',409);
 if(!existing){identity(replyId,true);if(input.status!=='published')fail('新回复须明确发布。');}
 let parent,replyTo=null;
 if(input.status==='published'){
  try{parent=publicCommunityPost(store,postId).item;}catch(error){if(error.status===404)fail('父帖已不可公开读取，不能发布回复。',409);throw error;}
  if(existing?.moderationHidden)fail('回复已被管理隐藏，不能重新公开。',409);
  if(!existing&&replyToId){try{replyTo=publicCommunityReply(store,postId,replyToId).item;}catch(error){if(error.status===404)fail('只能回复当前同帖可见的回复。',409);throw error;}}
 }
 const changed=!existing||existing.status!==input.status||'body'in patch&&patch.body!==existing.body||'imageIds'in patch&&JSON.stringify(patch.imageIds)!==JSON.stringify(existing.imageIds||[]);
 const costs=['replyWrite',...(changed&&input.status==='published'&&existing?.status!=='published'?['replyPublish']:[])];checkCommunityQuota(store,actorId,costs,at);
 if(!changed){recordCommunityOperation(store,actorId,input.requestId,'reply',replyId,fingerprint,costs,at);return {item:ownCommunityReplyDTO(store,existing),changed:false,replayed:false};}
 const next={...(existing||{}),...patch,id:replyId,postId,replyToId,authorId:actor.id,status:input.status,version:(existing?.version||0)+1,createdAt:existing?.createdAt||at,publishedAt:existing?.publishedAt||at,updatedAt:at,isTest:false};
 if(existing)Object.assign(existing,next);else store.communityReplies=[...communityReplyRows(store),next];
 if(!existing)notifyFirstPublication(store,next,parent,replyTo,at);
 recordCommunityOperation(store,actorId,input.requestId,'reply',replyId,fingerprint,costs,at);return {item:ownCommunityReplyDTO(store,next),changed:true,replayed:false};
}

const notificationCategories = Object.freeze({
 community_reply:'comments', community_post_like:'likes', community_reply_like:'likes', community_follow:'follows',
 friend_request:'friends', friend_accepted:'friends',
 work_approved:'works',work_rejected:'works'
});
const notificationId = value => typeof value === 'string' && ids.test(value);
function validateNotification(row){
 const category=Object.hasOwn(notificationCategories,row.type)&&notificationCategories[row.type];
 const hasPost=category!=='follows'&&category!=='friends'&&category!=='works',hasReply=row.type==='community_reply'||row.type==='community_reply_like';
 if(!category||![row.id,row.recipientId,row.actorId].every(notificationId)||
  (category==='works'&&(!notificationId(row.workId)||typeof row.workTitle!=='string'||
   (row.type==='work_approved'?typeof row.workCode!=='string':typeof row.reason!=='string')))||
  (hasPost&&!notificationId(row.postId))||(hasReply&&!notificationId(row.replyId))||
  !communityReplyDateValid(row.createdAt)||(row.readAt!==null&&!communityReplyDateValid(row.readAt))){
  fail('社区通知记录暂时不可读取。',503);
 }
}
export function notifyCommunityInteraction(store,{type,actorId,recipientId,postId=null,replyId=null,requestId=null,excerpt=null,createdAt}){
 const users=store.users||[],actor=users.find(user=>user.id===actorId),recipient=users.find(user=>user.id===recipientId);
 if(actorId===recipientId||!isActiveCreator(actor)||!recipient||recipient.isDemo||recipient.disabledAt||
  recipient.deletedAt||recipient.active===false||communityPlatformRole(recipient))return;
 const rows=notificationRows(store);
 const isFriendNotice=type==='friend_request'||type==='friend_accepted';
 if(rows.some(row=>row.type===type&&row.actorId===actorId&&row.recipientId===recipientId&&(isFriendNotice?(row.requestId||null)===requestId:row.postId===postId&&row.replyId===replyId)))return;
 const item={id:randomUUID(),type,actorId,recipientId,postId,replyId,...(requestId?{requestId}:{}),...(excerpt?{excerpt}:{}),createdAt,readAt:null};
 appendNotification(store,rows,item);
}
function appendNotification(store,rows,item){
 validateNotification(item);
 store.communityNotifications=[...rows,item];
}
export function notifyWorkReview(store,work){
 const approved=work.status==='published';
 appendNotification(store,notificationRows(store),{
  id:randomUUID(),type:approved?'work_approved':'work_rejected',actorId:work.reviewedBy,recipientId:work.authorId,
  workId:work.id,workTitle:work.title,workCode:approved?work.workCode:null,reason:approved?null:work.reviewNote,
  createdAt:work.reviewedAt,readAt:null
 });
}
function ownNotification(store,actorId,notificationId){
 identity(notificationId);
 const row=notificationRows(store).find(x=>x.id===notificationId);
 if(!row||row.recipientId!==actorId)fail('通知不存在或不属于当前账号。',404);
 validateNotification(row);
 return row;
}
function visibleInteractionActor(store,id){
 const actor=(store.users||[]).find(user=>user.id===id);
 if(!isActiveCreator(actor)||!communityReplyNameValid(actor.name))return null;
 return {id:actor.id,name:actor.name,avatarUrl:publicCommunityAuthors(store).get(id)?.avatarUrl||null};
}
export function communityNotificationDTO(store,row){
 validateNotification(row);
 const {id,type,createdAt,readAt}=row,postId=row.postId??null,replyId=row.replyId??null;
 if(notificationCategories[type]==='works'){
  const {workId,workTitle,workCode,reason}=row;
  const href=type==='work_approved'?'/?view=work&id='+encodeURIComponent(workCode):'/?view=work-edit&id='+encodeURIComponent(workId);
  return {id,type,createdAt,readAt,available:true,workId,workTitle,workCode,reason,href};
 }
 let actor=null,parent=null,excerpt=null,replyLike=null;
 try{
  if(type==='community_reply'){
   const current=publicCommunityReply(store,postId,replyId,row.recipientId);
   if(current.item.author.id===row.actorId){
    replyLike={liked:current.item.liked,likeCount:current.item.likeCount};
    actor=current.item.author;
    parent=current.parent;
    excerpt=Array.from(current.item.body.replace(/\s+/g,' ').trim()).slice(0,160).join('');
   }
  }else{
   actor=visibleInteractionActor(store,row.actorId);
   if(actor&&postId){
    parent=publicCommunityPost(store,postId).item;
    const owner=replyId?publicCommunityReply(store,postId,replyId).item.author.id:parent.author.id;
    if(owner!==row.recipientId)actor=null;
   }
   if(actor&&(type==='friend_request'||type==='friend_accepted')&&typeof row.excerpt==='string'&&row.excerpt.trim()){
    excerpt=row.excerpt.trim().slice(0,120);
   }
  }
 }catch(error){
  if(error.status!==404)throw error;
  actor=null;
 }
 const cover=actor&&parent?.images?.[0];
 return {id,type,postId,replyId,createdAt,readAt,available:Boolean(actor),...replyLike,
  actor:actor?{id:actor.id,name:actor.name,avatarUrl:actor.avatarUrl||null,creatorAvailable:actor.creatorAvailable!==false,
   isFriend:friendRelationship(store,row.recipientId,actor.id).friendStatus==='friends',
   isFollowing:isFollowing(store,row.recipientId,actor.id)}:null,
  postTitle:actor?parent?.title??null:null,excerpt:actor?excerpt:null,coverUrl:cover?cover.url:null};
}
export function communityUnreadCount(store,actorId){
 return notificationRows(store).filter(row=>row.recipientId===actorId&&row.readAt===null).length;
}

export function communityNotifications(store,actorId,query={}){
 enabledCommunityActor(store,actorId);
 const {page,pageSize}=discussionPage(query,20),category=query.category||'all';
 if(!['all','comments','likes','follows','friends','works'].includes(category))fail('通知分类无效。');
 const owned=notificationRows(store).filter(row=>row.recipientId===actorId);
 const unreadByCategory={comments:0,likes:0,follows:0,friends:0,works:0};
 for(const row of owned){
  validateNotification(row);
  if(row.readAt===null)unreadByCategory[notificationCategories[row.type]]++;
 }
 const rows=owned.filter(row=>category==='all'||category===notificationCategories[row.type]);
 rows.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||b.id.localeCompare(a.id));
 const data={items:rows.slice((page-1)*pageSize,page*pageSize).map(row=>communityNotificationDTO(store,row)),
  total:rows.length,page,pageSize,unreadByCategory,unreadCount:Object.values(unreadByCategory).reduce((total,count)=>total+count,0)};
 return {...data,revision:hash(data)};
}
export function communityNotification(store,actorId,notificationId){enabledCommunityActor(store,actorId);return {item:communityNotificationDTO(store,ownNotification(store,actorId,notificationId))};}
export function readCommunityNotification(store,actorId,notificationId,input,now=Date.now()){
 shape(input,['actorId','requestId']);requireCommunityRequestActor(store,actorId,input);const row=ownNotification(store,actorId,notificationId),at=time(now),fingerprint=hash({actorId,action:'notificationRead',notificationId}),previous=previousCommunityOperation(store,actorId,input.requestId,fingerprint,at);
 if(previous)return {item:communityNotificationDTO(store,ownNotification(store,actorId,previous.targetId)),changed:false,replayed:true};
 checkCommunityQuota(store,actorId,['notificationRead'],at);const changed=row.readAt===null;if(changed)row.readAt=at;recordCommunityOperation(store,actorId,input.requestId,'notificationRead',notificationId,fingerprint,['notificationRead'],at);return {item:communityNotificationDTO(store,row),changed,replayed:false};
}
