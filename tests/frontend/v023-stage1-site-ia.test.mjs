import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseRoute,isPublic} from '../../src/modules/router.js';
import {sectionFor,renderSectionNavigation,sectionSlideDirection} from '../../src/modules/section-navigation.js';
import {workCategories,workTypes,workSubcategories,mapLegacyIndustryToCategory,isWorkCategory,isWorkSub,isWorkType} from '../../src/modules/work-categories.js';
import {renderWorksHub} from '../../src/pages/works-hub.js';
import {renderCommunity} from '../../src/pages/community.js';
import {renderInfoFeed} from '../../src/pages/info-feed.js';
import {renderInfo} from '../../src/pages/info.js';
import {renderMarket} from '../../src/pages/market.js';
import {renderGuide} from '../../src/pages/guide.js';
import {renderRankings} from '../../src/pages/rankings.js';

const rankingSource={id:'aa-public-page',name:'Fixture ranking',homepageUrl:'https://example.org/ranking',status:'ready',dimensions:[]};
const rankingEntries=Array.from({length:6},(_,i)=>({modelId:'m'+i,sourceModelName:'模型 '+i,creatorName:['OpenAI','Anthropic','Google'][i%3],score:90-i,releasedAt:'2026-0'+(i+1)+'-01',taskCost:i+1}));
const rankingBoard={source:rankingSource,availableMetrics:[{id:'overall',name:'综合智能'}],snapshot:{id:'one',sourceId:rankingSource.id,dimension:'overall',metricName:'综合智能',scoreUnit:'分',entries:rankingEntries,fetchedAt:'2026-11-12T00:00:00Z'}};
const rankingData={boards:[rankingBoard],activeSourceId:rankingSource.id,availableSources:[rankingSource],selectedSourceIds:[rankingSource.id],scenarios:[],dimensions:[],meta:{sourceStates:[]}};
const purposeData={availableSources:[rankingSource],selectedSourceId:rankingSource.id,rankings:[]};
const feedPayload={items:[],total:0,page:1,pageSize:12,facets:{industries:[],taskTypes:[]},meta:{searchRevision:'fixture'}};

const applicationItems=[
 {id:'app-forecast',kind:'source_case',title:'用历史序列生成未来预测',industryId:'commerce',industryIds:['commerce','manufacturing'],taskIds:['forecast'],task:'为历史序列产生点预测。'},
 {id:'app-research',kind:'source_case',title:'用对照评测研究模型的决策稳定性',industryId:'research',industryIds:['research','software'],taskIds:['research'],task:'对照评测。'},
 {id:'app-image',kind:'source_case',title:'从文字或参考图生成、编辑图片',industryId:'marketing',industryIds:['marketing','commerce'],taskIds:['media','art'],task:'图像生成。'},
 {id:'app-guide',kind:'editorial_guide',title:'<script>alert(1)</script>起步指南',industryId:'education',industryIds:['education'],taskIds:['office'],task:'办公自动化起步。'},
 {id:'app-unknown',kind:'source_case',title:'没有旧分类的资料',industryId:'legacy-unknown',industryIds:[],taskIds:[],task:'未知分类。'}
];

test('sectionFor assigns every public view to one of the three top-level sections',()=>{
 assert.equal(sectionFor({view:'learn'}),'learn');
 for(const view of ['works','industry','market','task','publish','guide','examples'])assert.equal(sectionFor({view}),'works',view);
 for(const view of ['community','info','article','post','post-edit','my-posts','my-replies','community-notifications','community-report','community-admin','rankings','models','model','compare'])assert.equal(sectionFor({view}),'community',view);
 assert.equal(sectionFor({view:'rooms'}),null);
 assert.equal(sectionFor({view:'profile'}),null);
});

