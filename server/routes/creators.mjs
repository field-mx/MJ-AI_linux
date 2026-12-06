import {publicCreatorProfile,creatorProfile,saveCreatorProfile,createDirectMessage,isActiveCreator} from '../domain/creator-profile.mjs';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';
import {invalid} from '../domain/task-category.mjs';

export async function handleCreators(req,res,url,c){
 const path=url.pathname,pub=/^\/api\/public\/creators\/([^/]+)$/.exec(path);
 const mine=path==='/api/me/creator-profile',direct=path==='/api/me/direct-messages';
 if(!pub&&!mine&&!direct)return false;
 const send=(data,status=200)=>{c.sendJson(res,status,data,{'cache-control':'no-store'});return true;};
 const store=c.readStore();
 if(pub){
  if(req.method!=='GET')throw invalid('仅支持读取公开作者主页',405);
  return send(publicCreatorProfile(store,decodePathParam(pub[1],'作者编号无效')));
 }
 const user=c.requireAuth(req,store);
 if(!isActiveCreator(user))throw invalid('当前账号不能使用个人主页功能',403);
 if(mine&&req.method==='GET')return send({profile:creatorProfile(store,user,{privateRead:true})});
 if(!((mine&&req.method==='PUT')||(direct&&req.method==='POST')))throw invalid('不支持的个人主页操作',405);
 requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
 const body=await c.readBody(req),now=new Date().toISOString();
 if(mine){
  const profile=c.mutateBusinessStore(fresh=>{
   const current=c.requireAuth(req,fresh);
   return saveCreatorProfile(fresh,current.id,body,now);
  });
  return send({profile});
 }
 const result=c.mutateBusinessStore(fresh=>{
  const current=c.requireAuth(req,fresh);
  return createDirectMessage(fresh,current.id,body,now);
 });
 if(result.message)c.notifyRoom?.(result.room);
 return send({room:result.room},result.created?201:200);
}

