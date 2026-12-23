import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderInfo} from '../../src/pages/info.js';
import {selectModelPerformance,renderModelPerformance,renderModelPerformanceContent} from '../../src/modules/info-model-performance.js';
import {renderInfoFeedResults} from '../../src/pages/info-feed.js';

const media={cover:{src:'assets/portal/source-images/chart.png',kind:'project_image',sourceUrl:'https://example.org/chart',credit:'Original author'}};
const payload={items:[],total:0,page:1,pageSize:12,facets:{industries:[],taskTypes:[]},meta:{searchRevision:'fixture'}};
const source={id:'aa-public-page',name:'Fixture ranking',homepageUrl:'https://example.org/ranking'};
const entries=Array.from({length:9},(_,i)=>({modelId:'model-'+i,sourceModelName:'模型 '+i,creatorName:['OpenAI','Anthropic','Google'][i%3],score:90-i,releasedAt:'2026-0'+(i+1)+'-01',taskCost:i+1}));
const rankings={boards:[{source,snapshot:{id:'one',sourceId:source.id,dimension:'overall',metricName:'综合智能',scoreUnit:'分',entries,fetchedAt:'2026-11-12T00:00:00Z'}}],activeSourceId:source.id,availableSources:[source]};
test('the news feed retains its linked ranking and shows a two-group model performance chart above articles',async()=>{
 const c={get:async path=>path==='/api/public/rankings'?rankings:payload};
 const html=await renderInfo({view:'info',channel:'recommended',q:'模型'},c);
 assert.match(html,/<article class="info-ranking-panel" data-info-ranking-chart="landscape">/);
 assert.match(html,/<a data-route data-info-ranking-entry class="info-ranking-panel-head" href="\?view=rankings[^"]*"[^>]*><h3>智能与成本/);
 assert.doesNotMatch(html,/<a\b[^>]*data-info-ranking-chart=/);
 assert.doesNotMatch(html,/data-info-ranking-chart="bars"/);
 assert.match(html,/data-info-model-group="frontier" aria-pressed="true"/);
 assert.match(html,/data-info-model-group="domestic" aria-pressed="false"/);
 assert.match(html,/>全球模型<\/button>/);
 assert.doesNotMatch(html,/御三家/);
 assert.match(html,/data-info-model-panel="frontier"[^>]*aria-hidden="false"/);
 assert.match(html,/data-info-model-panel="domestic"[^>]*aria-hidden="true" inert/);
 for(const maker of ['Google','OpenAI','Anthropic','xAI','Meta','DeepSeek','Z AI','Kimi','Alibaba','MiniMax']){
  assert.match(html,new RegExp('data-info-model-company="'+maker+'"'));
 }
 const css=readFileSync(new URL('../../src/styles/discover.css',import.meta.url),'utf8');
 assert.match(css,/\.info-model-panels\{display:grid/);
 assert.match(css,/\.info-model-panel\{grid-area:1\/1/);
 assert.equal((html.match(/data-info-model-id=/g)||[]).length,9);
 assert.match(html,/data-company-line/);
 assert.match(html,/data-company-logo/);
 assert.ok(html.indexOf('data-info-ranking-preview')<html.indexOf('data-info-results'));
 assert.match(html,/view=rankings/);assert.match(html,/feedQ=/);
 assert.match(html,/data-info-top/);
});
test('all feed cards need an original image and feed images have no captions while attribution remains',()=>{
 const rows=[{kind:'news',id:'original',title:'Report',infoMedia:{id:'original',...media},source:{name:'Author'}},{kind:'source_case',id:'pictured-case',title:'Case with original image',infoMedia:{id:'pictured-case',...media}},{kind:'editorial_guide',id:'imageless-guide',title:'No original image'},{kind:'news',id:'placeholder',title:'Theme image',infoMedia:{cover:{src:'theme.svg',kind:'editorial_cover',owned:true}}}];
 const html=renderInfoFeedResults({...payload,items:rows,total:1},{view:'info'});
 assert.match(html,/news:original/);
 assert.doesNotMatch(html,/source_case:pictured-case|editorial_guide:imageless|news:placeholder|<figcaption|原文配图|项目原图|栏目封面/);
 assert.doesNotMatch(html,/来源与说明|AI资讯|info-stream-(nature|evidence|excerpt)/);
 assert.match(html,/Author/);
});
test('failure to load ranking data does not suppress original-image news',async()=>{
 const c={get:async path=>{if(path==='/api/public/rankings')throw Error('Unavailable');return {...payload,items:[{kind:'news',id:'original',title:'Original reporting',infoMedia:{id:'original',...media}}],total:1};}};
 const html=await renderInfo({view:'info'},c);
 assert.match(html,/news:original/);assert.match(html,/view=rankings/);
});

test('each company gets up to three distinct models by release date using one benchmark per group',()=>{
 const now=Date.parse('2026-11-23T08:00:00Z');
 const row=(modelId,sourceModelName,creatorName,releasedAt,score,configurationLabel)=>({modelId,sourceModelName,creatorName,releasedAt,score,configurationLabel});
 const eci={id:'epoch-eci',name:'Epoch AI',status:'ready'};
 const rows=[
  row('kimi-high','Kimi K3 (Max)','Moonshot AI','2026-11-22',163,'Max'),
  row('kimi-low','Kimi K3 (Low)','Kimi','2026-11-22',156,'Low'),
  row('kimi-old-best','Kimi K2','Kimi','2026-07-01',175),
  row('kimi-middle','Kimi K2.7 Code','Kimi','2026-10-01',151),
  row('kimi-back','Kimi K1','Kimi','2026-01-01',182),
  row('future','Kimi K9','Kimi','2026-11-25',199),
  row('undated','Kimi 未知','Kimi',null,198),
  row('unscored','DeepSeek V9','DeepSeek','2026-11-23',null)
 ];
 const data={boards:[...rankings.boards,{source:eci,snapshot:{scoreUnit:'ECI',entries:rows}}]};
 const result=selectModelPerformance(data,'domestic',now);
 assert.equal(result.source.id,'epoch-eci');
 assert.deepEqual(result.groups.map(group=>group.label),['DeepSeek','智谱','Kimi','千问','MiniMax']);
 assert.deepEqual(result.groups.find(group=>group.maker==='Kimi').models.map(model=>model.modelId),['kimi-high','kimi-middle','kimi-old-best']);
 assert.equal(result.groups.find(group=>group.maker==='DeepSeek').models.length,0);
 assert.match(renderModelPerformanceContent({boards:[]},'domestic'),/暂无带发布日期的评测数据/);
});