test('sectionSlideDirection follows the learn / works / community order',()=>{
 assert.equal(sectionSlideDirection({view:'learn'},{view:'works'}),1);
 assert.equal(sectionSlideDirection({view:'works'},{view:'community'}),1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'learn'}),-1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'market'}),-1);
 assert.equal(sectionSlideDirection({view:'market'},{view:'community'}),1);
 assert.equal(sectionSlideDirection({view:'market'},{view:'task'}),0);
 assert.equal(sectionSlideDirection({view:'info'},{view:'community'}),1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'info'}),-1);
});

test('renderSectionNavigation shows the works tabs and the community tabs',()=>{
 const works=renderSectionNavigation({view:'works'});
 assert.match(works,/AI 应用案例/);assert.match(works,/任务广场/);
 assert.doesNotMatch(works,/AI 资讯/);assert.doesNotMatch(works,/帖子社区/);
 assert.match(works,/section-tabs-works/);
 const plaza=renderSectionNavigation({view:'market'});
 assert.match(plaza,/任务广场/);assert.match(plaza,/aria-current="page"/);
 const community=renderSectionNavigation({view:'info'});
 assert.match(community,/AI 资讯/);assert.match(community,/AI 社区/);assert.doesNotMatch(community,/AI 榜单/);
 assert.equal((community.match(/class="section-tab(?: is-active)?"/g)||[]).length,2);
 assert.equal((renderSectionNavigation({view:'community'}).match(/class="section-tab(?: is-active)?"/g)||[]).length,2);
 assert.match(community,/section-tabs-community/);
 assert.doesNotMatch(community,/任务广场/);
 const models=renderSectionNavigation({view:'models'});
 assert.match(models,/返回 AI 榜单/);
 const learn=renderSectionNavigation({view:'learn'});
 assert.equal(learn,'');
});

test('the works route is public and keeps its category, sub, type and keyword parameters',()=>{
 const route=parseRoute('?view=works&category=research&sub=medicine&type=case&q=%E7%A7%91%E7%A0%94');
 assert.equal(route.view,'works');assert.equal(route.category,'research');assert.equal(route.sub,'medicine');assert.equal(route.type,'case');assert.equal(route.q,'科研');
 assert.equal(isPublic(route),true);
 assert.equal(parseRoute('?view=works-nope').view,'learn');
});

test('work-categories exports the six scenarios, their sub categories and the work-type enum',()=>{
 assert.deepEqual(workCategories.map(category=>category.id),['research','content','design','data','coding','office']);
 assert.deepEqual(workCategories.map(category=>category.name),['科研辅助','内容创作','美术设计','数据处理','编程开发','办公效率']);
 assert.deepEqual(workSubcategories('research').map(sub=>sub.name),['理科','工科','文科','医学']);
 assert.deepEqual(workSubcategories('content').map(sub=>sub.id),['writing','media','video-script']);
 assert.deepEqual(workSubcategories('design').map(sub=>sub.id),['image','ui','video']);
 assert.deepEqual(workSubcategories('data').map(sub=>sub.id),['analysis','report','automation']);
 assert.deepEqual(workSubcategories('coding').map(sub=>sub.id),['engineering','agent']);
 assert.deepEqual(workSubcategories('office').map(sub=>sub.id),['doc','ppt','service']);
 assert.deepEqual(workTypes.map(type=>type.id),['all','app','skill','case']);
 assert.deepEqual(workTypes.map(type=>type.name),['全部','AI App / 软件','Skill / 提示词','实战案例']);
});

test('the shipped frontend mirror matches config/work-categories.json',()=>{
 const config=JSON.parse(readFileSync(new URL('../../config/work-categories.json',import.meta.url),'utf8'));
 assert.deepEqual(config.categories,workCategories);
 assert.deepEqual(config.workTypes,workTypes);
 assert.equal(config.defaultCategory.category,'office');
 assert.equal(config.defaultCategory.sub,'doc');
});

