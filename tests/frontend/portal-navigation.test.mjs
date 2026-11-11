import test from 'node:test';import assert from 'node:assert/strict';import {parseRoute,isPublic} from '../../src/modules/router.js';
test('new portal routes preserve legacy task semantics and protect the editorial page',()=>{
 assert.equal(parseRoute('?view=guide').view,'guide');assert.equal(parseRoute('?view=examples&type=chat').view,'examples');assert.equal(isPublic(parseRoute('?view=editorial')),false);assert.equal(isPublic(parseRoute('?view=expert&id=p')),true);assert.equal(parseRoute('?view=market&mode=publish').mode,undefined);assert.equal(isPublic(parseRoute('?view=market&mode=publish')),true);
});
test('content transition updates exactly once when transitions are unsupported or fail',async()=>{
 const {runContentTransition}=await import('../../src/modules/portal-interactions.js');let n=0;await runContentTransition(()=>n++,{reducedMotion:true});assert.equal(n,1);
 globalThis.document={startViewTransition:()=>{throw Error('unsupported');}};try{await runContentTransition(()=>n++,{reducedMotion:false});assert.equal(n,2);}finally{delete globalThis.document;}
});
test('filter and history updates can opt out of transitions and finish immediately',async()=>{
 const {runContentTransition}=await import('../../src/modules/portal-interactions.js');
 let updates=0,timeout;
 // A pending native transition would keep a filter update busy indefinitely.
 globalThis.document={startViewTransition:()=>({finished:new Promise(()=>{})})};
 try{
  await Promise.race([
   runContentTransition(()=>updates++,{animate:false,reducedMotion:false}),
   new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('filter update waited for a decorative animation')),100);})
  ]);
  assert.equal(updates,1);
 }finally{clearTimeout(timeout);delete globalThis.document;}
});
test('a new immediate update cancels the old snapshot without losing the latest content',async()=>{
 const {runContentTransition}=await import('../../src/modules/portal-interactions.js');
 let finish,timeout,rendered='',updates=0;
 globalThis.document={startViewTransition:update=>{update();return {finished:new Promise(resolve=>finish=resolve),skipTransition:()=>finish()};}};
 try{
  const pending=runContentTransition(()=>{rendered='previous';updates++;},{reducedMotion:false});
  await runContentTransition(()=>{rendered='latest filter';updates++;},{animate:false,reducedMotion:false});
  await Promise.race([pending,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('old snapshot still covers the latest filter')),100);})]);
  assert.equal(rendered,'latest filter');assert.equal(updates,2);
 }finally{clearTimeout(timeout);finish?.();delete globalThis.document;}
});
