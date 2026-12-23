import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountMobileHeader } from '../../src/modules/mobile-header.js';

function makeMobileHeaderEnv(scrollY = 0) {
  const appended = [];
  const listeners = new Map();
  const view = {
    scrollY,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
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
    const mobile = { matches: true, addEventListener() {} };
    const ctrl = mountMobileHeader(header, mobile);
    const topButton = appended.find(el => el.className.includes('mobile-back-to-top'));
    const fabPost = appended.find(el => el.className.includes('mobile-fab-post'));
    return { doc, view, ctrl, topButton, fabPost };
  } finally {
    globalThis.ResizeObserver = prevRO;
  }
}

test('v0.52 mobile/tablet FAB and back-to-top strictly follow 4-section rules', () => {
  const { doc, view, ctrl, topButton, fabPost } = makeMobileHeaderEnv(600);

  // 1. learn -> neither + nor back-to-top
  doc.body.dataset.view = 'learn';
  ctrl.setSection('learn');
  assert.equal(fabPost.hidden, true);
  assert.equal(topButton.hidden, true);

  // 2. works -> only back-to-top when scrolled >= 400
  doc.body.dataset.view = 'works';
  ctrl.setSection('works');
  assert.equal(fabPost.hidden, true);
  assert.equal(topButton.hidden, false);
  view.scrollY = 100;
  ctrl.resetPosition();
  assert.equal(topButton.hidden, true);

  // 3. info -> neither .mobile-back-to-top nor + ([data-info-top] handles back-to-top)
  view.scrollY = 600;
  doc.body.dataset.view = 'info';
  ctrl.setSection('community');
  assert.equal(fabPost.hidden, true);
  assert.equal(topButton.hidden, true);

  // 4. community -> only + FAB, no back-to-top
  doc.body.dataset.view = 'community';
  ctrl.setSection('community');
  assert.equal(fabPost.hidden, false);
  assert.equal(topButton.hidden, true);
});

test('v0.52 CSS and dock implement 52x52 circles, high-contrast Home icon, aligned bottom sink, and hidden mobile write button', () => {
  const dockJs = readFileSync(new URL('../../src/modules/global-dock.js', import.meta.url), 'utf8');
  assert.match(dockJs, /dock-home-icon/);
  assert.match(dockJs, /M3 10\.5 12 3l9 7\.5V20a1 1 0 0 1-1 1h-5\.5v-6\.5h-5V21H4a1 1 0 0 1-1-1v-9\.5Z/);

  const dockCss = readFileSync(new URL('../../src/styles/global-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /body\[data-dock-immersive="1"\] \.global-dock-frame > #global-nav[\s\S]*width:\s*52px;[\s\S]*height:\s*52px/);
  assert.match(dockCss, /\.dock-home-icon[\s\S]*color:\s*#111815/);
  assert.match(dockCss, /:root\[data-theme="dark"\] \.global-dock-frame > #global-nav \.dock-home-icon[\s\S]*color:\s*#f4f7f5/);
  assert.match(dockCss, /translate3d\(0,\s*64px,\s*0\)/);

  const communityCss = readFileSync(new URL('../../src/styles/community.css', import.meta.url), 'utf8');
  assert.match(communityCss, /@media \(width <= 1024px\) \{[\s\S]*?\.community-stream \.community-stream-write \{ display: none; \}/);
});