test('mapLegacyIndustryToCategory always lands on a real category, sub category and work type',()=>{
 const fixtures=[...applicationItems,
  {},null,{title:'空'},{industryId:'commerce'},{taskIds:['art']},{scenarioId:'programming'},{kind:'editorial_guide'},
  {category:'design',sub:'ui'},{category:'nope',sub:'nope'},{workType:'app',industryId:'software'}];
 for(const item of fixtures){
  const mapped=mapLegacyIndustryToCategory(item);
  assert.ok(mapped&&typeof mapped==='object',JSON.stringify(item));
  assert.ok(isWorkCategory(mapped.category),`category for ${JSON.stringify(item)} -> ${mapped.category}`);
  assert.ok(isWorkSub(mapped.category,mapped.sub),`sub for ${JSON.stringify(item)} -> ${mapped.category}/${mapped.sub}`);
  assert.ok(isWorkType(mapped.type)&&mapped.type!=='all',`type for ${JSON.stringify(item)} -> ${mapped.type}`);
  assert.notEqual(mapped.category,undefined);assert.notEqual(mapped.sub,undefined);assert.notEqual(mapped.type,undefined);
 }
 assert.deepEqual(mapLegacyIndustryToCategory(applicationItems[0]),{category:'data',sub:'analysis',type:'case'});
 assert.deepEqual(mapLegacyIndustryToCategory(applicationItems[1]),{category:'research',sub:'science',type:'case'});
 assert.deepEqual(mapLegacyIndustryToCategory(applicationItems[2]),{category:'design',sub:'image',type:'case'});
 assert.deepEqual(mapLegacyIndustryToCategory(applicationItems[3]),{category:'office',sub:'doc',type:'skill'});
 assert.deepEqual(mapLegacyIndustryToCategory(applicationItems[4]),{category:'office',sub:'doc',type:'case'});
});

test('renderWorksHub renders the two-level tree, the search box and the mapped case cards',async()=>{
 const c={get:async path=>path.startsWith('/api/public/works')?{items:[]}:(assert.equal(path,'/api/public/applications'),{items:applicationItems})};
 const html=await renderWorksHub({view:'works'},c);
 assert.match(html,/data-works-hub/);
 assert.match(html,/<h1>AI 应用案例<\/h1>/);
 assert.match(html,/id="works-hub-q"/);
 assert.match(html,/搜索案例名称、场景或 MJ: 编号/);
 assert.match(html,/去任务广场公开招募/);
 assert.match(html,/上传我的工具/);
 assert.match(html,/works-hub-categories/);
 assert.match(html,/works-hub-types/);
 for(const name of ['科研辅助','内容创作','美术设计','数据处理','编程开发','办公效率'])assert.ok(html.includes(name),name);
 assert.equal((html.match(/data-works-card/g)||[]).length,applicationItems.length+1);
 assert.match(html,/data-works-category="data"/);
 assert.match(html,/data-works-sub="analysis"/);
 assert.doesNotMatch(html,/去任务广场招募同类开发|works-hub-card-(tags|summary|nature)/);
 assert.match(html,/works-hub-card-media/);
 const {renderWorkDetailBody}=await import('../../src/pages/work-detail.js');
 const detail=renderWorkDetailBody({work:{id:'fixture',title:'应用案例'},author:{name:'作者'}});
 assert.match(detail,/data-action="work-to-publish"[^>]*>去任务广场公开招募/);
 assert.match(html,/view=work&amp;id=app-forecast/);
 assert.doesNotMatch(html,/view=industry/);
});

