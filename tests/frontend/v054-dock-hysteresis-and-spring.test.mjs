import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountMobileHeader } from '../../src/modules/mobile-header.js';

function makeScrollEnv() {
  const listeners = new Map();
  const frames = new Map();
  const flush = () => {
    const pending = [...frames.values()];
    frames.clear();
    for (const frame of pending) frame();
  };
  let id = 0, observer, change;
  const view = {
    scrollY: 0,
    requestAnimationFrame(callback) { frames.set(++id,callback); return id; },
    cancelAnimationFrame(token) { frames.delete(token); },
    MutationObserver: class { constructor(fn) { observer=fn; } observe() {} },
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
    const mobile = { matches: true, addEventListener(type,fn) { change=fn; } };
    const ctrl = mountMobileHeader(header, mobile);
    ctrl.setSection('works');
    const enqueue = (y) => {
      view.scrollY = y;
      listeners.get('scroll')?.();
    };
    const triggerScroll=y=>{enqueue(y);flush();};
    const resize=matches=>{mobile.matches=matches;change();};
    const notifyHome=()=>{delete doc.body.dataset.dockImmersive;observer([{attributeName:'data-dock-immersive'}]);};
    return { doc, view, ctrl, triggerScroll, enqueue, flush, queued:()=>frames.size, notifyHome, resize };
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

test('coalesces rapid scroll events and discards a stale downward frame after Home or a viewport reset', () => {
  const { doc,ctrl,enqueue,flush,queued,notifyHome,resize } = makeScrollEnv();
  enqueue(70); enqueue(140); enqueue(240);
  assert.equal(queued(),1);
  assert.equal(doc.body.dataset.dockImmersive,undefined);
  flush();
  assert.equal(doc.body.dataset.dockImmersive,'1');
  enqueue(480);
  notifyHome();
  assert.equal(queued(),0);
  enqueue(170); enqueue(0); flush();
  assert.equal(doc.body.dataset.dockImmersive,undefined);
  enqueue(200); ctrl.resetPosition();
  assert.equal(queued(),0);
  enqueue(380); resize(false);
  assert.equal(queued(),0);
  resize(true);
  enqueue(390); flush();
  assert.equal(doc.body.dataset.dockImmersive,undefined);
});

test('v0.64 fixed Dock geometry clips left to 48px and keeps hit targets separate', () => {
  const css = readFileSync(new URL('../../src/styles/global-dock.css', import.meta.url), 'utf8');
  const fold=css.match(/body\[data-dock-immersive="1"\] \.global-dock-frame > #global-nav \{([^}]+)\}/)[1];
  assert.match(fold, /clip-path: inset\(0 calc\(100% - 48px\) 0 0 round 24px\)/);
  assert.match(fold, /transform: translate3d\(calc\(14px - max\(8px, \(100vw - 600px\) \/ 2\)\), 0, 0\)/);
  assert.match(fold, /pointer-events: none/);
  assert.doesNotMatch(fold, /\b(?:width|height|padding|border-radius|left):/);
  assert.match(css, /#global-nav \.dock-nav-label \{ display: block;/);
  assert.match(css, /prefers-reduced-motion: reduce[^]*#global-nav[^]*transition: none/);
  assert.match(css, /width:\s*min\(calc\(100vw - 16px\),\s*600px\);[\s\S]*height:\s*48px;[\s\S]*border-radius:\s*24px;/);
  assert.match(css, /--section-tabs-bottom:\s*calc\(var\(--dock-bottom\) \+ 56px\)/);
  assert.match(css, /translate3d\(0,\s*58px,\s*0\)/);
});

test('manual reopen remains reachable and hidden links leave the tab order', () => {
  const css=readFileSync(new URL('../../src/styles/global-dock.css',import.meta.url),'utf8');
  const js=readFileSync(new URL('../../src/modules/global-dock.js',import.meta.url),'utf8');
  assert.match(css,/\.global-dock-frame \.global-dock-show \{\s*position: fixed;/);
  assert.match(css,/clip-path: inset\(0 0 -22px 0\);/);
  assert.match(css,/body\[data-dock-immersive="1"\] \.global-dock-frame \.global-header\.global-dock \{[^}]*clip-path: inset\(0 0 100% 0\);/);
  assert.match(js,/header\.inert = collapsed \|\| frame\.hasAttribute\('data-collapsed'\)/);
  assert.match(js,/homeIcon\.inert = !collapsed;/);
  assert.match(js,/for \(const link of links\) link\.inert = collapsed;/);
});
