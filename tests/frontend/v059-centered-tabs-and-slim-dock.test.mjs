import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderLearnExperience } from '../../src/pages/learn-experience.js';
import { renderSectionNavigation } from '../../src/modules/section-navigation.js';
import { renderMarket } from '../../src/pages/market.js';

test('v0.59 learn past section removes RSS and major-events cluster/flash tabs while preserving timeline', () => {
  const html = renderLearnExperience({ section: 'past', timeline: [], failed: [] }, { view: 'learn', section: 'past' }, {});
  assert.doesNotMatch(html, /订阅 RSS|大事件聚合榜|7×24 实时快讯|major-events-shell/);
  assert.match(html, /data-events-history-panel/);
});

test('v0.59 section navigation uses centered underline dual tabs without breadcrumbs and single desktop create action', () => {
  const worksNav = renderSectionNavigation({ view: 'works' });
  assert.doesNotMatch(worksNav, /section-location/);
  assert.match(worksNav, /section-nav-bar/);
  assert.match(worksNav, /href="\?view=work-edit"[^>]*>\+ 上传工具/);

  const marketNav = renderSectionNavigation({ view: 'market' });
  assert.doesNotMatch(marketNav, /section-location/);
  assert.match(marketNav, /data-action="publish"[^>]*>\+ 发布任务/);

  const sectionsCss = readFileSync(new URL('../../src/styles/sections.css', import.meta.url), 'utf8');
  assert.match(sectionsCss, /grid-template-columns:\s*1fr auto 1fr/);
  assert.match(sectionsCss, /width:\s*28px;\s*height:\s*2\.5px/);
});

test('v0.59 market removes duplicate plaza-intro publish button and global-dock.css uses slimmer 48px dock', async () => {
  const marketHtml = await renderMarket({ view: 'market' }, {
    get: async (path) => path.includes('industries') ? { items: [{ id: 'dev', name: '编程' }] } : { items: [], total: 0, page: 1, pageSize: 20 }
  });
  assert.doesNotMatch(marketHtml, /<div class="plaza-intro">[\s\S]*发布需求/);

  const dockCss = readFileSync(new URL('../../src/styles/global-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /--dock-bottom:\s*max\(10px,\s*calc\(env\(safe-area-inset-bottom, 0px\) \* 0\.55\)\)/);
  assert.match(dockCss, /height:\s*48px;[\s\S]*border-radius:\s*24px;/);
});
