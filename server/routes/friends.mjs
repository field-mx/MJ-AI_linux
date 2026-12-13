import {
 cancelFriendRequest,
 listMyFriends,
 removeFriendship,
 respondFriendRequest,
 searchPublicUsers,
 sendFriendRequest
} from '../domain/friends.mjs';
import {notifyCommunityInteraction} from '../domain/community-discussion.mjs';
import {invalid} from '../domain/task-category.mjs';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';

export async function handleFriends(req,res,url,c){
 const path=url.pathname;
 const send=(data,status=200)=>{c.sendJson(res,status,data,{'cache-control':'no-store'});return true;};

 if(path==='/api/public/users'){
  if(req.method!=='GET')throw invalid('仅支持读取公开用户列表',405);
  const store=c.readStore();
  const viewerId=c.sessionUser(req,store)?.id||null;
  const easyWriteAuthorId=c.easyWriteStore?.read?.().authorId||null;
  return send(searchPublicUsers(store,{
   q:url.searchParams.get('q')||'',
   page:url.searchParams.get('page')||1,
   pageSize:url.searchParams.get('pageSize')||20,
   viewerId,
   easyWriteAuthorId
  }));
 }

 if(path==='/api/me/friends'){
  if(req.method!=='GET')throw invalid('不支持的好友列表操作',405);
  const store=c.readStore();
  const user=c.requireAuth(req,store);
  const easyWriteAuthorId=c.easyWriteStore?.read?.().authorId||null;
  return send(listMyFriends(store,user,{easyWriteAuthorId}));
 }

 if(path==='/api/me/friends/requests'){
  if(req.method!=='POST')throw invalid('仅支持发送好友申请',405);
  const initialStore=c.readStore();
  c.requireAuth(req,initialStore);
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const body=await c.readBody(req);
  const now=new Date().toISOString();
  const result=c.mutateBusinessStore(fresh=>{
   const user=c.requireAuth(req,fresh);
   return sendFriendRequest(fresh,user,body,now,{notify:notifyCommunityInteraction});
  });
  const {created,...payload}=result;
  return send(payload,created?201:200);
 }

 const decisionMatch=/^\/api\/me\/friends\/requests\/([^/]+)\/(accept|decline)$/.exec(path);
 if(decisionMatch){
  if(req.method!=='POST')throw invalid('仅支持审批好友申请',405);
  const initialStore=c.readStore();
  c.requireAuth(req,initialStore);
  requireSameOrigin(req,url,c.siteOrigin);
  const requestId=decodePathParam(decisionMatch[1],'好友申请编号无效');
  const decision=decisionMatch[2];
  const now=new Date().toISOString();
  const result=c.mutateBusinessStore(fresh=>{
   const user=c.requireAuth(req,fresh);
   return respondFriendRequest(fresh,user,requestId,decision,now,{notify:notifyCommunityInteraction});
  });
  return send(result);
 }

 const requestItemMatch=/^\/api\/me\/friends\/requests\/([^/]+)$/.exec(path);
 if(requestItemMatch){
  if(req.method!=='DELETE')throw invalid('仅支持撤回好友申请',405);
  const initialStore=c.readStore();
  c.requireAuth(req,initialStore);
  requireSameOrigin(req,url,c.siteOrigin);
  const requestId=decodePathParam(requestItemMatch[1],'好友申请编号无效');
  const now=new Date().toISOString();
  const result=c.mutateBusinessStore(fresh=>{
   const user=c.requireAuth(req,fresh);
   return cancelFriendRequest(fresh,user,requestId,now);
  });
  return send(result);
 }

 const friendItemMatch=/^\/api\/me\/friends\/([^/]+)$/.exec(path);
 if(friendItemMatch){
  if(req.method!=='DELETE')throw invalid('仅支持解除好友关系',405);
  const initialStore=c.readStore();
  c.requireAuth(req,initialStore);
  requireSameOrigin(req,url,c.siteOrigin);
  const targetUserId=decodePathParam(friendItemMatch[1],'好友编号无效');
  const result=c.mutateBusinessStore(fresh=>{
   const user=c.requireAuth(req,fresh);
   return removeFriendship(fresh,user,targetUserId);
  });
  return send(result);
 }

 return false;
}
