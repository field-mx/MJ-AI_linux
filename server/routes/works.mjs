import {createHash} from 'node:crypto';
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
 publicWorkDetail,
 publicWorkLeaderboard,
 setWorkStar,
 workStatistics,
 TRACK_EVENT_FIELDS,
 shouldCountWorkTrack,
 resolvePublishedWork
} from '../domain/works.mjs';

const pendingTrackBuffers=new WeakMap();

function getTrackBuffer(mutateBusinessStore){
 let buf=pendingTrackBuffers.get(mutateBusinessStore);
 if(!buf){
  buf={deltas:new Map(),timer:null};
  pendingTrackBuffers.set(mutateBusinessStore,buf);
 }
 return buf;
}

function overlayPendingStats(work,buf){
 if(!work||!buf?.deltas.size)return work;
 const delta=buf.deltas.get(work.id);
 if(!delta)return work;
 return {...work,stats:workStatistics(work,delta)};
}

export function withPendingWorkStats(store,mutateBusinessStore){
 const buf=pendingTrackBuffers.get(mutateBusinessStore);
 if(!buf?.deltas.size)return store;
 return {...store,creatorWorks:(store.creatorWorks||[]).map(work=>overlayPendingStats(work,buf))};
}

function scheduleTrackFlush(mutateBusinessStore,buf){
 if(buf.timer)return;
 buf.timer=setTimeout(()=>{
  buf.timer=null;
  if(!buf.deltas.size)return;
  const snapshot=new Map(buf.deltas);
  buf.deltas.clear();
  try{
   mutateBusinessStore(fresh=>{
    for(const [workId,delta] of snapshot){
     const work=(fresh.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
     if(!work)continue;
     work.stats??={views:0,promptCopies:0,demoClicks:0,downloadClicks:0};
     for(const field of Object.values(TRACK_EVENT_FIELDS)){
      if(delta[field])work.stats[field]=(Number(work.stats[field])||0)+delta[field];
     }
    }
   });
  }catch{
   for(const [workId,delta] of snapshot){
    const cur=buf.deltas.get(workId)||{views:0,promptCopies:0,demoClicks:0,downloadClicks:0};
    for(const field of Object.values(TRACK_EVENT_FIELDS))cur[field]+=delta[field]||0;
    buf.deltas.set(workId,cur);
   }
  }
 },1000);
 buf.timer.unref?.();
}

function clientIpHash(req){
 const fwd=typeof req.headers['x-forwarded-for']==='string'?req.headers['x-forwarded-for'].split(',')[0].trim():'';
 const ip=req.headers['x-real-ip']||fwd||req.socket?.remoteAddress||'unknown';
 return createHash('sha256').update(String(ip)).digest('hex').slice(0,16);
}

export async function handleWorks(req,res,url,c){
 const path=url.pathname;
 const isPubList=path==='/api/public/works';
 const isLeaderboard=path==='/api/public/works/leaderboard';
 const pubTrack=/^\/api\/public\/works\/([^/]+)\/track$/.exec(path);
 const pubDetail=/^\/api\/public\/works\/([^/]+)$/.exec(path);
 const isMeList=path==='/api/me/works';
 const meItem=/^\/api\/me\/works\/([^/]+)$/.exec(path);
 const meSubmit=/^\/api\/me\/works\/([^/]+)\/submit$/.exec(path);
 const meStar=/^\/api\/me\/works\/([^/]+)\/star$/.exec(path);
 const isAdminList=path==='/api/admin/works';
 const adminReview=/^\/api\/admin\/works\/([^/]+)\/review$/.exec(path);
 const adminMedia=/^\/api\/admin\/works\/([^/]+)\/media\/([^/]+)$/.exec(path);
 if(!isPubList&&!isLeaderboard&&!pubTrack&&!pubDetail&&!isMeList&&!meItem&&!meSubmit&&!meStar&&!isAdminList&&!adminReview&&!adminMedia)return false;

 const send=(data,status=200)=>{c.sendJson(res,status,data,{'cache-control':'no-store'});return true;};
 const store=c.readStore();

 const buf=getTrackBuffer(c.mutateBusinessStore);
 if(isLeaderboard){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询作品排行榜',405);
  const limits=url.searchParams.getAll('limit');
  if(limits.length>1)throw invalid('排行榜数量只能指定一次');
  const viewerId=c.sessionUser(req,store)?.id;
  return send(publicWorkLeaderboard(withPendingWorkStats(store,c.mutateBusinessStore),limits[0],viewerId));
 }
 if(isPubList){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询公开作品',405);
  const viewerId=c.sessionUser(req,store)?.id;
  return send(publicWorksList(withPendingWorkStats(store,c.mutateBusinessStore),Object.fromEntries(url.searchParams),{viewerId}));
 }
 if(pubTrack){
  if(req.method!=='POST')throw invalid('仅支持 POST 上报作品统计',405);
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const body=await c.readBody(req);
  const event=body&&typeof body==='object'&&!Array.isArray(body)?body.event:null;
  const field=TRACK_EVENT_FIELDS[event];
  if(!field)throw invalid('统计事件类型无效');
  const idOrCode=decodePathParam(pubTrack[1],'作品编号无效');
  const work=resolvePublishedWork(store,idOrCode);
  if(!work)throw invalid('作品不存在或未公开',404);
  const counted=shouldCountWorkTrack(clientIpHash(req),work.id,event);
  if(counted){
   const cur=buf.deltas.get(work.id)||{views:0,promptCopies:0,demoClicks:0,downloadClicks:0};
   cur[field]=(cur[field]||0)+1;
   buf.deltas.set(work.id,cur);
   scheduleTrackFlush(c.mutateBusinessStore,buf);
  }
  const latest=overlayPendingStats(work,buf);
  return send({ok:true,counted,stats:latest.stats});
 }
 if(pubDetail){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询公开作品详情',405);
  const viewerId=c.sessionUser(req,store)?.id;
  return send(publicWorkDetail(withPendingWorkStats(store,c.mutateBusinessStore),decodePathParam(pubDetail[1],'作品编号无效'),viewerId));
 }

 const user=c.requireAuth(req,store);

 if(meStar){
  if(req.method!=='POST'&&req.method!=='DELETE')throw invalid('不支持的作品打星操作',405);
  requireSameOrigin(req,url,c.siteOrigin);
  const id=decodePathParam(meStar[1],'作品编号无效');
  const result=c.mutateBusinessStore(fresh=>{
   const current=c.requireAuth(req,fresh);
   return setWorkStar(fresh,current.id,id,req.method==='POST');
  });
  return send(result);
 }

 if(isMeList){
  if(req.method==='GET')return send({items:listOwnWorks(store,user.id).map(w=>overlayPendingStats(w,buf))});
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
