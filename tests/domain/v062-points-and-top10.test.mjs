import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempDisposableSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';
import {saveAdminConfig} from '../../server/domain/admin-runtime-config.mjs';
import {appendPointEntry, awardPublishedPost, getUserPointsSummary, pointVisitor, recordPointVisit,
  computeWorkPoints} from '../../server/domain/points.mjs';
import {publicWorkDetail, publicWorkLeaderboard, publishedWorkMetrics} from '../../server/domain/works.mjs';

const password = 'ExamplePass45!';
const users = ['author', 'viewer', 'admin'].map(id => ({id, email: id + '@example.test', name: id,
  isAdmin: id === 'admin', passwordSalt: id, passwordHash: scryptSync(password, id, 64).toString('hex')}));
const work = id => ({id, authorId: 'author', status: 'published', type: 'app', title: id,
  summary: '案例演示', category: 'coding', subCategory: 'agent', allowDemoEmbed: true,
  demoUrl: 'https://app.example.test/', approvedAt: '2026-12-01T00:00:00.000Z'});

test('legacy store, Shanghai day boundaries, ledger uniqueness, safe debits and pagination', () => {
  const store = {};
  assert.equal(getUserPointsSummary(store, 'author').balance, 0);
  assert.deepEqual(store, {});
  const now = Date.parse('2026-12-01T15:59:59.000Z');
  const publish = (id, at = now) => awardPublishedPost(store, {id, authorId: 'author', isPublic: true}, at);
  for (const id of ['a', 'b', 'c', 'd']) publish(id);
  assert.equal(getUserPointsSummary(store, 'author').balance, 30);
  assert.equal(publish('a', now + 1000), false);
  assert.equal(publish('e', now + 1000), true);
  const cost = {userId: 'author', delta: -25, reason: 'redeem', sourceType: 'order', sourceId: 'x', dedupeKey: 'redeem:x'};
  assert.equal(appendPointEntry(store, cost, now + 2000), true);
  assert.equal(appendPointEntry(store, cost, now + 3000), false);
  assert.throws(() => appendPointEntry(store, {...cost, dedupeKey: 'redeem:y'}), {status: 409});
  const before = structuredClone(store);
  const summary = getUserPointsSummary(store, 'author', {pageSize: 2});
  assert.deepEqual([summary.balance, summary.totalEarned, summary.totalRedeemed, summary.total], [15, 40, 25, 5]);
  assert.deepEqual(summary.items.map(x => x.sourceId), ['x', 'e']);
  assert.deepEqual(getUserPointsSummary(store, 'author', {page: 2, pageSize: 2}).items.map(x => x.sourceId), ['c', 'b']);
  assert.deepEqual(store, before);
});

test('rolling 24h uniqueness persists across reload, with daily caps on each content item', () => {
  let store = {creatorWorks: [work('case')]};
  const now = Date.parse('2026-12-01T15:59:59.000Z');
  const track = (id, field, at = now) => recordPointVisit(store, 'work', store.creatorWorks[0], 'actor' + id, field, at);
  for (let i = 0; i < 210; i++) track(i, 'views');
  for (let i = 0; i < 22; i++) track(i, 'promptCopies');
  assert.equal(getUserPointsSummary(store, 'author').balance, 60);
  store = JSON.parse(JSON.stringify(store));
  assert.equal(track(0, 'views', now + 86399999), false);
  assert.equal(track(0, 'promptCopies', now + 86399999), false);
  track(0, 'demoClicks', now + 1000);
  assert.equal(getUserPointsSummary(store, 'author').balance, 60);
  assert.equal(track(0, 'promptCopies', now + 86400000), true);
  for (let i = 0; i < 10; i++) track(i, 'views', now + 86400000);
  assert.equal(getUserPointsSummary(store, 'author').balance, 63);
  assert.equal(store.pointLedger.at(-1).dedupeKey, 'view_bucket:work:case:22');
  const req = ip => ({socket: {remoteAddress: '192.0.2.1'}, headers: {'x-real-ip': ip, 'x-forwarded-for': ip}});
  assert.equal(pointVisitor(req('192.0.2.2')), pointVisitor(req('192.0.2.3')));
});

