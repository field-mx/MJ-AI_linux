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
 if(!discussion&&!ownList&&!own&&!notifications&&!notification&&!read)return false;
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff'},send=(status,body,extra={})=>{c.sendJson(res,status,body,{...headers,...extra});return true;};
 const decode=value=>{try{return decodeURIComponent(value);}catch{throw communityError('讨论地址无效。',404);}};
 try{
  if(req.method==='GET'&&!read){const store=c.readStore(),query=Object.fromEntries(url.searchParams);if(discussion)return send(200,publicCommunityDiscussion(store,decode(discussion[1]),query,tryViewerId(req,store,c)));const actor=c.requireAuth(req,store);return send(200,notification?communityNotification(store,actor.id,decode(notification[1])):notifications?communityNotifications(store,actor.id,query):ownCommunityReplies(store,actor.id,query,own?decode(own[1]):undefined));}
  if(!(own&&(req.method==='PUT'||req.method==='DELETE')||read&&req.method==='POST'))return send(405,{error:'不支持的讨论操作。'},{allow:own?'GET, PUT, DELETE':read?'POST':'GET'});
  requireCommunitySameOrigin(req,url,c);
  if(own&&req.method==='DELETE'){const result=c.mutateBusinessStore(store=>{const actor=c.requireAuth(req,store);return deleteCommunityReply(store,actor.id,decode(own[1]),Date.now());});return send(200,result);}
  const body=await readCommunityJson(req,communityAuthoringLimits.ordinaryBodyBytes),now=Date.now();
  const result=c.mutateBusinessStore(store=>{const actor=c.requireAuth(req,store);return own?saveCommunityReply(store,actor.id,decode(own[1]),body,now):readCommunityNotification(store,actor.id,decode(read[1]),body,now);});return send(200,result);
 }catch(error){const status=[400,401,403,404,405,409,413,415,429].includes(error.status)?error.status:503;return send(status,{error:status===503?'讨论操作暂时未完成，请保留输入并稍后重试。':error.message});}
}
