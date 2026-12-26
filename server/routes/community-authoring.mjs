import {uploadCommunityVideo,sendCommunityVideo} from './community-video.mjs';
import {awardPublishedPost} from '../domain/points.mjs';
import {mkdirSync,writeFileSync,renameSync,lstatSync,readFileSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {resolvePublicReference} from '../domain/public-references.mjs';
import {communityMediaExtension,validateCommunityImage} from '../domain/community.mjs';
import {communityError,communityAuthoringLimits,enabledCommunityActor,ownCommunityPosts,saveCommunityPost,deleteCommunityPost,prepareCommunityUpload,commitCommunityUpload,ownCommunityMedia,reportCommunityPost,adminCommunityReports,moderateCommunityReport,adminCommunityReportMedia} from '../domain/community-authoring.mjs';

// Limit the actual wire bytes before UTF-8/JSON parsing, including chunked bodies.
export async function readCommunityJson(req,maxBytes){
 const length=req.headers['content-length'];if(length!==undefined&&(!/^\d+$/.test(length)||Number(length)>maxBytes)){req.resume?.();throw communityError('请求内容过大或长度无效。',/^\d+$/.test(length)?413:400);}
 const chunks=[];let size=0;
 try{for await(const value of req.iterator({destroyOnReturn:false})){const chunk=Buffer.isBuffer(value)?value:Buffer.from(value);size+=chunk.length;if(size>maxBytes){req.resume();throw communityError('请求内容过大。',413);}chunks.push(chunk);}}
 catch(error){if(error.status)throw error;throw communityError('请求读取未完成，请重试。',400);}
 let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw communityError('请求内容不是有效JSON。');}if(!body||typeof body!=='object'||Array.isArray(body))throw communityError('请求必须是JSON对象。');return body;
}
export function requireCommunitySameOrigin(req,url,c){let origin,expected;try{origin=new URL(req.headers.origin).origin;expected=new URL(c.siteOrigin||url.origin).origin;}catch{throw communityError('社区操作需要来自本站。',403);}if(origin!==expected||req.headers['sec-fetch-site']==='cross-site')throw communityError('社区操作需要来自本站。',403);if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw communityError('请使用JSON请求。',415);}
function fileFor(directory,media){const extension=communityMediaExtension(media.mimeType);if(typeof directory!=='string'||!directory||typeof media.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(media.id)||!extension)throw communityError('图片存储暂时不可用。',503);return join(directory,media.id+'.'+extension);}
function readImage(directory,media){try{const file=fileFor(directory,media),stat=lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==media.byteSize)throw Error('Unavailable');const bytes=readFileSync(file);validateCommunityImage(bytes,media);return bytes;}catch{throw communityError('图片不存在或暂时不可读取。',404);}}
function compensate(c,tracked){if(tracked.temp)try{unlinkSync(tracked.temp);}catch{}if(!tracked.final)return;let committed;try{committed=c.readStore().communityMedia?.some(x=>x.id===tracked.id);}catch{return;}if(!committed)try{unlinkSync(tracked.final);}catch{}}

