import assert from 'node:assert/strict';
import test from 'node:test';
import {startTestServer} from '../helpers/test-server.mjs';

test('EasyWrite serves the isolated document’s local script graph, worker and styles without exposing unrelated modules', async t => {
  const server = await startTestServer();
  t.after(server.stop);
  const root = server.baseUrl + '/tools/easywrite/';
  const page = await fetch(root);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('cross-origin-embedder-policy'), 'require-corp');
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  const html = await page.text();
  const queue = new Set();
  const modules = new Set();
  for (const [, path] of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/g)) {
    queue.add(new URL(path, root).href);
  }
  for (const url of queue) {
    assert.ok(url.startsWith(root), url);
    const response = await fetch(url);
    assert.equal(response.status, 200, url);
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const path = new URL(url).pathname.slice('/tools/easywrite/'.length);
    const script = path.endsWith('.js');
    assert.equal(response.headers.get('content-type').split(';')[0], script ? 'text/javascript' : 'text/css', path);
    const text = await response.text();
    if (!script) continue;
    modules.add(path);
    for (const [, ref] of text.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\bnew URL\(\s*)['"](\.{1,2}\/[^'"]+\.js(?:\?[^'"]*)?)['"]/g)) {
      queue.add(new URL(ref, url).href);
    }
    if (['dock/mobile-drawer.js', 'dock/shared-ui.js', 'dock/router.js'].includes(path)) {
      const shared = await fetch(server.baseUrl + '/modules/' + path.slice('dock/'.length));
      assert.equal(shared.status, 200);
      assert.equal(text, await shared.text(), path);
    }
  }
  for (const path of ['recognition-worker.js', 'dock/mobile-drawer.js', 'dock/shared-ui.js', 'dock/router.js',
    'dock/work-page-theme.js', 'dock/work-comments.js', 'dock/like-button.js']) assert.ok(modules.has(path), path);
  for (const path of ['dock/redesign.js', 'dock/router.js.map', 'dock/Router.js', 'dock/admin-console.js', 'modules/router.js']) {
    assert.equal((await fetch(root + path)).status, 404, path);
  }
});
