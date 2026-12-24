import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {startTestServer} from '../helpers/test-server.mjs';
import {contrastRatio} from '../../src/modules/theme-contrast.js';

const source = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');
const boot = source('theme-boot.js');

test('site theme boots synchronously from an external script in both heads, before styles and modules', () => {
  assert.ok(boot.trim().split('\n').length <= 25);
  for (const tool of [false, true]) {
    const html = source(tool ? 'tools/easywrite/index.html' : 'index.html');
    const path = tool ? './dock/' : './';
    const script = '<script src="' + path + 'theme-boot.js?v=0.33.0"></script>';
    const head = html.split('</head>')[0];
    assert.ok(head.includes(script));
    assert.ok(head.indexOf(script) < head.indexOf('rel="stylesheet"'));
    assert.ok(html.indexOf(script) < html.indexOf('type="module"'));
    assert.match(head.slice(head.lastIndexOf('rel="stylesheet"')), /theme-modes\.css\?v=0\.(?:33|56)\.0/);
    assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)|\sonclick\s*=/i);
  }
});

test('only the exact saved dark value opts into black, with a light fallback on blocked storage', () => {
  for (const saved of ['dark', 'light', null, 'DARK', 'system', 'blocked']) {
    const meta = {};
    const root = {style:{}, dataset:{}};
    const localStorage = {getItem(key) {
      assert.equal(key, 'mijie.theme');
      if (saved === 'blocked') throw new Error('blocked');
      return saved;
    }};
    runInNewContext(boot, {document:{documentElement:root, querySelector:() => meta},localStorage});
    assert.equal(root.dataset.theme, saved === 'dark' ? 'dark' : 'light');
    assert.equal(root.style.colorScheme, root.dataset.theme);
    assert.equal(meta.content, saved === 'dark' ? '#000000' : '#ffffff');
  }
});

test('theme toggles, cross-tab storage events and bfcache restores keep button and chrome in sync', async t => {
  const events = {}, attrs = {}, meta = {}, values = new Map();
  const root = {dataset:{theme:'light'}, style:{}};
  const button = {setAttribute(name, value) { attrs[name] = value; }};
  const localStorage = {getItem:key=>values.get(key), setItem:(key,value)=>values.set(key,value)};
  const mocks = {
    window:{localStorage, addEventListener:(name,fn)=>{events[name]=fn;}},
    document:{documentElement:root,querySelector:()=>meta,querySelectorAll:()=>[button]},
    localStorage
  };
  for (const [key,value] of Object.entries(mocks)) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{ if (original) Object.defineProperty(globalThis,key,original); else delete globalThis[key]; });
  }
  const theme = await import('../../src/modules/site-theme.js?test');
  theme.syncThemeButtons();
  assert.equal(button.title, '切换天黑模式');
  assert.equal(theme.toggleSiteTheme(), 'dark');
  assert.equal(values.get('mijie.theme'), 'dark');
  assert.equal(meta.content, '#000000');
  assert.deepEqual(attrs, {'aria-pressed':'true','aria-label':'切换白天模式'});
  events.storage({key:'other', storageArea:localStorage});
  assert.equal(theme.getSiteTheme(), 'dark');
  events.storage({key:'mijie.theme', newValue:'light',storageArea:localStorage});
  assert.equal(theme.getSiteTheme(), 'light');
  assert.equal(values.get('mijie.theme'), 'dark');
  assert.equal(attrs['aria-pressed'], 'false');
  events.pageshow({persisted:true});
  assert.equal(theme.getSiteTheme(), 'dark');
  events.storage({key:null,newValue:null,storageArea:localStorage});
  assert.equal(theme.getSiteTheme(), 'light');
  assert.equal(meta.content, '#ffffff');
  assert.equal(theme.setSiteTheme('invalid'), 'light');
});

test('theme tokens give readable labels and ensure the drawing surface and custom canvas survive dark mode', () => {
  const css = source('styles/theme-modes.css');
  const parts = css.split(':root[data-theme="dark"]');
  assert.equal(parts.length, 2);
  parts.forEach((part,i) => {
    const color = name => part.match(new RegExp('--site-' + name + ': (#[0-9a-f]{6});'))[1];
    assert.equal(color('bg'), i ? '#000000' : '#ffffff');
    for (const bg of ['bg','surface','soft','hover']) {
      assert.ok(contrastRatio(color('text'),color(bg)) >= 4.5);
      assert.ok(contrastRatio(color('muted'),color(bg)) >= (bg === 'soft' || bg === 'hover' ? 3.5 : 4.5));
      assert.ok(contrastRatio(color('highlight'),color(bg)) >= 2.6);
    }
    for (const bg of ['accent','accent-hover']) assert.ok(contrastRatio('#ffffff',color(bg)) >= 2.9);
  });
  assert.match(css,/#drawing\s*\{[^}]*background-color: #ffffff;/);
  assert.match(css,/--wt-page-bg: var\(--site-bg\)/);
  assert.doesNotMatch(css,/filter:\s*invert/);
  const dock=source('modules/global-dock.js');
  const styles=source('styles/global-dock.css');
  assert.match(styles, /button\.dock-theme \{[^}]*width: 40px;[^}]*height: 40px;[^}]*border-radius: 50%/);
  assert.match(styles,/--dock-hit: clamp\(40px,/);
  assert.match(dock,/data-action="toggle-site-theme"/);
  assert.match(dock,/addEventListener\('click', toggleSiteTheme\)/);
});

test('the isolated tool serves shared theme files with its original CSP and isolation', async t => {
  const server = await startTestServer();
  t.after(() => server.stop());
  const paths = ['theme-boot.js', 'modules/site-theme.js', 'modules/like-button.js', 'styles/like-button.css', 'modules/motion-primitives.js', 'styles/motion-primitives.css', 'styles/theme-modes.css'];
  for (const path of paths) {
    const url = server.baseUrl + '/tools/easywrite/dock/' + path.split('/').at(-1) + '?v=0.33.0';
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(await response.text(), await (await fetch(server.baseUrl + '/' + path)).text());
  }
  const page = await fetch(server.baseUrl + '/tools/easywrite/');
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('cross-origin-embedder-policy'), 'require-corp');
  assert.doesNotMatch(page.headers.get('content-security-policy'), /'unsafe-inline'/);
});
