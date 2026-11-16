import test from 'node:test';
import assert from 'node:assert/strict';
import {renderInfo} from '../../src/pages/info.js';
import {renderInfoFeedResults} from '../../src/pages/info-feed.js';

const media={cover:{src:'assets/portal/source-images/chart.png',kind:'project_image',sourceUrl:'https://example.org/chart',credit:'Original author'}};
const payload={items:[],total:0,page:1,pageSize:12,facets:{industries:[],taskTypes:[]},meta:{searchRevision:'fixture'}};
const source={id:'aa-public-page',name:'Fixture ranking',homepageUrl:'https://example.org/ranking'};
const entries=Array.from({length:9},(_,i)=>({modelId:'model-'+i,sourceModelName:'模型 '+i,creatorName:['OpenAI','Anthropic','Google'][i%3],score:90-i,releasedAt:'2026-0'+(i+1)+'-01',taskCost:i+1}));
const rankings={boards:[{source,snapshot:{id:'one',sourceId:source.id,dimension:'overall',metricName:'综合智能',scoreUnit:'分',entries,fetchedAt:'2026-11-12T00:00:00Z'}}],activeSourceId:source.id,availableSources:[source]};
test('applications show a linked line graph and bar graph using a single ranking source above the feed',async()=>{
 const c={get:async path=>path==='/api/public/rankings'?rankings:payload};
 const html=await renderInfo({view:'info',channel:'recommended',q:'模型'},c);
 assert.match(html,/data-info-ranking-chart="landscape"/);
 assert.match(html,/data-info-ranking-chart="bars"/);
 assert.ok((html.match(/<svg /g)||[]).length>=2);
 assert.match(html,/data-company-line/);
 assert.match(html,/data-company-logo/);
 assert.ok(html.indexOf('data-info-ranking-preview')<html.indexOf('data-info-results'));
 assert.match(html,/view=rankings/);assert.match(html,/feedQ=/);
 assert.match(html,/data-info-top/);
});
test('all feed cards need an original image and feed images have no captions while source details remain',()=>{
 const rows=[{kind:'news',id:'original',title:'Report',infoMedia:{id:'original',...media},source:{name:'Author'}},{kind:'source_case',id:'imageless-case',title:'No original image'},{kind:'editorial_guide',id:'imageless-guide',title:'No original image'},{kind:'news',id:'placeholder',title:'Theme image',infoMedia:{cover:{src:'theme.svg',kind:'editorial_cover',owned:true}}}];
 const html=renderInfoFeedResults({...payload,items:rows,total:1},{view:'info'});
 assert.match(html,/news:original/);
 assert.doesNotMatch(html,/source_case:imageless|editorial_guide:imageless|news:placeholder|<figcaption|原文配图|项目原图|栏目封面/);
 assert.match(html,/来源与说明/);
});
test('failure to load ranking data does not suppress original-image news',async()=>{
 const c={get:async path=>{if(path==='/api/public/rankings')throw Error('Unavailable');return {...payload,items:[{kind:'news',id:'original',title:'Original reporting',infoMedia:{id:'original',...media}}],total:1};}};
 const html=await renderInfo({view:'info'},c);
 assert.match(html,/news:original/);assert.match(html,/view=rankings/);
});
