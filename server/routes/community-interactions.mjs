import {
  publicCommunityPost,
  communityLikeStats,
  communityBookmarkStats
} from '../domain/community.mjs';
import { awardLike } from '../domain/points.mjs';
import { notifyCommunityInteraction } from '../domain/community-discussion.mjs';
import { publicCommunityReply } from '../domain/community-discussion-public.mjs';
import { communityError, enabledCommunityActor } from '../domain/community-authoring.mjs';
import { readCommunityJson, requireCommunitySameOrigin } from './community-authoring.mjs';

const VALID_ID = /^[a-zA-Z0-9_-]{1,80}$/;

function decodeId(raw) {
  let value;
  try {
    value = decodeURIComponent(raw);
  } catch {
    throw communityError('社区标识编码无效。', 404);
  }
  if (!VALID_ID.test(value)) throw communityError('社区标识无效。', 404);
  return value;
}

export async function handleCommunityInteractions(req, res, url, c) {
  const path = url.pathname;
  const postLikeMatch = /^\/api\/me\/community\/posts\/([^/]+)\/like$/.exec(path);
  const postBookmarkMatch = /^\/api\/me\/community\/posts\/([^/]+)\/bookmark$/.exec(path);
  const replyLikeMatch = /^\/api\/me\/community\/replies\/([^/]+)\/like$/.exec(path);
  if (!postLikeMatch && !postBookmarkMatch && !replyLikeMatch) return false;

  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  const send = (status, body, extra = {}) => {
    c.sendJson(res, status, body, { ...headers, ...extra });
    return true;
  };

  if (req.method !== 'PUT') {
    return send(405, { error: '请使用 PUT 操作点赞或收藏。' }, { allow: 'PUT' });
  }

  try {
    requireCommunitySameOrigin(req, url, c);
    const body = await readCommunityJson(req, 1024);
    const now = new Date().toISOString();

    if (postLikeMatch) {
      const postId = decodeId(postLikeMatch[1]);
      if (typeof body.liked !== 'boolean') throw communityError('点赞参数 liked 必须为布尔值。', 400);
      const result = c.mutateBusinessStore((store) => {
        const actor = c.requireAuth(req, store);
        enabledCommunityActor(store, actor.id);
        const { item: post } = publicCommunityPost(store, postId, actor.id);
        const rows = Array.isArray(store.communityLikes) ? store.communityLikes : [];
        const likeId = `${actor.id}:post:${postId}`;
        const filtered = rows.filter(row => row && !(row.actorId === actor.id &&
          row.targetType === 'post' && row.targetId === postId));
        const alreadyLiked = filtered.length !== rows.length;
        if (body.liked) {
          filtered.push({
            id: likeId,
            actorId: actor.id,
            targetType: 'post',
            targetId: postId,
            postId,
            createdAt: now
          });
        }
        store.communityLikes = filtered;
        if (body.liked && !alreadyLiked) {
          awardLike(store, 'post', postId, post.author.id, actor.id, now);
          notifyCommunityInteraction(store, {type: 'community_post_like', actorId: actor.id,
            recipientId: post.author.id, postId, createdAt: now});
        }
        const stats = communityLikeStats(store, actor.id);
        return { liked: body.liked, likeCount: stats.postCounts.get(postId) || 0 };
      });
      return send(200, result);
    }

    if (postBookmarkMatch) {
      const postId = decodeId(postBookmarkMatch[1]);
      if (typeof body.bookmarked !== 'boolean') throw communityError('收藏参数 bookmarked 必须为布尔值。', 400);
      const result = c.mutateBusinessStore((store) => {
        const actor = c.requireAuth(req, store);
        enabledCommunityActor(store, actor.id);
        publicCommunityPost(store, postId, actor.id);
        const rows = Array.isArray(store.communityBookmarks) ? store.communityBookmarks : [];
        const bmId = `${actor.id}:${postId}`;
        const filtered = rows.filter((x) => x && x.id !== bmId);
        if (body.bookmarked) {
          filtered.push({
            id: bmId,
            actorId: actor.id,
            postId,
            createdAt: now
          });
        }
        store.communityBookmarks = filtered;
        const stats = communityBookmarkStats(store, actor.id);
        return { bookmarked: body.bookmarked, bookmarkCount: stats.counts.get(postId) || 0 };
      });
      return send(200, result);
    }

    const replyId = decodeId(replyLikeMatch[1]);
    if (typeof body.liked !== 'boolean') throw communityError('点赞参数 liked 必须为布尔值。', 400);
    const result = c.mutateBusinessStore((store) => {
      const actor = c.requireAuth(req, store);
      enabledCommunityActor(store, actor.id);
      const replyRow = (Array.isArray(store.communityReplies) ? store.communityReplies : []).find((r) => r && r.id === replyId);
      if (!replyRow || replyRow.deletedAt || replyRow.moderationHidden || replyRow.status !== 'published') {
        throw communityError('评论不存在或已删除。', 404);
      }
      const { item: reply } = publicCommunityReply(store, replyRow.postId, replyId, actor.id);
      const rows = Array.isArray(store.communityLikes) ? store.communityLikes : [];
      const likeId = `${actor.id}:reply:${replyId}`;
      const filtered = rows.filter((x) => x && x.id !== likeId);
      if (body.liked) {
        filtered.push({
          id: likeId,
          actorId: actor.id,
          targetType: 'reply',
          targetId: replyId,
          postId: replyRow.postId,
          createdAt: now
        });
      }
      store.communityLikes = filtered;
      if (body.liked && !rows.some(row => row?.id === likeId)) {
        notifyCommunityInteraction(store, {type: 'community_reply_like', actorId: actor.id,
          recipientId: reply.author.id, postId: replyRow.postId, replyId, createdAt: now});
      }
      const stats = communityLikeStats(store, actor.id);
      return { liked: body.liked, likeCount: stats.replyCounts.get(replyId) || 0 };
    });
    return send(200, result);
  } catch (error) {
    const status = [400, 401, 403, 404, 405, 409, 413, 415, 429].includes(error.status) ? error.status : 503;
    return send(status, { error: status === 503 ? '社区互动暂时无法完成，请稍后重试。' : error.message });
  }
}
