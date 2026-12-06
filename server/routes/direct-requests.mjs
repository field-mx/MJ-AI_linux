import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';
import {invalid} from '../domain/task-category.mjs';
import {
 createDirectRequest,
 listDirectRequests,
 getDirectRequest,
 respondDirectRequest,
 convertDirectRequestToPublic,
 completeDirectRequest,
 submitDirectRequestCaseConsent
} from '../domain/direct-requests.mjs';

export async function handleDirectRequests(req,res,url,c){
 const path=url.pathname;
 const isCollection=path==='/api/me/direct-requests';
 const itemMatch=/^\/api\/me\/direct-requests\/([^/]+)$/.exec(path);
 const actionMatch=/^\/api\/me\/direct-requests\/([^/]+)\/(respond|convert-public|complete|publish-case-consent)$/.exec(path);
 if(!isCollection&&!itemMatch&&!actionMatch)return false;

 const send=(data,status=200)=>{c.sendJson(res,status,data,{'cache-control':'no-store'});return true;};
 const store=c.readStore();
 const user=c.requireAuth(req,store);

 if(isCollection){
  if(req.method==='GET'){
   const box=url.searchParams.get('box')||'all';
   return send(listDirectRequests(store,user.id,{box}));
  }
  if(req.method==='POST'){
   requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
   const body=await c.readBody(req);
   const created=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return createDirectRequest(fresh,current.id,body,new Date().toISOString());
   });
   return send({request:created},201);
  }
  throw invalid('不支持的定向求助操作',405);
 }

 if(itemMatch){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询定向求助详情',405);
  const id=decodePathParam(itemMatch[1],'定向求助编号无效');
  return send({request:getDirectRequest(store,user.id,id)});
 }

 if(actionMatch){
  if(req.method!=='POST')throw invalid('不支持的定向求助操作',405);
  const id=decodePathParam(actionMatch[1],'定向求助编号无效');
  const action=actionMatch[2];
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const body=await c.readBody(req);
  const now=new Date().toISOString();

  if(action==='respond'){
   const result=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return respondDirectRequest(fresh,current.id,id,body,now);
   });
   if(result.room)c.notifyRoom?.(result.room);
   return send({request:result.request,room:result.room});
  }

  if(action==='convert-public'){
   const result=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return convertDirectRequestToPublic(fresh,current.id,id,now);
   });
   return send(result,201);
  }

  if(action==='complete'){
   const requestRecord=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return completeDirectRequest(fresh,current.id,id,now);
   });
   return send({request:requestRecord});
  }

  if(action==='publish-case-consent'){
   const result=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return submitDirectRequestCaseConsent(fresh,current.id,id,body,now);
   });
   return send(result);
  }
 }

 return false;
}
