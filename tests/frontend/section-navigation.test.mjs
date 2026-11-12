import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoute,isPublic,routeUrl} from '../../src/modules/router.js';
import {sectionFor,renderSectionNavigation} from '../../src/modules/section-navigation.js';
import {renderLearn} from '../../src/pages/learn.js';
import {renderCommunity} from '../../src/pages/community.js';

test('only missing or invalid views use the public knowledge landing',()=>{
 for(const query of ['', '?q=AI', '?view=unknown', '?view=learn&section=unknown']){
  const route=parseRoute(query);assert.equal(route.view,'learn');assert.equal(isPublic(route),true);assert.equal(route.section,'present');
 }
 for(const section of ['past','present','future'])assert.equal(parseRoute('?view=learn&section='+section).section,section);
 const legacy=['info','article','industry','rankings','models','model','compare','market','task','publish','guide','expert','case','examples','rooms','orders','order','profile','editorial','provider-edit','trade-admin'];
 for(const view of legacy){const original={view,id:'existing/item',q:'模型 与行业',industry:'research',page:'2'};assert.deepEqual(parseRoute(routeUrl(original)),view==='market'?{...original,category:'all'}:original);}
 for(const view of ['publish','rooms','orders','order','profile','editorial','provider-edit','trade-admin'])assert.equal(isPublic(parseRoute('?view='+view)),false);
});

test('old pages retain their correct primary and secondary location',()=>{
 for(const view of ['learn','rankings','models','model','compare'])assert.equal(sectionFor({view}),'learn');
 for(const view of ['info','article','industry','guide','examples'])assert.equal(sectionFor({view}),'info');
 for(const view of ['community','post','market','task','publish','expert','case','provider-edit'])assert.equal(sectionFor({view}),'community');
 for(const view of ['rooms','orders','profile','trade-admin'])assert.equal(renderSectionNavigation({view}),'');
 const rankings=renderSectionNavigation({view:'rankings'});assert.match(rankings,/>现在<\/a>/);assert.doesNotMatch(rankings,/认知概览|现在 · 公司与榜单/);assert.match(rankings,/AI榜单/);
 assert.match(renderSectionNavigation({view:'task'}),/任务广场/);
});

test('new public landing pages need no private data and expose honest working destinations',async()=>{
 const fail=()=>{throw Error('Public landing must not fetch private data');};
 const called=[];const publicGet=path=>{called.push(path);return {items:[],meta:{}};};
 const overview=await renderLearn({view:'learn'},{get:publicGet});
 for(const target of ['view=info','view=rankings','view=models','view=compare'])assert.ok(overview.includes(target));
 for(const section of ['past','present','future']){const html=await renderLearn({view:'learn',section},{get:publicGet});assert.ok(html.includes('data-learn-experience="'+section+'"'));assert.doesNotMatch(html,/返回认知概览/);}
 assert.ok(called.includes('/api/public/companies'));assert.ok(called.every(path=>['/api/public/timeline','/api/public/companies','/api/public/companies/directions','/api/public/landscape'].includes(path)));
 const community=await renderCommunity({}, {get:async path=>{assert.equal(path,'/api/public/community/posts');return {items:[],total:0,page:1,pageSize:12,topics:[],revision:'empty'};}});assert.match(community,/AI社区频道/);assert.match(community,/view=post-edit/);assert.doesNotMatch(community,/community-stream-utilities|搜索与筛选|我的社区/);assert.match(community,/暂时没有符合条件/);
 const offline=await renderLearn({view:'learn'},{get:fail});assert.match(offline,/部分资料暂未读取/);assert.match(offline,/view=info/);assert.match(offline,/data-learn-retry/);
});
