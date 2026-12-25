import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {defaultPageTheme, validatePageTheme} from '../../src/modules/work-page-theme.js';
import {defaultWorkLayout, mountWorkThemeRuntime, themeImageSource} from '../../src/modules/work-theme-runtime.js';
import {createStudioHistory} from '../../src/modules/work-studio-editor.js';
import {renderWorkDetailBody} from '../../src/pages/work-detail.js';
import {renderCreatorProfileBody} from '../../src/pages/creator-profile.js';
import {ownedEasyWrite} from '../../src/modules/work-theme-entry.js';
import {handleEasyWrite} from '../../server/routes/easywrite.mjs';
import {startTestServer} from '../helpers/test-server.mjs';

const readSource = file => readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8');

test('the same runtime applies the shared site default and all supported frames, then orders and sizes real blocks', () => {
  const style = () => ({setProperty(key, value) { this[key] = value; }});
  const surface = {style: style(), dataset: {}, toggleAttribute() {}, querySelector() { return grid; }};
  const ids = ['author_ip', 'app_stage', 'hero_header', 'intro_body'];
  const grid = {
    children: ids.map(id => ({dataset: {themeBlock: id}, style: style()})),
    insertBefore(node, target) {
      this.children.splice(this.children.indexOf(node), 1);
      this.children.splice(target ? this.children.indexOf(target) : this.children.length, 0, node);
    }
  };
  const dock = [];
  const runtime = mountWorkThemeRuntime(surface, {setDockTheme: theme => dock.push(theme)});
  const order = () => grid.children.map(element => element.dataset.themeBlock);
  assert.equal(surface.style['--wt-page-bg'], '');
  assert.equal(surface.style['--wt-text'], '');
  assert.equal(surface.style['--wt-shadow'], 'none');
  assert.equal(surface.dataset.frameStyle, 'minimal');
  assert.equal(dock.at(-1), null);
  assert.deepEqual(order(), ['hero_header', 'author_ip', 'app_stage', 'intro_body']);

  const css = readSource('styles/work-theme-frames.css');
  for (const frame of ['minimal', 'hairline', 'double_vintage', 'dashed_sketch', 'stamp_scallop', 'pixel_step', 'neon_glow', 'academy_corner']) {
    const theme = defaultWorkLayout();
    theme.frame.style = frame;
    theme.layout.blocks[0].visible = false;
    const stage = theme.layout.blocks.find(block => block.id === 'app_stage');
    stage.colSpan = 6;
    stage.height = 'tall';
    theme.layout.blocks.unshift(...theme.layout.blocks.splice(2, 1));
    runtime.apply(theme);
    assert.equal(surface.style['--wt-page-bg'], theme.colors.pageBg);
    assert.equal(surface.style['--wt-text'], theme.colors.text);
    assert.equal(surface.dataset.frameStyle, frame);
    assert.ok(css.includes('[data-frame-style="' + frame + '"]'));
    assert.equal(grid.children[0], runtime.blocks.get('app_stage'));
    assert.equal(grid.children[0].style['--wt-span'], '6');
    assert.equal(grid.children[0].dataset.themeHeight, 'tall');
    assert.equal(runtime.blocks.get('hero_header').hidden, true);
    for (const id of ids.slice(0, 2)) {
      const locked = structuredClone(theme);
      locked.layout.blocks.find(block => block.id === id).visible = false;
      assert.throws(() => validatePageTheme(locked), TypeError);
    }
  }
  assert.match(css, /repeat\(12, minmax\(0, 1fr\)\)/);
  assert.match(css, /\[data-wt-preview="phone"\] [^{}]+\{ grid-column: 1; \}/);
  runtime.apply(null);
  assert.deepEqual(order(), ['hero_header', 'author_ip', 'app_stage', 'intro_body']);
  assert.equal(dock.at(-1), null);
});

test('undo and redo retain over 30 independent edits and treat default restoration as an edit', () => {
  const history = createStudioHistory(null);
  for (let angle = 0; angle < 40; angle++) {
    const theme = defaultWorkLayout();
    theme.colors.pageGradientAngle = angle;
    assert.equal(history.record(theme), true);
  }
  assert.equal(history.record(null), true);
  for (let angle = 39; angle >= 0; angle--) {
    history.undo();
    assert.equal(history.current.colors.pageGradientAngle, angle);
  }
  history.undo();
  assert.equal(history.current, null);
  assert.equal(history.canUndo, false);
  for (let angle = 0; angle < 40; angle++) {
    history.redo();
    assert.equal(history.current.colors.pageGradientAngle, angle);
  }
  history.redo();
  assert.equal(history.current, null);
  assert.equal(history.canRedo, false);
  history.undo();
  history.record(defaultPageTheme());
  assert.equal(history.canRedo, false);
});

test('public work pages and contributor profiles gate all author controls', () => {
  const work = {id: 'fixture', title: '<b>标题</b>'};
  const creator = {id: 'owner', name: '作者'};
  const payload = {work, author: creator};
  const profile = {creator, works: [work, {id: 'easywrite', builtinTool: true}]};
  for (const viewerId of [undefined, 'visitor']) {
    assert.doesNotMatch(renderWorkDetailBody(payload, {viewerId}), /data-studio-owner|装修此页|装修作品页/);
    assert.doesNotMatch(renderCreatorProfileBody(profile, {viewerId}), /装修作品页|customize=1/);
  }
  assert.match(renderWorkDetailBody(payload, {viewerId: 'owner'}), /data-studio-owner/);
  assert.match(renderWorkDetailBody(payload, {viewerId: 'owner'}), /&lt;b&gt;标题&lt;\/b&gt;/);
  const owned = renderCreatorProfileBody(profile, {viewerId: 'owner'});
  assert.doesNotMatch(owned, /\?view=work&amp;id=fixture&amp;customize=1/);
  assert.doesNotMatch(owned, /\/tools\/easywrite\/\?customize=1/);
  assert.match(owned, /\?view=work&amp;id=fixture/);
  assert.equal(ownedEasyWrite({canConfigure: true, viewerId: 'visitor', author: creator}, 'visitor'), null);
  assert.equal(ownedEasyWrite({canConfigure: true, viewerId: 'owner', author: creator}, 'owner').id, 'easywrite');
});

