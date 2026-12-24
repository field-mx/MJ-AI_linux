import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountMobileHeader } from '../../src/modules/mobile-header.js';

function makeScrollEnv() {
  const listeners = new Map();
  const view = {
    scrollY: 0,
    innerHeight: 812,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    scrollTo() {}
  };
  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    hidden: false,
    className: '',
    innerHTML: '',
    dataset: {},
    style: { setProperty() {} },
    setAttribute() {},
    addEventListener() {}
  });
  const doc = {
    defaultView: view,
    documentElement: { scrollHeight: 3000 },
    createElement: makeEl,
    getElementById: () => ({ focus() {}, tabIndex: 0 }),
    body: {
      dataset: {},
      style: { setProperty() {} },
      append() {}
    }
  };
  const header = { ownerDocument: doc, offsetHeight: 56, dataset: {} };
  const prevRO = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} };
  try {
    const mobile = { matches: true, addEventListener() {} };
    const ctrl = mountMobileHeader(header, mobile);
    ctrl.setSection('works');
    const triggerScroll = (y) => {
      view.scrollY = y;
      listeners.get('scroll')?.();
    };
    return { doc, view, ctrl, triggerScroll };
  } finally {
    globalThis.ResizeObserver = prevRO;
  }
}

test('v0.54 scroll hysteresis requires >=130px downward & >=90px upward with 260ms cooldown and iOS bounce clamp', () => {
  const origNow = Date.now;
  let now = 1000;
  Date.now = () => now;
  try {
    const { doc, ctrl, triggerScroll } = makeScrollEnv();

    // Small downward scroll (60px) must NOT collapse
    triggerScroll(60);
    assert.equal(doc.body.dataset.dockImmersive, undefined);

    // Direction reversal clears accumulator, then +100px still < 130px -> NOT collapse
    triggerScroll(50);
    triggerScroll(150);
    assert.equal(doc.body.dataset.dockImmersive, undefined);

    // Continue downward (+40px -> total 140px >= 130px and y=190 >= 120) -> collapses
    triggerScroll(190);
    assert.equal(doc.body.dataset.dockImmersive, '1');

    // Immediate small upward scroll within 260ms cooldown OR < 90px -> stays collapsed
    now += 100;
    triggerScroll(140); // -50px
    assert.equal(doc.body.dataset.dockImmersive, '1');

    // Past cooldown (260ms) and cumulative upward >= 90px (190 -> 95 = -95px, or 140 -> 95 after +50? Wait: 190->140 is -50, 140->95 is -45, total -95)
    now += 300;
    triggerScroll(95);
    assert.equal(doc.body.dataset.dockImmersive, undefined);

    // Collapse again, then test iOS bottom rubber-band bounce (> maxScroll 2188) does not falsely expand
    now += 300;
    triggerScroll(230);
    assert.equal(doc.body.dataset.dockImmersive, '1');
    now += 300;
    triggerScroll(2300); // clamped to 2188
    triggerScroll(2220); // clamped to 2188 -> delta 0, stays collapsed
    assert.equal(doc.body.dataset.dockImmersive, '1');

    // y <= 40 unconditionally expands
    triggerScroll(30);
    assert.equal(doc.body.dataset.dockImmersive, undefined);

    ctrl.resetPosition();
    assert.equal(doc.body.dataset.dockImmersive, undefined);
  } finally {
    Date.now = origNow;
  }
});

test('v0.54 CSS uses 58px/600px wide pill, 500ms spring curve, and 70px synchronized circle sink', () => {
  const dockCss = readFileSync(new URL('../../src/styles/global-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /--section-tabs-bottom:\s*calc\(74px \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(dockCss, /width:\s*min\(calc\(100vw - 16px\),\s*600px\);[\s\S]*height:\s*58px;[\s\S]*border-radius:\s*29px;/);
  assert.match(dockCss, /500ms cubic-bezier\(0\.34, 1\.22, 0\.64, 1\)/);
  assert.match(dockCss, /500ms cubic-bezier\(0\.34, 1\.24, 0\.64, 1\)/);
  assert.match(dockCss, /420ms cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
  assert.match(dockCss, /translate3d\(0,\s*70px,\s*0\)/);
});