test('renderWorksHub expands the sub category bar only for a selected scenario and filters cards',async()=>{
 const c={get:async path=>path.startsWith('/api/public/works')?{items:[]}:{items:applicationItems}};
 const all=await renderWorksHub({view:'works'},c);
 assert.doesNotMatch(all,/works-hub-subs/);
 const research=await renderWorksHub({view:'works',category:'research'},c);
 assert.match(research,/works-hub-subs/);
 for(const name of ['理科','工科','文科','医学'])assert.ok(research.includes(name),name);
 assert.equal((research.match(/data-works-card/g)||[]).length,2);
 const medicine=await renderWorksHub({view:'works',category:'research',sub:'medicine'},c);
 assert.equal((medicine.match(/data-works-card/g)||[]).length,0);
 assert.match(medicine,/暂无已收录的案例/);
 const typed=await renderWorksHub({view:'works',type:'skill'},c);
 assert.equal((typed.match(/data-works-card/g)||[]).length,1);
 const searched=await renderWorksHub({view:'works',q:'预测'},{get:async path=>{
  assert.match(path,/case-search\?/);
  return {items:[{id:'app-forecast',source:'site',kind:'application',title:'预测'}]};
 }});
 assert.equal((searched.match(/data-works-card/g)||[]).length,1);
 const invalid=await renderWorksHub({view:'works',category:'nope',sub:'nope',type:'nope'},c);
 assert.equal((invalid.match(/data-works-card/g)||[]).length,applicationItems.length+1);
});

test('renderWorksHub escapes dynamic text and never emits inline scripts or onclick handlers',async()=>{
 const hostile={id:'x',kind:'source_case',title:'<script>alert(1)</script>',industryId:'commerce',industryIds:['commerce'],taskIds:['forecast'],task:'"><img src=x onerror=alert(1)>',source:{name:'</script><script>alert(2)</script>'}};
 const html=await renderWorksHub({view:'works'},{get:async path=>path.startsWith('/api/public/works')?{items:[]}:{items:[hostile]}});
 assert.doesNotMatch(html,/<script/i);
 assert.doesNotMatch(html,/onclick=|onerror=/i);
 const images=html.match(/<img\b[^>]*>/gi)||[];
 assert.equal(images.length,2);
 for(const image of images)assert.match(image,/^<img class="work-model-logo" src="\/assets\/portal\/logos\/(?:openai|local)\.svg" width="20" height="20" alt="(OpenAI|本地算法 \/ 其他)" title="\1">$/);
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.match(html,/&lt;script&gt;alert\(2\)&lt;\/script&gt;/);
 const searched=await renderWorksHub({view:'works',q:'<script>alert(3)</script>'},{get:async()=>({items:[hostile]})});
 assert.doesNotMatch(searched,/<script/i);
 assert.doesNotMatch(searched,/onclick=/i);
 assert.match(searched,/value="&lt;script&gt;alert\(3\)&lt;\/script&gt;"/);
});

test('renderWorksHub reports a read failure without throwing',async()=>{
 const html=await renderWorksHub({view:'works'},{get:async()=>{throw Object.assign(Error('boom'),{status:500});}});
 assert.match(html,/应用案例暂时读取失败/);
 assert.match(html,/data-action="retry"/);
});

test('the community keeps its original sidebar and feed while news owns the ranking preview',async()=>{
 const posts={items:[{id:'p1',title:'标题',subtitle:'副',excerpt:'摘',topic:'ai-usage',topicName:'AI用法',author:{id:'u1',name:'作者'},images:[],tags:[],likeCount:0,commentCount:0,publishedAt:'2026-11-01T00:00:00Z'}],total:1,page:1,pageSize:12};
 const c={user:null,get:async path=>{if(path==='/api/public/rankings')return rankingData;if(path==='/api/public/community/posts')return posts;throw Error('unexpected '+path);}};
 const community=await renderCommunity({view:'community'},c);
 assert.doesNotMatch(community,/info-ranking-preview|community-ranking-preview|AI榜单/);
 assert.match(community,/<div class="community-stream">\s*<aside class="community-sidebar">/);
 assert.ok(community.indexOf('community-sidebar')<community.indexOf('community-feed-area'));
 assert.doesNotMatch(community,/returnTo=info-feed/);
 const feed=renderInfoFeed(feedPayload,{view:'info'},{rankingDashboard:rankingData});
 assert.match(feed,/data-info-ranking-preview/);
 assert.match(feed,/view=rankings/);
 assert.ok(feed.indexOf('data-info-ranking-preview')<feed.indexOf('data-info-results'));
 assert.match(feed,/<h1 class="sr-only" tabindex="-1">AI 资讯<\/h1>/);
 const info=await renderInfo({view:'info'},{get:async path=>path==='/api/public/rankings'?rankingData:feedPayload});
 assert.match(info,/data-info-ranking-preview/);
});

