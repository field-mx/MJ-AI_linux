import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { startTestServer } from '../helpers/test-server.mjs';
import { newCommunityDraft, prepareCommunityEditorPublication } from '../../src/modules/community-drafts.js';
import { validateCommunityPayload } from '../../src/modules/community-data.js';

function makeUser(id, email, password, extras = {}) {
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, salt, 64).toString('hex');
  return {
    id,
    email,
    name: extras.name || id,
    company: '测试机构',
    role: 'member',
    memberType: 'publisher',
    passwordSalt: salt,
    passwordHash,
    publicKey: null,
    isAdmin: Boolean(extras.isAdmin),
    isDemo: false,
    emailVerifiedAt: extras.emailVerifiedAt || null,
    createdAt: '2026-11-01T00:00:00Z'
  };
}

function fixtureBusiness() {
  return {
    users: [
      makeUser('author-1', 'author1@example.test', 'Pass123456!', { name: '作者一号' }),
      makeUser('user-2', 'user2@example.test', 'Pass123456!', { name: '读者二号' }),
      makeUser('user-3', 'user3@example.test', 'Pass123456!', { name: '路人三号' }),
      makeUser('admin-1', 'admin1@example.test', 'AdminPass123!', {
        name: '管理员',
        isAdmin: true,
        emailVerifiedAt: '2026-11-01T00:00:00Z'
      })
    ],
    demands: [],
    sellers: [],
    rooms: [],
    messages: [],
    orders: [],
    portfolios: []
  };
}

async function login(s, email, password) {
  const r = await fetch(s.baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: s.baseUrl },
    body: JSON.stringify({ email, password })
  });
  assert.equal(r.status, 200);
  return r.headers.getSetCookie().find((x) => x.startsWith('mijie_session=')).split(';')[0];
}

