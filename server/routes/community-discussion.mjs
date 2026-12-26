import {createHash,randomUUID} from 'node:crypto';
import {publicCommunityDiscussion} from '../domain/community-discussion-public.mjs';
import {ownCommunityReplies,saveCommunityReply,deleteCommunityReply,communityNotifications,communityNotification,readCommunityNotification} from '../domain/community-discussion.mjs';
import {communityError,communityAuthoringLimits} from '../domain/community-authoring.mjs';
import {readCommunityJson,requireCommunitySameOrigin} from './community-authoring.mjs';

function tryViewerId(req,store,c){
 if(typeof c.requireAuth!=='function')return null;
 try{return c.requireAuth(req,store)?.id||null;}catch{return null;}
}

export async function handleCommunityDiscussion(req,res,url,c){
 const path=url.pathname,discussion=/^\/api\/public\/community\/posts\/([^/]+)\/discussion$/.exec(path),ownList=path==='/api/me/community/replies',own=/^\/api\/me\/community\/replies\/([^/]+)$/.exec(path),notifications=path==='/api/me/community/notifications',notification=/^\/api\/me\/community\/notifications\/([^/]+)$/.exec(path),read=/^\/api\/me\/community\/notifications\/([^/]+)\/read$/.exec(path);
 const create=/^\/api\/me\/community\/posts\/([^/]+)\/replies$/.exec(path);
 if(!create&&!discussion&&!ownList&&!own&&!notifications&&!notification&&!read)return false;
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff'},send=(status,body,extra={})=>{c.sendJson(res,status,body,{...headers,...extra});return true;};
 const decode=value=>{try{return decodeURIComponent(value);}catch{throw communityError('讨论地址无效。',404);}};
 try{
  if(create){
   if(req.method!=='POST')return send(405,{error:'请使用 POST 发布回复。'},{allow:'POST'});
   requireCommunitySameOrigin(req,url,c);
   const body=await readCommunityJson(req,communityAuthoringLimits.ordinaryBodyBytes);
   const postId=decode(create[1]);
   if(Object.keys(body).some(key=>!['body','imageIds','replyToId','actorId','requestId'].includes(key)))throw communityError('回复字段无效。');
   const result=c.mutateBusinessStore(store=>{
    const actor=c.requireAuth(req,store);
    if(body.actorId!==undefined&&actor.id!==body.actorId)throw communityError('当前账号已变更。',403);
    const key=req.headers['idempotency-key']??body.requestId??randomUUID();
    if(typeof key!=='string'||!/^[a-zA-Z0-9_.:-]{1,128}$/.test(key))throw communityError('评论请求标识无效。');
    const requestId=createHash('sha256').update(JSON.stringify(['post-reply',actor.id,postId,key])).digest('hex');
    return saveCommunityReply(store,actor.id,requestId,{...body,actorId:actor.id,requestId,postId,status:'published',expectedVersion:0});
   });
   return send(result.replayed?200:201,result);
  }
  if(req.method==='GET'&&!read){const store=c.readStore(),query=Object.fromEntries(url.searchParams);if(discussion)return send(200,publicCommunityDiscussion(store,decode(discussion[1]),query,tryViewerId(req,store,c)));const actor=c.requireAuth(req,store);return send(200,notification?communityNotification(store,actor.id,decode(notification[1])):notifications?communityNotifications(store,actor.id,query):ownCommunityReplies(store,actor.id,query,own?decode(own[1]):undefined));}
  if(!(own&&(req.method==='PUT'||req.method==='DELETE')||read&&req.method==='POST'))return send(405,{error:'不支持的讨论操作。'},{allow:own?'GET, PUT, DELETE':read?'POST':'GET'});
  requireCommunitySameOrigin(req,url,c);
  if(own&&req.method==='DELETE'){const result=c.mutateBusinessStore(store=>{const actor=c.requireAuth(req,store);return deleteCommunityReply(store,actor.id,decode(own[1]),Date.now());});return send(200,result);}
  const body=await readCommunityJson(req,communityAuthoringLimits.ordinaryBodyBytes),now=Date.now();
  const result=c.mutateBusinessStore(store=>{const actor=c.requireAuth(req,store);return own?saveCommunityReply(store,actor.id,decode(own[1]),body,now):readCommunityNotification(store,actor.id,decode(read[1]),body,now);});return send(200,result);
 }catch(error){const status=[400,401,403,404,405,409,413,415,429].includes(error.status)?error.status:503;return send(status,{error:status===503?'讨论操作暂时未完成，请保留输入并稍后重试。':error.message});}
}
