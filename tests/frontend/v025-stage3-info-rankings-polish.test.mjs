import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadInfoFeed} from '../../src/modules/info-feed-data.js';
import {createInfoFeedStream} from '../../src/modules/info-feed-stream.js';
import {renderInfoFeed} from '../../src/pages/info-feed.js';
import {renderInfoRankingPreview} from '../../src/modules/info-ranking-preview.js';
import {renderModelPerformanceContent,selectModelPerformance} from '../../src/modules/info-model-performance.js';
import {renderSectionNavigation} from '../../src/modules/section-navigation.js';
import {renderRankings} from '../../src/pages/rankings.js';

const news=(id)=>({id,kind:'news',title:'Report '+id,infoMedia:{id,cover:{src:'assets/portal/source-images/chart.png',kind:'source_image'}}});
const page=(items,number=1)=>({items,page:number,pageSize:1,total:2,facets:{industries:[],taskTypes:[]},meta:{searchRevision:'fixture'}});
const route={view:'info'};
test('infinite loading requests newest on every recommended page and validates that each card is original-image news',async()=>{
 const requests=[],get=async (path,query)=>{
  assert.equal(path,'/api/public/application-search');
  requests.push(query);
  return page([news('report-'+query.page)],query.page);
 };
 const loadPage=page=>loadInfoFeed({...route,page},get),initial=await loadPage(1);
 const stream=createInfoFeedStream(initial,loadPage),result=await stream.more();
 assert.deepEqual(requests.map(({page,presentation,sort})=>[page,presentation,sort]),[[1,'feed','newest'],[2,'feed','newest']]);
 assert.deepEqual(result.payload.items.map(item=>item.id),['report-1','report-2']);
 assert.equal(stream.hasMore,false);
 await assert.rejects(loadInfoFeed(route,async()=>page([{...news('case'),kind:'source_case'}])),/Invalid info card projection/);
 await assert.rejects(loadInfoFeed(route,async()=>page([{...news('report'),infoMedia:news('different-report').infoMedia}])),/Invalid info card projection/);

 const opts=[];
 for(const next of [{q:'图像'},{channel:'industry'},{task:'coding'},{sort:'relevance'}]){
  await loadInfoFeed({...route,...next},async (_,query)=>{opts.push(query);return page([]);});
 }
 assert.deepEqual(opts.map(({presentation,sort})=>[presentation,sort]),[['feed',undefined],['section',undefined],['section',undefined],['feed','relevance']]);
 assert.doesNotMatch(renderInfoFeed(initial,route),/type="hidden" name="sort"/);
 assert.match(renderInfoFeed(initial,{...route,sort:'newest'}),/type="hidden" name="sort" value="newest"/);
});

const source={id:'aa-public-page',name:'Fixture & Rankings',homepageUrl:'https://example.org/ranking',status:'ready',accessMode:'public_page',lastAttemptAt:'2026-11-13',lastSuccessAt:'2026-11-12'};
const snapshot={id:'one',sourceId:source.id,dimension:'overall',metricName:'综合智能',scoreUnit:'分',entries:[{modelId:'minimax-flash',sourceModelName:'MiniMax Flash',creatorName:'MiniMax',score:34,releasedAt:'2026-11-01',taskCost:1}],fetchedAt:'2026-11-12'};
const rankings={boards:[{source,snapshot,availableMetrics:[]}],activeSourceId:source.id,availableSources:[source],selectedSourceIds:[source.id],meta:{sourceStates:[]}};
const redundantCopy=/lb-update-status|当前范围记录|每小时检查原站|最近检查[： ]|最近成功[： ]/;