test('v0.19 Milestone 1: tags, likes, bookmarks, sort/tag filtering, reply & post deletion', async (t) => {
  const s = await startTestServer({ businessFixture: fixtureBusiness() });
  t.after(s.stop);

  const cAuthor = await login(s, 'author1@example.test', 'Pass123456!');
  const cUser2 = await login(s, 'user2@example.test', 'Pass123456!');
  const cUser3 = await login(s, 'user3@example.test', 'Pass123456!');
  const cAdmin = await login(s, 'admin1@example.test', 'AdminPass123!');

  const req = (path, method, body, cookie, origin = s.baseUrl) =>
    fetch(s.baseUrl + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(origin ? { origin } : {}),
        ...(cookie ? { cookie } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });

  // 1. Publish two posts with tags
  const postAId = 'post_xhs_alpha_0001';
  const postBId = 'post_xhs_beta_0002';
  const rPostA = await req(
    `/api/me/community/posts/${postAId}`,
    'PUT',
    {
      actorId: 'author-1',
      requestId: 'req_post_alpha_0001',
      expectedVersion: 0,
      title: 'DeepSeek R1 本地部署实测体验',
      body: '分享本地部署的显存占用与速度表现。',
      topic: 'practice',
      tags: ['#DeepSeek', '模型评测', 'deepseek'],
      imageIds: [],
      status: 'published'
    },
    cAuthor
  );
  assert.equal(rPostA.status, 200);
  const postA = (await rPostA.json()).item;
  assert.deepEqual(postA.tags, ['DeepSeek', '模型评测']);

  const rPostB = await req(
    `/api/me/community/posts/${postBId}`,
    'PUT',
    {
      actorId: 'author-1',
      requestId: 'req_post_beta_0002',
      expectedVersion: 0,
      title: 'Agent 实战工作流拆分',
      body: '多智能体协作的提示词技巧。',
      topic: 'tools',
      tags: ['Agent实战', 'Prompt技巧'],
      imageIds: [],
      status: 'published'
    },
    cAuthor
  );
  assert.equal(rPostB.status, 200);

  // Tag filter & search
  const tagRes = await (await req('/api/public/community/posts?tag=deepseek', 'GET')).json();
  assert.equal(tagRes.total, 1);
  assert.equal(tagRes.items[0].id, postAId);

  // 2. Unauthenticated & cross-site origin checks on interactions
  assert.equal((await req(`/api/me/community/posts/${postAId}/like`, 'PUT', { liked: true })).status, 401);
  assert.equal(
    (await req(`/api/me/community/posts/${postAId}/like`, 'PUT', { liked: true }, cUser2, 'https://evil.example')).status,
    403
  );

  // 3. Like & bookmark post A as user-2
  const likeA = await req(`/api/me/community/posts/${postAId}/like`, 'PUT', { liked: true }, cUser2);
  assert.equal(likeA.status, 200);
  assert.deepEqual(await likeA.json(), { liked: true, likeCount: 1 });

  const bmA = await req(`/api/me/community/posts/${postAId}/bookmark`, 'PUT', { bookmarked: true }, cUser2);
  assert.equal(bmA.status, 200);
  assert.deepEqual(await bmA.json(), { bookmarked: true, bookmarkCount: 1 });

  // sort=hot puts postA first, sort=bookmarked returns only postA for user-2 and empty for user-3
  const hotList = await (await req('/api/public/community/posts?sort=hot', 'GET', undefined, cUser2)).json();
  assert.equal(hotList.items[0].id, postAId);
  assert.equal(hotList.items[0].liked, true);
  assert.equal(hotList.items[0].bookmarked, true);

  const bmListUser2 = await (await req('/api/public/community/posts?sort=bookmarked', 'GET', undefined, cUser2)).json();
  assert.equal(bmListUser2.total, 1);
  const bmListGuest = await (await req('/api/public/community/posts?sort=bookmarked', 'GET')).json();
  assert.equal(bmListGuest.total, 0);

  // 4. Replies: root1 (user-2) -> child1 (author-1), plus leaf (user-3)
  const root1Id = 'reply_root_one_0001';
  const child1Id = 'reply_child_one_0002';
  const leafId = 'reply_leaf_one_0003';
  assert.equal(
    (
      await req(
        `/api/me/community/replies/${root1Id}`,
        'PUT',
        { actorId: 'user-2', requestId: 'req_reply_root_0001', expectedVersion: 0, postId: postAId, body: '一级评论测试', replyToId: null, status: 'published' },
        cUser2
      )
    ).status,
    200
  );
  assert.equal(
    (
      await req(
        `/api/me/community/replies/${child1Id}`,
        'PUT',
        { actorId: 'author-1', requestId: 'req_reply_child_0002', expectedVersion: 0, postId: postAId, body: '作者回复一级评论', replyToId: root1Id, status: 'published' },
        cAuthor
      )
    ).status,
    200
  );
  assert.equal(
    (
      await req(
        `/api/me/community/replies/${leafId}`,
        'PUT',
        { actorId: 'user-3', requestId: 'req_reply_leaf_0003', expectedVersion: 0, postId: postAId, body: '路人叶子评论', replyToId: null, status: 'published' },
        cUser3
      )
    ).status,
    200
  );

  // The notification shortcut reflects the recipient's own state on re-read.
  const commentNotice = async () => {
    const res = await req('/api/me/community/notifications?category=comments', 'GET', undefined, cUser2);
    assert.equal(res.status, 200);
    return (await res.json()).items.find(n => n.replyId === child1Id);
  };
  const initial = await commentNotice();
  assert.equal(initial.liked, false);
  assert.equal(initial.likeCount, 0);

  // Like a reply
  const likeReply = await req(`/api/me/community/replies/${child1Id}/like`, 'PUT', { liked: true }, cUser2);
  assert.equal(likeReply.status, 200);
  assert.deepEqual(await likeReply.json(), { liked: true, likeCount: 1 });
  const confirmed = await commentNotice();
  assert.equal(confirmed.liked, true);
  assert.equal(confirmed.likeCount, 1);
  assert.equal(confirmed.readAt, initial.readAt);

  // 5. Delete permission matrix on replies
  // Unrelated user-3 cannot delete user-2's reply
  assert.equal((await req(`/api/me/community/replies/${root1Id}`, 'DELETE', {}, cUser3)).status, 403);

  // Post author CAN delete user-3's leaf reply -> leaf disappears completely & commentCount drops from 3 to 2
  const delLeaf = await req(`/api/me/community/replies/${leafId}`, 'DELETE', {}, cAuthor);
  assert.equal(delLeaf.status, 200);
  assert.equal((await delLeaf.json()).commentCount, 2);

  // User-2 deletes own root1 which still has visible child1 -> root1 stays as sanitized placeholder, child1 remains visible, commentCount drops to 1
  const delRoot = await req(`/api/me/community/replies/${root1Id}`, 'DELETE', {}, cUser2);
  assert.equal(delRoot.status, 200);
  assert.equal((await delRoot.json()).commentCount, 1);

  const disc = await (await req(`/api/public/community/posts/${postAId}/discussion?threaded=1`, 'GET', undefined, cAuthor)).json();
  assert.equal(disc.replies.commentCount, 1);
  assert.equal(disc.replies.items.length, 1);
  assert.equal(disc.replies.items[0].deleted, true);
  assert.equal(disc.replies.items[0].body, '该评论已删除');
  assert.equal(disc.replies.threads[0].items.length, 1);
  assert.equal(disc.replies.threads[0].items[0].id, child1Id);

  // Unlike / unbookmark & sort=hot + onlyAuthor=1 & admin reply deletion & cross-origin 403 & deleted 404
  const unlikeRes = await req(`/api/me/community/posts/${postBId}/like`, 'PUT', { liked: false }, cUser2);
  assert.equal(unlikeRes.status, 200);
  assert.deepEqual(await unlikeRes.json(), { liked: false, likeCount: 0 });
  const unbookmarkRes = await req(`/api/me/community/posts/${postBId}/bookmark`, 'PUT', { bookmarked: false }, cUser2);
  assert.equal(unbookmarkRes.status, 200);
  assert.deepEqual(await unbookmarkRes.json(), { bookmarked: false, bookmarkCount: 0 });

  const discHotAuthor = await (await req(`/api/public/community/posts/${postAId}/discussion?threaded=1&sort=hot&onlyAuthor=1`, 'GET', undefined, cAuthor)).json();
  assert.equal(discHotAuthor.replies.commentCount, 1);

  const foreignDelete = await req(`/api/me/community/posts/${postAId}`, 'DELETE', {}, cAuthor, 'https://evil.example');
  assert.equal(foreignDelete.status, 403);

  const adminDelReply = await req(`/api/me/community/replies/${child1Id}`, 'DELETE', {}, cAdmin);
  assert.equal(adminDelReply.status, 200);
  assert.equal((await req(`/api/me/community/replies/${child1Id}`, 'GET', undefined, cAuthor)).status, 404);

  // 6. Delete permission matrix on posts
  assert.equal((await req(`/api/me/community/posts/${postAId}`, 'DELETE', {}, cUser2)).status, 403);
  assert.equal((await req(`/api/me/community/posts/${postAId}`, 'DELETE', {}, cAuthor)).status, 200);
  assert.equal((await req(`/api/public/community/posts/${postAId}`, 'GET')).status, 404);
  assert.equal((await req(`/api/me/community/posts/${postAId}`, 'GET', undefined, cAuthor)).status, 404);

  // Admin can delete postB
  assert.equal((await req(`/api/me/community/posts/${postBId}`, 'DELETE', {}, cAdmin)).status, 200);
  assert.equal((await req(`/api/public/community/posts/${postBId}`, 'GET')).status, 404);
});

