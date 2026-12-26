import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const srcDir = fileURLToPath(new URL('../../src/', import.meta.url));
const read = rel => readFileSync(join(srcDir, rel), 'utf8');

function walkFiles(dir, exts) {
  const out = [];
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

test('v0.32 completely removes #floating-actions, .quick-toggle, and right-rail reservations across src/', () => {
  const files = walkFiles(srcDir, ['.js', '.css', '.html']);
  const forbidden = /#floating-actions|\bfloating-actions\b|\bhas-floating-actions\b|\bquick-toggle\b|\blb-mobile-quick\b/;
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, forbidden, `Unexpected floating dock reference in ${file}`);
  }
  const redesign = read('modules/redesign.js');
  assert.match(redesign, /data-app-download-button/);
  const html = read('index.html');
  assert.match(html, /data-action="app" data-app-download-button hidden/);
});

test('v0.32 aligns #section-navigation to the exact width of each feed shell across viewports', () => {
  const portal = read('styles/portal.css');
  assert.match(portal, /#section-navigation\s*\{\s*width:\s*100%;\s*margin-inline:\s*auto;/);
  assert.doesNotMatch(portal, /\[data-view="[^"]+"\][^{]*#section-navigation\s*\{/);
});

test('v0.32 uses Xiaohongshu-style 2-column community shell with unified portal width across 1280/1440/1920', () => {
  const community = read('styles/community.css');
  assert.match(
    community,
    /\.community-stream\{display:grid;grid-template-columns:var\(--community-sidebar-width,172px\) minmax\(0,1fr\);column-gap:var\(--community-sidebar-gap,22px\);align-items:start;width:min\(100%,var\(--community-shell-width,100%\)\);margin:0 auto/
  );
  assert.doesNotMatch(community, /minmax\(176px,1fr\) minmax\(0,var\(--feed-grid-width\)\) minmax\(176px,1fr\)/);
  assert.doesNotMatch(community, /@media \(width < 1560px\)/);
  assert.match(community, /@media \(width < 1024px\)/);

  const portal = read('styles/portal.css');
  assert.match(portal, /--portal-content-max:\s*1440px/);
  assert.match(portal, /--community-shell-width:\s*min\(var\(--portal-content-max\),\s*100%\)/);
  assert.match(portal, /@media \(min-width: 1280px\)[\s\S]*?--feed-columns:\s*4;/);
  assert.match(portal, /@media \(min-width: 1600px\)[\s\S]*?--community-sidebar-width:\s*184px/);
  assert.doesNotMatch(portal, /--feed-columns:\s*5|calc\(100vw - 384px\)/);
  assert.doesNotMatch(read('styles/portal-surfaces.css'), /max-width:\s*1280px/);
});

test('v0.32 updates cache-busting query versions in core and route styles', () => {
  const html = read('index.html');
  for (const sheet of [
    './styles.css?v=0.64.0',
    './styles/portal.css?v=0.64.0',
    './styles/community.css?v=0.64.0',
    './styles/portal-surfaces.css?v=0.64.0',
    './styles/discover.css?v=0.64.0',
    './styles/sections.css?v=0.64.0',
    './styles/presentation.css?v=0.64.0',
    './styles/collaboration.css?v=0.64.0',
    './styles/leaderboard.css?v=0.64.0',
    './styles/mobile-reader.css?v=0.64.0',
    './styles/work-studio.css?v=0.64.0',
    './app.js?v=0.64.0'
  ]) {
    const lazy = /\/(leaderboard|work-studio)\.css/.test(sheet);
    assert.ok((lazy ? read('modules/redesign.js') : html).includes(sheet),sheet);
  }
});
