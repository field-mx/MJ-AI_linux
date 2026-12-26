import {createHash,randomUUID} from 'node:crypto';
import {commentImageFields,checkedCommentImageIds,communityAvatarUrl} from './community.mjs';
import {communityCanModerate,communityError} from './community-authoring.mjs';
import {communityReplyNameValid,discussionPage} from './community-discussion-public.mjs';
import {communityPlatformRole} from './community-editorial-identity.mjs';
import {referenceArticleAvailable} from './public-references.mjs';

const commentIdPattern=/^[a-zA-Z0-9_-]{1,80}$/;
const idempotencyKeyPattern=/^[a-zA-Z0-9_-]{16,80}$/;
const rows=(store,name)=>store[name]??[];
const missingComment=()=>communityError('资讯评论不存在或已删除。',404);
const byOldest=(a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id);
const byNewest=(a,b)=>byOldest(b,a);

function interactiveArticle(row){
  return referenceArticleAvailable(row)&&typeof row.id==='string'&&!row.id.startsWith('example_')&&
    !row.deleted&&!row.deletedAt&&!row.moderationHidden&&!row.isTest&&
    !['demo','example','test'].includes(row.dataMode)&&typeof row.displayTitle==='string'&&Boolean(row.displayTitle.trim());
}

function indexArticleInteractionStatus(content,ids){
  if(content.readError)return ()=>503;
  const statuses=new Map();
  for(const row of content.news){
    if(!ids.has(row.id))continue;
    const status=statuses.has(row.id)?503:interactiveArticle(row)?200:404;
    statuses.set(row.id,status);
  }
  return id=>statuses.get(id)??404;
}

export function articleInteractionStatus(content,articleId){
  return indexArticleInteractionStatus(content,new Set([articleId]))(articleId);
}

export function requireInteractiveArticle(content,articleId){
  const status=articleInteractionStatus(content,articleId);
  if(status===503)throw communityError('资讯暂时无法读取，请稍后重试。',503);
  if(status===404)throw communityError('资讯不存在或已下架。',404);
}

function reactionStats(reactions,targetKey,viewerId){
  const usersByTarget=new Map();
  for(const row of reactions){
    const target=row?.[targetKey];
    if(typeof target!=='string'||typeof row.userId!=='string')continue;
    if(!usersByTarget.has(target))usersByTarget.set(target,new Set());
    usersByTarget.get(target).add(row.userId);
  }
  return target=>{
    const users=usersByTarget.get(target);
    return {count:users?.size??0,selected:users?.has(viewerId)??false};
  };
}

export function projectArticleLikes(store,viewerId,content,articleIds){
  const status=indexArticleInteractionStatus(content,new Set(articleIds));
  const stats=reactionStats(rows(store,'articleLikes'),'articleId',viewerId);
  return articleId=>{
    if(status(articleId)!==200)return {likeCount:0};
    const {count,selected}=stats(articleId);
    return {likeCount:count,...(viewerId?{liked:selected}:{})};
  };
}

function reactionCount(reactions,targetKey,targetId){
  return new Set(reactions.filter(row=>row?.[targetKey]===targetId).map(row=>row.userId).filter(id=>typeof id==='string')).size;
}

function setReaction(store,collection,targetKey,targetId,userId,selected,createdAt){
  const reactions=rows(store,collection);
  const matches=row=>row?.[targetKey]===targetId&&row.userId===userId;
  const existing=reactions.filter(matches);
  if(selected&&existing.length!==1){
    const row=existing[0]??{id:`${targetId}:${userId}`,[targetKey]:targetId,userId,createdAt};
    store[collection]=[...reactions.filter(row=>!matches(row)),row];
  }else if(!selected&&existing.length){
    store[collection]=reactions.filter(row=>!matches(row));
  }
  return reactionCount(rows(store,collection),targetKey,targetId);
}

export function setArticleLike(store,articleId,userId,liked,at){
  return {liked,likeCount:setReaction(store,'articleLikes','articleId',articleId,userId,liked,at)};
}