test('EasyWrite serves all shared dependencies under the existing isolation policy', async t => {
  const publicRoot = fileURLToPath(new URL('../../src/', import.meta.url));
  const server = createServer((req, res) => handleEasyWrite(req, res, new URL(req.url, 'http://localhost'), publicRoot));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/tools/easywrite/';
  const page = await fetch(base);
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('cross-origin-embedder-policy'), 'require-corp');
  const csp = page.headers.get('content-security-policy');
  assert.match(csp, /img-src 'self'$/);
  assert.doesNotMatch(csp, /unsafe-inline|blob:|data:/);
  const markup = await page.text();
  assert.match(markup, /data-theme-block="hero_header"/);
  assert.doesNotMatch(markup, /intro_header|装修此页|装修作品页/);
  for (const asset of ['work-theme-runtime.js','work-studio-editor.js','work-page-theme.js','theme-contrast.js','api-client.js','work-theme-frames.css','work-studio.css']) {
    const response = await fetch(base + 'dock/' + asset, {method: 'HEAD'});
    assert.equal(response.status, 200, asset);
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
  }
});

test('an uploaded preview is bound to the work, active owner and one real session', async t => {
  const password = 'Stage4FixtureOnly12!';
  const actor = id => ({
    id, name: id, email: id + '@example.test', emailVerifiedAt: '2026-12-02T08:30:00Z',
    passwordSalt: id, passwordHash: scryptSync(password, id, 64).toString('hex')
  });
  const work = (id, authorId) => ({id, authorId, status: 'published', title: id, summary: '本地测试',
    type: 'app', category: 'research', subCategory: 'science', stats: {}, versions: []});
  const fixture = JSON.parse(readFileSync(new URL('../fixtures/business-store.json', import.meta.url), 'utf8'));
  const server = await startTestServer({businessFixture: {...fixture, users: [actor('owner'), actor('visitor'), {...actor('admin'), isAdmin: true}],
    creatorWorks: [work('one', 'owner'), work('two', 'owner'), work('three','visitor')]}});
  t.after(server.stop);
  const get = (path, cookie, options = {}) => fetch(server.baseUrl + path, {
    method: options.method || 'GET', headers: {...(cookie && {cookie}), ...options.headers}, body: options.body
  });
  async function login(id) {
    const response = await get('/api/auth/login', null, {method: 'POST',
      headers: {origin: server.baseUrl, 'content-type': 'application/json'},
      body: JSON.stringify({identifier: id + '@example.test', password})});
    assert.equal(response.status, 200);
    return response.headers.getSetCookie().find(value => value.startsWith('mijie_session=')).split(';')[0];
  }
  const owner = await login('owner'), secondOwnerSession = await login('owner'), visitor = await login('visitor'), admin = await login('admin');
  const binding = await get('/api/admin/works/easywrite', admin, {method: 'PUT',
    headers: {origin: server.baseUrl, 'content-type': 'application/json'}, body: JSON.stringify({creatorId: 'owner'})});
  assert.equal(binding.status, 200);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNkSGFgYGBgYmBgYGBgAAAE2gBoikBLRwAAAABJRU5ErkJggg==', 'base64');
  for (const path of ['/api/me/works/one/page-theme','/api/easywrite/page-theme']) {
    const upload = await get(path + '/background', owner, {method: 'POST',
      headers: {origin: server.baseUrl, 'content-type': 'image/png'}, body: png});
    assert.equal(upload.status, 201);
    assert.equal(upload.headers.get('cache-control'), 'private, no-store');
    const {backgroundImage, previewUrl} = await upload.json();
    assert.equal(themeImageSource(backgroundImage.url, previewUrl), previewUrl);
    assert.equal(themeImageSource(backgroundImage.url, previewUrl + '#extra'), backgroundImage.url);
    assert.equal(themeImageSource(backgroundImage.url, previewUrl.replace(/\/works\/[^/]+\//, '/works/two/')), backgroundImage.url);
    for (const cookie of [null, visitor, admin, secondOwnerSession]) assert.equal((await get(previewUrl, cookie)).status, 404);
    const preview = await get(previewUrl, owner);
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get('cache-control'), 'private, no-store');
    assert.equal(preview.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), png);
    assert.equal((await get(previewUrl + '&extra=1', owner)).status, 404);
    assert.equal((await get(previewUrl, owner, {headers: {'sec-fetch-site': 'cross-site'}})).status, 404);
    assert.equal((await get(previewUrl.replace(/\/works\/[^/]+\//, '/works/two/'), owner)).status, 404);
    assert.equal((await get(backgroundImage.url, owner)).status, 404);
    const theme = defaultWorkLayout();
    theme.backgroundImage.url = backgroundImage.url;
    const put = await get(path, owner, {method: 'PUT', headers: {origin: server.baseUrl, 'content-type': 'application/json'}, body: JSON.stringify(theme)});
    assert.equal(put.status, 200);
    assert.equal((await get(backgroundImage.url)).status, 200);
    assert.equal((await get(path, owner, {method: 'DELETE', headers: {origin: server.baseUrl}})).status, 200);
    assert.equal((await get(backgroundImage.url)).status, 404);
  }
});
