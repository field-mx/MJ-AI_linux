import {isActiveCreator} from '../domain/creator-profile.mjs';
import {invalid} from '../domain/task-category.mjs';
import {commentTarget, workDiscussion, addWorkComment, likeWorkComment, removeWorkComment} from '../domain/work-comments.mjs';
import {createBoundedWindowLimiter, decodePathParam, requireSameOrigin} from '../security/http-guard.mjs';
import {readCommunityJson} from './community-authoring.mjs';

const path = /^\/api\/public\/works\/([^/]+)\/comments(?:\/([^/]+)(\/like)?)?$/;
const posting = createBoundedWindowLimiter({windowMs:60_000,maxAttempts:30});
const reactions = createBoundedWindowLimiter({windowMs:60_000,maxAttempts:120});

export async function handleWorkComments(req, res, url, ctx) {
  const match = path.exec(url.pathname);
  if (!match) return false;
  const send = (status,data,extra) => {
    ctx.sendJson(res,status,data,{'cache-control':'private, no-store','x-content-type-options':'nosniff',...extra});
    return true;
  };
  const [,rawKey,commentId,like] = match;
  const allow = !commentId ? ['GET','POST'] : like ? ['POST','DELETE'] : ['DELETE'];
  if (!allow.includes(req.method)) return send(405,{error:'不支持该操作'},{allow:allow.join(', ')});
  try {
    const key = decodePathParam(rawKey,'作品编号无效');
    if (req.method === 'GET') {
      const store = ctx.readStore();
      const target = commentTarget(store,key,ctx.easyWriteAuthorId);
      return send(200, workDiscussion(store,target,ctx.sessionUser(req,store),url.searchParams.get('sort') ?? 'hot'));
    }

    requireSameOrigin(req,url,ctx.siteOrigin,{requireJson:!commentId});
    const input = commentId ? null : await readCommunityJson(req,16 * 1024);
    const result = ctx.mutateBusinessStore(store => {
      const actor = ctx.requireAuth(req,store);
      if (!isActiveCreator(actor)) throw invalid('请使用正式账号参与讨论',403);
      const limiter = commentId ? reactions : posting;
      const quota = limiter.check(actor.id);
      if (!quota.allowed) {
        throw Object.assign(invalid('操作过于频繁，请稍后再试',429),{headers:{'retry-after':String(quota.retryAfterSeconds)}});
      }
      limiter.hit(actor.id);
      const target = commentTarget(store,key,ctx.easyWriteAuthorId);
      if (!commentId) return addWorkComment(store,target,actor,input);
      if (like) return likeWorkComment(store,target,actor,commentId,req.method === 'POST');
      return removeWorkComment(store,target,actor,commentId);
    });
    return send(commentId ? 200 : 201, result);
  } catch (error) {
    if ([400,401,403,404,413,415,429].includes(error.status)) {
      return send(error.status, {error:error.message}, error.headers);
    }
    return send(503, {error:'作品评论暂时无法加载，请稍后重试'});
  }
}
