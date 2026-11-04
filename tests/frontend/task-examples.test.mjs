import test from 'node:test';import assert from 'node:assert/strict';import {renderMarket} from '../../src/pages/market.js';
const industries=['commerce','marketing','software','manufacturing','education','research'].map(id=>({id,name:id}));
const context={user:null,isFavorite:()=>false,get:async path=>path==='/api/public/industries'?{items:industries}:{items:[],total:0,page:1,pageSize:12}};
test('every industry and secondary type has two clearly marked demo tasks without fake contact controls',async()=>{
 const all=await renderMarket({view:'market'},context);assert.equal((all.match(/data-demo-task-id=/g)||[]).length,36);
 for(const industry of industries)for(const category of ['quick','project','qa']){const html=await renderMarket({view:'market',industry:industry.id,category},context);assert.equal((html.match(/data-demo-task-id=/g)||[]).length,2);assert.ok(html.includes('演示任务'));assert.ok(!html.includes('data-action="contact"'));}
 const filtered=await renderMarket({view:'market',industry:'commerce',category:'quick',q:'不存在的筛选词'},context);assert.equal((filtered.match(/data-demo-task-id=/g)||[]).length,0);
});
