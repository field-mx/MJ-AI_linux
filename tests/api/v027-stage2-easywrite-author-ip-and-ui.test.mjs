import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {startTestServer} from '../helpers/test-server.mjs';
import {renderCreatorProfileBody} from '../../src/pages/creator-profile.js';

const password = 'StageTwoFixture12!';
const now = '2026-12-01T00:00:00Z';
const mediaUrl = '/api/public/community/media/easywrite-banner';
const account = (id, fields = {}) => ({
  id, name: id, email: id + '@example.test', emailVerifiedAt: now,
  passwordSalt: id, passwordHash: scryptSync(password, id, 64).toString('hex'),
  ...fields
});
const uploadedWorks = Array.from({length: 13}, (_, index) => ({
  id: 'upload-' + index,
  workCode: 'MJ:2612.' + String(index + 1).padStart(5, '0'),
  authorId: 'author', status: 'published', approvedAt: now,
  type: 'app', category: 'research', subCategory: 'science', title: '上传作品 ' + index
}));
const fixture = {
  users: [
    account('author', {name: '公式作者', phone: '+8613800138000', avatarAt: now, isAdmin: true}),
    account('reader'),
    account('other')
  ],
  sellers: [], demands: [], rooms: [], messages: [], orders: [], portfolios: [],
  creatorWorks: uploadedWorks,
  creatorProfiles: [{userId: 'author', schoolId: 'pku', bannerImageUrl: 'preset:ocean',
    links: [{label: '遗留链接', url: 'javascript:alert(1)'}, {label: '安全链接', url: 'https://example.test/'}]}],
  communityMedia: [{id: 'easywrite-banner', ownerId: 'author'}],
  follows: [{followerId: 'author', targetUserId: 'other'}]
};

