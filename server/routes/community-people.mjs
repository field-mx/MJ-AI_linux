import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasWorkAvatar } from '../domain/work-comments.mjs';
import { publicCommunityAuthors } from '../domain/community.mjs';
import { followedCommunityAuthorIds, isFollowing, removeFollow } from '../domain/follows.mjs';
import { notifyCommunityInteraction } from '../domain/community-discussion.mjs';
import { publicCommunityReply } from '../domain/community-discussion-public.mjs';
import { hasPublicArticleAuthorAvatar } from '../domain/article-interactions.mjs';
import { communityError, enabledCommunityActor } from '../domain/community-authoring.mjs';
import { readCommunityJson, requireCommunitySameOrigin } from './community-authoring.mjs';

const avatarPath = /^\/api\/public\/community\/avatars\/([A-Za-z0-9-]{1,64})$/;
const followsPath = /^\/api\/me\/community\/follows(?:\/([A-Za-z0-9_-]{1,80}))?$/;
const limit = 100;

function visibleAvatar(store, id) {
  if (publicCommunityAuthors(store).get(id)?.avatarUrl) return true;
  for (const reply of store.communityReplies || []) {
    if (reply.authorId !== id || reply.status !== 'published' || reply.moderationHidden) continue;
    try {
      if (publicCommunityReply(store, reply.postId, reply.id).item.author.avatarUrl) return true;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  return false;
}

function avatarBytes(directory, id) {
  try {
    const path = join(directory, id + '.jpg');
    const info = lstatSync(path);
    if (!info.isFile() || info.size > 2 * 1024 * 1024) return null;
    const bytes = readFileSync(path);
    if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return { bytes, type: 'image/jpeg' };
    if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { bytes, type: 'image/png' };
    if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return { bytes, type: 'image/webp' };
  } catch { /* A user can remove an avatar while it is being read. */ }
  return null;
}

function followRows(store) {
  const rows = store.communityFollows ?? [];
  if (!Array.isArray(rows)) throw communityError('关注列表暂不可用。', 503);
  return rows;
}

export async function handleCommunityPeople(req, res, url, ctx) {
  const avatar = avatarPath.exec(url.pathname);
  const follows = followsPath.exec(url.pathname);
  if (!avatar && !follows) return false;

  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  const send = (status, body, extra) => {
    ctx.sendJson(res, status, body, { ...headers, ...extra });
    return true;
  };

  try {
    if (avatar) {
      if (req.method !== 'GET') return send(405, { error: '仅支持读取头像。' }, { allow: 'GET' });
      const id = avatar[1];
      const store = ctx.readStore();
      const articleAuthor = () => store.articleComments?.some(row => row.authorId === id && !row.deleted)
        && hasPublicArticleAuthorAvatar(store, ctx.readContent(), id);
      const image = (ctx.easyWriteAuthorAvatar?.(store, id) || visibleAvatar(store, id) || articleAuthor()
        || hasWorkAvatar(store, id, ctx.sessionUser?.(req, store)))
        && avatarBytes(ctx.avatarsDir, id);
      if (!image) return send(404, { error: '头像暂不可用。' });
      res.writeHead(200, { ...headers, 'content-type': image.type, 'content-length': image.bytes.length });
      res.end(image.bytes);
      return true;
    }

    const target = follows[1];
    if (!target && req.method === 'GET') {
      const store = ctx.readStore();
      const actor = enabledCommunityActor(store, ctx.requireAuth(req, store).id);
      const authors = publicCommunityAuthors(store);
      followRows(store);
      const items = [...followedCommunityAuthorIds(store, actor.id)]
        .map(id => authors.get(id)).filter(Boolean).slice(0, limit)
        .map(({ id, name, avatarUrl }) => ({ id, name, avatarUrl }));
      return send(200, { items, limit });
    }

    if (!target || req.method !== 'PUT') return send(405, { error: '不支持的关注操作。' }, { allow: target ? 'PUT' : 'GET' });
    requireCommunitySameOrigin(req, url, ctx);
    const body = await readCommunityJson(req, 1024);
    if (Object.keys(body).length !== 1 || typeof body.following !== 'boolean') return send(400, { error: '关注状态无效。' });
    const result = ctx.mutateBusinessStore(store => {
      const actor = enabledCommunityActor(store, ctx.requireAuth(req, store).id);
      if (actor.id === target) throw communityError('不能关注自己。', 400);
      const rows = followRows(store);
      const existing = rows.some(row => row?.actorId === actor.id && row?.targetId === target);
      const currentFollow = !existing && isFollowing(store, actor.id, target) && publicCommunityAuthors(store).has(target);
      if (body.following && !existing && !currentFollow) {
        if (!publicCommunityAuthors(store).has(target)) throw communityError('作者目前不可关注。', 404);
        if (rows.filter(row => row.actorId === actor.id).length >= limit) throw communityError('关注列表已满，请先取消部分关注。', 409);
        store.communityFollows = [...rows, { id: actor.id + ":" + target, actorId: actor.id, targetId: target }];
        notifyCommunityInteraction(store, {type: 'community_follow', actorId: actor.id,
          recipientId: target, createdAt: new Date().toISOString()});
      } else if (!body.following && (existing || currentFollow)) {
        removeFollow(store, actor.id, target);
      }
      return { following: body.following };
    });
    return send(200, result);
  } catch (error) {
    const status = [400, 401, 403, 404, 409, 413, 415].includes(error.status) ? error.status : 503;
    return send(status, { error: status === 503 ? '社区资料暂不可用，请稍后重试。' : error.message });
  }
}
