import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync} from 'node:fs';
import {get as httpGet} from 'node:http';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {brotliDecompressSync, gunzipSync} from 'node:zlib';
import {createStaticCache} from '../../server/static-cache.mjs';
import {startTestServer} from '../helpers/test-server.mjs';

const revalidate = 'no-cache, must-revalidate';
const immutable = 'public, max-age=31536000, immutable';
const index = '<!doctype html><title>觅解 AI</title>' + '<p>应用案例</p>'.repeat(200);
const code = 'export const example = 1;\n'.repeat(1600);
const style = '.entry { padding: 1rem; }\n'.repeat(1800);

// Fetch transparently decodes responses. Use the raw HTTP body for wire-length checks.
function request(url, encoding, extra = {}, method = 'GET') {
  const headers = {...extra};
  if (encoding !== undefined) headers['accept-encoding'] = encoding;
  return new Promise((resolve, reject) => {
    httpGet(url, {method, headers}, response => {
      const parts = [];
      response.on('data', chunk => parts.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({
        status:response.statusCode, headers:response.headers, body:Buffer.concat(parts)
      }));
    }).on('error', reject);
  });
}

test('static responses negotiate representations without changing application routes', async t => {
  const root = mkdtempSync(join(tmpdir(), 'mijie-static-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  mkdirSync(join(root, 'tools/easywrite'), {recursive:true});
  for (const [path, value] of Object.entries({
    'index.html':index, 'tools/easywrite/index.html':index, 'main.js':code,
    'main.css':style, 'entry-f17395e11e613c58.css':style, 'entry-not-a-hash.css':style,
    'brand.svg':'<svg></svg>', 'catalog.json':'{"status":"ok"}', 'icon.ico':'icon',
    'font.woff2':'font', 'manual.txt':'manual', 'change.js':code
  })) writeFileSync(join(root, path), value);
  const server = await startTestServer({production:true, staticRoot:root});
  t.after(server.stop);
  const get = (path, ...args) => request(server.baseUrl + path, ...args);

  await t.test('HTML and SPA fallbacks always revalidate, including versioned URLs and weak validators', async () => {
    const first = await get('/');
    assert.equal(first.status, 200);
    const cookie = first.headers['set-cookie'][0].split(';')[0];
    assert.match(cookie, /^mijie_device=/);
    const revisit = await get('/', 'identity', {cookie, 'if-none-match':'W/' + first.headers.etag});
    assert.equal(revisit.status, 304);
    assert.equal(revisit.headers['set-cookie'], undefined);
    const newDevice = await get('/', 'identity', {'if-none-match':first.headers.etag});
    assert.equal(newDevice.status, 304);
    assert.match(newDevice.headers['set-cookie'][0], /^mijie_device=/);
    assert.equal((await get('/main.js', 'identity')).headers['set-cookie'], undefined);
    assert.equal(first.body.toString(), index);
    assert.match(first.headers.etag, /^"[^"]+"$/);
    for (const path of ['/', '/index.html?v=64', '/?view=market&v=build', '/missing.css?v=64']) {
      const response = await get(path);
      assert.equal(response.headers['cache-control'], revalidate);
      assert.equal(response.headers['x-content-type-options'], 'nosniff');
      assert.equal(response.headers.etag, first.headers.etag);
      const hit = await get(path, undefined, {'if-none-match':'"other", W/' + first.headers.etag});
      assert.equal(hit.status, 304);
      assert.equal(hit.headers.etag, first.headers.etag);
      assert.equal(hit.headers.vary, 'Accept-Encoding');
      assert.equal(hit.headers['cache-control'], revalidate);
      assert.equal(hit.body.length, 0);
    }
    const html = await get('/index.html', 'gzip, br');
    assert.equal(html.headers['cache-control'], revalidate);
    assert.equal(brotliDecompressSync(html.body).toString(), index);
    assert.equal((await get('/', 'br', {'if-none-match':'*'})).status, 304);
  });

  await t.test('revalidated static files bypass CDN storage on GET, HEAD and 304 without disabling compression', async () => {
    for (const [path, encoding, decode, source] of [
      ['/main.js','br',brotliDecompressSync,code],
      ['/main.css','gzip',gunzipSync,style],
      ['/?view=profile','br',brotliDecompressSync,index],
      ['/index.html?v=1','gzip',gunzipSync,index],
      ['/missing.css?v=1','br',brotliDecompressSync,index]
    ]) {
      const first = await get(path, encoding);
      assert.equal(decode(first.body).toString(), source);
      const etag = first.headers.etag;
      assert.match(etag, /^"[^"]+"$/);
      for (const method of ['GET','HEAD']) {
        const response = method === 'GET' ? first : await get(path, encoding, {}, method);
        assert.equal(response.status, 200);
        assert.equal(response.headers['content-encoding'], encoding);
        assert.equal(response.headers['content-length'], String(first.body.length));
        const hit = await get(path, encoding, {'if-none-match':'W/' + etag}, method);
        assert.equal(hit.status, 304);
        assert.equal(hit.body.length, 0);
        for (const {headers} of [response, hit]) {
          assert.equal(headers['cache-control'], revalidate, path);
          assert.equal(headers['cloudflare-cdn-cache-control'], 'no-store', path);
          assert.equal(headers['cdn-cache-control'], 'no-store', path);
          assert.equal(headers.etag, etag);
          assert.equal(headers.vary, 'Accept-Encoding');
        }
      }
    }
  });

  await t.test('JS and CSS have distinct strong validators per representation and exact HEAD lengths', async () => {
    for (const [path, source] of [['/main.js?v=1',code],['/main.css?v=2',style],['/entry-f17395e11e613c58.css',style]]) {
      const etags = new Set();
      for (const [accept, encoding, decode] of [['gzip, br','br',brotliDecompressSync],['gzip','gzip',gunzipSync],['identity',undefined,x=>x]]) {
        const response = await get(path, accept);
        const {headers, body} = response;
        assert.equal(response.status, 200);
        assert.equal(headers['cache-control'], immutable);
        assert.equal(headers['content-encoding'], encoding);
        assert.equal(headers['set-cookie'], undefined);
        assert.equal(headers['content-length'], String(body.length));
        assert.equal(headers.vary, 'Accept-Encoding');
        assert.equal(decode(body).toString(), source);
        if (encoding) assert.ok(body.length < Buffer.byteLength(source) / 4);
        assert.match(headers.etag, /^"[^"]+"$/);
        etags.add(headers.etag);
        const head = await get(path, accept, {}, 'HEAD');
        assert.equal(head.status, 200);
        for (const key of ['content-length','content-encoding','etag','vary','cache-control']) {
          assert.equal(head.headers[key], headers[key]);
        }
        assert.equal(head.body.length, 0);
        const hit = await get(path, accept, {'if-none-match':headers.etag}, 'HEAD');
        assert.equal(hit.status, 304);
        assert.equal(hit.headers.etag, headers.etag);
        for (const result of [response, head, hit]) {
          assert.equal(result.headers['cache-control'], immutable);
          assert.equal(result.headers['cloudflare-cdn-cache-control'], undefined);
          assert.equal(result.headers['cdn-cache-control'], undefined);
        }
        assert.equal(hit.body.length, 0);
      }
      assert.equal(etags.size, 3);
      const other = await get(path, 'identity', {'if-none-match':[...etags][0]});
      assert.equal(other.status, 200);
    }
  });

  await t.test('encoding weights honor explicit exclusions, wildcard and identity fallback', async () => {
    for (const [accept, expected] of [
      ['br;q=0, gzip','gzip'], ['Br;Q=1,gZip;q=0.4','br'], ['br;q=.2,gzip;q=.7','gzip'],
      ['br;q=0, *;q=1','gzip'], ['br;q=0,gzip;q=0',undefined],
      ['identity;q=1,br;q=0.5',undefined], ['deflate',undefined], ['',undefined]
    ]) {
      const response = await get('/main.js', accept);
      assert.equal(response.status, 200);
      assert.equal(response.headers['content-encoding'], expected, accept);
      assert.equal(response.headers['cache-control'], revalidate);
    }
    assert.equal((await get('/main.js', '*;q=0')).status, 406);
    assert.equal((await get('/main.js', 'br;q=0,gzip;q=0,identity;q=0')).status, 406);
    assert.equal((await get('/main.js', 'br;q=1,*;q=0')).headers['content-encoding'], 'br');
  });

  await t.test('only versioned assets of approved types are immutable', async () => {
    for (const path of ['/main.css','/main.js?rev=123','/brand.svg','/font.woff2','/icon.ico','/entry-not-a-hash.css','/catalog.json?v=1','/manual.txt?v=1']) {
      const response = await get(path);
      assert.equal(response.headers['cache-control'], revalidate, path);
      assert.ok(response.headers.etag);
    }
    for (const path of ['/brand.svg?v=123','/icon.ico?v=1','/font.woff2?v=build']) {
      assert.equal((await get(path)).headers['cache-control'], immutable);
    }
    assert.equal((await get('/brand.svg', 'gzip')).headers['content-encoding'], 'gzip');
    const json = await get('/catalog.json', 'br');
    assert.equal(json.headers['content-encoding'], 'br');
    assert.match(json.headers['content-type'], /^application\/json/);
    assert.equal((await get('/assets/schools/missing.png?v=1')).status, 404);
  });

  await t.test('mtime changes and same-length atomic replacements invalidate cached bytes', async () => {
    const path = join(root, 'change.js');
    const initial = await get('/change.js?v=a', 'br');
    const fixed = new Date('2025-03-14T00:00:00Z');
    writeFileSync(path, code.replaceAll('1','2'));
    utimesSync(path, fixed, fixed);
    const second = await get('/change.js?v=b', 'br', {'if-none-match':initial.headers.etag});
    assert.equal(second.status, 200);
    assert.notEqual(second.headers.etag, initial.headers.etag);
    assert.equal(brotliDecompressSync(second.body).toString(), code.replaceAll('1','2'));
    writeFileSync(path+'.tmp', code.replaceAll('1','3'));
    utimesSync(path+'.tmp', fixed, fixed);
    renameSync(path+'.tmp', path);
    const third = await get('/change.js?v=b', 'br', {'if-none-match':second.headers.etag});
    assert.equal(third.status, 200);
    assert.equal(brotliDecompressSync(third.body).toString(), code.replaceAll('1','3'));
  });

  await t.test('2 MiB is inclusive, larger text streams without a retained body', async () => {
    const path = join(root, 'large.js');
    const bytes = Buffer.alloc(2 * 1024 * 1024 + 1, 65);
    writeFileSync(path, bytes.subarray(1));
    const boundary = await get('/large.js', 'br');
    assert.equal(boundary.headers['content-encoding'], 'br');
    assert.equal(brotliDecompressSync(boundary.body).length, bytes.length - 1);
    writeFileSync(path, bytes);
    const large = await get('/large.js', 'br');
    assert.equal(large.headers['content-encoding'], undefined);
    assert.equal(large.headers['content-length'], String(bytes.length));
    assert.ok(large.body.equals(bytes));
    const cached = await createStaticCache().get(path, statSync(path, {bigint:true}));
    assert.equal(cached.identity.body, null);
    assert.equal(cached.identity.etag, large.headers.etag);
    assert.equal((await get('/large.js', 'br', {'if-none-match':large.headers.etag})).status, 304);
  });

  await t.test('unsupported static methods return a fixed HTML 405 and cannot publish or modify data', async () => {
    const initial = readFileSync(server.paths.business);
    const headers = {origin:server.baseUrl, 'content-type':'application/json', 'if-none-match':'*'};
    let fixed;
    for (const [method, path] of [['POST','/daily'],['PUT','/main.js?v=1'],['DELETE','/unknown-marker?query=marker']]) {
      const response = await fetch(server.baseUrl + path, {method, headers, body:'{"value":"body-marker"}'});
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
      assert.equal(response.headers.get('allow'), 'GET, HEAD');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('etag'), null);
      const html = await response.text();
      assert.match(html, /^<!doctype html>.*405/i);
      assert.doesNotMatch(html, /marker|daily|main\.js|<(?:script|style|link)\b|\son[a-z]+\s*=/i);
      fixed ??= html;
      assert.equal(html, fixed);
    }
    assert.deepEqual(readFileSync(server.paths.business), initial);
    assert.equal((await get('/main.js')).body.toString(), code);
    const api = await get('/api/me/session', undefined, {origin:server.baseUrl}, 'POST');
    assert.equal(api.status, 405);
    assert.match(api.headers['content-type'], /^application\/json/);
    assert.equal(api.headers.allow, 'GET');
    const tool = await get('/tools/easywrite/', undefined, {}, 'POST');
    assert.equal(tool.status, 405);
    assert.equal(tool.headers.allow, 'GET, HEAD');
    assert.equal(tool.headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal(tool.body.length, 0);
  });

  await t.test('API, sandbox and EasyWrite stay on their dedicated paths', async () => {
    const api = await get('/api/health?v=1', 'br', {'if-none-match':'*'});
    assert.equal(api.status, 200);
    assert.equal(api.headers['cache-control'], 'no-store');
    assert.equal(api.headers.etag, undefined);
    assert.equal(api.headers['content-encoding'], undefined);
    assert.equal(JSON.parse(api.body).ok, true);
    const tool = await get('/tools/easywrite/?v=1', 'br');
    assert.equal(tool.headers['cross-origin-embedder-policy'], 'require-corp');
    for (const result of [api, tool]) {
      assert.equal(result.headers['cloudflare-cdn-cache-control'], undefined);
      assert.equal(result.headers['cdn-cache-control'], undefined);
    }
    assert.match(tool.headers['content-security-policy'], /worker-src 'self'/);
    assert.match(tool.headers['cache-control'], /no-store/);
    for (const alias of ['/tools%2Feasywrite%2Findex.html?v=1', '/TOOLS/EasyWrite/index.html?v=2', '/tools/easy%77rite/index.html']) {
      assert.equal((await get(alias)).status, 404);
    }
    const sandbox = await get('/sandbox/works/missing.js?v=123');
    assert.equal(sandbox.status, 404);
    assert.equal(sandbox.headers['cache-control'], 'no-store');
  });
});

function mockFile(version = 1) {
  return {dev:1, ino:2, size:1024, mtimeNs:version, ctimeNs:version};
}
function mockVariants(size = 32) {
  const variant = () => ({body:Buffer.allocUnsafeSlow(size), size, etag:'"test"'});
  return {identity:variant(), gzip:variant(), br:variant()};
}

test('cache coalesces concurrent fills, discards superseded results and retries failed reads', async () => {
  const slow = Promise.withResolvers();
  let loads = 0;
  const cache = createStaticCache(async (file, info) => {
    loads++;
    if (info.mtimeNs === 1) return slow.promise;
    if (info.mtimeNs === 3) throw Error('read failed');
    return mockVariants();
  });
  const first = Array.from({length:60}, () => cache.get('/main.js', mockFile()));
  assert.equal(loads, 1);
  const newest = await cache.get('/main.js', mockFile(2));
  slow.resolve(mockVariants());
  assert.ok((await Promise.all(first)).every(value => value === null));
  assert.equal(await cache.get('/main.js', mockFile(2)), newest);
  assert.equal(loads, 2);
  await assert.rejects(cache.get('/main.js', mockFile(3)), /read failed/);
  assert.ok(await cache.get('/main.js', mockFile(4)));
  assert.equal(loads, 4);
});

test('the LRU enforces both the 250-file limit and a strict 4 MiB backing-buffer budget', async () => {
  let loads = 0;
  const small = createStaticCache(() => { loads++; return mockVariants(); });
  for (let i=0; i<250; i++) await small.get('file'+i, mockFile());
  await small.get('file0', mockFile());
  await small.get('file250', mockFile());
  assert.equal(small.size, 250);
  await small.get('file0', mockFile());
  assert.equal(loads, 251);
  await small.get('file1', mockFile());
  assert.equal(loads, 252);
  const big = createStaticCache(file => mockVariants(file === 'oversize' ? 1536 * 1024 : 512 * 1024));
  for (let i=0; i<8; i++) {
    await big.get('large'+i, mockFile());
    assert.ok(big.bytes < 4 * 1024 * 1024);
    assert.ok(big.bytes >= big.size * 3 * 512 * 1024);
  }
  assert.equal(big.size, 2);
  const before = big.bytes;
  assert.ok(await big.get('oversize', mockFile()));
  assert.equal(big.bytes, before);
});

test('cold requests for unrelated assets bound transient compression work', async () => {
  let active = 0, largest = 0;
  const cache = createStaticCache(async () => {
    largest = Math.max(largest, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return mockVariants();
  });
  await Promise.all(Array.from({length:12}, (_, i) => cache.get('file'+i, mockFile())));
  assert.equal(largest, 2);
  assert.equal(cache.size, 12);
});
