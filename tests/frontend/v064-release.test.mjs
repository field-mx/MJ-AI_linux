import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {stampFrontendHtml, stampFrontendModule} from '../../scripts/frontend-manifest.mjs';

const src = new URL('../../src/', import.meta.url);
const read = file => readFileSync(new URL(file, src), 'utf8');
const {version} = JSON.parse(read('../package.json'));
const buildId = version + '-123456abcdef';
const assetUrls = html => [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/g)].map(match => match[1]);

test('v064 main and isolated EasyWrite documents share one version and keep separate relative paths', () => {
  assert.equal(version, '0.64.0');
  for (const [file, entry, count] of [['index.html','./app.js',26], ['tools/easywrite/index.html','./easywrite.js',11]]) {
    const source = read(file);
    const urls = assetUrls(source);
    assert.equal(urls.length, count, file);
    assert.equal(new Set(urls).size, count, file);
    assert.ok(urls.includes(entry + '?v=' + version));
    assert.ok(urls.includes((file === 'index.html' ? './styles/' : './dock/') + 'global-dock.css?v=' + version));
    const paths = urls.map(url => url.split('?')[0]);
    assert.deepEqual(urls, paths.map(path => path + '?v=' + version));
    assert.deepEqual(assetUrls(stampFrontendHtml(source, {buildId})), paths.map(path => path + '?v=' + buildId));
    assert.doesNotMatch(source, /<script\b(?![^>]*\bsrc=)/i);
  }
  const routes = [...read('modules/redesign.js').matchAll(/['"](\.\/styles\/[\w-]+\.css(?:\?[^'"]+)?)['"]/g)];
  assert.equal(routes.length, 24);
  for (const [,url] of routes) assert.ok(url.endsWith('?v=' + version), url);
});

test('EasyWrite local ESM imports keep their isolated paths when stamped for delivery', () => {
  const imports = code => [...code.matchAll(/\bfrom\s*['"](\.\/[^'"]+)['"]/g)].map(match => match[1]);
  for (const file of ['easywrite.js', 'trial.js', 'recognition-worker.js']) {
    const code = read('tools/easywrite/' + file);
    const paths = imports(code);
    assert.ok(paths.length, file);
    for (const path of paths) if (path.includes('?')) assert.ok(path.endsWith('?v=' + version), path);
    assert.deepEqual(imports(stampFrontendModule(code, buildId)), paths.map(path => path.split('?')[0] + '?v=' + buildId));
  }
});

test('v064 templates contain no inline event handlers', () => {
  for (const file of readdirSync(src, {recursive:true})) {
    if (/\.(?:html|js)$/.test(file)) assert.doesNotMatch(read(file), /<[a-z][^<>]*\s+on[a-z]+\s*=/i, file);
  }
});
