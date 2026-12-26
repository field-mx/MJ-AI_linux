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

test('v0.52 mobile/tablet FAB and back-to-top follow section rules (updated in v0.58)', () => {
  const { doc, ctrl, topButton, fabPost } = makeMobileHeaderEnv(600);

  // 1. learn -> neither + nor back-to-top
  doc.body.dataset.view = 'learn';
  ctrl.setSection('learn');
  assert.equal(fabPost.hidden, true);
  assert.equal(topButton.hidden, true);

  // 2. works -> + FAB (?view=work-edit), no back-to-top
  doc.body.dataset.view = 'works';
  ctrl.setSection('works');
  assert.equal(fabPost.hidden, false);
  assert.equal(fabPost.getAttribute('href'), '?view=work-edit');
  assert.equal(topButton.hidden, true);

  // 3. info -> neither
  doc.body.dataset.view = 'info';
  ctrl.setSection('community');
  assert.equal(fabPost.hidden, true);
  assert.equal(topButton.hidden, true);

  // 4. community -> + FAB (?view=post-edit), no back-to-top
  doc.body.dataset.view = 'community';
  ctrl.setSection('community');
  assert.equal(fabPost.hidden, false);
  assert.equal(fabPost.getAttribute('href'), '?view=post-edit');
  assert.equal(topButton.hidden, true);
});

test('v0.52 CSS and dock implement 48x48 circles, high-contrast Home icon, aligned bottom sink, and hidden mobile write button', () => {
  const dockJs = readFileSync(new URL('../../src/modules/global-dock.js', import.meta.url), 'utf8');
  assert.match(dockJs, /dock-home-icon/);
  assert.match(dockJs, /M3 10\.5 12 3l9 7\.5V20a1 1 0 0 1-1 1h-5\.5v-6\.5h-5V21H4a1 1 0 0 1-1-1v-9\.5Z/);

  const dockCss = readFileSync(new URL('../../src/styles/global-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /\.dock-home-icon\s*\{[^}]*left:\s*0;[^}]*top:\s*0;[^}]*width:\s*48px;[^}]*height:\s*48px/);
  assert.match(dockCss, /body\[data-dock-immersive="1"\] \.global-dock-frame > #global-nav \.dock-home-icon\s*\{[^}]*pointer-events:\s*auto;[^}]*cursor:\s*pointer;/);
  assert.match(dockCss, /\.dock-home-icon[\s\S]*color:\s*#111815/);
  assert.match(dockCss, /:root\[data-theme="dark"\] \.global-dock-frame > #global-nav \.dock-home-icon[\s\S]*color:\s*#f4f7f5/);
  assert.match(dockCss, /translate3d\(0,\s*58px,\s*0\)/);

  const communityCss = readFileSync(new URL('../../src/styles/community.css', import.meta.url), 'utf8');
  assert.match(communityCss, /@media \(width <= 1024px\) \{[\s\S]*?\.community-stream \.community-stream-write \{ display: none; \}/);
});
