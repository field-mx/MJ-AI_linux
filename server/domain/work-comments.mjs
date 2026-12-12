import {randomUUID} from 'node:crypto';
import {invalid} from './task-category.mjs';
import {communityAvatarUrl} from './community.mjs';
import {isActiveCreator} from './creator-profile.mjs';
import {isPublicWork, isWorkAdmin, resolvePublishedWork} from './works.mjs';

export function commentTarget(store, key, easyWriteAuthorId) {
  if (key === 'easywrite') return {workId:key, authorId:easyWriteAuthorId()};
  const work = resolvePublishedWork(store, key);
  if (!work || !isActiveCreator(store.users.find(u => u.id === work.authorId))) {
    throw invalid('作品不存在或未公开', 404);
  }
  return {workId:work.id, authorId:work.authorId};
}

// The input avatar is private to its owner until they publish a work or comment.
export function hasWorkAvatar(store, id, viewer) {
  const user = store.users.find(u => u.id === id);
  if (!isActiveCreator(user) || !communityAvatarUrl(user)) return false;
  if (viewer?.id === id) return true;
  const active = new Set(store.users.filter(isActiveCreator).map(u => u.id));
  const visible = new Set(['easywrite']);
  for (const work of store.creatorWorks || []) {
    if (!isPublicWork(work) || !active.has(work.authorId)) continue;
    if (work.authorId === id) return true;
    visible.add(work.id);
  }
  return (store.workComments || []).some(c => c.authorId === id && !c.deletedAt && visible.has(c.workId));
}

function identity(user) {
  return isActiveCreator(user)
    ? {id:user.id, name:String(user.name || '用户').slice(0, 80), avatarUrl:communityAvatarUrl(user)}
    : null;
}

function canRemove(comment, target, viewer) {
  return Boolean(viewer && !comment.deletedAt &&
    (viewer.id === comment.authorId || viewer.id === target.authorId || isWorkAdmin(viewer)));
}

function project(row, target, viewer, users, likes) {
  const author = row.deletedAt ? null : users.get(row.authorId);
  return {
    id:row.id, workId:row.workId, parentId:row.parentId, rootId:row.rootId,
    body:row.deletedAt ? '' : row.body, createdAt:row.createdAt, deletedAt:row.deletedAt,
    author:author || null, isWorkAuthor:Boolean(author && author.id === target.authorId),
    replyToAuthor:row.deletedAt ? null : users.get(row.replyToUserId) || null,
    likeCount:likes?.size || 0, liked:Boolean(viewer && likes?.has(viewer.id)),
    canDelete:canRemove(row, target, viewer), replies:[], replyCount:0
  };
}

export function workDiscussion(store, target, actor, sort = 'hot') {
  if (sort !== 'hot' && sort !== 'newest') throw invalid('排序方式无效');
  const viewer = isActiveCreator(actor) ? actor : null;
  const rows = (store.workComments || []).filter(row => row.workId === target.workId);
  if (!rows.length) return {workId:target.workId, sort, total:0, viewer:identity(viewer), items:[]};
  const authors = new Set(rows.filter(row => !row.deletedAt).map(row => row.authorId));
  const users = new Map();
  for (const user of store.users) {
    if (authors.has(user.id)) users.set(user.id, identity(user));
  }
  const likes = new Map();
  for (const reaction of store.workCommentLikes || []) {
    if (reaction.workId !== target.workId) continue;
    if (!likes.has(reaction.commentId)) likes.set(reaction.commentId, new Set());
    likes.get(reaction.commentId).add(reaction.userId);
  }
  const byId = new Map(rows.map(row => [row.id, project(row, target, viewer, users, likes.get(row.id))]));
  const items = [];
  let total = 0;
  for (const row of byId.values()) {
    if (!row.deletedAt) total++;
    if (!row.parentId) items.push(row);
    else {
      const parent = byId.get(row.parentId);
      if (parent.deletedAt) row.replyToAuthor = null;
      parent.replies.push(row);
    }
  }
  // Count all live descendants, including those below deleted ancestors.
  function countReplies(node) {
    node.replies.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const child of node.replies) node.replyCount += countReplies(child);
    return node.replyCount + Number(!node.deletedAt);
  }
  items.forEach(countReplies);
  items.sort((a,b) => (sort === 'hot' && (b.likeCount-a.likeCount || b.replyCount-a.replyCount))
    || b.createdAt.localeCompare(a.createdAt));
  return {workId:target.workId, sort, total, viewer:identity(viewer), items};
}

