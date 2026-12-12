import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoute,isPublic} from '../../src/modules/router.js';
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
 assert.equal(calls.filter(c=>c.path==='/api/public/tasks').length,1);assert.equal(calls.filter(c=>c.path==='/api/public/industries').length,1);assert.match(html,/任务广场/);assert.match(html,/整理销售表格/);assert.match(html,/data-action="publish"/);assert.match(html,/id="task-filters"/);assert.equal((html.match(/data-task-id="task-1"/g)||[]).length,1);
 assert.match(html,/data-action="favorite" data-kind="task" data-id="task-1"/);
 assert.doesNotMatch(html,/data-action="contact"/);
 assert.doesNotMatch(html,/rd-mode-tabs|rd-recommend|公开服务者|hire-start|推荐任务/);
});
test('market industry chips filter in place, and the filter form keeps both hierarchy levels',async()=>{
 const calls=[];const route=parseRoute('?view=market&industry=commerce&category=quick&minBudget=10&q=商品');const html=await renderMarket(route,{user:null,isFavorite:()=>false,get:async(path,q)=>{calls.push({path,q});return path==='/api/public/industries'?{items:[{id:'commerce',name:'电商'},{id:'software',name:'软件开发'}]}:{items:[],total:0,page:1,pageSize:12};}});
 assert.equal(calls.find(c=>c.path==='/api/public/tasks').q.industry,'commerce');assert.equal(calls.find(c=>c.path==='/api/public/tasks').q.category,'quick');
 assert.match(html,/data-industry="all"/);assert.match(html,/aria-label="任务大分类"/);assert.match(html,/name="industry" value="commerce"/);assert.match(html,/name="category" value="quick"/);assert.doesNotMatch(html,/view=industry/);
});
