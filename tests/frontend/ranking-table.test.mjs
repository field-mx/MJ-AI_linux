import test from 'node:test';import assert from 'node:assert/strict';
test('ranking table rounds displayed scores and intervals while preserving zero and model identity',async()=>{const {renderRankingTable}=await import('../../src/modules/ranking-table.js');const html=renderRankingTable({sourceId:'epoch',scoreUnit:'ECI',entries:[{modelId:'a',sourceModelName:'<bad>',score:168.123456,scoreLow:160.1,scoreHigh:170.2,taskCost:0,filteredRank:1}]},{selectedIds:['a']});assert.ok(!html.includes('168.123456'));assert.ok(html.includes('168.12'));assert.ok(html.includes('160.10—170.20'));assert.ok(html.includes('0.00 USD'));assert.ok(!html.includes('<bad>'));assert.ok(html.includes('data-model-highlight="a"'));});
test('comparable points exclude missing costs without computing ECI per dollar',async()=>{const {collectComparablePoints}=await import('../../src/modules/ranking-charts.js');const result=collectComparablePoints({scoreUnit:'ECI',entries:[{modelId:'a',score:168,taskCost:0},{modelId:'b',score:165,taskCost:null},{modelId:'c',score:Infinity,taskCost:2}]});assert.equal(result.points.length,1);assert.equal(result.excludedCount,2);assert.equal(result.points[0].valueRatio,undefined);});
test('the mobile ranking exposes the selected metric, full model name, readable rows and correct unknown values',async()=>{
 const {renderRankingTable}=await import('../../src/modules/ranking-table.js');
 const snapshot={sourceId:'alpha',scoreUnit:'ECI',taskCostUnit:'USD/评测任务',methodologyUrl:'https://example.test/rank',entries:[
  {modelId:'a',sourceModelName:'Long Model (special configuration)',creatorName:'Google DeepMind',score:16.1,taskCost:0,filteredRank:1},
  {modelId:'b',sourceModelName:'Unknown cost',score:15,taskCost:null,filteredRank:2}
 ]};
 const html=renderRankingTable(snapshot,{sort:'price',route:{source:'alpha',rankingView:'chart',scope:'domestic'}});
 assert.match(html,/aria-sort="ascending"/);
 assert.match(html,/rankingView=chart/);
 assert.match(html,/rank[^\n]*第 1 名，Long Model \(special configuration\)，任务成本：0\.00 USD\/评测任务/);
 assert.match(html,/第 2 名，Unknown cost，任务成本：暂无数据/);
 assert.match(html,/Google/);
 assert.match(html,/https:\/\/example\.test\/rank/);
 assert.match(renderRankingTable({...snapshot,entries:[]}),/没有符合/);
});
