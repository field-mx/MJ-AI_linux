import {
  articleInteractionStatus,createArticleComment,deleteArticleComment,ownArticleBookmarks,publicArticleInteractions,
  requireInteractiveArticle,setArticleBookmark,setArticleCommentLike,setArticleLike
} from '../domain/article-interactions.mjs';
import {communityError,enabledCommunityActor} from '../domain/community-authoring.mjs';
import {createBoundedWindowLimiter,decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';
import {readCommunityJson} from './community-authoring.mjs';

const limiter=createBoundedWindowLimiter({windowMs:600_000,maxAttempts:120});
const writeLimits=16*1024;
const publicPath=/^\/api\/public\/news\/([^/]+)\/interactions$/;
const articleReactionPath=/^\/api\/me\/news\/([^/]+)\/(like|bookmark)$/;
const commentsPath=/^\/api\/me\/news\/([^/]+)\/comments$/;
const commentPath=/^\/api\/me\/news\/([^/]+)\/comments\/([^/]+)(\/like)?$/;
const ownBookmarksPath='/api/me/news/bookmarks';
const commentIdPattern=/^[a-zA-Z0-9_-]{1,80}$/;

function limitArticleWrite(actorId){
  const quota=limiter.check(actorId);
  if(!quota.allowed){
    const error=communityError('资讯操作过于频繁，请稍后再试。',429);
    error.headers={'retry-after':String(quota.retryAfterSeconds)};
    throw error;
  }
  limiter.hit(actorId);
}

export async function handleArticleInteractions(req,res,url,c){
  const path=url.pathname;
  const interaction=publicPath.exec(path),articleReaction=articleReactionPath.exec(path);
  const comments=commentsPath.exec(path),comment=commentPath.exec(path);
  const ownBookmarks=path===ownBookmarksPath;
  const match=interaction||articleReaction||comments||comment;
  if(!ownBookmarks&&!match)return false;

  const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
  const send=(status,body,extra)=>{
    c.sendJson(res,status,body,{...headers,...extra});
    return true;
  };
  const methods=interaction||ownBookmarks?['GET']:comments?['POST']:comment&&!comment[3]?['DELETE']:['POST','DELETE'];
  if(!methods.includes(req.method))return send(405,{error:'不支持的资讯操作。'},{allow:methods.join(', ')});

  try{
    if(ownBookmarks){
      const store=c.readStore();
      const actor=c.requireAuth(req,store);
      return send(200,ownArticleBookmarks(store,actor.id,Object.fromEntries(url.searchParams)));
    }
    const articleId=decodePathParam(match[1],'资讯编号无效。');
    if(interaction){
      requireInteractiveArticle(c.readContent(),articleId);
      const store=c.readStore();
      const viewer=c.sessionUser(req,store);
      return send(200,publicArticleInteractions(store,articleId,viewer&&!viewer.disabledAt&&!viewer.isDemo?viewer.id:null));
    }

    requireSameOrigin(req,url,c.siteOrigin,{requireJson:Boolean(comments),message:'资讯操作需要来自本站。'});
    const commentId=comment?decodePathParam(comment[2],'评论编号无效。'):null;
    if(comment&&!commentIdPattern.test(commentId))throw communityError('评论编号无效。');
    const input=comments?await readCommunityJson(req,writeLimits):null;
    const at=new Date().toISOString();
    const result=c.mutateBusinessStore(store=>{
      const actor=enabledCommunityActor(store,c.requireAuth(req,store).id);
      limitArticleWrite(actor.id);
      const content=c.readContent();
      const selected=req.method==='POST';
      if(articleReaction?.[2]==='bookmark'){
        const legacy=selected&&url.search==='?legacy=1';
        if(url.search&&!legacy)throw communityError('资讯收藏请求参数无效。');
        if(selected)requireInteractiveArticle(content,articleId);
        const publicArticle=selected||articleInteractionStatus(content,articleId)===200;
        return setArticleBookmark(store,articleId,actor.id,selected,at,{legacy,publicArticle});
      }
      requireInteractiveArticle(content,articleId);
      if(articleReaction)return setArticleLike(store,articleId,actor.id,selected,at);
      if(comments)return createArticleComment(store,articleId,actor,input,req.headers['idempotency-key'],at);
      if(comment[3])return setArticleCommentLike(store,articleId,commentId,actor.id,selected,at);
      return deleteArticleComment(store,articleId,commentId,actor.id);
    });
    return send(comments&&!result.replayed?201:200,result);
  }catch(error){
    const status=[400,401,403,404,409,413,415,429].includes(error.status)?error.status:503;
    return send(status,{error:status===503?'资讯互动暂时无法完成，请稍后重试。':error.message},error.headers);
  }
}
