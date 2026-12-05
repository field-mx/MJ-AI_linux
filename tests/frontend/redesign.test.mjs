import test from 'node:test';import assert from 'node:assert/strict';
test('routes preserve legacy categories and reject unknown views',async()=>{
 const {parseRoute,routeUrl}=await import('../../src/modules/router.js');
 assert.equal(parseRoute('').view,'learn');assert.equal(parseRoute('?view=market&lane=expert').category,'project');
 assert.equal(parseRoute('?view=bad').view,'learn');
 assert.ok(routeUrl({view:'task',id:'one'}).includes('id=one'));
});
test('draft templates never overwrite manually edited fields',async()=>{
 const {createDraftFromContext,validateTaskDraft}=await import('../../src/modules/task-drafts.js');
 const d=createDraftFromContext({kind:'model',ids:['one'],title:'Template',existingDraft:{title:'My title',description:'My description'}});
 assert.equal(d.title,'My title');assert.deepEqual(d.context.modelIds,['one']);
 assert.equal(validateTaskDraft({...d,budget:NaN}).valid,false);
});
test('order filters preserve user isolation and paginate the selected status',async()=>{
 const {selectOrderPage}=await import('../../src/modules/order-list.js');
 const orders=Array.from({length:15},(_,i)=>({id:String(i),buyerId:'u',sellerId:'s',status:i===14?'completed':'in_progress'}));orders.push({id:'private',buyerId:'other',sellerId:'third',status:'in_progress'});
 const result=selectOrderPage(orders,{status:'in_progress',page:2},'u');assert.equal(result.total,14);assert.equal(result.items.length,2);assert.equal(result.items[0].id,'12');
 assert.equal(selectOrderPage(orders,{role:'seller'},'u').total,0);
});
test('rankings and model comparison stay under the community section and return to the original feed filters',async()=>{
 const {infoRankingEntry,infoRankingReturnRoute,carryInfoRankingContext}=await import('../../src/modules/info-ranking-context.js');
 const {sectionFor}=await import('../../src/modules/section-navigation.js');
 const origin={view:'info',channel:'cases',q:'forecast',industry:'commerce',task:'forecast',page:3};
 const ranking=infoRankingEntry(origin),compare=carryInfoRankingContext({view:'compare',ids:'a,b'},ranking);
 assert.equal(sectionFor(ranking),'community');assert.equal(sectionFor(compare),'community');
 assert.deepEqual(infoRankingReturnRoute(compare),{...origin,feedResume:'1'});
});
