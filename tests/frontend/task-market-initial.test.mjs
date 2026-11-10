import test from 'node:test';import assert from 'node:assert/strict';
import {renderMarket,renderTask} from '../../src/pages/market.js';
const list={items:[],total:0,page:1,pageSize:12},industries={items:[]},task={id:'one',title:'公开任务',description:'公开需求',category:'project',status:'matching',budget:100,deadline:'一周内',tags:[],publisher:{id:'owner',name:'Owner'}};
test('initial malformed list or industry response is an explicit readable failure rather than an internal exception or false zero',async()=>{
 for(const [tasks,industry]of [[{},industries],[list,{}],[{...list,items:[{id:'bad'}],total:1},industries]]){const c={get:async path=>path==='/api/public/tasks'?tasks:industry,isFavorite:()=>false};await assert.rejects(()=>renderMarket({},c),error=>/暂时无法读取/.test(error.message)&&!/TypeError|length|undefined/.test(error.message));assert.equal(c.marketSnapshot,undefined);}
 const c={get:async path=>path==='/api/public/tasks'?list:industries,isFavorite:()=>false};assert.match(await renderMarket({},c),/0 个真实任务/);assert.equal(c.marketSnapshot.payload,list);
});
test('initial detail schema and identity mismatch cannot expose stale task actions, while a real task can render',async()=>{
 for(const item of [undefined,{id:'bad'},{...task,id:'different'}]){const c={get:async()=>({item}),isFavorite:()=>false};await assert.rejects(()=>renderTask({id:'one'},c),error=>/暂时无法读取/.test(error.message));assert.equal(c.task,undefined);}
 const c={get:async()=>({item:task}),isFavorite:()=>false};assert.match(await renderTask({id:'one'},c),/联系发布者/);assert.equal(c.task,task);
});
test('initial task read errors hide private transport text and preserve useful bad-filter or missing-task states',async()=>{
 for(const status of [401,503]){const c={get:async()=>{throw Object.assign(Error('PRIVATE_PATH_OR_MESSAGE'),{status});},isFavorite:()=>false};await assert.rejects(()=>renderMarket({},c),error=>!/PRIVATE|TypeError/.test(error.message));}
 const c={get:async()=>{throw Object.assign(Error('PRIVATE'),{status:404});}};await assert.rejects(()=>renderTask({id:'one'},c),error=>error.status===404&&/不存在或已下架/.test(error.message)&&!error.message.includes('PRIVATE'));
});
test('invalid budget keeps the complete filter form so users can correct it without rebuilding their query',async()=>{
 const route={industry:'education',category:'quick',q:'会议',minBudget:'300',maxBudget:'100',sort:'budget_asc'},c={get:async path=>path==='/api/public/tasks'?Promise.reject(Object.assign(Error('预算条件无效'),{status:400})):{items:[{id:'education',name:'教育办公'}]},isFavorite:()=>false};
 const html=await renderMarket(route,c);assert.match(html,/id="task-filters"/);for(const value of ['education','quick','会议','300','100'])assert.ok(html.includes('value="'+value+'"'));assert.match(html,/value="budget_asc" selected/);assert.match(html,/预算区间无效/);assert.match(html,/直接修改后搜索/);assert.doesNotMatch(html,/0 个真实任务|当前行业下暂时没有/);assert.equal(c.marketSnapshot.validationError,true);assert.equal(c.marketSnapshot.payload,null);
});
