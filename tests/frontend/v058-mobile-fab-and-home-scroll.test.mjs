import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountMobileHeader } from '../../src/modules/mobile-header.js';

function makeHeaderEnv(scrollY = 600) {
  const appended = [];
  const view = {
    scrollY,
    innerHeight: 812,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    scrollTo() {}
  };
  const makeEl = (tag) => {
    const attrs = {};
    return {
      tagName: tag.toUpperCase(),
      hidden: false,
      className: '',
      innerHTML: '',
      dataset: {},
      style: { setProperty() {} },
      setAttribute(k, v) { attrs[k] = v; },
      getAttribute(k) { return attrs[k]; },
      addEventListener() {}
    };
  };
  const doc = {
    defaultView: view,
    documentElement: { scrollHeight: 2400 },
    createElement: makeEl,
    getElementById: () => ({ focus() {}, tabIndex: 0 }),
    body: {
      dataset: {},
      style: { setProperty() {} },
      append(el) { appended.push(el); }
    }
  };
  const header = { ownerDocument: doc, offsetHeight: 56, dataset: {} };
  const prevRO = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} };
  try {
    const ctrl = mountMobileHeader(header, { matches: true, addEventListener() {} });
    const topButton = appended.find(el => el.className.includes('mobile-back-to-top'));
    const fabPost = appended.find(el => el.className.includes('mobile-fab-post'));
    return { doc, ctrl, topButton, fabPost };
  } finally {
    globalThis.ResizeObserver = prevRO;
  }
}

test('v0.58 hides all mobile back-to-top buttons and maps + FAB to works, market, and community', () => {
  const { doc, ctrl, topButton, fabPost } = makeHeaderEnv(600);

  doc.body.dataset.view = 'works';
  ctrl.setSection('works');
  assert.equal(topButton.hidden, true);
  assert.equal(fabPost.hidden, false);
  assert.equal(fabPost.getAttribute('href'), '?view=work-edit');
  assert.equal(fabPost.getAttribute('aria-label'), '发布案例');

  doc.body.dataset.view = 'market';
  ctrl.setSection('works');
  assert.equal(topButton.hidden, true);
  assert.equal(fabPost.hidden, false);
  assert.equal(fabPost.getAttribute('href'), '?view=publish');
  assert.equal(fabPost.getAttribute('aria-label'), '发布任务');

  doc.body.dataset.view = 'community';
  ctrl.setSection('community');
  assert.equal(topButton.hidden, true);
  assert.equal(fabPost.hidden, false);
  assert.equal(fabPost.getAttribute('href'), '?view=post-edit');
  assert.equal(fabPost.getAttribute('aria-label'), '发布帖子');

  for (const [viewName, sec] of [['learn', 'learn'], ['info', 'community'], ['post', 'community'], ['work-edit', 'works']]) {
    doc.body.dataset.view = viewName;
    ctrl.setSection(sec);
    assert.equal(topButton.hidden, true);
    assert.equal(fabPost.hidden, true);
  }

  const dockCss = readFileSync(new URL('../../src/styles/global-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /body\.redesign-active :is\(\.info-back-to-top, \[data-info-top\], \.mobile-back-to-top\)\s*\{\s*display:\s*none\s*!important;\s*\}/);
});

test('v0.58 clicking retracted Home circle expands dock and smoothly scrolls to top', () => {
  const dockJs = readFileSync(new URL('../../src/modules/global-dock.js', import.meta.url), 'utf8');
  assert.match(dockJs, /if \(doc\.body\.dataset\.dockImmersive === '1'\)[\s\S]*delete doc\.body\.dataset\.dockImmersive;[\s\S]*view\.scrollTo\?\.\(\{top:\s*0,\s*behavior:/);
});
