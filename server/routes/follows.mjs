import {setFollow} from '../domain/follows.mjs';
import {invalid} from '../domain/task-category.mjs';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';

export async function handleFollows(req,res,url,c){
 const match=/^\/api\/me\/follows\/([^/]+)$/.exec(url.pathname);
 if(!match)return false;
 if(req.method!=='POST'&&req.method!=='DELETE')throw invalid('不支持的关注操作',405);
 const result=c.mutateBusinessStore(store=>{
  const user=c.requireAuth(req,store);
  requireSameOrigin(req,url,c.siteOrigin);
  return setFollow(store,user,decodePathParam(match[1],'作者编号无效'),req.method==='POST');
 });
 c.sendJson(res,200,result,{'cache-control':'no-store'});
 return true;
}