test('points decide hosting, with ten slots, a pinned override, and legacy starRank', t => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'mijie-points-test-'));
  const dataPath = process.env.DATA_PATH;
  process.env.DATA_PATH = join(dir.path, 'store.json');
  t.after(() => {
    if (dataPath === undefined) delete process.env.DATA_PATH;
    else process.env.DATA_PATH = dataPath;
    dir.remove();
  });
  const creatorWorks = Array.from({length: 12}, (_, i) => ({...work('case-' + i), stats: {views: i * 10}}));
  const store = {users, creatorWorks, workStars: [{workId: 'case-0', userId: 'viewer'}]};
  creatorWorks[1].stats = {views: 19, demoClicks: 2, promptCopies: 3, downloadClicks: 4};
  assert.equal(computeWorkPoints(store, creatorWorks[1], creatorWorks[1].stats, 3), 78);
  store.workStars.push({workId: 'case-2', userId: 'author'});
  const {items} = publicWorkLeaderboard(store, 12);
  assert.equal(items.find(item => item.id === 'case-2').starsCount, 0);
  assert.equal(items.find(item => item.id === 'case-2').points, 52);
  assert.equal(items[0].id, 'case-1');
  assert.equal(items[0].points, 69);
  assert.equal(items[1].id, 'case-11');
  assert.equal(items[9].id, 'case-0');
  for (const [i, row] of items.entries()) {
    assert.equal(row.pointsRank, i + 1);
    assert.equal(row.starRank, i + 1);
    assert.equal(row.canTryOnPlatform, i < 10);
    assert.equal(row.hostedEligible, i < 10);
    const detail = publicWorkDetail(store, row.id).work;
    assert.equal(detail.points, row.points);
    assert.equal(detail.pointsRank, row.pointsRank);
  }
  saveAdminConfig({caseDeployment: {pinnedWorkIds: [items[11].id]}}, {publishedWorkIds: items.map(row => row.id)});
  const {ranked} = publishedWorkMetrics(store);
  assert.equal(ranked[11].deploymentMode, 'pinned');
  assert.equal(ranked[11].canTryOnPlatform, true);
  assert.equal(ranked[9].canTryOnPlatform, false);
  assert.equal(ranked.filter(row => row.hostedEligible).length, 10);
});

test('real publish, approve, like, star and track routes update the ledger in the same transaction', async t => {
  const server = await startTestServer({businessFixture: {users, sellers: [], demands: [], rooms: [],
    messages: [], orders: [], portfolios: [], creatorWorks: [{...work('sample'), status: 'pending_review'}]}});
  t.after(server.stop);
  const disk = () => JSON.parse(readFileSync(server.paths.business));
  async function api(path, {method = 'GET', body, cookie, ip, status = 200} = {}) {
    const response = await fetch(server.baseUrl + '/api/' + path, {method, body: JSON.stringify(body),
      headers: {origin: server.baseUrl, 'content-type': 'application/json',
        ...(cookie ? {cookie} : {}), ...(ip ? {'x-real-ip': ip} : {})}});
    const data = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(data));
    return path === 'auth/login' ? response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') : data;
  }
  const login = id => api('auth/login', {method: 'POST', body: {identifier: id + '@example.test', password}});
  const author = await login('author'), viewer = await login('viewer'), admin = await login('admin');
  const post = 'community/posts/reward_post_0000';
  for (let i = 1; i <= 4; i++) {
    const body = {actorId: 'author', requestId: 'create_reward_post_' + i, expectedVersion: 0,
      title: 'AI 案例 ' + i, topic: 'practice', body: '演示问题及思路', status: 'published'};
    await api('me/' + post + i, {cookie: author, method: 'PUT', body});
    if (i === 1) await api('me/' + post + i, {cookie: author, method: 'PUT', body});
  }
  const balance = () => getUserPointsSummary(disk(), 'author').balance;
  assert.equal(balance(), 30);
  const review = cookie => api('admin/works/sample/review', {cookie, method: 'POST',
    body: {decision: 'approve'}, status: cookie === admin ? 200 : 403});
  await review(viewer);
  assert.equal(balance(), 30);
  await review(admin);
  await review(admin);
  assert.equal(balance(), 80);
  const like = (cookie, liked) => api('me/' + post + '1/like', {cookie, method: 'PUT', body: {liked}});
  const star = (cookie, method) => api('me/works/sample/star', {cookie, method});
  const track = (event, cookie, ip) => api('public/works/sample/track', {method: 'POST', cookie, ip, body: {event}});
  await like(author, true);
  await star(author, 'POST');
  await api('public/' + post + '1', {cookie: author});
  for (const event of ['view', 'demo_click', 'copy_prompt', 'download_click'])
    assert.equal((await track(event, author)).counted, false);
  assert.equal(balance(), 80);
  assert.equal((await api('public/works/sample')).work.points, 50);
  for (const liked of [true, true, false, true]) {
    await like(viewer, liked);
    await star(viewer, liked ? 'POST' : 'DELETE');
  }
  assert.equal(balance(), 86);
  const clicks = await Promise.all(Array.from({length: 5}, (_, i) => track('demo_click', viewer, '192.0.2.' + i)));
  assert.equal(clicks.filter(click => click.counted).length, 1);
  await track('copy_prompt', viewer);
  assert.equal(balance(), 88);
  for (let i = 1; i <= 10; i++) {
    const ip = '198.51.100.' + i;
    for (let attempt = 0; attempt < 2; attempt++) {
      await api('public/' + post + '1', {ip});
      assert.equal((await track('view', null, ip)).counted, attempt === 0);
    }
    assert.equal(balance(), i < 10 ? 88 : 90);
  }
  const store = disk();
  assert.equal(new Set(store.pointLedger.map(row => row.dedupeKey)).size, store.pointLedger.length);
  assert.ok(!JSON.stringify(store.pointViewWindows).includes('198.51.100.'));
  assert.equal(getUserPointsSummary(store, 'viewer').balance, 0);
  const detail = await api('public/works/sample');
  assert.equal(detail.work.stats.views, 10);
  assert.equal(detail.work.points, 56);
});
