import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {publicValuations} from '../../server/domain/valuations.mjs';import {timelineLayout,timelineX} from '../../src/modules/learn-timeline-layout.js';import {renderValuationChart,renderValuationOverview,valuationDetails,valuationDates,renderValuationDetail,renderValuationSources} from '../../src/modules/learn-valuation-chart.js';import {renderLearnExperience} from '../../src/pages/learn-experience.js';import {loadLearnExperience} from '../../src/modules/learn-experience-data.js';
const config=JSON.parse(readFileSync(new URL('../../config/ai-valuations.json',import.meta.url),'utf8')),valuations=publicValuations({},config,'2026-11-12T12:00:00Z'),data={section:'past',failed:[],timeline:{items:[],meta:{}},landscape:{valuations,meta:{}}};
test('event and valuation use the same actual calendar coordinate and curve extends timeline through 2026',()=>{
 const date='2025-03-31',layout=timelineLayout([{id:'x',eventDate:date}],valuationDates(data));assert.equal(layout.last,2026);assert.equal(layout.positions[0].x,timelineX(date,layout));assert.ok(timelineX('2025-12-31',layout)<timelineX('2026-01-01',layout));assert.ok(timelineX('2024-02-29',layout)<timelineX('2024-03-01',layout));
 const p=valuationDetails(data).find(p=>p.id==='private-private-openai-2025-03-31');assert.equal(p.usd,300e9);const detail=renderValuationDetail(p);assert.match(detail,/投后估值/);assert.match(detail,/不是融资额/);assert.match(detail,/openai.com\/index\/march-funding-updates/);
});
test('separate sample charts keep early gaps and viewport scales while source evidence remains readable',()=>{
 const layout=timelineLayout([],valuationDates(data)),early=renderValuationChart(data,layout,{left:0,width:500}),late=renderValuationChart(data,layout,{left:layout.width-700,width:700});
 assert.doesNotMatch(early,/data-learn-value=|learn-curve-grid|>0<\/text>/);assert.match(early,/当前时间范围暂无估值记录/);assert.match(late,/data-learn-value="listed-/);assert.match(late,/data-learn-value="private-/);assert.match(late,/阶梯|已披露/);assert.match(late,/stroke|learn-value-color-1/);assert.doesNotMatch(late,/NaN|Infinity|undefined/);
 const html=renderLearnExperience(data,{});assert.doesNotMatch(html,/横轴为实际发生时间|曲线范围、更新与原始来源|更早的历史、完整事件与来源|重新读取资料/);assert.match(html,/data-learn-value=/);const detail=renderValuationDetail(valuationDetails(data).find(p=>p.id==='listed-2026-11-12'));assert.match(detail,/不代表全球AI产业/);assert.match(detail,/companiesmarketcap.com/);assert.match(detail.replace(/<[^>]*>/g,' '),/CompaniesMarketCap/);
});
test('valuation read failure leaves timeline and source-based events usable',async()=>{
 const result=await loadLearnExperience({section:'past'},async path=>{if(path.endsWith('landscape'))throw Error('offline');return {items:[],meta:{}};});assert.deepEqual(result.failed,['/api/public/landscape']);const html=renderLearnExperience(result,{});assert.match(html,/data-learn-timeline/);assert.match(html,/样本估值暂未读取/);
});
test('explicit withdrawal takes precedence over old successful source status',()=>{
 const source=config.sources[0],v=publicValuations({valuationSources:[{id:source.id,status:'ready',published:false}]},{sources:[source]},'2026-11-12T12:00:00Z');const html=renderValuationSources({landscape:{valuations:v,meta:{}}});assert.match(html,/已撤回/);assert.doesNotMatch(html,/已自动核对/);
});

test('overview derives dated samples without mutating data or joining valuation areas across missing years',()=>{
 const sample={landscape:{valuations:{listed:{points:[{date:'2014-12-31',usd:1e12},{date:'2015-12-31',usd:null},{date:'2016-12-31',usd:2e12}]},privateCompanies:[]}}},before=JSON.stringify(sample),overview=renderValuationOverview(sample);
 assert.match(overview,/资本如何押注 AI 公司/);assert.match(overview,/>2<\/strong>/);assert.match(overview,/2016-12-31/);assert.match(overview,/2014-12-31/);assert.match(overview,/非全球总量/);assert.doesNotMatch(overview,/持续攀升|3000亿/);assert.equal(JSON.stringify(sample),before);
 const chart=renderValuationChart(sample,timelineLayout([],valuationDates(sample))),area=chart.match(/class="learn-value-area" d="([^"]*)"/)[1];assert.equal((area.match(/M/g)||[]).length,2);assert.equal((area.match(/Z/g)||[]).length,2);assert.equal((chart.match(/ is-latest/g)||[]).length,1);assert.doesNotMatch(chart,/NaN|Infinity|undefined/);
 const empty=renderValuationOverview({});assert.match(empty,/暂无可靠数据/);assert.doesNotMatch(empty,/<strong>0<\/strong>/);
});
