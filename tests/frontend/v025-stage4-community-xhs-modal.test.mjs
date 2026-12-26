import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicCommunityPost, publicCommunityPosts } from '../../server/domain/community.mjs';
import { publicCommunityDiscussion } from '../../server/domain/community-discussion-public.mjs';
import { saveCommunityPost } from '../../server/domain/community-authoring.mjs';
import { renderCommunity, renderCommunityPost, renderPost } from '../../src/pages/community.js';
import { renderPostEditor } from '../../src/pages/community-authoring.js';
import { renderReplies, renderReplyComposer } from '../../src/pages/community-discussion.js';
import { createCommunityDraftStore, newCommunityDraft, prepareCommunityEditorPublication, prepareCommunityPublication } from '../../src/modules/community-drafts.js';
import { prepareCommunityQuestion } from '../../src/modules/community-context.js';
import { parseRoute } from '../../src/modules/router.js';

const time = '2026-12-09T10:00:00Z';
const reference = {kind: 'model', id: 'legacy-model'};
const viewer = {id: 'reader', name: '读者', email: 'reader@example.test'};
const author = {id: 'author', name: '作者', email: 'author@example.test', phone: '13800000000', passwordHash: 'fixture-hash'};
const post = {id: 'stage4_test_post', authorId: author.id, topic: 'practice', status: 'published', visibility: 'public',
  title: '图文阅读', subtitle: '在本地复现', body: '第一段需要阅读。\n\n正文第二段。', tags: ['AI编程'], imageIds: [],
  version: 1, publishedAt: time, updatedAt: time};
const route = {view: 'post', id: post.id};
const makeReply = (id, owner = viewer) => ({id, postId: post.id, author: owner, body: '讨论 '+id, publishedAt: time, updatedAt: time, version: 1, replyTo: null});
const threads = [{id: 'r1', open: false, page: 1, pageSize: 8, total: 3, items: [makeReply('child1'), makeReply('child2'), makeReply('child3')]}];
const replies = {items: [makeReply('r1', author)], threads, page: 1, pageSize: 12, total: 1};
const image = id => ({id, url: '/api/public/community/media/'+id, width: 640, height: 320, alt: '搜索流程'});
const item = {...post, topicName: '经验分享', isTest: false, author: {...author, schoolId: 'custom', schoolName: '江海大学', following: true},
  images: [image('img1'), image('img2'), image('img3')], likeCount: 4, bookmarkCount: 2, commentCount: 4, liked: true};
const store = () => ({
  users: [author,viewer],
  communityPosts: [{...post}],
  creatorProfiles: [{userId: author.id, schoolId: 'custom', schoolName: '江海大学', privateField: 'profile-private'}],
  follows: [{followerId: viewer.id, targetUserId: author.id}]
});

test('社区列表移除独立搜索框，并保留顶栏搜索结果、筛选和清除入口', async () => {
  const payload = publicCommunityPosts(store());
  const html = await renderCommunity({view: 'community', q: '图文'}, {get: async () => payload});
  assert.doesNotMatch(html, /community-filters|搜索社区帖子/);
  assert.match(html, /“图文”的搜索结果/);
  assert.match(html, /清除搜索/);
  assert.match(html, /排序与帖子类型/);
  assert.match(html, /热门标签/);
});

test('发帖页允许使用曾经附带引用的本地草稿，编辑表单无引用读取', async () => {
  const draft = {...newCommunityDraft(viewer.id,post.id), title: '原稿', body: '保留正文', references: [reference]};
  const requests = [];
  const html = await renderPostEditor({view: 'post-edit', id: post.id, new: '1'}, {
    user: viewer,
    communityDrafts: {get: () => draft, save: () => ({draft, persisted: true})},
    get(path) {requests.push(path); throw Object.assign(Error('missing'), {status: 404});}
  });
  assert.deepEqual(requests, ['/api/me/community/posts/'+post.id]);
  assert.doesNotMatch(html, /可选：为问题附带公开资料|data-community-reference-items/);
  assert.match(html, /保留正文/);
  assert.match(html, /data-community-publish/);
  const {references: ignored, ...withoutReferences} = draft;
  assert.equal(Object.hasOwn(prepareCommunityPublication(withoutReferences).payload, 'references'), false);
  assert.deepEqual(prepareCommunityPublication({...draft,references: []}).payload.references, []);
  assert.deepEqual(prepareCommunityEditorPublication(draft).payload.references, []);
});