export async function handleCommunityAuthoring(req,res,url,c){
 const path=url.pathname;if(!path.startsWith('/api/me/community/')&&!path.startsWith('/api/admin/community/'))return false;
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff'},send=(status,body,extra={})=>{c.sendJson(res,status,body,{...headers,...extra});return true;};
 try{
  if(path==='/api/me/community/videos'){
   if(req.method!=='POST')return send(405,{error:'请使用 POST 上传视频。'},{allow:'POST'});
   return send(201,await uploadCommunityVideo(req,url,c));
  }
  const commentUpload=path==='/api/me/community/comment-images';
  const ownList=path==='/api/me/community/posts',ownPost=/^\/api\/me\/community\/posts\/([^/]+)$/.exec(path),upload=commentUpload||path==='/api/me/community/media',ownMedia=/^\/api\/me\/community\/media\/([^/]+)$/.exec(path),report=path==='/api/me/community/reports',adminList=path==='/api/admin/community/reports',adminMedia=/^\/api\/admin\/community\/reports\/([^/]+)\/media\/([^/]+)$/.exec(path),adminPost=/^\/api\/admin\/community\/reports\/([^/]+)$/.exec(path);
  if(!ownList&&!ownPost&&!upload&&!ownMedia&&!report&&!adminList&&!adminMedia&&!adminPost)return send(404,{error:'社区接口不存在。'});
  const method=req.method,read=method==='GET'||method==='HEAD'&&ownMedia,del=ownPost&&method==='DELETE',write=ownPost&&method==='PUT'||(upload||report||adminPost)&&method==='POST';
  if(!read&&!write&&!del)return send(405,{error:'不支持的社区操作。'},{allow:ownPost?'GET, PUT, DELETE':upload||report?'POST':adminPost?'GET, POST':'GET'});
  if(read&&(upload||report))return send(405,{error:'不支持的社区操作。'},{allow:'POST'});
  const decode=value=>{try{return decodeURIComponent(value);}catch{throw communityError('社区地址无效。',404);}};
  const postId=ownPost?decode(ownPost[1]):null,reportId=adminPost?decode(adminPost[1]):adminMedia?decode(adminMedia[1]):null;
  if(read){const store=c.readStore(),actor=c.requireAuth(req,store);enabledCommunityActor(store,actor.id,{operator:!!(adminList||adminPost||adminMedia)});
   if(ownList||ownPost)return send(200,ownCommunityPosts(store,actor.id,Object.fromEntries(url.searchParams),postId));
   if(adminList||adminPost)return send(200,adminCommunityReports(store,actor.id,Object.fromEntries(url.searchParams),reportId));
   const media=ownMedia?ownCommunityMedia(store,actor.id,decode(ownMedia[1])):adminCommunityReportMedia(store,actor.id,reportId,decode(adminMedia[2]));if(media.kind==='video')return sendCommunityVideo(req,res,c.communityMediaDir,media);const bytes=readImage(c.communityMediaDir,media);res.writeHead(200,{...headers,'content-type':media.mimeType,'content-length':bytes.length});res.end(bytes);return true;
  }
  requireCommunitySameOrigin(req,url,c);
  if(commentUpload){const store=c.readStore();enabledCommunityActor(store,c.requireAuth(req,store).id);}
  if(del){const result=c.mutateBusinessStore(store=>{const actor=c.requireAuth(req,store);return deleteCommunityPost(store,actor.id,postId,Date.now());});return send(200,result);}const body=await readCommunityJson(req,commentUpload?7*1024*1024:upload?communityAuthoringLimits.uploadBodyBytes:communityAuthoringLimits.ordinaryBodyBytes),now=Date.now();
  if(upload){
   if(commentUpload&&typeof body?.dataBase64==='string'&&Buffer.byteLength(body.dataBase64,'base64')>communityAuthoringLimits.commentImageBytes)
    throw communityError('评论图片不能超过 5 MB。',413);
   const prepared=prepareCommunityUpload(body),tracked={};try{const result=c.mutateBusinessStore(store=>{const actor=c.requireAuth(req,store);return commitCommunityUpload(store,actor.id,prepared,now,(media,bytes)=>{mkdirSync(c.communityMediaDir,{recursive:true});const final=fileFor(c.communityMediaDir,media);if(existsSync(final))throw communityError('图片存储暂时不可用。',503);tracked.id=media.id;tracked.temp=final+'.'+randomUUID()+'.tmp';writeFileSync(tracked.temp,bytes,{flag:'wx'});renameSync(tracked.temp,final);tracked.temp=null;tracked.final=final;});});return send(200,result);}catch(error){compensate(c,tracked);throw error;}}
  const result=c.mutateBusinessStore(store=>{
   const actor=c.requireAuth(req,store);
   if(ownPost){
    let content;
    const resolveReference=ref=>resolvePublicReference(ref,{readStore:()=>store,readContent:()=>content??=(c.readContent?.()),applicationConfig:c.applicationConfig,now});
    const publishedBefore=store.communityPosts?.some(post=>post.id===postId&&post.publishedAt);
    const saved=saveCommunityPost(store,actor.id,postId,body,now,{resolveReference});
    if(!publishedBefore&&saved.changed)awardPublishedPost(store,saved.item,now);
    return saved;
   }
   if(report)return reportCommunityPost(store,actor.id,body,now);
   return moderateCommunityReport(store,actor.id,reportId,body,now);
  });
  return send(200,result);
 }catch(error){const status=[400,401,403,404,405,409,413,415,429].includes(error.status)?error.status:503;return send(status,{error:status===503?'社区操作暂时无法完成，请保留输入并重试。':error.message});}
}
