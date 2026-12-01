import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync}from'node:fs';import {startTestServer}from'../helpers/test-server.mjs';
const fixture={users:[],sellers:[],demands:[
 {id:'shop-quick',buyerId:'b',title:'电商商品整理',industryId:'commerce',category:'quick',budget:100,status:'matching',createdAt:'2026-10-01'},
 {id:'shop-project',buyerId:'b',title:'电商后台开发',industryId:'commerce',category:'project',budget:800,status:'matching',createdAt:'2026-10-02'},
 {id:'software',buyerId:'b',title:'开发一个小程序',category:'project',budget:600,status:'matching',createdAt:'2026-10-03'},
 {id:'marketing',buyerId:'b',title:'内容策划',category:'qa',context:{kind:'industry',industryId:'marketing'},budget:50,status:'matching'},
 {id:'unknown',buyerId:'b',title:'未确定行业的协助',category:'quick',budget:80,status:'matching'},
 {id:'closed',buyerId:'b',title:'电商',industryId:'commerce',category:'quick',budget:100,status:'closed'}],rooms:[],messages:[],orders:[]};
test('industry is the primary task filter and intersects type, search, budget and ordering without rewriting historical tasks',async t=>{
 const s=await startTestServer({businessFixture:fixture});t.after(s.stop);const before=readFileSync(s.paths.business,'utf8');const get=async q=>await(await fetch(s.baseUrl+'/api/public/tasks?'+q)).json();
 assert.deepEqual((await get('industry=commerce')).items.map(t=>t.id),['shop-project','shop-quick']);
 assert.deepEqual((await get('industry=commerce&category=quick&minBudget=90&maxBudget=120&q=商品')).items.map(t=>t.id),['shop-quick']);
 assert.equal((await get('industry=commerce&category=qa')).total,0);assert.equal((await get('industry=all')).total,5);
 assert.equal((await get('industry=software')).items[0].id,'software');assert.equal((await get('industry=marketing')).items[0].id,'marketing');
 assert.equal((await fetch(s.baseUrl+'/api/public/tasks?industry=bad')).status,400);assert.equal(readFileSync(s.paths.business,'utf8'),before);
});
test('new task industry is validated and persisted, with unclassified legacy publishing retained',async t=>{
 const s=await startTestServer();t.after(s.stop);const login=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:s.baseUrl},body:JSON.stringify({email:'publisher@mijie.demo',password:'Demo123456'})});const cookie=login.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];
 const body={category:'quick',industryId:'commerce',title:'商品资料整理',description:'整理商品标题并交付表格',budget:100,deadline:'一周内',requestId:'industry-fixture'};
 const post=b=>fetch(s.baseUrl+'/api/demands',{method:'POST',headers:{cookie,origin:s.baseUrl,'content-type':'application/json'},body:JSON.stringify(b)});
 const r=await post(body);assert.equal(r.status,201);const task=await r.json();assert.equal(task.industryId,'commerce');assert.equal((await(await post(body)).json()).id,task.id);
 const filtered=await(await fetch(s.baseUrl+'/api/public/tasks?industry=commerce&category=quick')).json();assert.equal(filtered.items[0].id,task.id);
 assert.equal((await post({...body,requestId:'invalid-industry',industryId:'not-real'})).status,400);
});
