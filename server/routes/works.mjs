import {prepareWorkPageTheme, savedPageTheme, serveThemeImage, serveThemePreview, themePreviewUrl, uploadThemeImage} from '../domain/work-page-theme.mjs';
import {workThemeImage, workThemePreviewPath} from '../../src/modules/work-page-theme.js';
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,lstatSync,readFileSync,renameSync,rmSync} from 'node:fs';
import {extname,join} from 'node:path';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';
import {invalid} from '../domain/task-category.mjs';
import {communityMediaExtension,validateCommunityImage} from '../domain/community.mjs';
import {isActiveCreator} from '../domain/creator-profile.mjs';
import {notifyWorkReview} from '../domain/community-discussion.mjs';
import {stageUpload} from '../storage/stage-upload.mjs';
import {
 MAX_WORK_PACKAGE_BYTES,safeUploadName,workMediaUploadSpec,buildWorkMedia,workMediaUrl,workMediaPath,
 workPackagePath,workFileStat,inspectWorkPackage,safeWorkPath,sandboxMediaType,sandboxPackageRoot,sandboxAsset,prepareStaticPackage
} from '../domain/work-media.mjs';
import {
 isWorkAdmin,
 isPublicWork,
 createWork,
 updateWork,
 submitWork,
 deleteWork,
 listOwnWorks,
 adminListWorks,
 approveWork,
 configureWorkRuntime,
 rejectWork,
 publicWorksList,
 publicWorkDetail,
 publicWorkLeaderboard,
 publishedWorkMetrics,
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

const BASE_DOWNLOAD_HEADERS={'cache-control':'private, no-store','x-content-type-options':'nosniff',
 'cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer'};

function countTrack(req,c,buf,work,event){
 if(!shouldCountWorkTrack(clientIpHash(req),work.id,event))return false;
 const field=TRACK_EVENT_FIELDS[event];
 const current=buf.deltas.get(work.id)||{};
 current[field]=(current[field]||0)+1;
 buf.deltas.set(work.id,current);
 scheduleTrackFlush(c.mutateBusinessStore,buf);
 return true;
}

function validateUploader(user){
 if(!isActiveCreator(user))throw invalid('当前账号不能上传作品文件',403);
}

async function handleWorkUpload(req,res,url,c,isPackage,send){
 const started=performance.now();
 const log={event:'work_upload',kind:isPackage?'package':'media',requestId:randomUUID(),byteSize:0,
  receiveMs:0,inspectMs:0,writeMs:0,totalMs:0,status:201};
 res.setHeader('X-Request-Id',log.requestId);
 let stage=null,since=started;
 function mark(next){
  const now=performance.now();
  if(stage)log[stage]=now-since;
  stage=next;
  since=now;
 }
 try{
  const user=c.requireAuth(req,c.readStore());
  if(req.method!=='POST')throw invalid('仅支持 POST 上传作品文件',405);
  requireSameOrigin(req,url,c.siteOrigin);
  return send(await uploadWorkFile(req,c,user,isPackage,log,mark),201);
 }catch(error){
  log.status=req.aborted?499:error.status||500;
  throw error;
 }finally{
  mark(null);
  log.totalMs=since-started;
  console.info(JSON.stringify(log));
 }
}

async function uploadWorkFile(req,c,user,isPackage,log,mark){
 validateUploader(user);
 const spec=isPackage
  ?{fileName:safeUploadName(req.headers['x-file-name']),maxBytes:MAX_WORK_PACKAGE_BYTES}
  :workMediaUploadSpec(req.headers);
 if(isPackage&&extname(spec.fileName).toLowerCase()!=='.zip')throw invalid('请选择 ZIP 压缩包');
 mark('receiveMs');
 const temporary=await stageUpload(req,c.workMediaDir,spec.maxBytes);
 let destination=null,committed=false;
 try{
  mark('inspectMs');
  const bytes=readFileSync(temporary);
  log.byteSize=bytes.length;
  const record=isPackage?inspectWorkPackage(bytes,spec.fileName,user.id):buildWorkMedia(bytes,user.id,spec);
  if(isPackage)log.detectedRuntime=record.detectedRuntime;
  mark('writeMs');
  c.mutateBusinessStore(fresh=>{
   const current=c.requireAuth(req,fresh);
   validateUploader(current);
   if(current.id!==record.ownerId)throw invalid('当前账号不能上传作品文件',403);
   const path=isPackage?workPackagePath(c.workMediaDir,record.id):workMediaPath(c.workMediaDir,record);
   renameSync(temporary,path);
   destination=path;
   const collection=isPackage?'workPackages':'workMedia';
   (fresh[collection]??=[]).push(record);
  });
  committed=true;
  mark(null);
  const {id,mimeType,byteSize,kind}=record;
  if(!isPackage)return {media:{id,url:workMediaUrl(id),mimeType,byteSize,kind}};
  const {ownerId,...packageFile}=record;
  return {packageFile};
 }finally{
  if(!committed&&destination)rmSync(destination,{force:true});
  rmSync(temporary,{force:true});
 }
}

function publishedAuthor(store,work){
 return isPublicWork(work)&&isActiveCreator((store.users||[]).find(user=>user.id===work.authorId));
}

function canViewWorkFile(viewer,ownerId){
 return isWorkAdmin(viewer)||Boolean(viewer&&viewer.id===ownerId);
}

function mediaReferenced(store,media){
 return (store.creatorWorks||[]).some(work=>work.authorId===media.ownerId&&publishedAuthor(store,work)&&(
  media.kind==='demo'?work.demoVideo?.id===media.id:work.coverImages?.some(image=>image.id===media.id)));
}

function parseRange(value,size){
 if(!value)return null;
 const match=/^bytes=(\d*)-(\d*)$/.exec(value);
 if(!match||(!match[1]&&!match[2]))return false;
 if(!match[1]){
  const suffix=Number(match[2]);
  return suffix>0?{start:Math.max(0,size-suffix),end:size-1}:false;
 }
 const start=Number(match[1]);
 const end=match[2]?Math.min(Number(match[2]),size-1):size-1;
 return start<=end?{start,end}:false;
}

function sendWorkFile(req,res,file,size,headers,{range=false}={}){
 const selection=range?parseRange(req.headers.range,size):null;
 if(range)headers['accept-ranges']='bytes';
 if(selection===false){
  res.writeHead(416,{...headers,'content-range':'bytes */'+size});
  res.end();
  return true;
 }
 if(selection)headers['content-range']='bytes '+selection.start+'-'+selection.end+'/'+size;
 headers['content-length']=selection?selection.end-selection.start+1:size;
 res.writeHead(selection?206:200,headers);
 if(req.method==='HEAD')res.end();
 else{
  const stream=createReadStream(file,selection||{});
  stream.on('error',()=>res.destroy());
  res.on('close',()=>stream.destroy());
  stream.pipe(res);
 }
 return true;
}

function attachmentHeader(name){
 const safe=name.replace(/[^\x20-\x7e]|[%"]/g,'_');
 const encoded=encodeURIComponent(name).replace(/['()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase());
 return 'attachment; filename="'+safe+'"; filename*=UTF-8'+String.fromCharCode(39,39)+encoded;
}

function sandboxHeaders(origin,workId,mimeType){
 const site=new URL(origin).origin;
 if(!/^https?:\/\/(?:\[[a-f\d:.]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i.test(site))throw invalid('沙箱站点地址无效');
 const files=site+'/sandbox/works/'+workId+'/';
 return {
  'content-type':mimeType,
  'content-security-policy':[
   "sandbox allow-scripts allow-forms","default-src 'none'","script-src 'unsafe-inline' "+files,
   "style-src 'unsafe-inline' "+files,"img-src data: blob: "+files,"font-src data: "+files,
   "media-src blob: "+files,"connect-src 'none'","object-src 'none'","frame-src 'none'","worker-src 'none'",
   "form-action "+files,"base-uri 'none'","frame-ancestors 'self'"
  ].join('; '),
  'x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN','referrer-policy':'no-referrer','x-dns-prefetch-control':'off',
  'cache-control':'public, max-age=300, no-cache, must-revalidate'+(mimeType.startsWith('text/html')?', no-transform':''),
  'access-control-allow-origin':'null'
 };
}

function serveSandbox(req,res,match,store,c){
 const id=decodePathParam(match[1],'作品编号无效');
 const work=(store.creatorWorks||[]).find(item=>item.id===id);
 if(!work||!publishedAuthor(store,work)||work.runtimeStatus!=='static_sandbox'||!work.packageFile)throw invalid('作品沙箱不存在',404);
 const entry=publishedWorkMetrics(withPendingWorkStats(store,c.mutateBusinessStore)).byId.get(id);
 const preview=!entry?.canTryOnPlatform;
 if(preview&&!canViewWorkFile(c.sessionUser(req,store),work.authorId))throw invalid('此作品未获 10 个平台体验名额之一',403);
 let parts;
 try{parts=safeWorkPath(decodePathParam(match[2]||'index.html','作品文件路径无效'));}
 catch{throw invalid('作品文件不存在',404);}
 if(parts.some(part=>part.startsWith('.')))throw invalid('作品文件不存在',404);
 const mimeType=sandboxMediaType(parts.at(-1));
 if(!mimeType)throw invalid('作品文件不存在',404);
 const root=sandboxPackageRoot(c.workSandboxDir,id,work.packageFile.id);
 const file=sandboxAsset(root,parts);
 const stat=workFileStat(file);
 const headers=sandboxHeaders(c.siteOrigin,id,mimeType);
 if(preview)headers['cache-control']='private, no-store';
 return sendWorkFile(req,res,file,stat.size,headers);
}

function publishedSandboxPath(store,id,c){
 const work=(store.creatorWorks||[]).find(item=>item.id===id);
 if(work?.status!=='published'||work.deletedAt||work.runtimeStatus!=='static_sandbox'||!work.packageFile)return null;
 return sandboxPackageRoot(c.workSandboxDir,work.id,work.packageFile.id);
}

function removeExtractedPackage(path){
 if(!path)return;
 try{rmSync(path,{recursive:true,force:true});}
 catch(error){console.error('清理旧作品沙箱失败：'+error.code);}
}

function themeOwner(store, user, id) {
 const work = (store.creatorWorks || []).find(item => item.id === id && !item.deletedAt);
 if (!work) throw invalid('作品不存在', 404);
 if (work.authorId !== user.id || !isActiveCreator(user)) throw invalid('仅作品作者可修改页面主题', 403);
 return work;
}

export async function handleWorks(req,res,url,c){
 const path=url.pathname;
 const isPubList=path==='/api/public/works';
 const isLeaderboard=path==='/api/public/works/leaderboard';
 const pubTrack=/^\/api\/public\/works\/([^/]+)\/track$/.exec(path);
 const pubDetail=/^\/api\/public\/works\/([^/]+)$/.exec(path);
 const pubMedia=/^\/api\/public\/works\/media\/([^/]+)$/.exec(path);
 const themeImage=workThemeImage.exec(path);
 const themePreview=workThemePreviewPath.exec(path);
 const meTheme=/^\/api\/me\/works\/([^/]+)\/page-theme(\/background)?$/.exec(path);
 const pubPackage=/^\/api\/public\/works\/([^/]+)\/package$/.exec(path);
 const sandbox=/^\/sandbox\/works\/([^/]+)(?:\/(.*))?$/.exec(path);
 const uploadMedia=path==='/api/me/works/upload-media';
 const uploadPackage=path==='/api/me/works/upload-package';
 const isMeList=path==='/api/me/works';
 const meItem=/^\/api\/me\/works\/([^/]+)$/.exec(path);
 const meSubmit=/^\/api\/me\/works\/([^/]+)\/submit$/.exec(path);
 const meStar=/^\/api\/me\/works\/([^/]+)\/star$/.exec(path);
 const isAdminList=path==='/api/admin/works';
 const adminReview=/^\/api\/admin\/works\/([^/]+)\/review$/.exec(path);
 const adminRuntime=/^\/api\/admin\/works\/([^/]+)\/runtime$/.exec(path);
 const adminMedia=/^\/api\/admin\/works\/([^/]+)\/media\/([^/]+)$/.exec(path);
 if(!isPubList&&!isLeaderboard&&!pubTrack&&!pubDetail&&!pubMedia&&!pubPackage&&!sandbox&&
  !themeImage&&!themePreview&&!meTheme&&!isMeList&&!meItem&&!meSubmit&&!meStar&&!isAdminList&&!adminReview&&!adminRuntime&&!adminMedia)return false;

 const send=(data,status=200)=>{c.sendJson(res,status,data,{'cache-control':'no-store'});return true;};
 if(uploadMedia||uploadPackage)return handleWorkUpload(req,res,url,c,uploadPackage,send);
 const store=c.readStore();

 if(themePreview){
  const user=c.sessionUser(req,store);
  const work=(store.creatorWorks||[]).find(item=>item.id===themePreview[1]&&!item.deletedAt);
  if(!work||work.authorId!==user?.id||!isActiveCreator(user))throw invalid('主题背景图片不存在或未公开',404);
  return serveThemePreview(req,res,url,c,work.id,work.authorId);
 }
 if(themeImage){
  const work=(store.creatorWorks||[]).find(item=>item.id===themeImage[1]);
  if(!work||!publishedAuthor(store,work))throw invalid('主题背景图片不存在或未公开',404);
  return serveThemeImage(req,res,url,work.pageTheme,c,work.id,work.authorId);
 }
 const buf=getTrackBuffer(c.mutateBusinessStore);
 if(sandbox||pubMedia||pubPackage){
  if(req.method!=='GET'&&req.method!=='HEAD')throw invalid('仅支持读取作品文件',405);
  if(sandbox)return serveSandbox(req,res,sandbox,store,c);
  const viewer=c.sessionUser(req,store);
  if(pubMedia){
   const id=decodePathParam(pubMedia[1],'媒体编号无效');
   const media=(store.workMedia||[]).find(record=>record.id===id&&!record.deletedAt);
   if(!media||(!canViewWorkFile(viewer,media.ownerId)&&!mediaReferenced(store,media)))throw invalid('作品媒体不存在',404);
   const file=workMediaPath(c.workMediaDir,media);
   const stat=workFileStat(file,media.byteSize);
   return sendWorkFile(req,res,file,stat.size,{...BASE_DOWNLOAD_HEADERS,'content-type':media.mimeType},{range:true});
  }
  const id=decodePathParam(pubPackage[1],'作品编号无效');
  const work=(store.creatorWorks||[]).find(item=>!item.deletedAt&&(item.id===id||item.workCode===id));
  const publiclyAvailable=work&&publishedAuthor(store,work);
  if(!work?.packageFile||(!publiclyAvailable&&!canViewWorkFile(viewer,work.authorId)))throw invalid('作品压缩包不存在',404);
  const pkg=(store.workPackages||[]).find(record=>record.id===work.packageFile.id&&record.ownerId===work.authorId&&!record.deletedAt);
  if(!pkg)throw invalid('作品压缩包不存在',404);
  const file=workPackagePath(c.workMediaDir,pkg.id);
  const stat=workFileStat(file,pkg.byteSize);
  if(publiclyAvailable&&req.method==='GET')countTrack(req,c,buf,work,'download_click');
  return sendWorkFile(req,res,file,stat.size,{...BASE_DOWNLOAD_HEADERS,'content-type':'application/zip',
   'content-disposition':attachmentHeader(pkg.fileName),'content-security-policy':"sandbox; default-src 'none'"});
 }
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
  if(!Object.hasOwn(TRACK_EVENT_FIELDS,event))throw invalid('统计事件类型无效');
  const idOrCode=decodePathParam(pubTrack[1],'作品编号无效');
  const work=resolvePublishedWork(store,idOrCode);
  if(!work)throw invalid('作品不存在或未公开',404);
  const counted=countTrack(req,c,buf,work,event);
  const latest=overlayPendingStats(work,buf);
  return send({ok:true,counted,stats:latest.stats});
 }
 if(pubDetail){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询公开作品详情',405);
  const viewerId=c.sessionUser(req,store)?.id;
  return send(publicWorkDetail(withPendingWorkStats(store,c.mutateBusinessStore),decodePathParam(pubDetail[1],'作品编号无效'),viewerId,c.easyWriteAuthorId?.()));
 }

 const user=c.requireAuth(req,store);
 if(meTheme){
  const work=themeOwner(store,user,decodePathParam(meTheme[1],'作品编号无效'));
  if(meTheme[2]){
   if(req.method!=='POST')throw invalid('仅支持 POST 上传主题背景图片',405);
   requireSameOrigin(req,url,c.siteOrigin);
   const backgroundImage=await uploadThemeImage(req,c,work.id,user.id,()=>{
    const fresh=c.readStore();
    themeOwner(fresh,c.requireAuth(req,fresh),work.id);
   });
   c.sendJson(res,201,{backgroundImage,previewUrl:themePreviewUrl(req,c,backgroundImage.url)},{'cache-control':'private, no-store'});
   return true;
  }
  if(req.method==='GET'){
   const pageTheme=savedPageTheme(work.pageTheme);
   c.sendJson(res,200,{pageTheme,previewUrl:themePreviewUrl(req,c,pageTheme?.backgroundImage.url)},{'cache-control':'private, no-store'});
   return true;
  }
  if(!['PUT','DELETE'].includes(req.method))throw invalid('不支持的页面主题操作',405);
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:req.method==='PUT'});
  const body=req.method==='PUT'?await c.readBody(req,16384):null;
  const pageTheme=c.mutateBusinessStore(fresh=>{
   const current=themeOwner(fresh,c.requireAuth(req,fresh),work.id);
   current.pageTheme=req.method==='PUT'?prepareWorkPageTheme(body,fresh,c,work.id,user.id):null;
   return current.pageTheme;
  });
  return send({pageTheme});
 }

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
  if(req.method==='GET')return send({items:listOwnWorks(withPendingWorkStats(store,c.mutateBusinessStore),user.id)});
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
   let stale=null;
   const work=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    const previous=publishedSandboxPath(fresh,id,c);
    const updated=updateWork(fresh,current.id,id,body,new Date().toISOString());
    if(updated.status!=='published')stale=previous;
    return updated;
   });
   removeExtractedPackage(stale);
   return send({work});
  }
  if(req.method==='DELETE'){
   requireSameOrigin(req,url,c.siteOrigin);
   let stale=null;
   const result=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    stale=publishedSandboxPath(fresh,id,c);
    return deleteWork(fresh,current.id,id,new Date().toISOString());
   });
   removeExtractedPackage(stale);
   return send(result);
  }
  throw invalid('不支持的作品操作',405);
 }

 if(meSubmit){
  if(req.method!=='POST')throw invalid('不支持的作品操作',405);
  const id=decodePathParam(meSubmit[1],'作品编号无效');
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const body=await c.readBody(req);
  const work=c.mutateBusinessStore(fresh=>{
   const current=c.requireAuth(req,fresh);
   return submitWork(fresh,current.id,id,new Date().toISOString(),body?.usedModels);
  });
  return send({work});
 }

 if(!isWorkAdmin(user))throw invalid('仅管理员可访问作品审核功能',403);

 if(isAdminList){
  if(req.method!=='GET')throw invalid('仅支持 GET 查询审核队列',405);
  return send(adminListWorks(withPendingWorkStats(store,c.mutateBusinessStore),user,{status:url.searchParams.get('status')||'pending_review'}));
 }

 if(adminMedia){
  if(req.method!=='GET')throw invalid('仅支持 GET 读取审核配图',405);
  const workId=decodePathParam(adminMedia[1],'作品编号无效');
  const mediaId=decodePathParam(adminMedia[2],'图片编号无效');
  const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
  if(!work||!Array.isArray(work.coverImages)||!work.coverImages.some(img=>img.id===mediaId))throw invalid('审核图片不存在',404);
  const privateMedia=(store.workMedia||[]).find(media=>media.id===mediaId&&!media.deletedAt&&media.kind==='cover'&&media.ownerId===work.authorId);
  if(privateMedia){
   const file=workMediaPath(c.workMediaDir,privateMedia);
   const stat=workFileStat(file,privateMedia.byteSize);
   return sendWorkFile(req,res,file,stat.size,{...BASE_DOWNLOAD_HEADERS,'content-type':privateMedia.mimeType});
  }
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

 if(adminRuntime){
  if(req.method!=='POST')throw invalid('仅支持 POST 配置作品托管',405);
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
  const id=decodePathParam(adminRuntime[1],'作品编号无效');
  const body=await c.readBody(req);
  if(typeof body?.sandboxUrl!=='string')throw invalid('请填写托管链接，或留空暂停托管');
  const work=c.mutateBusinessStore(fresh=>configureWorkRuntime(fresh,id,c.requireAuth(req,fresh),body.sandboxUrl,c.siteOrigin,
   withPendingWorkStats(fresh,c.mutateBusinessStore)));
  return send({work});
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
  let prepared=null,stale=null;
  let work;
  try{
   work=c.mutateBusinessStore(fresh=>{
    const current=c.requireAuth(req,fresh);
    const previous=publishedSandboxPath(fresh,id,c);
    const reviewed=decision==='approve'
     ?approveWork(fresh,id,current,note,Date.now(),{prepareStatic:packageWork=>{prepared=prepareStaticPackage(packageWork,c);}})
     :rejectWork(fresh,id,current,note,Date.now());
    notifyWorkReview(fresh,reviewed);
    if(reviewed.runtimeStatus!=='static_sandbox')stale=previous;
    return reviewed;
   });
  }catch(error){
   removeExtractedPackage(prepared);
   throw error;
  }
  removeExtractedPackage(stale);
  return send({work});
 }

 return false;
}
