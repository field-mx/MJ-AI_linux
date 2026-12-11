import {
 publicCreatorProfile,
 creatorProfile,
 saveCreatorProfile,
 createDirectMessage,
 isActiveCreator,
 listOwnCreatorCases,
 createCreatorCase,
 updateCreatorCase,
 deleteCreatorCase
} from '../domain/creator-profile.mjs';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';
import {invalid} from '../domain/task-category.mjs';
import schools from '../../config/schools.json' with {type:'json'};

export async function handleCreators(req,res,url,c){
 const path=url.pathname,pub=/^\/api\/public\/creators\/([^/]+)$/.exec(path);
 const mine=path==='/api/me/creator-profile',direct=path==='/api/me/direct-messages';
 const schoolList=path==='/api/public/schools';
 const casesCollection=path==='/api/me/creator-cases';
 const caseItem=/^\/api\/me\/creator-cases\/([^/]+)$/.exec(path);
 if(!pub&&!mine&&!direct&&!casesCollection&&!caseItem&&!schoolList)return false;
 const send=(data,status=200)=>{c.sendJson(res,status,data,{'cache-control':'no-store'});return true;};
 if(schoolList){
  if(req.method!=='GET')throw invalid('仅支持读取高校名单',405);
  return send({items:schools});
 }
 const store=c.readStore();
 if(pub){
  if(req.method!=='GET')throw invalid('仅支持读取公开作者主页',405);
  const viewerId=c.sessionUser(req,store)?.id;
  return send(publicCreatorProfile(c.publicWorksStore(store),decodePathParam(pub[1],'作者编号无效'),viewerId,
   {easyWriteAuthorId:c.easyWriteStore.read().authorId}));
 }
 const user=c.requireAuth(req,store);
 if(!isActiveCreator(user))throw invalid('当前账号不能使用个人主页功能',403);
 if(mine&&req.method==='GET')return send({profile:creatorProfile(store,user,{privateRead:true})});
 if(casesCollection&&req.method==='GET')return send({items:listOwnCreatorCases(store,user.id)});
 if(casesCollection&&req.method==='POST'){
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const body=await c.readBody(req),now=new Date().toISOString();
  const created=c.mutateBusinessStore(fresh=>{
   const current=c.requireAuth(req,fresh);
   return createCreatorCase(fresh,current.id,body,now);
  });
  return send({case:created},201);
 }
 if(caseItem){
  const caseId=decodePathParam(caseItem[1],'案例编号无效');
  if(req.method==='PUT'){
   requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
   const body=await c.readBody(req),now=new Date().toISOString();
   const updated=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return updateCreatorCase(fresh,current.id,caseId,body,now);
   });
   return send({case:updated});
  }
  if(req.method==='DELETE'){
   requireSameOrigin(req,url,c.siteOrigin);
   const now=new Date().toISOString();
   const result=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return deleteCreatorCase(fresh,current.id,caseId,now);
   });
   return send(result);
  }
  throw invalid('不支持的案例操作',405);
 }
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

