import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';
import {invalid} from '../domain/task-category.mjs';
import {communityMediaExtension,validateCommunityImage} from '../domain/community.mjs';
import {
 isWorkAdmin,
 createWork,
 updateWork,
 submitWork,
 deleteWork,
 listOwnWorks,
 adminListWorks,
 approveWork,
 rejectWork,
 publicWorksList,
 publicWorkDetail
} from '../domain/works.mjs';

export async function handleWorks(req,res,url,c){
 const path=url.pathname;
 const isPubList=path==='/api/public/works';
 const pubDetail=/^\/api\/public\/works\/([^/]+)$/.exec(path);
 const isMeList=path==='/api/me/works';
 const meItem=/^\/api\/me\/works\/([^/]+)$/.exec(path);
 const meSubmit=/^\/api\/me\/works\/([^/]+)\/submit$/.exec(path);
 const isAdminList=path==='/api/admin/works';
 const adminReview=/^\/api\/admin\/works\/([^/]+)\/review$/.exec(path);
 const adminMedia=/^\/api\/admin\/works\/([^/]+)\/media\/([^/]+)$/.exec(path);
 if(!isPubList&&!pubDetail&&!isMeList&&!meItem&&!meSubmit&&!isAdminList&&!adminReview&&!adminMedia)return false;

 const send=(data,status=200)=>{c.sendJson(res,status,data,{'cache-control':'no-store'});return true;};
 const store=c.readStore();

 if(isPubList){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询公开作品',405);
  return send(publicWorksList(store,Object.fromEntries(url.searchParams)));
 }
 if(pubDetail){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询公开作品详情',405);
  return send(publicWorkDetail(store,decodePathParam(pubDetail[1],'作品编号无效')));
 }

 const user=c.requireAuth(req,store);

 if(isMeList){
  if(req.method==='GET')return send({items:listOwnWorks(store,user.id)});
  if(req.method==='POST'){
   requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
   const body=await c.readBody(req);
   const work=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return createWork(fresh,current.id,body,new Date().toISOString());
   });
   return send({work},201);
  }
  throw invalid('不支持的作品操作',405);
 }

 if(meItem){
  const id=decodePathParam(meItem[1],'作品编号无效');
  if(req.method==='PUT'){
   requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
   const body=await c.readBody(req);
   const work=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return updateWork(fresh,current.id,id,body,new Date().toISOString());
   });
   return send({work});
  }
  if(req.method==='DELETE'){
   requireSameOrigin(req,url,c.siteOrigin);
   const result=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    return deleteWork(fresh,current.id,id,new Date().toISOString());
   });
   return send(result);
  }
  throw invalid('不支持的作品操作',405);
 }

 if(meSubmit){
  if(req.method!=='POST')throw invalid('不支持的作品操作',405);
  const id=decodePathParam(meSubmit[1],'作品编号无效');
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const work=c.mutateBusinessStore(fresh=>{
   const current=c.requireAuth(req,fresh);
   return submitWork(fresh,current.id,id,new Date().toISOString());
  });
  return send({work});
 }

 if(!isWorkAdmin(user))throw invalid('仅管理员可访问作品审核功能',403);

 if(isAdminList){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询审核队列',405);
  return send(adminListWorks(store,user,{status:url.searchParams.get('status')||'pending_review'}));
 }

 if(adminMedia){
  if(req.method!=='GET')throw invalid('仅支持 GET 读取审核配图',405);
  const workId=decodePathParam(adminMedia[1],'作品编号无效');
  const mediaId=decodePathParam(adminMedia[2],'图片编号无效');
  const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
  if(!work||!Array.isArray(work.coverImages)||!work.coverImages.some(img=>img.id===mediaId))throw invalid('审核图片不存在',404);
  const media=(store.communityMedia||[]).find(m=>m.id===mediaId&&!m.deletedAt);
  const ext=media?communityMediaExtension(media.mimeType):null;
  if(!media||!ext||typeof c.communityMediaDir!=='string')throw invalid('审核图片不存在',404);
  let bytes;
  try{
   const file=join(c.communityMediaDir,media.id+'.'+ext);
   const stat=lstatSync(file);
   if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==media.byteSize)throw Error('Unavailable');
   bytes=readFileSync(file);
   validateCommunityImage(bytes,media);
  }catch{throw invalid('审核图片不存在',404);}
  res.writeHead(200,{'cache-control':'no-store','x-content-type-options':'nosniff','content-type':media.mimeType,'content-length':bytes.length});
  res.end(bytes);
  return true;
 }

 if(adminReview){
  if(req.method!=='POST')throw invalid('不支持的审核操作',405);
  const id=decodePathParam(adminReview[1],'作品编号无效');
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const body=await c.readBody(req);
  if(!body||typeof body!=='object'||Array.isArray(body))throw invalid('审核参数无效');
  const decision=body.decision;
  if(decision!=='approve'&&decision!=='reject')throw invalid('审核决定必须为 approve 或 reject');
  const note=typeof body.note==='string'?body.note:'';
  const work=c.mutateBusinessStore(fresh=>{
   const current=c.requireAuth(req,fresh);
   return decision==='approve'?approveWork(fresh,id,current,note,Date.now()):rejectWork(fresh,id,current,note,Date.now());
  });
  return send({work});
 }

 return false;
}
