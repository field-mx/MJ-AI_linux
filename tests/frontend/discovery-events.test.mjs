import test from 'node:test';import assert from 'node:assert/strict';import {mountDiscoveryEvents,visibleFraction} from '../../src/modules/discovery-events.js';
test('exposure requires an uninterrupted visible interval; model queries do not reuse news result counts',async()=>{
 const keys=['document','localStorage','IntersectionObserver','innerWidth','innerHeight','setTimeout','clearTimeout','fetch'],old=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 const pending=new Map(),listeners={},events=[];let serial=0,io;
 const el={isConnected:true,dataset:{newsId:'public-one'},getBoundingClientRect:()=>({left:0,top:0,right:100,bottom:100,width:100,height:100})};
 const root={querySelectorAll:()=>[el],addEventListener(){},removeEventListener(){}};
 try{
  Object.assign(globalThis,{document:{visibilityState:'visible',addEventListener:(k,f)=>listeners[k]=f,removeEventListener:k=>delete listeners[k]},localStorage:{getItem:()=>null,setItem(){}},innerWidth:100,innerHeight:100,setTimeout:f=>{pending.set(++serial,f);return serial;},clearTimeout:id=>pending.delete(id),IntersectionObserver:class{constructor(cb){io=cb;}observe(){}unobserve(){}disconnect(){}},fetch:async(path,o)=>{events.push(JSON.parse(o.body));return {ok:true,json:async()=>({})};}});
  const stop=mountDiscoveryEvents(root,{route:{view:'info'}});
  const enter=()=>io([{target:el,isIntersecting:true,intersectionRatio:1}]);enter();assert.equal(pending.size,1);
  io([{target:el,isIntersecting:true,intersectionRatio:.3}]);assert.equal(pending.size,0);
  enter();document.visibilityState='hidden';listeners.visibilitychange();assert.equal(pending.size,0);
  document.visibilityState='visible';listeners.visibilitychange();enter();for(const fn of [...pending.values()])fn();await Promise.resolve();assert.equal(events.filter(e=>e.type==='exposure').length,1);stop();
  events.length=0;const stopModel=mountDiscoveryEvents({...root,querySelectorAll:()=>[]},{route:{view:'models',q:'tool'},newsTotal:0});await Promise.resolve();assert.equal(events.length,0);stopModel();
  assert.equal(visibleFraction({left:80,top:0,right:180,bottom:100,width:100,height:100},100,100),.2);
 }finally{for(const key of keys)if(old[key]===undefined)delete globalThis[key];else globalThis[key]=old[key];}
});
