import {directions,topics,contentTypes} from '../../server/domain/content-taxonomy.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {renderInfo} from '../../src/pages/info.js';
test('discovery has exactly recommendation and AI news tabs with separate feed queries',async()=>{
 for(const category of [undefined,'AI资讯']){
  const calls=[];const c={get:async(path,q)=>{calls.push({path,q});if(path==='/api/public/taxonomy')return {directions,topics,contentTypes};if(path==='/api/public/news')return {items:[],total:0,page:1,pageSize:12,meta:{sourceStates:[],newsCategories:['AI资讯','模型动态']}};if(path==='/api/public/industries')return {items:[]};return {snapshot:null};}};
  const html=await renderInfo({view:'info',category},c);const nav=html.match(/<nav class="news-topics"[\s\S]*?<\/nav>/)[0];
  assert.equal((nav.match(/<a /g)||[]).length,2);assert.match(nav,/>推荐<\/a>/);assert.match(nav,/>AI资讯<\/a>/);assert.doesNotMatch(nav,/为你精选|模型动态|AI榜单/);
  assert.equal(calls[0].q.sort,category?'newest':'recommended');
 }
});
test('cards and detail both use the corresponding original image',async()=>{
 const {renderNewsCard,newsImage}=await import('../../src/modules/news-card.js');const n={id:'one',locale:'zh-CN',displayTitle:'测试报道',cover:{src:'assets/portal/source-images/chart.png',kind:'project_image',sourceUrl:'https://example.org/chart'},cardCover:{src:'assets/portal/editorial-v2/data.webp',kind:'editorial_cover',generated:true}};
 assert.match(renderNewsCard(n),/source-images\/chart.png/);assert.match(renderNewsCard(n),/项目原图/);assert.match(newsImage(n,{detail:true}),/source-images\/chart.png/);
});
