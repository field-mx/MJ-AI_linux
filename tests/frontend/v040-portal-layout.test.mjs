import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderLearn} from '../../src/pages/learn.js';
import {renderSectionNavigation, sectionFor} from '../../src/modules/section-navigation.js';

const read = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');

test('learn keeps all three chapters, the banner and deep links without a second dock', async () => {
  const ctx = {get: async () => ({meta:{}, items:[], locations:[], conferences:[], stories:[]})};
  const route = {view:'learn', section:'present'};
  const html = await renderLearn(route, ctx);
  assert.equal(renderSectionNavigation(route), '');
  assert.equal(ctx.learnExperienceSnapshot.section, 'present');
  assert.deepEqual([...html.matchAll(/data-learn-chapter="(\w+)"/g)].map(m => m[1]), ['past','present','future']);
  assert.match(html, /data-present-stories-root/);
  for (const source of [html, ...['modules/redesign.js','modules/learn-journey-controls.js',
    'styles/sections.css','styles/portal-surfaces.css'].map(read)]) {
    assert.doesNotMatch(source, /learn-era-(nav|slider|index)|data-learn-era|era-dock-height|eraNav/);
  }
  const controls = read('modules/learn-journey-controls.js');
  assert.match(controls, /new IntersectionObserver\(observePosition/);
  assert.match(controls, /history\.replaceState/);
});

test('section navigation uses the same portal shell on lists and every nested route', () => {
  const views = {
    works: ['works','industry','market','task','publish','guide','examples'],
    community: ['info','community','article','post','post-edit','my-posts','my-replies',
      'community-notifications','community-report','community-admin','rankings','models','model','compare']
  };
  for (const [section, routes] of Object.entries(views)) {
    for (const view of routes) {
      assert.equal(sectionFor({view}), section, view);
      assert.ok(renderSectionNavigation({view}).includes('section-tabs-' + section), view);
    }
  }
  assert.equal(sectionFor({view:'learn'}), 'learn');
  assert.equal(sectionFor({view:'rooms'}), null);
  assert.match(read('modules/redesign.js'), /document\.body\.dataset\.portalSection=section/);
  const portal = read('styles/portal.css');
  assert.match(portal, /html:not\(\.reader-scroll-lock\):where\(\[data-portal-section\]\)\s*\{\s*overflow-y: scroll;/);
  assert.doesNotMatch(portal, /scrollbar-gutter:\s*stable/);
  assert.doesNotMatch(portal, /:has\(\.application-search\) #section-navigation/);
  assert.doesNotMatch(read('styles/portal-surfaces.css'), /#main-content|padding-top:\s*76px|\.main\s*\{/);
});

test('portal gutters scale without a fifth desktop column or a single-column mobile override', () => {
  const css = read('styles/portal.css');
  const gutters = [...css.matchAll(/--portal-gutter:\s*([^;]+);/g)].map(m => m[1]);
  assert.deepEqual(gutters, ['12px','24px','clamp(28px, 4vw, 48px)','clamp(36px, 5vw, 64px)']);
  for (const [index, width] of [768,1024,1360].entries()) {
    const block = css.split('@media (min-width: ' + width + 'px) {')[1];
    assert.ok(block?.split('}')[0].includes(gutters[index + 1]), width + 'px');
  }
  assert.doesNotMatch(css, /--feed-columns:\s*(?:1|[5-9])\b/);
  assert.match(css, /@media \(1280px <= width < 1360px\)[^{]*\{[^{]*\[data-view="community"\][^{]*\{\s*--feed-columns:\s*3;/);
});
