import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID, scryptSync} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createEasyWriteStore} from '../../server/storage/easywrite-store.mjs';
import {startTestServer} from '../helpers/test-server.mjs';

const api = '/api/easywrite';
const adminApi = '/api/admin/works/easywrite';
const recognitionApi = api + '/recognitions';
const password = 'EasyWriteFixture12!';
const user = (id, extra = {}) => ({
  id, name: id.toUpperCase(), email: id + '@example.test',
  passwordSalt: id, passwordHash: scryptSync(password, id, 64).toString('hex'),
  ...extra
});
const fixture = () => ({
  users: [
    user('author', {name: '公式作者', phone: '+8613800138000', avatarAt: '2026-12-01', company: '账号资料'}),
    user('reader'), user('other', {avatarAt: '2026-12-01'}),
    user('admin', {isAdmin: true}), user('demo-admin', {isAdmin: true, isDemo: true}),
    user('disabled', {disabledAt: '2026-12-01'}),
    {id: 'private', name: '无公开创作者主页'}
  ],
  sellers: [],
  demands: [],
  rooms: [],
  messages: [],
  orders: [],
  portfolios: [],
  creatorProfiles: [{userId: 'author', signature: '我的公开签名', bio: '同步到侧栏的简介'}],
  providerPublicProfiles: [{id: 'private-alias', ownerId: 'author', published: false}]
});