test('跨页明确带入资料保存到设备，发布时保留且可从发帖页移除', async () => {
  const selected = {kind: 'model', id: 'stage4-model'};
  const previous = {...newCommunityDraft(viewer.id,post.id), title: '原稿', body: '保留正文', references: [reference]};
  const persisted = new Map();
  const storage = {read: (key,fallback) => persisted.get(key) ?? fallback, write: (key,value) => {persisted.set(key,structuredClone(value)); return true;}};
  const draftStore = createCommunityDraftStore(storage);
  draftStore.save(viewer.id,previous);
  const c = {user: viewer, communityDrafts: draftStore, communitySelections: {get: () => ({postId: post.id})}};
  const {route: editRoute} = prepareCommunityQuestion(c,{references: [selected]});
  const reopened = createCommunityDraftStore(storage);
  const draft = reopened.get(viewer.id,post.id);
  assert.deepEqual(draft.references,[reference]);
  assert.deepEqual(draft.selectedReferences,[selected]);
  assert.deepEqual(prepareCommunityEditorPublication(draft).payload.references,[selected]);
  assert.deepEqual(prepareCommunityEditorPublication(draft,{status:'published',references:[reference]}).payload.references,[reference,selected]);
  assert.equal(Object.hasOwn(prepareCommunityEditorPublication({...draft,selectedReferences:[]},{status:'published',references:[reference]}).payload,'references'),false);
  const html = await renderPostEditor(editRoute,{...c,communityDrafts:reopened,
    get() {throw Object.assign(Error('missing'),{status:404});}
  });
  assert.match(html,/data-community-remove-selected-reference="model:stage4-model"/);
  assert.doesNotMatch(html,/data-community-reference-items|legacy-model/);
});

test('公开帖子编辑可保留已有引用，新增引用仍由服务器验证', () => {
  const db = store();
  db.communityPosts[0].references = [reference];
  const write = {actorId: author.id, requestId: 'stage4_edit_post_1', expectedVersion: 1, title: '在原帖上更新', status: 'published'};
  const rejectReference = () => {throw Object.assign(Error('missing'), {status: 404});};
  const result = saveCommunityPost(db, author.id, post.id, write, Date.parse(time), {resolveReference: rejectReference});
  assert.deepEqual(result.item.references, [reference]);
  assert.throws(() => saveCommunityPost(db, author.id, post.id, {
    ...write, requestId: 'stage4_edit_post_2', expectedVersion: 2, references: [reference]
  }, Date.parse(time), {resolveReference: rejectReference}), {status: 409});
});

test('帖子列表、详情和讨论只附带校徽数据与访问者关注状态', () => {
  const db = store();
  const list = publicCommunityPosts(db, {}, viewer.id).items[0];
  const detail = publicCommunityPost(db, post.id).item;
  const discussion = publicCommunityDiscussion(db, post.id, {threaded: '1'}, viewer.id).item;
  for (const result of [list, detail, discussion]) {
    assert.equal(result.author.schoolId, 'custom');
    assert.equal(result.author.schoolName, '江海大学');
    for (const key of ['email','phone','passwordHash','privateField']) assert.equal(Object.hasOwn(result.author,key), false);
  }
  assert.equal(list.author.following, true);
  assert.equal(detail.author.following, false);
  assert.equal(discussion.author.following, true);
  db.creatorProfiles = [];
  assert.deepEqual(Object.fromEntries(['schoolId','schoolName'].map(key => [key,publicCommunityPost(db,post.id).item.author[key]])),
    {schoolId:'', schoolName:''});
});

test('帖子路由复用双栏阅读，含轮播、关注、校徽和底部计数', async () => {
  const payload = {item, replies, revision: 'fixture'};
  const html = await renderPost(route, {get: async () => payload});
  for (const name of ['media','header','scroll','footer']) assert.match(html,new RegExp('class="community-xhs-'+name+'[\\s"]'));
  assert.equal((html.match(/data-gallery-index="[0-9]+"/g) || []).length, 3);
  assert.match(html, /aria-pressed="true"><\/button>/);
  assert.match(html, /data-gallery-count[^>]*>1 \/ 3/);
  assert.match(html, /data-community-lightbox/);
  assert.doesNotMatch(html, /school-badge-overlay/);
  assert.match(renderCommunityPost({...item,author:{...item.author,schoolId:'tsinghua',schoolName:'清华大学'}},replies),/school-badge-overlay[\s\S]*alt="清华大学校徽"/);
  assert.match(html, /data-community-follow="author" aria-pressed="true">已关注/);
  assert.match(html, /view=creator&amp;id=author/);
  assert.match(html, /返回社区/);
  assert.match(html, /data-like-count>4/);
  assert.match(html, /data-bookmark-count>2/);
  assert.match(html, /data-comment-count>4/);
  assert.doesNotMatch(renderCommunityPost(item,[],{c:{user:author}}), /data-community-follow/);
  assert.doesNotMatch(renderCommunityPost({...item,automation:true}), /data-community-follow/);
});

