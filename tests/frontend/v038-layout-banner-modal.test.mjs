import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const srcDir = fileURLToPath(new URL('../../src/', import.meta.url));
const read = rel => readFileSync(join(srcDir, rel), 'utf8');

test('v0.38 Bug 1: reader overlays preserve browse-shell width and compensate scrollbar without scaling background', () => {
  const redesign = read('modules/redesign.js');
  assert.match(redesign, /const readerSource=communityOverlay\?'community':cardReader\?\(cardSourceView\[route\.view\]\|\|''\):'';/);
  assert.match(redesign, /document\.body\.dataset\.readerSource=readerSource/);
  assert.match(redesign, /document\.documentElement\.style\.setProperty\('--reader-scrollbar-gap',scrollbarGap\+'px'\)/);
  assert.match(redesign, /document\.documentElement\.classList\.add\('reader-scroll-lock'\)/);
  assert.match(redesign, /document\.documentElement\.classList\.remove\('reader-scroll-lock'\)/);

  const community = read('styles/community.css');
  assert.match(community, /html\.reader-scroll-lock,\s*html:has\(\.card-reader-dialog\[open\]\)\s*\{\s*overflow-y:\s*hidden;\s*padding-right:\s*var\(--reader-scrollbar-gap,\s*0px\);\s*box-sizing:\s*border-box;\s*\}/);

  const portal = read('styles/portal.css');
  assert.match(portal, /\[data-reader-source="community"\],\[data-reader-source="info"\],\[data-reader-source="market"\]/);

  const surfaces = read('styles/portal-surfaces.css');
  assert.match(surfaces, /:not\(:where\(\[data-view="learn"\],\[data-view="community"\],\[data-view="info"\],\[data-view="works"\],\[data-view="market"\],\[data-reader-source="community"\],\[data-reader-source="info"\],\[data-reader-source="market"\]\)\) \.main/);
});

test('v0.38 Bug 2: learn banner prev/next arrows stay vertically centered across all states and never overlap copy', () => {
  const sections = read('styles/sections.css');
  assert.match(sections, /\.learn-banner-slide\{[^}]*display:flex/);
  assert.match(sections, /\.learn-banner-card\{[^}]*height:100%/);
  assert.match(sections, /\.learn-banner-overlay\{[^}]*padding:28px 72px 58px 72px/);
  assert.match(sections, /\.learn-banner-paper-body\{[^}]*padding:28px 72px 58px 72px/);
  assert.match(sections, /\.learn-banner-nav\{[^}]*top:0;bottom:0;margin-block:auto;margin-inline:0;padding:0;transform:none;translate:none/);
  assert.match(sections, /button\.learn-banner-nav:is\(:hover,:active,:focus,:focus-visible\):not\(:disabled\)\{transform:none;translate:none;filter:none\}/);

  const surfaces = read('styles/portal-surfaces.css');
  assert.match(surfaces, /button:not\(\.atlas-marker\):not\(\.atlas-zoom button\):not\(\.learn-banner-nav\)/);
});

test('v0.38 Bug 3: learn, works, market, info, and community share one unified width and enlarged desktop cards', () => {
  const portal = read('styles/portal.css');
  assert.match(portal, /--portal-content-max:\s*1856px;/);
  assert.match(portal, /--feed-grid-width:\s*min\(var\(--portal-content-max\), 100%\);/);
  assert.match(portal, /--community-shell-width:\s*min\(var\(--portal-content-max\), 100%\);/);
  assert.match(portal, /@media \(min-width: 1280px\)[\s\S]*?--feed-columns:\s*4;/);
  assert.match(portal, /@media \(min-width: 1360px\)[\s\S]*?--feed-columns:\s*4;/);
  assert.match(portal, /@media \(min-width: 1680px\)[\s\S]*?--feed-columns:\s*5;[\s\S]*?\[data-view="community"\][\s\S]*?--feed-columns:\s*4;/);

  const surfaces = read('styles/portal-surfaces.css');
  assert.match(surfaces, /\.learn-journey\s*\{[\s\S]*?width:\s*min\(100%,\s*var\(--portal-content-max,\s*1856px\)\);[\s\S]*?margin-inline:\s*auto;/);
  assert.match(surfaces, /#learn-era-nav\s*\{[\s\S]*?left:\s*max\(var\(--portal-gutter,\s*24px\),\s*calc\(\(100% - var\(--portal-content-max,\s*1856px\)\) \/ 2\)\)/);

  const html = read('index.html');
  for (const asset of [
    './styles/portal.css?v=0.38.0',
    './styles/discover.css?v=0.38.0',
    './styles/sections.css?v=0.38.0',
    './styles/community.css?v=0.38.0',
    './styles/portal-surfaces.css?v=0.38.0',
    './app.js?v=0.38.0'
  ]) {
    assert.ok(html.includes(asset), `Expected ${asset} in src/index.html`);
  }
});
