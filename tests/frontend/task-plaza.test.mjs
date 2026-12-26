import test from 'node:test';
import assert from 'node:assert/strict';
import {taskOptionsRoute} from '../../src/modules/task-market-controls.js';
import {parseRoute,isPublic,routeUrl} from '../../src/modules/router.js';
import {renderMarket} from '../../src/pages/market.js';
test('legacy hire and publish links both resolve to the public task plaza',()=>{
 for(const query of ['?view=market&tab=hire','?view=market&mode=publish','?view=market&mode=take']){
  const r=parseRoute(query);assert.equal(r.view,'market');assert.equal(r.mode,undefined);assert.equal(r.tab,undefined);assert.equal(isPublic(r),true);
 }
 assert.equal(parseRoute('?view=market&lane=expert').category,'project');
 assert.equal(isPublic(parseRoute('?view=publish')),false);
});
test('the plaza reads public tasks once and renders one task list without provider or role submodules',async()=>{
 const calls=[];
 const html=await renderMarket(parseRoute('?view=market&tab=hire'),{user:null,isFavorite:()=>false,get:async(path,q)=>{
  calls.push({path,q});if(path==='/api/public/industries')return {items:[{id:'software',name:'软件开发'}]};assert.equal(path,'/api/public/tasks');return {items:[{id:'task-1',publisher:{id:'owner',name:'发布者'},title:'整理销售表格',description:'自动汇总销售数据',category:'quick',budget:300,status:'matching',tags:['表格'],deadline:'一周内',createdAt:'2026-10-25T00:00:00Z'}],total:1,page:1,pageSize:12};
 }});
 assert.equal(calls.filter(c=>c.path==='/api/public/tasks').length,1);assert.equal(calls.filter(c=>c.path==='/api/public/industries').length,1);assert.match(html,/任务广场/);assert.match(html,/整理销售表格/);assert.doesNotMatch(html,/task-filters|name="q"|type="search"|portal-usecases|rd-category-panel|任务会随发布|查看需求，直接沟通|data-filtered/);
 assert.match(html,/aria-controls="plaza-options" aria-haspopup="dialog"/);
 assert.equal((html.match(/class="plaza-filter-toggle"/g)||[]).length,1);
 assert.match(html,/任务类型[\s\S]*全部[\s\S]*快速求助[\s\S]*项目协作[\s\S]*问答/);
 assert.match(html,/排序[\s\S]*最新发布[\s\S]*预算由高到低[\s\S]*预算由低到高/);
 assert.equal((html.match(/data-task-id="task-1"/g)||[]).length,1);
 assert.match(html,/data-action="favorite" data-kind="task" data-id="task-1"/);
 assert.doesNotMatch(html,/data-action="contact"/);
 assert.doesNotMatch(html,/rd-mode-tabs|rd-recommend|公开服务者|hire-start|推荐任务/);
});
test('market industry and keyword links preserve the other filters and start on page one',async()=>{
 const calls=[],route=parseRoute('?view=market&industry=commerce&category=quick&minBudget=0&maxBudget=350&sort=budget_desc&q=商品&page=3');
 const html=await renderMarket(route,{user:null,isFavorite:()=>false,get:async(path,q)=>{
  calls.push({path,q});
  return path==='/api/public/industries'?{items:[{id:'commerce',name:'电商'},{id:'software',name:'软件开发'}]}:{items:[],total:0,page:3,pageSize:12};
 }});
 const {view,...query}=route;
 assert.deepEqual(calls.find(c=>c.path==='/api/public/tasks').q,query);
 assert.match(html,/data-industry="commerce" aria-current="true"/);
 assert.match(html,/“商品”的搜索结果/);
 assert.match(html,/class="plaza-filter-toggle"[^>]+data-filtered/);
 assert.match(html,/option value="quick" selected>快速求助/);
 assert.match(html,/option value="budget_desc" selected>预算由高到低/);
 assert.match(html,/name="minBudget"[^>]*value="0"/);
 const readLink=regex=>parseRoute(html.match(regex)[1].replaceAll('&amp;','&'));
 assert.deepEqual(readLink(/data-industry="software"[^>]*href="([^"]+)"/),{...route,industry:'software',page:'1'});
 const {q,...withoutKeyword}=route;
 assert.deepEqual(readLink(/class="plaza-clear"[^>]*href="([^"]+)"/),{...withoutKeyword,page:'1'});
});
test('applying or resetting options never consumes a Dock draft and survives history round trips',()=>{
 const current=parseRoute('?view=market&q=报表&industry=education&category=project&sort=budget_asc&maxBudget=980&page=4');
 const expected={view:'market',q:'报表',industry:'education',page:'1',category:'all'};
 const applied=taskOptionsRoute(current,{category:'qa',sort:'budget_desc',minBudget:'0',maxBudget:'200',q:'未提交',industry:'other'});
 assert.deepEqual(parseRoute(routeUrl(applied)),{...expected,category:'qa',sort:'budget_desc',minBudget:'0',maxBudget:'200'});
 assert.deepEqual(parseRoute(routeUrl(taskOptionsRoute(applied))),expected);
 assert.deepEqual(parseRoute(routeUrl(current)),current);
});
test('malformed filter links remain repairable, with options and query labels escaped',async()=>{
 const attack='"><img src=x onerror="x">';
 const context={get:async path=>{
  if(path.endsWith('industries'))return {items:[{id:'commerce',name:attack}]};
  throw Object.assign(Error('预算条件无效'),{status:400});
 }};
 const html=await renderMarket({view:'market',q:attack,minBudget:attack},context);
 assert.match(html,/role="alert"/);
 assert.match(html,/data-reset-options/);
 assert.match(html,/&lt;img/);
 assert.doesNotMatch(html,/<img|<script|onerror="x|id="task-filters"/);
 assert.equal(context.marketSnapshot.validationError,true);
});
