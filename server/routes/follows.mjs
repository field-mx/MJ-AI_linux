import {followedCommunityAuthorIds,setFollow} from '../domain/follows.mjs';
import {findCreator} from '../domain/creator-profile.mjs';
import {notifyCommunityInteraction} from '../domain/community-discussion.mjs';
import {invalid} from '../domain/task-category.mjs';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';

export async function handleFollows(req,res,url,c){
 const match=/^\/api\/me\/follows\/([^/]+)$/.exec(url.pathname);
 if(!match)return false;
 if(req.method!=='POST'&&req.method!=='DELETE')throw invalid('不支持的关注操作',405);
 const result=c.mutateBusinessStore(store=>{
  const user=c.requireAuth(req,store);
  requireSameOrigin(req,url,c.siteOrigin);
  const targetId=decodePathParam(match[1],'作者编号无效');
  const target=findCreator(store,targetId),following=req.method==='POST';
  const notify=following&&target&&!followedCommunityAuthorIds(store,user.id).has(target.id);
  const createdAt=new Date().toISOString();
  const result=setFollow(store,user,targetId,following,createdAt);
  if(notify)notifyCommunityInteraction(store,{type:'community_follow',actorId:user.id,recipientId:target.id,createdAt});
  return result;
 });
 c.sendJson(res,200,result,{'cache-control':'no-store'});
 return true;
}