test('求助帖可发布和读取，公开频道独立筛选并保留旧 AI提问 帖子', async t => {
  const legacyId = 'community_legacy_question';
  const legacyPost = {id:legacyId,authorId:'author-1',topic:'question',status:'published',visibility:'public',
    title:'之前的 AI 提问',body:'旧频道原有内容。',version:1,publishedAt:'2026-11-01T10:00:00Z',updatedAt:'2026-11-01T10:00:00Z'};
  const s = await startTestServer({businessFixture:{...fixtureBusiness(),communityPosts:[legacyPost]}});
  t.after(s.stop);
  const cookie = await login(s,'author1@example.test','Pass123456!');
  const id = 'community_help_post';
  const draft = {...newCommunityDraft('author-1',id),title:'求助工作流',body:'遇到导入问题，想请教处理方法。',topic:'help'};
  const saved = await fetch(s.baseUrl+'/api/me/community/posts/'+id,{
    method:'PUT',
    headers:{'content-type':'application/json',origin:s.baseUrl,cookie},
    body:JSON.stringify(prepareCommunityEditorPublication(draft).payload)
  });
  assert.equal(saved.status,200,await saved.clone().text());
  assert.equal((await saved.json()).item.topic,'help');

  const postsUrl = s.baseUrl+'/api/public/community/posts';
  for (const [topic,postId,name] of [['help',id,'求助帖'],['question',legacyId,'AI提问']]) {
    const response = await fetch(postsUrl+'?topic='+topic);
    assert.equal(response.status,200);
    const feed = validateCommunityPayload(await response.json());
    assert.deepEqual(feed.items.map(post => [post.id,post.topicName]),[[postId,name]]);
    assert.deepEqual(feed.topics.slice(3,5),[{id:'question',name:'AI提问'},{id:'help',name:'求助帖'}]);
  }
  const response = await fetch(postsUrl+'/'+id);
  assert.equal(response.status,200);
  const detail = validateCommunityPayload(await response.json(),{detail:true,postId:id});
  assert.equal(detail.item.topicName,'求助帖');
});
