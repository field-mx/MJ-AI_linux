import test from 'node:test';import assert from 'node:assert/strict';
import {resolvePurposeRankings} from '../../server/domain/purpose-rankings.mjs';
const source=id=>({id,name:id,kind:'ranking',permissionStatus:'approved',status:'ready'});
const snapshot=(id,sourceId,dimension,entries)=>({id,sourceId,dimension,metricName:id,higherIsBetter:true,entries});
const content={sources:[source('general'),source('special'),{...source('blocked'),permissionStatus:'pending'}],models:[],rankings:[snapshot('overall','general','overall',[{score:100}]),snapshot('code','special','coding',[{modelId:'a',sourceModelName:'One',creatorRegion:'CN',score:90,taskCost:0},{modelId:'b',sourceModelName:'Two',score:99}]),snapshot('research','special','research',[{modelId:'a',score:70}]),snapshot('unapproved','blocked','image',[{score:200}])]};
test('default purpose source prefers real specialized coverage instead of invented overall capabilities',()=>{
 const r=resolvePurposeRankings(content);assert.equal(r.selectedSourceId,'special');assert.deepEqual(r.rankings.map(r=>r.dimension),['coding','research']);assert.equal(r.rankings[0].entries[0].score,99);assert.ok(!r.availableSources.some(s=>s.id==='blocked'));
 const empty=resolvePurposeRankings(content,{source:'general'});assert.deepEqual(empty.rankings,[]);assert.throws(()=>resolvePurposeRankings(content,{source:'blocked'}),/来源/);
});
test('purpose queries enforce country, search and source identity without dropping zero cost',()=>{
 const r=resolvePurposeRankings(content,{source:'special',scope:'domestic',q:'one'});assert.equal(r.rankings[0].entries.length,1);assert.equal(r.rankings[0].entries[0].taskCost,0);assert.equal(r.rankings[1].entries.length,0);assert.throws(()=>resolvePurposeRankings(content,{scope:'bad'}),/范围/);
});
