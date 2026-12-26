import {publicCommunityReply} from '../domain/community-discussion-public.mjs';
import {articleInteractionStatus,publicArticleInteractions} from '../domain/article-interactions.mjs';
import {sendCommunityVideo} from './community-video.mjs';
import {newPointVisit,pointVisitor,recordPointVisit} from '../domain/points.mjs';
import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {publicCommunityPosts,publicCommunityPost,resolveCommunityMedia,validateCommunityImage} from '../domain/community.mjs';

function visibleCommentImage(store,media,readContent){
 const owns=row=>row.authorId===media.ownerId&&Array.isArray(row.imageIds)&&row.imageIds.includes(media.id);
 const shows=row=>row.images?.some(image=>image.id===media.id);
 for(const row of store.communityReplies||[]){
  if(!owns(row)||row.deletedAt||row.moderationHidden||row.status!=='published')continue;
  try{if(shows(publicCommunityReply(store,row.postId,row.id).item))return true;}
  catch(error){if(error.status!==404)throw error;}
 }
 let content;
 for(const row of store.articleComments||[]){
  if(!owns(row)||row.deleted||row.deletedAt||row.moderationHidden||!readContent)continue;
  content??=readContent();
  if(articleInteractionStatus(content,row.articleId)!==200)continue;
  const {comments}=publicArticleInteractions(store,row.articleId,null);
  if(comments.some(root=>shows(root)||root.replies.some(shows)))return true;
 }
 return false;
}

function tryViewer(req,store,c){
 if(typeof c.requireAuth!=='function')return null;
 try{return c.requireAuth(req,store)||null;}catch{return null;}
}

export async function handleCommunity(req,res,url,c){
 const path=url.pathname;if(!path.startsWith('/api/public/community/'))return false;
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
 const send=(status,body,extra={})=>{c.sendJson(res,status,body,{...headers,...extra});return true;};
 if(req.method!=='GET'&&!(req.method==='HEAD'&&path.startsWith('/api/public/community/media/')))return send(405,{error:'仅支持读取社区资料。'},{allow:'GET'});
 try{
  const list=path==='/api/public/community/posts',detail=/^\/api\/public\/community\/posts\/([^/]+)$/.exec(path),image=/^\/api\/public\/community\/media\/([^/]+)$/.exec(path);
  if(!list&&!detail&&!image)return send(404,{error:'帖子不存在或未公开。'});
  let id;try{id=detail||image?decodeURIComponent((detail||image)[1]):null;}catch{return send(404,{error:'帖子不存在或未公开。'});}
  let store;try{store=c.readStore();}catch{return send(503,{error:'社区资料暂时无法读取，请稍后重试。'});}
  const viewer=list||detail?tryViewer(req,store,c):null,viewerId=viewer?.id||null;
  if(list)return send(200,publicCommunityPosts(store,Object.fromEntries(url.searchParams),viewerId));
  if(detail){
   const result=publicCommunityPost(store,id,viewerId);
   const visitor=pointVisitor(req,viewer,result.item.author.id);
   if(c.mutateBusinessStore&&!result.item.isTest&&newPointVisit(store,'post',id,visitor,'views')){
    c.mutateBusinessStore(fresh=>{
     const actor=tryViewer(req,fresh,c);
     const {item}=publicCommunityPost(fresh,id,actor?.id);
     if(!item.isTest)recordPointVisit(fresh,'post',{id,authorId:item.author.id},pointVisitor(req,actor,item.author.id),'views');
    });
   }
   return send(200,result);
  }
  const media=resolveCommunityMedia(store,id,row=>visibleCommentImage(store,row,c.readContent));
  if(typeof c.communityMediaDir!=='string')return send(503,{error:'社区图片暂时无法读取，请稍后重试。'});
  if(media.kind==='video')return sendCommunityVideo(req,res,c.communityMediaDir,media);
  let bytes;
  try{const file=join(c.communityMediaDir,media.id+'.'+media.extension),stat=lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==media.byteSize)return send(404,{error:'图片不存在或未公开。'});bytes=readFileSync(file);validateCommunityImage(bytes,media);}catch{return send(404,{error:'图片不存在或未公开。'});}
  res.writeHead(200,{...headers,'cross-origin-resource-policy':'same-origin','content-type':media.mimeType,'content-length':bytes.length});res.end(bytes);return true;
 }catch(error){
  const status=[400,404,503].includes(error.status)?error.status:503;
  return send(status,{error:status===503?'社区资料暂时无法读取，请稍后重试。':status===404?'帖子不存在或未公开。':error.message});
 }
}
