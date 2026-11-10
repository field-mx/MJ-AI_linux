import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
import {tmpdir} from 'node:os';
import {resolve,join,basename,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startTestServer} from '../helpers/test-server.mjs';

const password='T08_Isolated_API_123!',salt='t08-api-only';
const passwordHash=scryptSync(password,salt,64).toString('hex');
const privateMarker='PRIVATE_T08_JOURNEY';
const fixtureContent=()=>({
 contentSchemaVersion:1,revision:1,sources:[],
 news:[
  {id:'article-live',sourceId:'fixture-news',canonicalUrl:'https://example.org/article-live',displayTitle:'Public fixture article',published:true,publishedAt:'2026-11-09T00:00:00Z'},
  {id:'article-withdrawn',sourceId:'fixture-news',canonicalUrl:'https://example.org/article-withdrawn',displayTitle:'Withdrawn fixture article',published:false,publishedAt:'2026-11-09T00:00:00Z'}
 ],
 models:[{id:'model-inactive',displayName:'Readable archived fixture model',active:false}],
 priceOffers:[],rankings:[],industries:[{id:'commerce',name:'Commerce'}],
 applications:[
  {id:'app-live',kind:'source_case',title:'Public fixture application',sourceId:'fixture-app',canonicalUrl:'https://example.org/app-live',published:true},
  {id:'app-withdrawn',kind:'source_case',title:'Withdrawn fixture application',sourceId:'fixture-hidden-app',canonicalUrl:'https://example.org/app-withdrawn',published:false}
 ]
});
const payload=(requestId,extra={})=>({category:'project',title:'Isolated T08 request',description:'Read-only-source publication regression fixture',budget:100,deadline:'一周内',tags:['fixture'],requestId,...extra});

