import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {paintLike, toggleLike} from '../../src/modules/like-button.js';
import {communityLikeButton, toggleCommunityLike} from '../../src/modules/community-likes.js';

function mock(t, key, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, {value, configurable:true});
  t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
}

function fixture(t, {desktop = true, reduced = false} = {}) {
  const classes = new Set(), attributes = new Map(), count = {}, pulses = [];
  mock(t, 'matchMedia', q => ({matches:q.includes('prefers-reduced-motion') ? reduced : desktop}));
  mock(t, 'navigator', {vibrate:ms => pulses.push(ms)});
  const button = {
    classList:{
      toggle:(key,on) => on ? classes.add(key) : classes.delete(key),
      add:key => classes.add(key), remove:key => classes.delete(key)
    },
    setAttribute:(k,v) => attributes.set(k,v), getAttribute:k => attributes.get(k),
    querySelector:s => s === '[data-like-count]' ? count : null,
    dataset:{communityLike:'a/b'}, disabled:false
  };
  paintLike(button,false,2);
  return {button, classes, count, pulses, pressed:() => button.getAttribute('aria-pressed')};
}
const click = {isTrusted:true};

test('community hearts share safe markup and never animate existing likes', () => {
  for (const kind of ['card', 'post', 'reply', 'notification']) {
    const item = {id:'a"', replyId:'b"', liked:true, likeCount:'<b>1</b>'};
    const html = communityLikeButton(item,kind);
    assert.match(html,/like-button is-active/);
    assert.match(html,/aria-pressed="true"/);
    assert.match(html,/<svg class="like-heart"/);
    assert.match(html,/data-like-count>&lt;b&gt;1&lt;\/b&gt;/);
    assert.doesNotMatch(html,/like-(burst|ripple|retract|release)|♥|♡/);
    if (kind === 'notification') assert.match(html,/data-reply-like="b&quot;" data-notification-like="b&quot;"/);
    else assert.match(html,kind === 'reply' ? /data-reply-like="a&quot;"/ : /data-community-like="a&quot;"/);
  }
});

test('desktop optimistic press, single in-flight PUT, server correction and quiet rollback', async t => {
  const {button, classes, count, pulses, pressed} = fixture(t);
  const saved = Promise.withResolvers(), calls = [];
  mock(t, 'fetch', (path,opts) => {
    calls.push([path,opts.method,JSON.parse(opts.body)]);
    return saved.promise;
  });
  const pending = toggleCommunityLike(button, click);
  assert.equal(pressed(),'true');
  assert.equal(count.textContent,'3');
  assert.deepEqual([...classes],['is-active','like-burst']);
  assert.equal(button.disabled,true);
  await toggleCommunityLike(button, click);
  assert.deepEqual(calls,[['/api/me/community/posts/a%2Fb/like','PUT',{liked:true}]]);
  saved.resolve(Response.json({liked:true,likeCount:5}));
  await pending;
  assert.equal(count.textContent,'5');
  assert.ok(classes.has('like-burst'));
  button.dataset = {replyLike:'r', notificationLike:'r'};
  mock(t,'fetch', async (url,opts) => {
    assert.equal(url,'/api/me/community/replies/r/like');
    assert.deepEqual(JSON.parse(opts.body),{liked:false});
    return Response.json({error:'重试'},{status:503});
  });
  const failed = toggleCommunityLike(button, click);
  assert.deepEqual([...classes],['like-retract']);
  assert.equal(count.textContent,'4');
  await assert.rejects(failed,{status:503});
  assert.deepEqual([...classes],['is-active']);
  assert.equal(pressed(),'true');
  assert.equal(count.textContent,'5');
  assert.equal(button.disabled,false);
  assert.deepEqual(pulses,[]);
});

test('touch uses a single ripple and one vibration, unlike only retracts', async t => {
  const {button, classes, pulses} = fixture(t,{desktop:false});
  const save = async liked => ({liked, likeCount:liked ? 3 : 2});
  await toggleLike(button,click,save);
  assert.deepEqual([...classes],['is-active','like-ripple']);
  await toggleLike(button,click,save);
  assert.deepEqual([...classes],['like-release']);
  assert.deepEqual(pulses,[10]);
  await new Promise(resolve => setTimeout(resolve,230));
  assert.deepEqual([...classes],[]);
});

test('hydration, synthetic clicks and reduced motion keep working silently', async t => {
  const {button, classes, pulses} = fixture(t,{desktop:false});
  paintLike(button,true,3);
  assert.deepEqual([...classes],['is-active']);
  await toggleLike(button,{isTrusted:false},async liked => ({liked,likeCount:2}));
  assert.equal(classes.size,0);
  mock(t,'matchMedia',q => ({matches:q.includes('prefers-reduced-motion')}));
  await toggleLike(button,click,async liked => ({liked,likeCount:3}));
  assert.deepEqual([...classes],['is-active']);
  assert.deepEqual(pulses,[]);
});

test('only a desktop burst can create sparks and touch has a separate press state', () => {
  const css = readFileSync(new URL('../../src/styles/like-button.css',import.meta.url),'utf8');
  assert.match(css, /--like-pink: #f91880/);
  assert.match(css, /rgba\(249, 24, 128, 0\.12\)/);
  assert.match(css, /\(min-width: 768px\) and \(hover: hover\) and \(pointer: fine\)/);
  assert.match(css, /:active \.like-heart \{ transform: scale\(\.84\)/);
  assert.match(css, /\.like-burst \.like-icon::after \{[^}]*box-shadow:[^}]+like-sparks/);
  assert.doesNotMatch(css, /like-(?:release|ripple|retract)[^{,]+::after/);
});

test('the shared work comment styles keep the heart transparent on hover and while saving', () => {
  const css = readFileSync(new URL('../../src/styles/work-comments.css',import.meta.url),'utf8');
  assert.match(css,/button:hover:not\(:where\(\.like-button\)\) \{ background: var\(--site-hover\)/);
  assert.match(css,/button:disabled:not\(:where\(\.like-button\)\) \{ background: var\(--site-soft\)/);
  assert.doesNotMatch(css,/button:(?:hover|disabled)\s*\{[^}]*background:/);
});