test('the legacy info, rankings, market and guide routes still parse and render',async()=>{
 assert.equal(parseRoute('?view=info').view,'info');
 assert.equal(parseRoute('?view=rankings').view,'rankings');
 assert.equal(parseRoute('?view=market').view,'market');
 assert.equal(parseRoute('?view=guide').view,'guide');
 assert.equal(isPublic(parseRoute('?view=guide')),true);

 const info=await renderInfo({view:'info'},{get:async path=>path==='/api/public/rankings'?rankingData:feedPayload});
 assert.match(info,/data-info-feed/);

 const rankings=await renderRankings(parseRoute('?view=rankings'),{comparison:[],get:async path=>{
  if(path==='/api/public/rankings')return rankingData;
  if(path==='/api/public/rankings/purposes')return purposeData;
  if(path==='/api/public/models')return {items:[],total:0,page:1,pageSize:12};
  throw Error('unexpected '+path);
 }});
 assert.match(rankings,/data-overview-source|ranking/);

 const market=await renderMarket(parseRoute('?view=market'),{user:null,isFavorite:()=>false,get:async path=>path==='/api/public/industries'?{items:[{id:'commerce',name:'电商'}]}:{items:[],total:0,page:1,pageSize:12}});
 assert.match(market,/任务广场/);
 assert.match(market,/data-guide-entry/);
 assert.match(market,/view=guide/);
 assert.match(market,/data-action="publish"/);

 const guide=await renderGuide(parseRoute('?view=guide'),{user:null});
 assert.match(guide,/从一件想做的事开始/);
});

test('works search clears its keyword while retaining selected filters and counts types within the selected scenario',async()=>{
 const html=await renderWorksHub({view:'works',category:'research',sub:'science',type:'case',q:'模型'},{get:async()=>({items:applicationItems})});
 const clear=html.match(/<a[^>]*href="([^"]*)"[^>]*>清除搜索<\/a>/)?.[1];
 assert.ok(clear);
 const target=new URL(clear.replaceAll('&amp;','&'),'https://example.org');
 assert.equal(target.searchParams.has('q'),false);
 assert.equal(target.searchParams.get('category'),'research');
 assert.equal(target.searchParams.get('sub'),'science');
 assert.equal(target.searchParams.get('type'),'case');
 const restricted=await renderWorksHub({view:'works',category:'research',sub:'medicine'},{get:async()=>({items:applicationItems})});
 const typeBar=restricted.match(/<nav class="works-hub-types"[\s\S]*?<\/nav>/)?.[0];
 assert.equal((typeBar.match(/works-hub-pill-count">0</g)||[]).length,4);
});
test('community layout exactly matches d4877ed and only the news feed owns ranking observers',()=>{
 const baseline=readFileSync(new URL('../../src/pages/community.js',import.meta.url),'utf8');
 assert.doesNotMatch(baseline,/loadInfoRankings|renderInfoRankingPreview/);
 const source=readFileSync(new URL('../../src/modules/redesign.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/unmountCommunityRanking|observeInfoRankingChart|renderModelPerformanceContent/);
 const dock=readFileSync(new URL('../../src/modules/global-dock.js',import.meta.url),'utf8');
 assert.match(source,/mountGlobalDock/);
 assert.match(dock,/view=info" data-view="community" data-route class="nav-item">AI社区/);
 assert.match(dock,/id="identity-button" data-route href="[^"]+view=profile"/);
 assert.doesNotMatch(source,/global-account.*insertAdjacentHTML/);
});

test('news landing keeps the two community section tabs visible',()=>{
 const css=readFileSync(new URL('../../src/styles/discover.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/#section-navigation\s*\{\s*display\s*:\s*none/);
});
