import test from 'node:test';import assert from 'node:assert/strict';
test('charts expose raw scores, escaped labels and honest missing-data states',async()=>{
 const {renderRankingChart}=await import('../../src/modules/ranking-charts.js');
 const s={metricName:'ECI',scoreUnit:'ECI',entries:[{modelId:'a',sourceModelName:'<img onerror=x>',score:168},{modelId:'b',sourceModelName:'B',score:100}]};
 const bars=renderRankingChart(s,{chart:'ranking',top:10});assert.match(bars,/168/);assert.ok(!bars.includes('<img'));assert.match(bars,/role="img"/);
 assert.match(renderRankingChart(s,{chart:'cost'}),/暂无.*成本/);
 assert.match(renderRankingChart(s,{chart:'capability'}),/暂无.*分项/);
});
test('filtered or removed models never occupy radar selection slots',async()=>{
 const {visibleRankingSelection}=await import('../../src/modules/ranking-charts.js');
 assert.deepEqual(visibleRankingSelection([{modelId:'a'},{modelId:'b'}],['gone','a']),['a']);
 assert.deepEqual(visibleRankingSelection([{modelId:'a'}],[]),[]);
 assert.deepEqual(visibleRankingSelection([{modelId:'a'}]),['a']);
});