test('EasyWrite and the public creator show the same saved IP and account for the bound work', async t => {
  const server = await startTestServer({businessFixture: fixture});
  t.after(server.stop);
  const request = (path, {method = 'GET', body, cookie} = {}) => fetch(server.baseUrl + path, {
    method,
    headers: {
      ...(method === 'GET' ? {} : {origin: server.baseUrl}),
      ...(body === undefined ? {} : {'content-type': 'application/json'}),
      ...(cookie ? {cookie} : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const json = async (path, options) => {
    const response = await request(path, options);
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const login = async id => {
    const response = await request('/api/auth/login', {method: 'POST', body: {identifier: id + '@example.test', password}});
    assert.equal(response.status, 200);
    return response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  };
  const [author, reader] = await Promise.all([login('author'), login('reader')]);
  const profilePath = '/api/public/creators/author';
  assert.equal((await json('/api/easywrite')).author, null);
  assert.equal((await json(profilePath)).creator.stats.worksCount, 13);
  await json('/api/admin/works/easywrite', {method: 'PUT', cookie: author, body: {creatorId: 'author'}});
  assert.equal((await json('/api/easywrite')).author.bannerTheme, 'ocean');
  assert.equal((await json('/api/easywrite')).author.schoolEmblemUrl, '/assets/schools/pku.png');
  assert.deepEqual((await json('/api/easywrite')).author.links, [{label: '安全链接', url: 'https://example.test/'}]);
  await json('/api/easywrite', {method: 'PUT', cookie: author, body: {limit: null}});

  const changes = {
    bannerImageUrl: mediaUrl,
    schoolId: 'tsinghua',
    major: '数学',
    signature: '手写公式',
    headline: '科研工具开发',
    bio: '第一段\n\n第二段 <img src=x onerror=alert(1)>',
    skills: ['LaTeX'],
    domains: ['科研'],
    links: [{label: '个人项目', url: 'https://example.test/project'}]
  };
  await json('/api/me/creator-profile', {method: 'PUT', cookie: author, body: changes});
  await json('/api/me/follows/author', {method: 'POST', cookie: reader});
  const status = await json('/api/easywrite', {cookie: reader});
  const profile = await json(profilePath, {cookie: reader});
  for (const [field, value] of Object.entries({
    ...changes, id: 'author', name: '公式作者', schoolName: '清华大学', schoolEmblemUrl: '/assets/schools/tsinghua.png', bannerTheme: null
  })) {
    assert.deepEqual(status.author[field], value, field);
    assert.deepEqual(status.author[field], profile.creator[field], field);
  }
  assert.match(status.author.avatarUrl, /^\/api\/public\/community\/avatars\/author\?v=/);
  assert.deepEqual(status.author.stats, {followingCount: 1, followersCount: 1, likesAndFavoritesCount: 0, worksCount: 14});
  assert.equal(status.author.stats.worksCount, profile.creator.stats.worksCount);
  assert.deepEqual(status.author.viewerState, {following: true});
  assert.equal(status.author.viewerState.following, profile.viewerState.following);
  assert.deepEqual(profile.viewerState, {following: true, friendStatus: 'none', friendRequestId: null});
  assert.deepEqual((await json('/api/easywrite')).author.viewerState, {following: false});
  assert.equal(status.limit, null);
  assert.doesNotMatch(JSON.stringify(status.author), /email|phone|passwordHash|passwordSalt|isAdmin/);

  const [builtin, ...uploads] = profile.works;
  assert.equal(builtin.id, 'easywrite');
  assert.equal(builtin.builtinTool, true);
  assert.equal(builtin.url, '/tools/easywrite/');
  assert.equal(uploads.length, 12);
  const html = renderCreatorProfileBody(profile, {viewerId: 'reader'});
  assert.match(html, /data-creator-work-id="easywrite"[\s\S]*?href="\?view=work&amp;id=easywrite"[\s\S]*?查看介绍/);
  assert.match(html, /data-action="creator-load-works" data-page="2" data-page-size="12"/);
  const secondPage = await json('/api/public/works?authorId=author&page=2&pageSize=12');
  assert.equal(new Set([...uploads, ...secondPage.items].map(item => item.id)).size, 13);
  const other = await json('/api/public/creators/other');
  assert.equal(other.creator.stats.worksCount, 0);
  assert.deepEqual(other.works, []);

  await json('/api/me/follows/author', {method: 'DELETE', cookie: reader});
  const unfollowed = (await json('/api/easywrite', {cookie: reader})).author;
  assert.equal(unfollowed.stats.followersCount, 0);
  assert.deepEqual(unfollowed.viewerState, {following: false});
  await json('/api/admin/works/easywrite', {method: 'PUT', cookie: author, body: {creatorId: 'other'}});
  assert.equal((await json(profilePath)).creator.stats.worksCount, 13);
  assert.equal((await json('/api/public/creators/other')).works[0].id, 'easywrite');
});

test('EasyWrite uses forest green, reduced motion and native safe rendering', async () => {
  const read = file => readFile(new URL('../../src/tools/easywrite/' + file, import.meta.url), 'utf8');
  const [css, trial, markup] = await Promise.all([read('easywrite.css'), read('trial.js'), read('index.html')]);
  for (const color of ['#f6f8f4', '#28543d', '#1f4330', '#eaf2e9', '#dce5db', '#1f2e24', '#56655a']) {
    assert.ok(css.includes(color), color);
  }
  assert.match(css, /@keyframes enter/);
  assert.match(css, /@keyframes exit/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /:focus-visible/);
  assert.match(await read('../../styles/work-creator.css'), /\.author-bio [^\n]*white-space: pre-line/);
  assert.doesNotMatch(css, /#284fb9|#f3f5fa|Georgia/);
  assert.match(trial, /textContent/);
  assert.doesNotMatch(trial, /innerHTML|outerHTML|insertAdjacentHTML/);
  assert.doesNotMatch(markup, /\sstyle=|\son\w+=|<script[^>]*>[^<]+/);
});

