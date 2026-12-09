import test from 'node:test';
import assert from 'node:assert/strict';
import {frontierPoints,overviewRows,renderLeaderboardOverview} from '../../src/modules/leaderboard-overview.js';
const entries=[{modelId:'a',sourceModelName:'<script>x</script>',creatorName:'A',score:10,taskCost:0,outputTokensPerSecond:12,releasedAt:'2025-01-01'},{modelId:'b',sourceModelName:'B',creatorName:'A',score:9,taskCost:2,outputTokensPerSecond:null,releasedAt:'2025-02-01'},{modelId:'c',sourceModelName:'C',creatorName:'A',score:12,taskCost:3,outputTokensPerSecond:0,releasedAt:'2025-03-01'},{modelId:'d',sourceModelName:'D',creatorName:'A',score:Infinity,taskCost:null}];
test('overview sorts each metric independently, preserves zero and excludes unknowns',()=>{
 assert.deepEqual(overviewRows(entries,'taskCost',10).map(e=>e.modelId),['a','b','c']);
 assert.deepEqual(overviewRows(entries,'outputTokensPerSecond',10).map(e=>e.modelId),['a','c']);
 assert.deepEqual(overviewRows(entries,'score',10).map(e=>e.modelId),['c','a','b']);
 assert.deepEqual(frontierPoints(entries,'cost').map(e=>e.modelId),['a','c']);
 assert.deepEqual(frontierPoints(entries,'release').map(e=>e.modelId),['a','c']);
});
test('four overview panels keep source scales, safe text and explicit missing metrics',()=>{
 const source={id:'aa',name:'评测A',accessMode:'manual'},snapshot={id:'one',metricName:'综合',scoreUnit:'ECI',entries:entries.map(e=>({...e,score:-e.score,taskCost:null,outputTokensPerSecond:null})),fetchedAt:'2026-10-25'};
 const data={boards:[{source,snapshot}],availableSources:[source],activeSourceId:'aa'};
 const html=renderLeaderboardOverview({},data);
 assert.equal((html.match(/data-overview-panel=/g)||[]).length,4);assert.match(html,/哪些AI好用？/);assert.match(html,/ECI/);assert.match(html,/未提供.*速度/);assert.match(html,/未提供.*成本/);assert.match(html,/<footer>评测A · 2026/);assert.doesNotMatch(html,/公开快照|当前范围记录/);assert.doesNotMatch(html,/<script>/);assert.match(html,/-12/);
 assert.match(html,/<div data-ranking-results-view="chart">/);
 assert.match(html,/<div data-ranking-results-view="table" hidden>/);
});
test('main graph uses just the selected source and retains selected country/search routes',()=>{
 const sources=[{id:'aa',name:'A'},{id:'epoch',name:'E'}];const data={activeSourceId:'epoch',availableSources:sources,boards:sources.map((source,i)=>({source,snapshot:{metricName:source.name,scoreUnit:'分',entries:[{...entries[i],taskCost:i+1}]}}))};
 const html=renderLeaderboardOverview({source:'aa',scope:'domestic',q:'模型'},data);
 assert.match(html,/data-overview-source="aa"/);assert.doesNotMatch(html,/data-chart-tooltip="B：/);assert.match(html,/value="模型"/);assert.match(html,/aria-pressed="true"[^>]*>国模/);
});