function request(server, path, {method = 'GET', body, cookie, origin = server.baseUrl} = {}) {
  return fetch(server.baseUrl + path, {
    method,
    headers: {
      ...(body === undefined ? {} : {origin, 'content-type': 'application/json'}),
      ...(cookie ? {cookie} : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

async function login(server, id) {
  const login = await request(server, '/api/auth/login', {
    method: 'POST', body: {identifier: id + '@example.test', password}
  });
  assert.equal(login.status, 200);
  return login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
}

test('EasyWrite binds only public creators, protects author settings, and persists atomic account allowances', async t => {
  const server = await startTestServer({businessFixture: fixture()});
  t.after(() => server.stop());
  const {admin, author, reader, other, demo} = Object.fromEntries(await Promise.all(
    [['admin', 'admin'], ['author', 'author'], ['reader', 'reader'], ['other', 'other'], ['demo', 'demo-admin']]
      .map(async ([key, id]) => [key, await login(server, id)])
  ));
  const get = (path, cookie) => request(server, path, {cookie});
  const put = (path, cookie, body, origin) => request(server, path, {method: 'PUT', cookie, body, origin});
  const recognize = (cookie, viewerId = null, requestId = randomUUID(), automatic = false) =>
    request(server, recognitionApi, {method: 'POST', cookie, body: {requestId, viewerId, automatic}});

  assert.deepEqual(await (await get(api)).json(), {
    author: null, pageTheme: null, limit: null, remaining: null, viewerId: null, canConfigure: false, offlineAllowed: true
  });
  assert.equal((await recognize()).status, 200);
  assert.equal((await get(adminApi)).status, 401);
  for (const cookie of [author, reader, demo]) assert.equal((await get(adminApi, cookie)).status, 403);
  assert.equal((await put(api, author, {limit: 2})).status, 403);
  assert.equal((await put(adminApi, admin, {creatorId: 'author'}, 'https://other-origin.example')).status, 403);
  assert.equal((await put(adminApi, reader, {creatorId: 'author'})).status, 403);
  assert.equal((await put(adminApi, admin, {creatorId: 'author', limit: 2})).status, 400);
  for (const creatorId of ['disabled', 'private', 'private-alias', 'demo-admin', 'unknown']) {
    assert.equal((await put(adminApi, admin, {creatorId})).status, 404);
  }
  const avatarDir = join(server.paths.dir, 'avatars');
  mkdirSync(avatarDir, {recursive: true});
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/avll3sAAAAASUVORK5CYII=', 'base64');
  for (const id of ['author', 'other']) writeFileSync(join(avatarDir, id + '.jpg'), png);
  const avatarUrl = '/api/public/community/avatars/author?v=2026-12-01';
  assert.equal((await get(avatarUrl)).status, 404);

  const bound = await put(adminApi, admin, {creatorId: 'author'});
  assert.equal(bound.status, 200);
  const publicInfo = {id: 'author', name: '公式作者', avatarUrl, signature: '我的公开签名'};
  assert.deepEqual(await bound.json(), {author: publicInfo});
  assert.deepEqual(await (await get(adminApi, admin)).json(), {author: publicInfo});
  const closed = await get(api);
  assert.match(closed.headers.get('cache-control'), /no-store/);
  const closedStatus = await closed.json();
  assert.deepEqual(closedStatus, {
    author: {
      ...publicInfo, headline: '', bio: '同步到侧栏的简介', skills: [], domains: [], links: [],
      schoolId: '', schoolName: '', schoolEmblemUrl: null, major: '', bannerImageUrl: '', bannerTheme: null,
      stats: {followingCount: 0, followersCount: 0, likesAndFavoritesCount: 0, worksCount: 1},
      otherWorks: [], viewerState: {following: false}
    },
    pageTheme: null, limit: 0, remaining: null, viewerId: null, canConfigure: false, offlineAllowed: false
  });
  assert.doesNotMatch(JSON.stringify(closedStatus.author), /email|phone|passwordHash|passwordSalt|isAdmin/);
  assert.equal((await get(avatarUrl)).status, 200);
  assert.equal((await get('/api/public/community/avatars/other')).status, 404);
  assert.equal((await recognize(reader, 'reader')).status, 403);
  assert.equal((await put(api, admin, {limit: 1})).status, 403);
  assert.equal((await put(api, author, {limit: 1}, 'https://other-origin.example')).status, 403);
  for (const limit of [-1, 1.5, '1', [], 9007199254740992]) {
    assert.equal((await put(api, author, {limit})).status, 400);
  }
  assert.equal((await put(api, author, {limit: 1})).status, 200);
  assert.equal((await put(adminApi, admin, {creatorId: 'author'})).status, 200);
  assert.equal((await (await get(api, reader)).json()).limit, 1);
  assert.equal((await (await get(api, author)).json()).canConfigure, true);
  assert.equal((await (await get(api, reader)).json()).canConfigure, false);
  assert.equal((await recognize()).status, 401);
  assert.equal((await recognize(demo, 'demo-admin')).status, 401);
  assert.equal((await recognize(other, 'reader')).status, 409);
  assert.equal((await recognize(reader, 'reader', randomUUID(), true)).status, 409);
  const wrongOrigin = await request(server, recognitionApi, {
    cookie: reader, method: 'POST', origin: 'https://other-origin.example',
    body: {viewerId: 'reader', requestId: randomUUID(), automatic: false}
  });
  assert.equal(wrongOrigin.status, 403);
  const unexpectedFields = await request(server, recognitionApi, {
    cookie: reader, method: 'POST',
    body: {viewerId: 'reader', requestId: randomUUID(), automatic: false, latex: 'synthetic fixture'}
  });
  assert.equal(unexpectedFields.status, 400);
  const firstId = randomUUID();
  const duplicate = await Promise.all(Array.from({length: 5}, () => recognize(reader, 'reader', firstId)));
  assert.deepEqual(duplicate.map(response => response.status), Array(5).fill(200));
  assert.equal((await (await get(api, reader)).json()).remaining, 0);
  assert.equal((await recognize(reader, 'reader')).status, 429);
  assert.equal((await (await get(api, other)).json()).remaining, 1);
  const parallel = await Promise.all(Array.from({length: 5}, () => recognize(other, 'other')));
  assert.deepEqual(parallel.map(response => response.status).sort(), [200, 429, 429, 429, 429]);

  assert.equal((await put(api, author, {limit: 2})).status, 200);
  assert.equal((await (await get(api, reader)).json()).remaining, 1);
  assert.equal((await recognize(reader, 'reader')).status, 200);
  assert.equal((await put(api, author, {limit: 0})).status, 200);
  assert.equal((await recognize(reader, 'reader', firstId)).status, 403);
  assert.equal((await put(api, author, {limit: null})).status, 200);
  assert.equal((await recognize()).status, 200);
  assert.equal((await (await get(api)).json()).offlineAllowed, false);
  assert.equal((await put(api, author, {limit: 1})).status, 200);
  assert.equal((await (await get(api, reader)).json()).remaining, 0);
  const persisted = createEasyWriteStore(join(server.paths.dir, 'easywrite.sqlite'));
  try {
    assert.equal(persisted.read('reader').used, 2);
    assert.equal(persisted.read('other').used, 1);
    assert.equal(persisted.read('author').used, 0);
  } finally {
    persisted.close();
  }
  assert.equal((await put(api, author, {limit: null})).status, 200);
  const onDisk = JSON.parse(readFileSync(server.paths.business, 'utf8'));
  onDisk.users.find(user => user.id === 'author').disabledAt = '2026-12-02';
  writeFileSync(server.paths.business, JSON.stringify(onDisk));
  assert.deepEqual(await (await get(api)).json(), {
    author: null, pageTheme: null, limit: 0, remaining: null, viewerId: null, canConfigure: false, offlineAllowed: false
  });
  assert.equal((await recognize(reader, 'reader')).status, 403);
  assert.equal((await get(avatarUrl)).status, 404);
  assert.equal((await put(api, author, {limit: 3})).status, 403);
  assert.equal((await put(adminApi, admin, {creatorId: 'other'})).status, 200);
  assert.equal((await (await get(api, other)).json()).limit, 0);
  assert.equal((await put(api, other, {limit: 2})).status, 200);
  assert.equal((await (await get(api, reader)).json()).remaining, 0);
});
