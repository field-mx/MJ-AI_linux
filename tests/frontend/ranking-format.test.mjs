import test from 'node:test';
import assert from 'node:assert/strict';
import {formatRankingValue} from '../../src/modules/ranking-format.js';
import {renderInfoRankingPreview} from '../../src/modules/info-ranking-preview.js';
import {renderModelPerformanceContent} from '../../src/modules/info-model-performance.js';
import {landscape,overviewRows,vertical} from '../../src/modules/leaderboard-overview.js';
import {rankingsCsv,renderRankingChart} from '../../src/modules/ranking-charts.js';
import {renderModelAssessments} from '../../src/pages/models.js';
import {comparisonCsv,renderComparisonTable} from '../../src/modules/comparison-table.js';

const source={id:'aa-public-page',name:'AA'};
const first={modelId:'one',sourceModelName:'Model One',creatorName:'Anthropic',releasedAt:'2026-01-01',score:64.8220829086377,taskCost:11.557824559869363};
const other={...first,modelId:'two',sourceModelName:'Model Two',score:64.821,taskCost:11.558};
const snapshot={id:'test',sourceId:source.id,scoreUnit:'分',metricName:'Index',entries:[other,first]};
const data={boards:[{source,snapshot}]};

test('fixed decimals are display-only, including zero, ties and missing scores',()=>{
 assert.deepEqual([0,70,74.2,1.025,-1.235,null,NaN].map(formatRankingValue),['0.00','70.00','74.20','1.03','-1.24','暂无数据','暂无数据']);
 const html=renderInfoRankingPreview(data);
 const dots=[...html.matchAll(/<g data-scatter-dot [^>]*data-point-x="([^"]+)" data-point-y="([^"]+)" data-x-label="\$11\.56" data-y-label="64\.82"/g)];
 assert.equal(dots.length,2);
 assert.ok(+dots[0][1]<+dots[1][1]&&+dots[0][2]<+dots[1][2]);
 assert.ok(Number(html.match(/data-plot-left="([^"]+)"/)[1])<=54);
 assert.doesNotMatch(html,/64\.8220829086377|11\.557824559869363/);
 assert.match(html,/综合能力 64\.82 分\s+任务成本 11\.56/);
 assert.deepEqual(overviewRows(snapshot.entries,'score').map(e=>e.modelId),['one','two']);
 assert.match(rankingsCsv(snapshot),/64\.8220829086377[^,\n]*,[^,\n]*,[^,\n]*11\.557824559869363/);
});

test('the feed, full ranking, confidence range and model detail share the same display format',()=>{
 assert.match(renderModelPerformanceContent(data,'frontier'),/<strong>64\.82<\/strong>/);
 assert.match(landscape(snapshot,'cost'),/64\.82 分；任务成本 11\.56/);
 assert.match(vertical(snapshot,'score'),/>64\.82<\/text>/);
 assert.match(vertical(snapshot,'taskCost'),/>11\.56<\/text>/);
 assert.match(renderRankingChart({...snapshot,entries:[{...first,scoreLow:60.00001,scoreHigh:69.99999}]}),/来源区间 60\.00—70\.00 分/);
 assert.match(renderModelAssessments({id:'one',rankings:[snapshot]}),/64\.82 分/);
});

test('desktop and mobile comparisons round benchmark values, leaving counts, offers and CSV intact',()=>{
 const row=(id,value)=>({id:'test:'+id,label:id,cells:[{modelId:'one',value}]});
 const matrix={models:[{id:'one',displayName:'Model One'}],groups:[
  {id:'benchmark:test',rows:[row('score',first.score),row('taskCost',first.taskCost),row('sampleCount',100),row('metric:science',25)]},
  {id:'price',rows:[row('perToken',.000012)]}
 ]};
 const html=renderComparisonTable(matrix);
 const expected=['64.82','11.56','100','25.00','0.000012'];
 assert.deepEqual(Array.from(html.matchAll(/<strong>([^<]*)<\/strong>/g),m=>m[1].trim()),expected);
 assert.deepEqual(Array.from(html.matchAll(/<dd>([^<]*)<\/dd>/g),m=>m[1].trim()),expected);
 assert.match(comparisonCsv(matrix),/64\.8220829086377/);
});