test('文字封面显示首段摘录，帖子、图片、作者、标签和草稿字段转义', () => {
  const injected = '<img src=x onerror=alert(1)>';
  const hazardous = {...item, images: [], title: injected, subtitle: injected, body: injected+'\n\n后一段', tags:[injected],
    author:{...item.author,name:injected,schoolName:injected},topicName:injected};
  const html = renderCommunityPost(hazardous);
  const cover = html.split('class="community-text-cover"',2)[1].split('</div>',1)[0];
  assert.match(cover, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(cover, /后一段|<img src=x/);
  assert.doesNotMatch(html, /<img src=x|javascript:/);
  const picture = renderCommunityPost({...item,images:[{...item.images[0],alt:'" onerror="alert(1)'}]});
  assert.match(picture, /alt="&quot; onerror=&quot;alert\(1\)"/);
  const composer = renderReplyComposer(route,{user:viewer,replyWriter:{ownerId:viewer.id,draft:{body:injected,replyTo:'r1',replyToName:injected}}});
  assert.doesNotMatch(composer, /<img src=x/);
  assert.match(composer, /data-reply-clear-target/);
});

test('一级评论展示第一个子回复，其余折叠，作者标识和深链展开可用', () => {
  const html = renderReplies(replies, route, viewer.id, author.id);
  assert.match(html, /class="community-author-tag">作者/);
  assert.ok(html.indexOf('data-reply-id="child1"') < html.indexOf('<details'));
  assert.match(html, /data-thread-id="r1"\s*>\s*<summary>展开 2 条回复<\/summary>/);
  assert.match(html, /<details[\s\S]*data-reply-id="child2"[\s\S]*data-reply-id="child3"[\s\S]*<\/details>/);
  assert.match(renderReplies(replies, {...route,thread:'r1'}, viewer.id, author.id), /data-thread-id="r1" open/);
  const later = {...replies,threads:[{...threads[0],page:2,total:9,open:true,preview:makeReply('child1'),items:[makeReply('child9')]}]};
  assert.match(renderReplies(later,route,viewer.id,author.id), /data-reply-id="child1"[\s\S]*<details[\s\S]*data-reply-id="child9"/);
});

test('阅读样式保留 900 像素断点、安全区和弹层尺寸', () => {
  const css = readFileSync(new URL('../../src/styles/community.css',import.meta.url),'utf8');
  assert.match(css,/width: min\(1160px, calc\(100vw - 64px\)\)/);
  assert.match(css,/height: min\(92dvh, 920px\)/);
  assert.match(css,/\.community-reader-dialog::backdrop\s*\{\s*background: rgb\(18 34 28 \/ 68%\);\s*\}/);
  assert.match(css,/@media \(width < 900px\)/);
  assert.match(css,/env\(safe-area-inset-bottom\)/);
});

test('求助帖频道紧随 AI提问，新草稿预选求助帖并保留已有稿件分类', async () => {
  const db = store();
  const helpRoute = {view:'community',topic:'help'};
  const c = {get: async (path, query) => publicCommunityPosts(db,query)};
  const helpHtml = await renderCommunity(helpRoute,c);
  assert.match(helpHtml,/topic=question">AI提问<\/a><a [^>]*href="\?view=community&amp;topic=help" aria-current="page">求助帖<\/a>/);
  const writeHref = helpHtml.match(/class="primary-button community-stream-write" data-route href="([^"]+)"/)?.[1];
  assert.equal(writeHref,'?view=post-edit&amp;topic=help');
  const route = {...parseRoute(writeHref.replaceAll('&amp;','&')),id:'help_post',new:'1'};
  const questionHtml = await renderCommunity({view:'community',topic:'question'},c);
  assert.match(questionHtml,/class="primary-button community-stream-write" data-route href="\?view=post-edit"/);

  const missingPost = () => {throw Object.assign(Error('missing'),{status:404});};
  let localDraft = null;
  const editor = {user:viewer,communityDrafts:{
    get:() => localDraft,save:(owner,draft) => ({draft,persisted:true})
  },get:missingPost};
  assert.match(await renderPostEditor(route,editor),/<input type="radio" name="topic" value="help" checked><span>求助帖<\/span>/);
  assert.match(await renderPostEditor({...route,topic:undefined},editor),/<input type="radio" name="topic" value="general" checked>/);

  localDraft = {...newCommunityDraft(viewer.id,route.id),topic:'practice'};
  await renderPostEditor(route,editor);
  assert.equal(editor.communityWriter.draft.topic,'practice');

  localDraft = null;
  editor.get = async () => ({item:{...post,id:route.id,authorId:viewer.id,topic:'question',images:[],
    isPublic:true,moderationHidden:false,canPublish:true}});
  await renderPostEditor(route,editor);
  assert.equal(editor.communityWriter.draft.topic,'question');
});