function activeComment(store, target, id) {
  const row = store.workComments?.find(row => row.id === id && row.workId === target.workId);
  if (!row || row.deletedAt) throw invalid('评论不存在或已删除', 404);
  return row;
}

function countLive(store, target) {
  return store.workComments.reduce((n, row) => n + Number(row.workId === target.workId && !row.deletedAt), 0);
}

export function addWorkComment(store, target, actor, input) {
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  if (Object.keys(input).some(key => !['body', 'parentId'].includes(key))
      || !body || [...body].length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body)) {
    throw invalid('评论需要 1 至 1000 个字');
  }
  let parent = null;
  if (input.parentId != null) {
    if (typeof input.parentId !== 'string' || !input.parentId) throw invalid('回复对象无效');
    parent = activeComment(store, target, input.parentId);
    // Bound JSON response depth independently of the visual indentation limit.
    const parents = new Map(store.workComments.map(row => [row.id,row.parentId]));
    let depth = 0;
    for (let id = parent.id; id; id = parents.get(id)) {
      if (++depth >= 128) throw invalid('这条讨论层级较多，请另发一条评论');
    }
  }
  const id = randomUUID();
  const row = {id, workId:target.workId, parentId:parent?.id || null,
    rootId:parent?.rootId || id, replyToUserId:parent?.authorId || null, authorId:actor.id,
    body, createdAt:new Date().toISOString(), deletedAt:null};
  (store.workComments ??= []).push(row);
  const users = new Map([[actor.id,identity(actor)]]);
  if (parent) users.set(parent.authorId,identity(store.users.find(user => user.id === parent.authorId)));
  return {comment:project(row, target, actor, users), total:countLive(store, target)};
}

export function likeWorkComment(store, target, actor, commentId, liked) {
  activeComment(store, target, commentId);
  const likes = store.workCommentLikes ??= [];
  const index = likes.findIndex(l => l.commentId === commentId && l.userId === actor.id);
  if (liked && index < 0) likes.push({id:randomUUID(), workId:target.workId, commentId, userId:actor.id});
  if (!liked && index >= 0) likes.splice(index, 1);
  return {liked, likeCount:likes.filter(l => l.commentId === commentId).length};
}

export function removeWorkComment(store, target, actor, id) {
  const row = activeComment(store, target, id);
  if (!canRemove(row, target, actor)) throw invalid('没有删除这条评论的权限', 403);
  row.body = '';
  row.deletedAt = new Date().toISOString();
  store.workCommentLikes = (store.workCommentLikes || []).filter(l => l.commentId !== id);
  // Prior deletions have already removed empty branches. Only this path can now be empty.
  const branch = store.workComments.filter(c => c.workId === target.workId && c.rootId === row.rootId);
  const byId = new Map(branch.map(c => [c.id,c]));
  const children = new Map();
  for (const c of branch) children.set(c.parentId, (children.get(c.parentId) || 0) + 1);
  const empty = new Set();
  for (let c = row; c?.deletedAt && !children.get(c.id); c = byId.get(c.parentId)) {
    empty.add(c.id);
    children.set(c.parentId, children.get(c.parentId) - 1);
  }
  if (empty.size) store.workComments = store.workComments.filter(c => !empty.has(c.id));
  return {deleted:true, total:countLive(store, target)};
}
