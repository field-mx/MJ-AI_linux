import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {revealOnce} from '../../src/modules/motion-primitives.js';

const src = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function globals(t, values) {
  for (const [key,value] of Object.entries(values)) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(() => original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
  }
}

async function fixture(t) {
  const transitions = [], calls = [], classes = new Set(), meta = {}, storage = new Map(), events = {};
  const localStorage = {setItem:(k,v)=>storage.set(k,v), getItem:k=>storage.get(k)};
  const root = {
    dataset:{theme:'light'}, style:{},
    classList:{add:x=>classes.add(x), remove:x=>classes.delete(x)},
    animate(frames,options) {
      const done = Promise.withResolvers();
      const animation = {frames,options,finished:done.promise,cancel:()=>done.reject(Error('cancelled'))};
      calls.push(animation);
      return animation;
    }
  };
  const doc = {
    documentElement:root, querySelector:()=>meta, querySelectorAll:()=>[],
    addEventListener(type,fn) {events[type]=fn;},
    removeEventListener(type,fn) {if(events[type]===fn)delete events[type];},
    startViewTransition(update) {
      const ready = Promise.withResolvers(), done = Promise.withResolvers();
      const vt = {
        update, ready:ready.promise, finished:done.promise, start:ready.resolve, finish:done.resolve,
        skipTransition() { vt.skipped=true; ready.reject(Error('skipped')); done.resolve(); }
      };
      transitions.push(vt);
      return vt;
    }
  };
  const preference = {matches:false};
  const window = {innerWidth:1280,innerHeight:800,localStorage,addEventListener:(key,fn)=>events[key]=fn};
  globals(t,{window,document:doc,localStorage,matchMedia:()=>preference});
  function check(mode) {
    assert.equal(root.dataset.theme,mode);
    assert.equal(root.style.colorScheme,mode);
    assert.equal(meta.content,mode==='dark'?'#000000':'#ffffff');
    assert.equal(storage.get('mijie.theme'),mode);
    assert.equal(classes.size,0);
  }
  const {toggleSiteTheme:toggle} = await import('../../src/modules/site-theme.js?' + encodeURIComponent(t.name));
  return {toggle,doc,preference,calls,transitions,classes,check,events};
}
const click = {detail:1,currentTarget:{getBoundingClientRect:()=>({left:1140,top:15,width:40,height:40})}};

test('theme transitions reveal the new root in either direction and fall back to the top right for keyboard',async t=>{
  const {toggle,transitions,calls,classes,check}=await fixture(t);
  for (const [event, mode, x,y] of [[click,'dark',1160,35],[{...click,detail:0},'light',1256,24]]) {
    toggle(event);
    const vt=transitions.at(-1);
    vt.update(); vt.start(); await tick();
    assert.ok(classes.has('theme-switching'));
    const {frames,options}=calls.at(-1);
    const at=' at '+x+'px '+y+'px)';
    assert.deepEqual(frames.clipPath,['circle(0px'+at,'circle('+Math.hypot(x,800-y)+'px'+at]);
    assert.deepEqual(options,{duration:480,easing:'cubic-bezier(0.22, 1, 0.36, 1)',pseudoElement:'::view-transition-new(root)'});
    vt.finish(); await tick();
    check(mode);
  }
});

test('a rapid burst ignores stale callbacks before and during snapshot animation', async t=>{
  const {toggle,transitions,check}=await fixture(t);
  toggle(click);
  transitions[0].update(); transitions[0].start(); await tick();
  for(let i=0;i<4;i++) toggle(click);
  for(const vt of transitions.toReversed()) { vt.update(); vt.start(); vt.finish(); }
  await tick();
  check('dark');
  assert.ok(transitions[0].skipped);
  toggle(click); toggle(click);
  transitions.at(-1).update();
  await tick();
  check('dark');
});

test('only a real root click at the button is forwarded during the transition',async t=>{
  const {toggle,doc,events,check}=await fixture(t);
  let count=0;
  const button={isConnected:true,getBoundingClientRect:()=>({left:9,right:49,top:6,bottom:46,width:40,height:40}),
    click(){count++;toggle({detail:0,currentTarget:button});}};
  toggle({detail:1,currentTarget:button});
  const event={target:doc.documentElement,detail:1,isTrusted:true,clientX:20,clientY:20};
  events.click({...event,clientX:80});
  events.click({...event,target:button});
  events.click({...event,isTrusted:false});
  assert.equal(count,0);
  events.click(event);
  assert.equal(count,1);
  assert.equal(events.click,undefined);
  await tick();
  check('light');
});

test('instant fallback handles reduced motion, missing API, skipped snapshots and blocked animation',async t=>{
  const {toggle,transitions,preference,doc,check}=await fixture(t);
  preference.matches=true;
  toggle(click); check('dark');
  assert.equal(transitions.length,0);
  preference.matches=false;
  toggle(click); transitions[0].skipTransition(); await tick(); check('light');
  doc.documentElement.animate=()=>{throw Error('no pseudo-elements');};
  toggle(click); transitions[1].update();transitions[1].start();await tick(); check('dark');
  doc.startViewTransition=()=>{throw Error('not active');};
  toggle(click); check('light');
  delete doc.startViewTransition;
  toggle(click); check('dark');
});

test('one reveal observer releases both displayed and unmounted targets',t=>{
  let count=0, notify;
  const observed=new Set(), added=[];
  globals(t,{IntersectionObserver:class {
    constructor(fn){notify=fn;count++;}
    observe(el){observed.add(el);}
    unobserve(el){observed.delete(el);}
  }});
  const node=()=>({classList:{add:cls=>added.push(cls)}});
  const a=node(), b=node();
  revealOnce(a);
  const dispose=revealOnce(b);
  assert.equal(count,1);
  dispose();
  const seen=target=>({target,isIntersecting:true});
  notify([seen(a),seen(b),seen(a)]);
  assert.deepEqual(added,['motion-enter']);
  assert.equal(observed.size,0);
});

test('both entry points use the same bounded motion and non-interactive snapshots',()=>{
  for(const file of ['index.html','tools/easywrite/index.html'])assert.match(src(file),/motion-primitives\.css\?v=/);
  const css=src('styles/motion-primitives.css');
  assert.match(css,/--ease-spring-snappy: linear\(/);
  assert.match(css,/--ease-spring-smooth: linear\(/);
  assert.match(css,/\.motion-list > :nth-child\(-n\+8\)/);
  assert.match(css,/::view-transition-new\(root\)\s*\{\s*pointer-events: none/);
  for(const file of ['styles.css','styles/portal.css','styles/portal-surfaces.css','styles/surface-motion.css','styles/sections.css','styles/motion-primitives.css']) {
    assert.doesNotMatch(src(file),/will-change:|transition:[^;{}]*\b(?:all|width|height|left|top|box-shadow|margin)\b/);
  }
});
