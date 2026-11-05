import test from 'node:test';import assert from 'node:assert/strict';import {parseRoute,isPublic,routeSection} from '../../src/modules/router.js';
test('home is distinct from legacy info and detail ownership is deterministic',()=>{
 assert.equal(parseRoute('').view,'home');assert.equal(parseRoute('?view=unknown').view,'home');
 assert.deepEqual(parseRoute('?view=info&industry=software&page=2'),{view:'info',industry:'software',page:'2'});
 assert.equal(routeSection({view:'home'}),null);assert.equal(routeSection({view:'rankings'}),'learn');assert.equal(routeSection({view:'model'}),'use-ai');
 assert.equal(routeSection({view:'article'},'tutorial'),'applications');assert.equal(routeSection({view:'article'},'news'),'learn');
});
test('new portal routes preserve legacy task semantics and protect the editorial page',()=>{
 assert.equal(parseRoute('?view=guide').view,'guide');assert.equal(parseRoute('?view=examples&type=chat').view,'examples');assert.equal(isPublic(parseRoute('?view=editorial')),false);assert.equal(isPublic(parseRoute('?view=expert&id=p')),true);assert.equal(parseRoute('?view=market&mode=publish').mode,undefined);assert.equal(isPublic(parseRoute('?view=market&mode=publish')),true);
});
test('content transition updates exactly once when transitions are unsupported or fail',async()=>{
 const {runContentTransition}=await import('../../src/modules/portal-interactions.js');let n=0;await runContentTransition(()=>n++,{reducedMotion:true});assert.equal(n,1);
 globalThis.document={startViewTransition:()=>{throw Error('unsupported');}};try{await runContentTransition(()=>n++,{reducedMotion:false});assert.equal(n,2);}finally{delete globalThis.document;}
});