export function setArticleBookmark(store,articleId,userId,bookmarked,at,{legacy=false,publicArticle=true}={}){
  const bookmarks=rows(store,'articleBookmarks');
  const removals=rows(store,'articleBookmarkRemovals');
  const matches=row=>row?.articleId===articleId&&row.userId===userId;
  const existing=bookmarks.find(matches);
  const removed=removals.some(matches);
  const record=()=>({id:`${articleId}:${userId}`,articleId,userId,createdAt:at});
  if(!bookmarked){
    if(!removed&&(publicArticle||existing))store.articleBookmarkRemovals=[...removals,record()];
    if(existing)store.articleBookmarks=bookmarks.filter(row=>!matches(row));
  }else if(legacy){
    if(!existing&&!removed)store.articleBookmarks=[...bookmarks,{...record(),legacy:true}];
  }else if(!existing||existing.legacy===true){
    const explicit=existing?{...existing}:record();
    delete explicit.legacy;
    store.articleBookmarks=[...bookmarks.filter(row=>!matches(row)),explicit];
  }
  const updated=rows(store,'articleBookmarks');
  const bookmarkCount=publicArticle?reactionCount(updated,'articleId',articleId):0;
  return {bookmarked:updated.some(matches),bookmarkCount};
}

export function ownArticleBookmarks(store,userId,query){
  const {page,pageSize}=discussionPage(query);
  const own=rows(store,'articleBookmarks').filter(row=>row?.userId===userId).sort(byNewest);
  const ids=[...new Set(own.map(row=>row.articleId))];
  return {articleIds:ids.slice((page-1)*pageSize,page*pageSize),total:ids.length,page,pageSize};
}

function publicAuthor(user){
  if(!user||user.isDemo||user.disabledAt||communityPlatformRole(user)||!communityReplyNameValid(user.name))return null;
  return {id:user.id,name:user.name,avatarUrl:communityAvatarUrl(user)};
}

export function hasPublicArticleAuthorAvatar(store,content,userId){
  if(content.readError||!publicAuthor(store.users.find(user=>user.id===userId))?.avatarUrl)return false;
  const comments=rows(store,'articleComments');
  const byId=new Map(comments.map(row=>[row.id,row]));
  const authored=comments.filter(row=>!row.deleted&&row.authorId===userId);
  const status=indexArticleInteractionStatus(content,new Set(authored.map(row=>row.articleId)));
  return authored.some(row=>{
    if(status(row.articleId)!==200)return false;
    if(!row.replyToId)return true;
    const parent=byId.get(row.replyToId);
    return parent?.articleId===row.articleId&&!parent.replyToId;
  });
}

function commentDto(store,row,author,viewerId,canModerate,stats){
  const {count,selected}=stats(row.id);
  return {id:row.id,articleId:row.articleId,replyToId:row.replyToId,createdAt:row.createdAt,
    body:row.body,...commentImageFields(store,row),author,deleted:false,canDelete:Boolean(viewerId&&(viewerId===row.authorId||canModerate)),
    likeCount:count,liked:selected};
}

function removedCommentDto(row){
  return {id:row.id,articleId:row.articleId,replyToId:null,createdAt:row.createdAt,
    body:null,author:null,deleted:true,canDelete:false,likeCount:0,liked:false};
}

export function publicArticleInteractions(store,articleId,viewerId){
  const likes=reactionStats(rows(store,'articleLikes'),'articleId',viewerId)(articleId);
  const bookmarks=reactionStats(rows(store,'articleBookmarks'),'articleId',viewerId)(articleId);
  const stats=reactionStats(rows(store,'articleCommentLikes'),'commentId',viewerId);
  const byUser=new Map(store.users.map(user=>[user.id,user]));
  const canModerate=viewerId?communityCanModerate(store,viewerId):false;
  const ordered=rows(store,'articleComments').filter(row=>row.articleId===articleId).sort(byOldest);
  const roots=new Map();
  const project=row=>{
    const author=!row.deleted&&!row.deletedAt&&!row.moderationHidden&&publicAuthor(byUser.get(row.authorId));
    return author?commentDto(store,row,author,viewerId,canModerate,stats):null;
  };
  for(const row of ordered){
    if(!row.replyToId)roots.set(row.id,{...(project(row)??removedCommentDto(row)),replies:[]});
  }
  let commentCount=0;
  for(const row of ordered){
    if(!row.replyToId)continue;
    const parent=roots.get(row.replyToId);
    const reply=parent&&project(row);
    if(reply){parent.replies.push(reply);commentCount++;}
  }
  const comments=[...roots.values()].filter(row=>!row.deleted||row.replies.length);
  commentCount+=comments.filter(row=>!row.deleted).length;
  return {likeCount:likes.count,bookmarkCount:bookmarks.count,commentCount,liked:likes.selected,
    bookmarked:bookmarks.selected,comments};
}

