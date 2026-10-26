import test from 'node:test';
import assert from 'node:assert/strict';
import {startTestServer} from '../helpers/test-server.mjs';
import {writeFileSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
const content={contentSchemaVersion:1,revision:1,sources:[{id:'test',name:'Fixture source',homepageUrl:'https://example.org',permissionStatus:'approved',status:'ready'}],news:[{id:'article',displayTitle:'Fixture article',summary:'Public description',sourceId:'test',canonicalUrl:'https://example.org/news',published:true,publishedAt:'2026-10-22T00:00:00Z',dataMode:'demo'}],models:[],rankings:[],priceOffers:[],industries:[],applications:[]};

test('test server reports its actual ephemeral port',async(t)=>{const s=await startTestServer();t.after(s.stop);assert.ok(Number(new URL(s.baseUrl).port)>0);});
test('public information remains available when private business store is unreadable',async(t)=>{
 const s=await startTestServer({contentFixture:content});t.after(s.stop);writeFileSync(s.paths.business,'malformed private store');
 assert.equal((await fetch(s.baseUrl+'/api/public/news')).status,200);
 assert.equal((await fetch(s.baseUrl+'/api/public/models')).status,200);
 assert.equal((await fetch(s.baseUrl+'/api/public/rankings')).status,200);
});

test('public content and tasks do not expose private bootstrap or identities',async(t)=>{
 const s=await startTestServer({contentFixture:content});t.after(s.stop);
 const news=await fetch(s.baseUrl+'/api/public/news');assert.equal(news.status,200);
 assert.equal((await news.json()).items[0].id,'article');
 const tasks=await fetch(s.baseUrl+'/api/public/tasks');assert.equal(tasks.status,200);
 for(const row of (await tasks.json()).items){assert.ok(!JSON.stringify(row).includes('passwordHash'));assert.ok(!JSON.stringify(row).includes('@'));assert.ok(!row.rooms);}
 assert.equal((await fetch(s.baseUrl+'/api/bootstrap')).status,401);
 assert.equal((await fetch(s.baseUrl+'/api/me/tasks')).status,401);
 assert.equal((await fetch(s.baseUrl+'/api/public/tasks/not-existing')).status,404);
 assert.equal((await fetch(s.baseUrl+'/api/public/tasks?page=NaN')).status,400);
 assert.equal((await fetch(s.baseUrl+'/api/public/models/compare?ids=a,b')).status,200);
});

test('publishing qa is validated and idempotent; closing preserves history',async(t)=>{
 const s=await startTestServer();t.after(s.stop);
 const login=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'publisher@mijie.demo',password:'Demo123456'})});
 const cookie=login.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];
 const req=(url,method,body)=>fetch(s.baseUrl+url,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});
 const body={category:'qa',title:'Ask AI',description:'Explain API limits',budget:100,deadline:'一周内',tags:['AI'],requestId:'unique-task'};
 const a=await req('/api/demands','POST',body);assert.equal(a.status,201);const task=await a.json();assert.equal(task.category,'qa');
 assert.equal((await (await req('/api/demands','POST',body)).json()).id,task.id);
 assert.equal((await req('/api/demands','POST',{...body,title:'Different'})).status,409);
 assert.equal((await req('/api/demands','POST',{...body,budget:'NaN'})).status,400);
 const old=await (await req('/api/bootstrap','GET')).json();
 assert.equal((await req(`/api/demands/${task.id}/status`,'PATCH',{status:'closed'})).status,200);
 const updated=await (await req('/api/bootstrap','GET')).json();assert.equal(updated.rooms.length,old.rooms.length);assert.equal(updated.orders.length,old.orders.length);
});
test('a delayed accept cannot create a room after recruitment closes',async(t)=>{
 const s=await startTestServer();t.after(s.stop);
 const login=async email=>{const r=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'Demo123456'})});return r.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];};
 const owner=await login('publisher@mijie.demo'),seller=await login('provider@mijie.demo');
 const created=await fetch(s.baseUrl+'/api/demands',{method:'POST',headers:{'content-type':'application/json',cookie:owner},body:JSON.stringify({category:'qa',title:'Concurrent question',description:'Test closed recruitment',budget:10,deadline:'一周内'})});const task=await created.json();
 let finish;const response=new Promise((resolve,reject)=>{const req=httpRequest(s.baseUrl+`/api/demands/${task.id}/accept`,{method:'POST',headers:{cookie:seller,'content-type':'application/json','transfer-encoding':'chunked'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.flushHeaders();req.write('{');finish=()=>req.end('"chatMode":"standard"}');});
 await new Promise(r=>setTimeout(r,50));await fetch(s.baseUrl+`/api/demands/${task.id}/status`,{method:'PATCH',headers:{cookie:owner,'content-type':'application/json'},body:'{"status":"closed"}'});finish();assert.equal(await response,409);
});
test('QA collaboration preserves role checks through quote, demo order and completion',async(t)=>{
 const s=await startTestServer();t.after(s.stop);
 const login=async email=>{const r=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'Demo123456'})});return r.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];};
 const buyer=await login('publisher@mijie.demo'),seller=await login('provider@mijie.demo');
 const req=(cookie,path,body={},method='POST')=>fetch(s.baseUrl+path,{method,headers:{cookie,'content-type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)});
 const task=await (await req(buyer,'/api/demands',{category:'qa',title:'AI tools question',description:'Choose appropriate tools',budget:100,deadline:'一周内'})).json();
 const [first,second]=await Promise.all([req(seller,`/api/demands/${task.id}/accept`,{chatMode:'standard'}),req(seller,`/api/demands/${task.id}/accept`,{chatMode:'standard'})]);const room=await first.json();assert.equal((await second.json()).id,room.id);
 assert.equal((await req(buyer,`/api/rooms/${room.id}/quote`,{amount:100})).status,403);
 assert.equal((await req(seller,`/api/rooms/${room.id}/quote`,{amount:'NaN'})).status,400);
 assert.equal((await req(seller,`/api/rooms/${room.id}/quote`,{amount:100})).status,200);
 assert.equal((await req(seller,'/api/orders',{roomId:room.id,amount:100})).status,403);
 assert.equal((await req(buyer,'/api/orders',{roomId:room.id,amount:'NaN'})).status,400);
 const order=await (await req(buyer,'/api/orders',{roomId:room.id,amount:100})).json();
 assert.equal((await req(seller,`/api/orders/${order.id}/advance`)).status,403);
 assert.equal((await (await req(buyer,`/api/orders/${order.id}/advance`)).json()).status,'in_progress');
 assert.equal((await req(buyer,`/api/orders/${order.id}/advance`)).status,403);
 assert.equal((await (await req(seller,`/api/orders/${order.id}/advance`)).json()).status,'delivered');
 assert.equal((await (await req(buyer,`/api/orders/${order.id}/advance`)).json()).status,'completed');
 await req(buyer,`/api/demands/${task.id}/status`,{status:'closed'},'PATCH');
 assert.equal((await (await req(seller,`/api/demands/${task.id}/accept`,{chatMode:'standard'})).json()).id,room.id);
 assert.equal((await req(seller,`/api/rooms/${room.id}/messages`,undefined,'GET')).status,200);
});
