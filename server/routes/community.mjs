import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {publicCommunityPosts,publicCommunityPost,resolveCommunityMedia,validateCommunityImage} from '../domain/community.mjs';

function tryViewerId(req,store,c){
 if(typeof c.requireAuth!=='function')return null;
 try{return c.requireAuth(req,store)?.id||null;}catch{return null;}
}

export async function handleCommunity(req,res,url,c){
 const path=url.pathname;if(!path.startsWith('/api/public/community/'))return false;
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
 const send=(status,body,extra={})=>{c.sendJson(res,status,body,{...headers,...extra});return true;};
 if(req.method!=='GET')return send(405,{error:'仅支持读取社区资料。'},{allow:'GET'});
 try{
  const list=path==='/api/public/community/posts',detail=/^\/api\/public\/community\/posts\/([^/]+)$/.exec(path),image=/^\/api\/public\/community\/media\/([^/]+)$/.exec(path);
  if(!list&&!detail&&!image)return send(404,{error:'帖子不存在或未公开。'});
  let id;try{id=detail||image?decodeURIComponent((detail||image)[1]):null;}catch{return send(404,{error:'帖子不存在或未公开。'});}
  let store;try{store=c.readStore();}catch{return send(503,{error:'社区资料暂时无法读取，请稍后重试。'});}
  const viewerId=list||detail?tryViewerId(req,store,c):null;
  if(list)return send(200,publicCommunityPosts(store,Object.fromEntries(url.searchParams),viewerId));
  if(detail)return send(200,publicCommunityPost(store,id,viewerId));
  const media=resolveCommunityMedia(store,id);
  if(typeof c.communityMediaDir!=='string')return send(503,{error:'社区图片暂时无法读取，请稍后重试。'});
  let bytes;
  try{const file=join(c.communityMediaDir,media.id+'.'+media.extension),stat=lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==media.byteSize)return send(404,{error:'图片不存在或未公开。'});bytes=readFileSync(file);validateCommunityImage(bytes,media);}catch{return send(404,{error:'图片不存在或未公开。'});}
  res.writeHead(200,{...headers,'cross-origin-resource-policy':'same-origin','content-type':media.mimeType,'content-length':bytes.length});res.end(bytes);return true;
 }catch(error){
  const status=[400,404,503].includes(error.status)?error.status:503;
  return send(status,{error:status===503?'社区资料暂时无法读取，请稍后重试。':status===404?'帖子不存在或未公开。':error.message});
 }
}
