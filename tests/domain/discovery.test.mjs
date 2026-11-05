import test from 'node:test';import assert from 'node:assert/strict';import {selectNews} from '../../server/domain/content-discovery.mjs';
test('search weights titles and tags, expands common tasks and intersects classification',()=>{
 const data=[{id:'body',displayTitle:'Other',summary:'网页',cardEligible:true,applicationDirections:['development']},{id:'title',displayTitle:'网站制作',cardEligible:true,applicationDirections:['development']},{id:'hidden',displayTitle:'网页',published:false,cardEligible:true}];
 assert.deepEqual(selectNews(data,{q:'网页',direction:'development'}).map(x=>x.id),['title','body']);
 assert.equal(selectNews(data,{q:'网页',direction:'research'}).length,0);assert.throws(()=>selectNews(data,{direction:'invalid'}),e=>e.status===400);
});
test('new content receives discovery placement without fabricated click history',()=>{
 const data=Array.from({length:5},(_,i)=>({id:String(i),displayTitle:'Article '+i,cardEligible:true,publishedAt:'2026-11-0'+(i+1),...(i<4?{featuredOrder:i}:{})}));
 const result=selectNews(data,{sort:'recommended'});assert.equal(result[1].id,'4');assert.ok(result.every(x=>x.recommendationReason&&x.recommendationVersion));
});