async function fixture(t){
 const content=fixtureContent();
 const business={users:['owner','other'].map(id=>({id,name:'Isolated '+id,email:id+'@t08-api.test',memberType:'publisher',role:'member',isAdmin:false,isDemo:false,passwordSalt:salt,passwordHash})),sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[]};
 const s=await startTestServer({businessFixture:business,contentFixture:content,applicationsFixture:{cases:content.applications.map(row=>({...row,published:true})),sources:[]},sourcesFixture:[],newsRefreshEnabled:false,timelineRefreshEnabled:false,companyRefreshEnabled:false,directionsRefreshEnabled:false,applicationsRefreshEnabled:false});
 t.after(async()=>{
  const dir=resolve(s.paths.dir);
  assert.ok(dir.startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('mijie-test-'));
  assert.equal(resolve(s.paths.business),join(dir,'store.json'));
  await s.stop();
 });
 const login=async id=>{
  const r=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:id+'@t08-api.test',password})});
  assert.equal(r.status,200);
  const cookie=r.headers.getSetCookie().find(row=>row.startsWith('mijie_session='));
  assert.ok(cookie);return cookie.split(';')[0];
 };
 const owner=await login('owner'),other=await login('other');
 const request=async(path,{method='GET',cookie,body}={})=>{
  const r=await fetch(s.baseUrl+path,{method,headers:{'content-type':'application/json',...(cookie?{cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:r.status,data:await r.json()};
 };
 const publish=(body,cookie=owner)=>request('/api/demands',{method:'POST',cookie,body});
 const stored=()=>JSON.parse(readFileSync(s.paths.business,'utf8'));
 // This edits only the helper's isolated source snapshot, not a production/admin action.
 const setPublished=(collection,id,published)=>{
  const latest=JSON.parse(readFileSync(s.paths.content,'utf8'));
  const row=latest[collection].find(row=>row.id===id);assert.ok(row);
  row.published=published;latest.revision=(latest.revision||0)+1;
  const next=join(s.paths.dir,'content-next.json');
  writeFileSync(next,JSON.stringify(latest));renameSync(next,s.paths.content);
 };
 return {...s,owner,other,request,publish,stored,setPublished};
}

test('new tasks reject withdrawn news/applications in both context forms without persisting tasks',async t=>{
 const f=await fixture(t);
 assert.equal((await f.request('/api/public/news/article-withdrawn')).status,404);
 assert.equal((await f.request('/api/public/applications/app-withdrawn')).status,404);
 const variants=[
  {context:{kind:'article',articleId:'article-withdrawn'}},
  {journeyContext:{articleIds:['article-withdrawn']}},
  {context:{kind:'industry',industryId:'commerce',applicationId:'app-withdrawn'}},
  {journeyContext:{applicationId:'app-withdrawn'}}
 ];
 for(const [index,extra] of variants.entries())assert.equal((await f.publish(payload('withdrawn-'+index,extra))).status,409);
 assert.equal(f.stored().demands.length,0);
});

test('readable archived model references are accepted while public task projections omit private journey data',async t=>{
 const f=await fixture(t);
 assert.equal((await f.request('/api/public/models/model-inactive')).status,200);
 assert.ok(!(await f.request('/api/public/models')).data.items.some(row=>row.id==='model-inactive'));
 const r=await f.publish(payload('archive-private',{
  context:{kind:'model',modelIds:['model-inactive'],privateNote:privateMarker},
  journeyContext:{modelIds:['model-inactive'],goal:privateMarker,deliverables:[privateMarker],constraints:{access:privateMarker,capability:[privateMarker],budgetNote:privateMarker}}
 }));
 assert.equal(r.status,201);
 assert.deepEqual(r.data.context.modelIds,['model-inactive']);
 assert.deepEqual(r.data.journeyContext.modelIds,['model-inactive']);
 assert.equal(r.data.context.privateNote,undefined);
 assert.equal(r.data.journeyContext.goal,privateMarker);
 const detail=await f.request('/api/public/tasks/'+r.data.id);
 assert.equal(detail.status,200);
 assert.equal(JSON.stringify(detail.data.item).includes(privateMarker),false);
 assert.equal(detail.data.item.requestId,undefined);
 assert.equal(detail.data.item.requestFingerprint,undefined);
 assert.equal(detail.data.item.publisher.email,undefined);
 assert.deepEqual(Object.keys(detail.data.item.journeyContext),['version','articleIds','modelIds','industryId','applicationId']);
 const otherBootstrap=await f.request('/api/bootstrap',{cookie:f.other});
 const visible=otherBootstrap.data.demands.find(row=>row.id===r.data.id);
 assert.ok(visible);
 assert.equal(JSON.stringify(visible).includes(privateMarker),false);
 assert.equal(visible.requestId,undefined);assert.equal(visible.requestFingerprint,undefined);
 const mine=(await f.request('/api/bootstrap',{cookie:f.owner})).data.demands.find(row=>row.id===r.data.id);
 assert.equal(mine.journeyContext.goal,privateMarker);
});

test('committed equal request keys recover after source withdrawal, including concurrent retries, while changed bodies conflict',async t=>{
 const f=await fixture(t);
 for(const [collection,id,extra] of [
  ['news','article-live',{context:{kind:'article',articleId:'article-live'},journeyContext:{articleIds:['article-live']}}],
  ['applications','app-live',{context:{kind:'industry',industryId:'commerce',applicationId:'app-live'},journeyContext:{applicationId:'app-live'}}]
 ]){
  const body=payload('recover-'+collection,extra);
  const [first,parallel]=await Promise.all([f.publish(body),f.publish(body)]);
  assert.equal(first.status,201);assert.equal(parallel.status,201);assert.equal(parallel.data.id,first.data.id);
  f.setPublished(collection,id,false);
  const [retry1,retry2]=await Promise.all([f.publish(body),f.publish(body)]);
  for(const retry of [retry1,retry2]){assert.equal(retry.status,201);assert.equal(retry.data.id,first.data.id);}
  assert.equal((await f.publish({...body,title:'Changed request on the same key'})).status,409);
  assert.equal((await f.publish({...body,requestId:'new-'+collection})).status,409);
  assert.equal(f.stored().demands.filter(row=>row.buyerId==='owner'&&row.requestId===body.requestId).length,1);
 }
 assert.equal(f.stored().demands.length,2);
});

function delayedPublish(t,baseUrl,cookie,body){
 const text=JSON.stringify(body);let request;
 const response=new Promise((resolveResponse,reject)=>{
  request=httpRequest(baseUrl+'/api/demands',{method:'POST',headers:{cookie,'content-type':'application/json','transfer-encoding':'chunked'}},r=>{
   let data='';r.setEncoding('utf8');r.on('data',chunk=>data+=chunk);r.on('error',reject);r.on('end',()=>{try{resolveResponse({status:r.statusCode,data:JSON.parse(data)});}catch(error){reject(error);}});
  });
  request.on('error',reject);request.setTimeout(5000,()=>request.destroy(Error('Delayed fixture request timed out')));
  request.flushHeaders();request.write(text.slice(0,24));
 });
 t.after(()=>request.destroy());
 return {response,finish:()=>request.end(text.slice(24))};
}

test('incomplete publication bodies cannot retain a stale source snapshot through withdrawal',async t=>{
 const f=await fixture(t);
 const variants=[
  ['news','article-live',{context:{kind:'article',articleId:'article-live'}}],
  ['news','article-live',{journeyContext:{articleIds:['article-live']}}],
  ['applications','app-live',{context:{kind:'industry',industryId:'commerce',applicationId:'app-live'}}],
  ['applications','app-live',{journeyContext:{applicationId:'app-live'}}]
 ];
 for(const [index,[collection,id,extra]] of variants.entries()){
  f.setPublished(collection,id,true);
  const pending=delayedPublish(t,f.baseUrl,f.owner,payload('delayed-'+index,extra));
  // Server can process another public request while the POST body is still incomplete.
  await delay(50);
  const endpoint=collection==='news'?'/api/public/news/':'/api/public/applications/';
  assert.equal((await f.request(endpoint+id)).status,200);
  f.setPublished(collection,id,false);
  pending.finish();
  const r=await pending.response;
  assert.equal(r.status,409);
  assert.equal(f.stored().demands.length,0);
 }
});

test('request idempotency is scoped to the authenticated owner and a visitor cannot recover a committed task',async t=>{
 const f=await fixture(t),body=payload('shared-key',{journeyContext:{goal:privateMarker}});
 const owner=await f.publish(body);assert.equal(owner.status,201);
 const other=await f.publish({...body,buyerId:'owner'},f.other);
 assert.equal(other.status,201);assert.notEqual(other.data.id,owner.data.id);assert.equal(other.data.buyerId,'other');
 assert.equal((await f.publish({...body,title:'Other user changes their own request'},f.other)).status,409);
 const visitor=await f.request('/api/demands',{method:'POST',body});
 assert.equal(visitor.status,401);
 const stored=f.stored().demands.filter(row=>row.requestId==='shared-key');
 assert.equal(stored.length,2);assert.deepEqual(stored.map(row=>row.buyerId).sort(),['other','owner']);
 const original=await f.publish(body);assert.equal(original.status,201);assert.equal(original.data.id,owner.data.id);
});

test('a stale draft ownerId cannot publish into a different signed-in account or consume its request key',async t=>{
 const f=await fixture(t),body=payload('stale-draft-owner',{ownerId:'owner'});
 const rejected=await f.publish(body,f.other);
 assert.equal(rejected.status,403);
 assert.equal(f.stored().demands.length,0);
 const rightful=await f.publish(body,f.owner);
 assert.equal(rightful.status,201);assert.equal(rightful.data.buyerId,'owner');
 assert.equal(f.stored().demands.length,1);
});
