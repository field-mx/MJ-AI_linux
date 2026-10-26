import test from 'node:test';import assert from 'node:assert/strict';
const content={sources:[{id:'a',kind:'ranking',name:'A',permissionStatus:'approved',status:'ready'},{id:'b',kind:'ranking',name:'B',permissionStatus:'approved',status:'ready'}],rankings:[{id:'aa',sourceId:'a',dimension:'overall',higherIsBetter:true,entries:[{modelId:'a1',sourceModelName:'A1',score:168,creatorRegion:'CN'},{modelId:'a2',sourceModelName:'A2',score:100}]},{id:'bb',sourceId:'b',dimension:'coding',higherIsBetter:true,scenarioIds:['programming'],entries:[{modelId:'b1',score:90,taskCost:2}]}]};
test('multi-source dashboard preserves separate metrics and supports source-specific selection',async()=>{
 const {resolveRankingDashboard}=await import('../../server/domain/ranking-dashboard.mjs');
 const r=resolveRankingDashboard(content,{sources:'a,b',dimension:'all'});assert.equal(r.boards.length,2);assert.equal(r.boards[0].snapshot.entries[0].score,168);assert.equal(r.boards[1].snapshot.entries[0].score,90);
 assert.equal(resolveRankingDashboard(content,{sources:'a,b',dimension:'coding'}).boards[0].snapshot,null);
 assert.throws(()=>resolveRankingDashboard(content,{sources:'not-configured'}),/来源/);
});
test('scope and missing-price rules apply independently to every selected source',async()=>{
 const {resolveRankingDashboard}=await import('../../server/domain/ranking-dashboard.mjs');
 const r=resolveRankingDashboard(content,{sources:'a,b',scope:'domestic'});assert.equal(r.boards[0].snapshot.entries.length,1);assert.equal(r.boards[1].snapshot.entries.length,0);
 const prices=resolveRankingDashboard(content,{sources:'a,b',sort:'price'});assert.equal(prices.boards[0].snapshot.entries.length,0);assert.equal(prices.boards[1].snapshot.entries[0].taskCost,2);
});
test('metric options obey shared filters and retired release links recover to the current release',async()=>{
 const {resolveRankingDashboard}=await import('../../server/domain/ranking-dashboard.mjs');
 const c={...content,rankings:[...content.rankings,{id:'a-code',sourceId:'a',dimension:'coding',higherIsBetter:true,entries:[{score:80}]}]};
 const filtered=resolveRankingDashboard(c,{sources:'a',dimension:'overall'});assert.deepEqual(filtered.boards[0].availableMetrics.map(m=>m.id),['aa']);
 assert.equal(resolveRankingDashboard(c,{sources:'a','metric.a':'retired'}).boards[0].snapshot.id,'aa');
});
