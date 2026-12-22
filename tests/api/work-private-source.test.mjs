import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
import {join} from 'node:path';
import {encryptPrivateSource} from '../../src/modules/private-source-crypto.js';
import {startTestServer} from '../helpers/test-server.mjs';
import {makeWorkZip} from '../helpers/work-zip-fixture.mjs';

const tool = '/api/me/tools/easywrite/private-source';
const password = 'WorkPrivateFixture12!';
const user = (id, extra = {}) => ({
  id, name: id, email: id + '@example.test', passwordSalt: id,
  passwordHash: scryptSync(password, id, 64).toString('hex'), ...extra
});
const fixture = () => ({
  users: [user('author'), user('other'), user('admin', {isAdmin: true})],
  sellers: [], demands: [], rooms: [], messages: [], orders: [], portfolios: [], creatorWorks: []
});

function request(server, path, {method = 'GET', cookie, bytes, body, headers, origin = server.baseUrl} = {}) {
  return fetch(server.baseUrl + path, {
    method, body: body === undefined ? bytes : JSON.stringify(body),
    headers: {
      ...(cookie ? {cookie} : {}),
      ...(method === 'GET' || method === 'HEAD' ? {} : {origin}),
      ...(body === undefined ? {} : {'content-type': 'application/json'}),
      ...headers
    }
  }).catch(error => { throw new Error(method + ' ' + path + ' failed', {cause: error}); });
}

async function login(server, id) {
  const response = await request(server, '/api/auth/login', {
    method: 'POST', body: {identifier: id + '@example.test', password}
  });
  assert.equal(response.status, 200);
  return response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
}

async function encrypt(zip) {
  const blob = await encryptPrivateSource(Uint8Array.from(zip).buffer, '源包密码私有测试 fixture only');
  return Buffer.from(await blob.arrayBuffer());
}

