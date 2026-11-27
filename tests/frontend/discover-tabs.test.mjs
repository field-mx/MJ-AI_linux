import test from 'node:test';import assert from 'node:assert/strict';
import {renderInfo} from '../../src/pages/info.js';
test('discovery has one content-channel row and old news landing links use the new public index',async()=>{
 for(const category of [undefined,'AI资讯']){
  const calls=[];const c={get:async(path,q)=>{calls.push({path,q});if(path==='/api/public/industries')return {items:[]};return {items:[],total:0,page:1,pageSize:20,facets:{industries:[],taskTypes:[]},meta:{searchRevision:'public-index',sourceStates:[]}};}};
  const html=await renderInfo({view:'info',category},c);const nav=html.match(/<nav class="info-stream-channels"[\s\S]*?<\/nav>/)[0];
  assert.equal((nav.match(/<a /g)||[]).length,5);assert.match(nav,/>推荐<\/a>/);assert.match(nav,/>研究资料<\/a>/);assert.doesNotMatch(html,/pitch-hero|discover-rankings|rd-publish-strip|portal-journey/);
  assert.equal(calls[0].path,'/api/public/application-search');
  assert.equal(calls.filter(call=>call.path==='/api/public/rankings').length,1);
  assert.equal((html.match(/data-info-ranking-entry/g)||[]).length,1);
  assert.equal((html.match(/data-info-model-group=/g)||[]).length,2);
  assert.ok(html.indexOf('data-info-ranking-entry')<html.indexOf('data-info-results'));
  assert.match(html,/查看完整榜单/);
 }
});
test('cards and detail both use the corresponding original image',async()=>{
 const {renderNewsCard,newsImage}=await import('../../src/modules/news-card.js');const n={id:'one',locale:'zh-CN',displayTitle:'测试报道',cover:{src:'assets/portal/source-images/chart.png',kind:'project_image',sourceUrl:'https://example.org/chart'},cardCover:{src:'assets/portal/editorial-v2/data.webp',kind:'editorial_cover',generated:true}};
 assert.match(renderNewsCard(n),/source-images\/chart.png/);assert.match(renderNewsCard(n),/项目原图/);assert.match(newsImage(n,{detail:true}),/source-images\/chart.png/);
});
test('news without an original image is excluded from the masonry while readable original news remains',async()=>{
 const {renderInfoFeedResults}=await import('../../src/pages/info-feed.js');
 const base={kind:'news',source:{name:'Public source'},title:'Original reporting'};
 const data={items:[{...base,id:'original',infoMedia:{displayTitle:'Original reporting',cover:{src:'assets/portal/source-images/chart.png',kind:'project_image',sourceUrl:'https://example.org/chart'}}},{...base,id:'imageless',title:'No original image',infoMedia:{displayTitle:'No original image'}}],total:2,page:1,pageSize:20};
 const html=renderInfoFeedResults(data,{});
 assert.match(html,/data-info-item="news:original"/);
 assert.doesNotMatch(html,/data-info-item="news:imageless"|learn-info-editorial\.svg/);
});
