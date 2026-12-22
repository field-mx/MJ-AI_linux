import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, rm, truncate, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {handleEasyWrite} from '../../server/routes/easywrite.mjs';
import assets from '../../src/tools/easywrite/model-assets.js';
import {inkBounds} from '../../src/tools/easywrite/ink.js';
import {siteResults} from '../../server/domain/case-search-adapters.mjs';
import {rulePlan} from '../../server/domain/case-search-query.mjs';
import {renderWorksHub} from '../../src/pages/works-hub.js';

const publicRoot = fileURLToPath(new URL('../../src/', import.meta.url));

test('EasyWrite appears in the case list, keyword and science/app filters without ranking metrics and degrades cleanly before author binding', async () => {
  const get = async (path='') => {
    const url = new URL(path,'https://example.test');
    if (url.pathname !== '/api/public/case-search') return {items: [], top5: []};
    const query = url.searchParams.get('q');
    return {items: siteResults({store:{}},query,rulePlan(query))};
  };
  for (const query of [{}, {q:'手写公式'}, {q:'latex', category:'research', sub:'science', type:'app'}]) {
    const html = await renderWorksHub({view:'works', ...query}, {get});
    const card = html.match(/<article[^>]+data-builtin-tool="easywrite"[^>]*>[\s\S]+?<\/article>/)?.[0];
    assert.ok(card);
    assert.match(card, /data-works-category="research" data-works-sub="science" data-works-type="app"/);
    assert.equal(card.match(/href="\?view=work&amp;id=easywrite"/g)?.length, 3);
    assert.doesNotMatch(card, /\/tools\/easywrite\//);
    assert.doesNotMatch(card, /作品编号|使用人数|works-metrics|works-hub-card-author|sandbox/);
    assert.doesNotMatch(html, /works-top5-strip/);
    if (query.q && !query.category) {
      assert.match(html, /全部（1）/);
      assert.match(html, /站内案例（1）/);
    } else assert.match(html, /共 1 个案例/);
  }
  for (const query of [{q:'其它案例'}, {category:'research', sub:'medicine'}, {type:'skill'}]) {
    const html = await renderWorksHub({view:'works', ...query}, {get});
    assert.doesNotMatch(html, /data-builtin-tool="easywrite"/);
  }
  const author = {id:'author', name:'公式作者 <示例>', avatarUrl:'/api/public/community/avatars/author?v=now', schoolId:'tsinghua', schoolName:'清华大学'};
  const signed = await renderWorksHub({view:'works'}, {get:async path => path === '/api/easywrite' ? {author} : get()});
  const card = signed.match(/<article[^>]+data-builtin-tool="easywrite"[^>]*>[\s\S]+?<\/article>/)?.[0];
  assert.match(card, /href="\?view=creator&amp;id=author"/);
  assert.match(card, /公式作者 &lt;示例&gt;/);
  assert.match(card, /\/api\/public\/community\/avatars\/author\?v=now/);
  assert.match(card, /\/assets\/schools\/tsinghua\.png/);
  assert.match(card, /清华大学/);
  const unavailable = await renderWorksHub({view:'works'}, {get:async () => {throw new Error('Unavailable');}});
  assert.match(unavailable, /重新读取/);
  assert.match(unavailable, /href="\?view=work&amp;id=easywrite">查看介绍<\/a>/);
});

test('ink crop retains separated pixels, antialiased edges and ink touching the canvas border', () => {
  const width = 6;
  const height = 4;
  const rgba = new Uint8ClampedArray(width * height * 4);
  assert.equal(inkBounds(rgba, width, height), null);
  rgba[(1 * width + 5) * 4 + 3] = 1;
  rgba[(3 * width + 1) * 4 + 3] = 255;
  assert.deepEqual(inkBounds(rgba, width, height), {left:1, top:1, width:5, height:3});
  rgba[(2 * width + 0) * 4 + 3] = 255;
  assert.deepEqual(inkBounds(rgba, width, height), {left:0, top:1, width:6, height:3});
});

test('same-origin tool limits WASM CSP to its page and worker and serves only pinned model assets', async t => {
  const originalAssetRoot = process.env.EASYWRITE_ASSET_DIR;
  const assetRoot = await mkdtemp(join(tmpdir(), 'easywrite-assets-test-'));
  process.env.EASYWRITE_ASSET_DIR = assetRoot;
  t.after(async () => {
    if (originalAssetRoot === undefined) delete process.env.EASYWRITE_ASSET_DIR;
    else process.env.EASYWRITE_ASSET_DIR = originalAssetRoot;
    await rm(assetRoot, {recursive:true, force:true});
  });
  const wasm = assets.files.find(item => item.path.endsWith('.wasm'));
  const wasmFile = join(assetRoot, wasm.path);
  await mkdir(dirname(wasmFile), {recursive:true});
  await writeFile(wasmFile, '');
  await truncate(wasmFile, wasm.bytes);

  const server = createServer((req, res) => {
    if (!handleEasyWrite(req, res, new URL(req.url, 'http://localhost'), publicRoot)) {
      res.writeHead(200);
      res.end('Site fallback');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const fetchRoute = (path, options) => fetch('http://127.0.0.1:' + server.address().port + path, options);

  const redirect = await fetchRoute('/tools/easywrite?demo=1', {redirect:'manual'});
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('location'), '/tools/easywrite/?demo=1');
  const html = await fetchRoute('/tools/easywrite/');
  assert.equal(html.status, 200);
  assert.equal(html.headers.get('x-content-type-options'), 'nosniff');
  const documentCache = 'private, no-store, max-age=0, must-revalidate, no-transform';
  assert.equal(html.headers.get('cache-control'), documentCache);
  const index = await fetchRoute('/tools/easywrite/index.html', {method:'HEAD'});
  assert.equal(index.status, 200);
  assert.equal(index.headers.get('cache-control'), documentCache);
  const csp = html.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(csp, /worker-src 'self'; connect-src 'self'/);
  assert.match(csp, /; img-src 'self'$/);
  assert.doesNotMatch(csp, /'unsafe-inline'|'unsafe-eval'/);
  const markup = await html.text();
  assert.match(markup, /<script type="module" src="\.\/easywrite\.js\?v=0\.42\.1"><\/script>/);
  assert.match(markup, /<aside class="trial-panel" data-theme-block="author_ip" aria-label="创作者与试用规则">/);
  for (const id of ['trial-author','trial-banner-image','trial-emblem','trial-bio','trial-followers-count','trial-follow','trial-message','trial-help','trial-author-edit','trial-settings']) {
    assert.match(markup, new RegExp('id="' + id + '"'));
  }
  assert.match(markup, /<button type="button" id="download-image"/);
  assert.doesNotMatch(markup, /<script[^>]*>[^<]+|\son\w+=|id="automatic"[^>]*\bchecked\b/);

  for(const query of ['?mode=intro','?from=intro']){
    const page=await fetchRoute('/tools/easywrite/'+query);
    assert.equal(page.status,200);
    assert.equal(page.headers.get('cross-origin-opener-policy'),'same-origin');
    assert.equal(page.headers.get('cross-origin-embedder-policy'),'require-corp');
    assert.equal(page.headers.get('content-security-policy'),csp);
    assert.equal(await page.text(),markup);
  }
  const shared=await fetchRoute('/tools/easywrite/dock/work-card.js');
  assert.equal(shared.status,200);
  assert.equal(shared.headers.get('cross-origin-resource-policy'),'same-origin');
  assert.match(await shared.text(),/export function mountWorkCard/);
  const worker = await fetchRoute('/tools/easywrite/recognition-worker.js', {method:'HEAD'});
  assert.equal(worker.headers.get('content-security-policy'), csp.replace(/; img-src 'self'$/, ''));
  assert.equal(worker.headers.get('cache-control'), 'no-store');
  assert.match(worker.headers.get('content-type'), /^text\/javascript/);
  assert.equal(await worker.text(), '');
  for (const response of [html,index,worker]) {
    assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(response.headers.get('cross-origin-embedder-policy'), 'require-corp');
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
  }

  const wasmPath = '/tools/easywrite/assets/' + assets.revision + '/' + wasm.path;
  const asset = await fetchRoute(wasmPath, {method:'HEAD'});
  assert.equal(asset.status, 200);
  assert.equal(asset.headers.get('content-type'), 'application/wasm');
  assert.equal(asset.headers.get('content-length'), String(wasm.bytes));
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(asset.headers.get('content-security-policy'), null);
  const pthread = assets.files.find(item => item.path.endsWith('ort-wasm-simd-threaded.mjs'));
  const pthreadFile = join(assetRoot, pthread.path);
  await writeFile(pthreadFile, '');
  await truncate(pthreadFile, pthread.bytes);
  const pthreadResponse = await fetchRoute('/tools/easywrite/assets/' + assets.revision + '/' + pthread.path, {method:'HEAD'});
  assert.equal(pthreadResponse.status, 200);
  assert.equal(pthreadResponse.headers.get('cross-origin-embedder-policy'), 'require-corp');
  assert.equal(pthreadResponse.headers.get('content-security-policy'), worker.headers.get('content-security-policy'));

  for (const path of [
    '/tools/easywrite/anything.html',
    '/tools/easywrite/assets/' + wasm.path,
    '/tools/easywrite/assets/' + assets.revision + '/model/unknown.onnx'
  ]) {
    const missing = await fetchRoute(path);
    assert.equal(missing.status, 404);
    await missing.text();
  }
  const post = await fetchRoute('/tools/easywrite/', {method:'POST'});
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
  const adjacent = await fetchRoute('/sandbox/works/example.html');
  assert.equal(adjacent.headers.get('content-security-policy'), null);
  assert.equal(await adjacent.text(), 'Site fallback');
});
