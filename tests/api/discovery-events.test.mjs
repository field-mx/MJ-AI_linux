import test from 'node:test';import assert from 'node:assert/strict';import {startTestServer} from '../helpers/test-server.mjs';import {businessFixture,login} from '../helpers/publication-fixtures.mjs';
import {createPublicationStore} from '../../server/storage/publication-store.mjs';import {createEvents} from '../../server/domain/events.mjs';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('browser telemetry cannot forge collaboration; query text is excluded and metrics require an operator',async t=>{
 const s=await startTestServer({businessFixture:businessFixture()});t.after(s.stop);
 const send=body=>fetch(s.baseUrl+'/api/events',{method:'POST',headers:{origin:s.baseUrl,'content-type':'application/json'},body:JSON.stringify(body)});
 const body={requestId:'test-query-0001',type:'query',objectType:'search',objectId:'sensitive search',source:'private words',anonymousId:'anonymous-test',query:'secret private input',queryLength:20,resultCount:0};
 assert.equal((await send(body)).status,202);assert.equal((await send(body)).status,202);assert.equal((await send({...body,requestId:'forged-fact',type:'contact_created'})).status,400);
 assert.equal((await fetch(s.baseUrl+'/api/admin/metrics')).status,401);
 const headers=await login(s);const result=await (await fetch(s.baseUrl+'/api/admin/metrics',{headers})).json();assert.equal(result.counts.query,1);assert.equal(result.zeroResultRate,1);
 const search=await (await fetch(s.baseUrl+'/api/public/search?q=missing')).json();assert.equal(search.total,0);assert.deepEqual(Object.keys(search.groups),['posts','news','models','providers','tasks']);
});
test('retention atomically aggregates old events and does not persist free query text',t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-events-')),store=createPublicationStore(join(dir,'events.sqlite'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});let now=Date.now();const e=createEvents(store,{now:()=>now});
 e.record({type:'query',objectType:'search',objectId:'secret-text',source:'private-source',anonymousId:'anonymous-session',requestId:'private-query-0001',query:'do not store',resultCount:0});
 assert.ok(!JSON.stringify(store.list('event')).includes('secret-text'));assert.ok(!JSON.stringify(store.list('event')).includes('private-source'));assert.ok(!JSON.stringify(store.list('event')).includes('do not store'));
 now+=31*86400000;e.record({type:'click',objectType:'page',objectId:'home',source:'home',anonymousId:'anonymous-session',requestId:'another-event-0001'});assert.equal(store.list('event').length,1);const metrics=e.metrics();assert.equal(metrics.aggregate[0].count,1);assert.equal(e.metrics().aggregate[0].count,1);e.stop();
});
test('real collaboration facts are emitted by the service and deduplicated by project and participants',async t=>{
 const s=await startTestServer({businessFixture:businessFixture()});t.after(s.stop);const member=await login(s,'member'),other=await login(s,'other'),operator=await login(s);
 const task=await (await fetch(s.baseUrl+'/api/demands',{method:'POST',headers:member,body:JSON.stringify({title:'Build a website',description:'Isolated task description',budget:100,deadline:'一周内',category:'project'})})).json();assert.ok(task.id);
 for(let n=0;n<2;n++)assert.equal((await fetch(s.baseUrl+'/api/demands/'+task.id+'/accept',{method:'POST',headers:other,body:JSON.stringify({chatMode:'standard'})})).status,201);
 const metrics=await (await fetch(s.baseUrl+'/api/admin/metrics',{headers:operator})).json();assert.equal(metrics.counts.demand_created,1);assert.equal(metrics.verifiedContacts,1);
});
test('server fact deduplication survives raw-event expiry',t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-facts-')),store=createPublicationStore(join(dir,'events.sqlite'));let now=Date.now();const e=createEvents(store,{now:()=>now});t.after(()=>{e.stop();store.close();rmSync(dir,{recursive:true,force:true});});
 e.server('contact_created','project-one','project-and-participants');now+=31*86400000;e.cleanup();assert.equal(store.list('event').length,0);
 e.server('contact_created','project-one','project-and-participants');assert.equal(store.list('event').length,0);assert.equal(store.list('serverFact').length,1);
});
test('grouped model search matches creator names and exposes independent pagination',async t=>{
 const models=Array.from({length:10},(_,i)=>({id:'model'+i,displayName:'Tool '+i,creatorName:'Fixture Creator',description:'public'}));
 const content={contentSchemaVersion:1,sources:[],news:[],models,priceOffers:[],rankings:[]};const s=await startTestServer({contentFixture:content});t.after(s.stop);
 const first=await (await fetch(s.baseUrl+'/api/public/search?q=Fixture')).json();assert.equal(first.groups.models.total,10);assert.equal(first.groups.models.items.length,8);
 const next=await (await fetch(s.baseUrl+'/api/public/search?q=Fixture&modelsPage=2')).json();assert.equal(next.groups.models.items.length,2);assert.equal(next.groups.models.page,2);
 assert.equal((await fetch(s.baseUrl+'/api/public/search?q=Fixture&modelsPage=-1')).status,400);
});