test('the domestic group shows MiniMax with the shared company identity and keeps the preview source concise',()=>{
 const {groups}=selectModelPerformance(rankings,'domestic',Date.parse('2026-11-15'));
 assert.deepEqual(groups.find(group=>group.maker==='MiniMax')?.models.map(model=>model.modelId),['minimax-flash']);
 const html=renderModelPerformanceContent(rankings,'domestic');
 assert.match(html,/<section[^>]*data-info-model-company="MiniMax"[^>]*--company-color:#00a8a0[^>]*>[\s\S]*?src="assets\/portal\/logos\/minimax\.svg"[\s\S]*?data-info-model-id="minimax-flash"/);
 const preview=renderInfoRankingPreview(rankings);
 assert.match(preview,/<p class="mobile-secondary-copy">Fixture &amp; Rankings · 2026/);
 assert.doesNotMatch(preview,redundantCopy);
});

test('the domestic fallback uses the real public snapshot and keeps dated live benchmarks first',()=>{
 const file=new URL('../../config/ranking-public-snapshot.json',import.meta.url);
 const archive=JSON.parse(readFileSync(file,'utf8'));
 const archivedBoard={source:{id:archive.sourceId,accessMode:'manual'},snapshot:archive.rankings[0]};
 const fallback={boards:[archivedBoard]};
 const {groups,source:benchmark}=selectModelPerformance(fallback,'domestic');
 assert.equal(benchmark.id,'aa-public-snapshot');
 const [minimax]=groups.find(group=>group.maker==='MiniMax').models;
 assert.equal(minimax.sourceModelName,'MiniMax-M3.1-Flash');
 assert.equal(minimax.sourceRank,35);
 assert.equal(minimax.score,43);
 assert.equal(minimax.releasedAt,undefined);
 assert.ok(groups.every(group=>group.models.every(model=>archive.rankings[0].entries.includes(model))));
 const html=renderModelPerformanceContent(fallback,'domestic');
 assert.match(html,/公开快照/);
 assert.match(html,/缺少发布日期时按原榜顺序展示/);
 assert.match(html,/title="MiniMax-M3\.1-Flash · 发布日期未提供"/);
 assert.match(html,/<span>MiniMax-M3\.1-Flash<\/span><strong>43\.00<\/strong>/);

 const live={boards:[archivedBoard,...rankings.boards]};
 assert.equal(selectModelPerformance(live,'domestic').source.id,source.id);
 assert.doesNotMatch(renderModelPerformanceContent(live,'domestic'),/公开快照|MiniMax-M3\.1-Flash/);
 const unavailable={boards:[{source:{id:'epoch-eci'},snapshot:{entries:[]}},{source},archivedBoard]};
 assert.equal(selectModelPerformance(unavailable,'domestic').source.id,'aa-public-snapshot');
});

const rankingRoute={view:'rankings'};
const dashboard={
 comparison:[],
 async get(path){
  if(path==='/api/public/rankings')return structuredClone(rankings);
  if(path==='/api/public/rankings/purposes')return {availableSources:[],rankings:[]};
  if(path==='/api/public/rankings/agent-matrix')return null;
  if(path==='/api/public/models')return {items:[],total:0,page:1,pageSize:12};
  assert.fail('Unexpected request: '+path);
 }
};
test('the full ranking defaults to its chart with an explicit, shareable table tab',async()=>{
 const chart=await renderRankings(rankingRoute,dashboard),table=await renderRankings({...rankingRoute,rankingView:'table'},dashboard);
 assert.match(chart,/<div data-ranking-results-view="chart">/);
 assert.match(chart,/<div data-ranking-results-view="table" hidden>/);
 assert.match(chart,/data-ranking-view="chart" href="\?view=rankings" aria-current="page"/);
 assert.match(chart,/data-ranking-view="table" href="\?view=rankings&amp;rankingView=table"/);
 assert.match(table,/<div data-ranking-results-view="table">/);
 assert.match(table,/<div data-ranking-results-view="chart" hidden>/);
 assert.match(table,/data-ranking-view="table" href="\?view=rankings&amp;rankingView=table" aria-current="page"/);
 assert.match(chart,/<footer>Fixture &amp; Rankings · 2026/);
 assert.match(chart,/<h2>综合智能排名<\/h2><a href="https:\/\/example\.org\/ranking"/);
 assert.match(chart,/>按需求筛选模型<\/a>/);
 assert.doesNotMatch(chart,redundantCopy);
});

test('rankings uses an accessible left arrow and restores the original news channel and filters',()=>{
 const direct=renderSectionNavigation(rankingRoute);
 assert.match(direct,/<a data-route href="\?view=info" class="info-ranking-return" aria-label="返回资讯" title="返回资讯"><svg[^>]+aria-hidden="true"><path d="M19 12H5"\/><path d="m12 19-7-7 7-7"\/>/);
 const contextual=renderSectionNavigation({...rankingRoute,returnTo:'info-feed',feedChannel:'industry',feedQ:'search',feedPage:'2'});
 const href=contextual.match(/href="([^"]*)" class="info-ranking-return"/)[1].replaceAll('&amp;','&');
 const params=new URLSearchParams(href);
 for(const [key,value] of Object.entries({view:'info',channel:'industry',q:'search',page:'2'}))assert.equal(params.get(key),value);
 assert.match(renderSectionNavigation({view:'model'}),/>返回 AI 榜单<\/a>/);
});