function findComment(store,articleId,commentId){
  const comment=rows(store,'articleComments').find(row=>row.id===commentId&&row.articleId===articleId);
  if(!comment)throw missingComment();
  return comment;
}

function requireLiveComment(store,articleId,commentId){
  const comment=findComment(store,articleId,commentId);
  if(comment.deleted||!publicAuthor(store.users.find(user=>user.id===comment.authorId)))throw missingComment();
  return comment;
}

export function createArticleComment(store,articleId,actor,input,idempotencyKey,at){
  if(Object.keys(input).some(key=>!['body','imageIds','replyToId'].includes(key))||input.body!==undefined&&typeof input.body!=='string'){
    throw communityError('资讯评论字段无效。');
  }
  const imageIds=checkedCommentImageIds(store,actor.id,input.imageIds===undefined?[]:input.imageIds);
  const body=(input.body||'').trim();
  if(!imageIds.length&&!/[^\p{White_Space}\p{Cf}]/u.test(body)||Array.from(input.body||'').length>2000){
    throw communityError('请输入 1–2000 字的评论。');
  }
  const replyToId=input.replyToId??null;
  if(replyToId!==null&&(typeof replyToId!=='string'||!commentIdPattern.test(replyToId))){
    throw communityError('回复标识无效。');
  }
  if(idempotencyKey!==undefined&&!idempotencyKeyPattern.test(idempotencyKey))throw communityError('评论请求标识无效。');
  const author=publicAuthor(actor);
  if(!author)throw communityError('请先完善账号公开称呼，再发表评论。');
  const id=idempotencyKey===undefined?randomUUID():createHash('sha256')
    .update(JSON.stringify([articleId,actor.id,idempotencyKey])).digest('hex');
  const comments=rows(store,'articleComments');
  const existing=comments.find(row=>row.id===id);
  const stats=reactionStats(rows(store,'articleCommentLikes'),'commentId',actor.id);
  if(existing){
    if(existing.deleted||existing.body!==body||existing.replyToId!==replyToId||JSON.stringify(existing.imageIds||[])!==JSON.stringify(imageIds)){
      throw communityError('评论已删除或请求标识对应的内容已变化。',409);
    }
    return {item:commentDto(store,existing,author,actor.id,false,stats),replayed:true};
  }
  if(replyToId){
    const parent=requireLiveComment(store,articleId,replyToId);
    if(parent.replyToId)throw communityError('请回复该讨论的首条评论。');
  }
  const since=Date.parse(at)-600_000;
  const recent=comments.filter(row=>row.authorId===actor.id&&Date.parse(row.createdAt)>since);
  if(recent.length>=20)throw communityError('评论过于频繁，请稍后再试。',429);
  const row={id,articleId,authorId:actor.id,body,...(imageIds.length?{imageIds}:{}),replyToId,createdAt:at,deleted:false};
  store.articleComments=[...comments,row];
  return {item:commentDto(store,row,author,actor.id,false,stats),replayed:false};
}

export function deleteArticleComment(store,articleId,commentId,actorId){
  const comment=findComment(store,articleId,commentId);
  if(comment.authorId!==actorId&&!communityCanModerate(store,actorId)){
    throw communityError('仅评论作者或管理员可删除此评论。',403);
  }
  comment.deleted=true;
  return {id:commentId,deleted:true};
}

export function setArticleCommentLike(store,articleId,commentId,userId,liked,at){
  requireLiveComment(store,articleId,commentId);
  return {liked,likeCount:setReaction(store,'articleCommentLikes','commentId',commentId,userId,liked,at)};
}