test('private ZIP storage isolates active owners and EasyWrite bindings, preserves public workflows, and commits complete replacements', async t => {
  const server = await startTestServer({businessFixture: fixture()});
  t.after(() => server.stop());
  const [author, other, admin] = await Promise.all(['author', 'other', 'admin'].map(id => login(server, id)));
  const firstZip = makeWorkZip([{name: 'private-source-not-public.txt', data: 'Author source fixture only'}]);
  const secondZip = makeWorkZip([{name: 'replacement.txt', data: 'Updated private fixture'}]);
  const [first, second] = await Promise.all([encrypt(firstZip), encrypt(secondZip)]);
  const packages = join(server.paths.dir, 'work-private-source');
  const put = (path, cookie, owner, bytes, extra) => request(server, path, {
    cookie, method: 'PUT', bytes, headers: {
      'content-type': 'application/octet-stream', 'x-private-source-owner': owner
    }, ...extra
  });
  const get = (path, cookie, method) => request(server, path, {cookie, method});
  const bind = creatorId => request(server, '/api/admin/works/easywrite', {
    cookie: admin, method: 'PUT', body: {creatorId}
  });
  const read = async (path, cookie) => {
    const result = await get(path, cookie);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('content-type'), 'application/octet-stream');
    assert.equal(result.headers.get('cache-control'), 'private, no-store');
    assert.equal(result.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.match(result.headers.get('content-disposition'), /private-source\.mjsrc/);
    return Buffer.from(await result.arrayBuffer());
  };

  assert.equal((await get(tool)).status, 401);
  assert.equal((await put(tool, author, 'author', first)).status, 404);
  assert.equal(existsSync(packages), false);
  assert.equal((await bind('author')).status, 200);
  const empty = await get(tool, author, 'HEAD');
  assert.equal(empty.status, 204);
  assert.equal(empty.headers.get('cache-control'), 'private, no-store');
  assert.equal((await get(tool, author)).status, 404);
  for (const [cookie, id] of [[other, 'other'], [admin, 'admin']]) {
    assert.equal((await put(tool, cookie, id, first)).status, 404);
    assert.equal((await get(tool, cookie)).status, 404);
    assert.equal((await get(tool, cookie, 'HEAD')).status, 404);
  }
  assert.equal((await put(tool, author, 'other', first)).status, 409);
  assert.equal((await put(tool, author, 'author', first, {origin: 'https://other-origin.example'})).status, 403);
  assert.equal((await put(tool, author, 'author', first, {
    headers: {'content-type': 'application/zip', 'x-private-source-owner': 'author'}
  })).status, 415);
  assert.equal((await put(tool, author, 'author', firstZip)).status, 400);
  assert.equal((await put(tool, author, 'author', first.subarray(0, 40))).status, 400);
  const unknownVersion = Buffer.from(first);
  unknownVersion[8] = 2;
  assert.equal((await put(tool, author, 'author', unknownVersion)).status, 400);
  assert.deepEqual(readdirSync(packages), []);

  assert.equal((await put(tool, author, 'author', first)).status, 204);
  assert.deepEqual(await read(tool, author), first);
  const head = await get(tool, author, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'application/octet-stream');
  assert.equal(head.headers.get('content-length'), String(first.length));
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  const oversized = await new Promise((resolve, reject) => {
    const upload = httpRequest(server.baseUrl + tool, {method: 'PUT', headers: {
      'content-length': 51 * 1024 * 1024, 'content-type': 'application/octet-stream',
      'x-private-source-owner': 'author', origin: server.baseUrl, cookie: author
    }}, response => {
      response.resume();
      resolve(response.statusCode);
    });
    upload.on('error', reject);
    upload.end();
  });
  assert.equal(oversized, 413);
  assert.deepEqual(await read(tool, author), first);
  assert.equal((await put(tool, author, 'author', second)).status, 204);
  assert.deepEqual(await read(tool, author), second);
  assert.equal((await bind('other')).status, 200);
  assert.equal((await get(tool, author)).status, 404);
  assert.equal((await get(tool, other)).status, 404);
  assert.equal((await put(tool, other, 'author', first)).status, 409);
  assert.equal((await put(tool, other, 'other', first)).status, 204);
  assert.deepEqual(await read(tool, other), first);
  assert.equal((await bind('author')).status, 200);
  assert.deepEqual(await read(tool, author), second);

  const publicZip = makeWorkZip([{name: 'index.html', data: '<p>Public fixture</p>'}]);
  const publicUpload = await request(server, '/api/me/works/upload-package', {
    cookie: author, method: 'POST', bytes: publicZip,
    headers: {'content-type': 'application/zip', 'x-file-name': 'public-fixture.zip'}
  });
  assert.equal(publicUpload.status, 201);
  const {packageFile} = await publicUpload.json();
  const create = await request(server, '/api/me/works', {
    cookie: author, method: 'POST', body: {
      title: 'Public and private test fixture', summary: 'Independent public release', usedModels: [{company: 'OpenAI', model: 'GPT-5'}],
      type: 'app', category: 'coding', subCategory: 'agent',
      deployMode: ['local_package'], runtimeType: 'static_web', packageFile: packageFile.id, submit: true
    }
  });
  assert.equal(create.status, 201);
  const {work} = await create.json();
  const own = '/api/me/works/' + work.id + '/private-source';
  assert.equal((await get(own)).status, 401);
  assert.equal((await get(own, author)).status, 404);
  assert.equal((await put(own, admin, 'admin', first)).status, 404);
  assert.equal((await put(own, other, 'other', first)).status, 404);
  const originalStore = readFileSync(server.paths.business);
  assert.equal((await put(own, author, 'author', first)).status, 204);
  assert.deepEqual(await read(own, author), first);
  assert.deepEqual(await read(tool, author), second);
  assert.deepEqual(readFileSync(server.paths.business), originalStore);
  assert.equal((await get(own, admin)).status, 404);
  assert.equal((await request(server, '/api/admin/works/' + work.id + '/review', {
    cookie: admin, method: 'POST', body: {decision: 'approve'}
  })).status, 200);
  for (const [path, cookie] of [
    ['/api/public/works/' + work.id], ['/api/public/works'], ['/api/public/works/leaderboard'],
    ['/api/admin/works?status=all', admin], ['/api/me/works', author]
  ]) {
    const item = await get(path, cookie);
    assert.equal(item.status, 200);
    assert.doesNotMatch(await item.text(), /private-source|privateSource|MIJIESRC|\.mjsrc/);
  }
  const publicPackage = await get('/api/public/works/' + work.id + '/package');
  assert.equal(publicPackage.headers.get('content-type'), 'application/zip');
  assert.deepEqual(Buffer.from(await publicPackage.arrayBuffer()), publicZip);
  assert.match(await (await get('/sandbox/works/' + work.id + '/index.html')).text(), /Public fixture/);
  for (const path of [
    '/api/public/works/' + work.id + '/private-source', '/api/admin/works/' + work.id + '/private-source',
    '/sandbox/works/' + work.id + '/private-source.mjsrc'
  ]) assert.equal((await get(path, admin)).status, 404);
  assert.ok(readdirSync(packages).every(name => /^[a-f0-9]{64}\.mjsrc$/.test(name)));

  const store = JSON.parse(readFileSync(server.paths.business, 'utf8'));
  store.users.find(user => user.id === 'author').disabledAt = '2026-12-11';
  writeFileSync(server.paths.business, JSON.stringify(store));
  for (const path of [own, tool]) {
    assert.equal((await get(path, author)).status, 404);
    assert.equal((await put(path, author, 'author', first)).status, 404);
  }
});
