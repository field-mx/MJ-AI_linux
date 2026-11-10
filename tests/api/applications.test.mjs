import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';import {emptyContent} from '../../server/storage/content-store.mjs';
const config=JSON.parse(readFileSync(new URL('../../config/ai-applications.json',import.meta.url)));
test('application catalog and industry details reuse public IDs, intersect task and industry, and survive private-store faults',async t=>{
 const seed=config.cases.find(c=>c.id==='app-source-torchneuron'),secret='PRIVATE_APPLICATION_SENTINEL',contentFixture={...emptyContent(),applications:[...emptyContent().applications,{...seed,privateNote:secret,sourceSnapshot:{private:secret}}],applicationSources:[{id:seed.sourceId,name:'Source',status:'stale',lastCheckOutcome:'fetch_error',needsCheck:true,lastError:secret,validators:{etag:secret}}]};
 const s=await startTestServer({contentFixture,applicationsFixture:config});t.after(s.stop);writeFileSync(s.paths.business,'corrupt private business store');
 const get=async path=>{const r=await fetch(s.baseUrl+path);assert.equal(r.status,200);return r.json();};
 const all=await get('/api/public/applications');assert.equal(all.total,11);assert.equal(all.meta.scheduled,false);assert.ok(!JSON.stringify(all).includes(secret));
 const selected=await get('/api/public/applications?industry=research&task=programming');assert.ok(selected.items.some(a=>a.id===seed.id));assert.ok(selected.items.every(a=>a.industryIds.includes('research')&&a.taskIds.includes('programming')));
 const detail=await get('/api/public/applications/'+seed.id);assert.equal(detail.item.id,seed.id);assert.equal(detail.item.source.check.lastCheckOutcome,'fetch_error');
 const industry=await get('/api/public/industries/research?applicationId='+seed.id);assert.equal(industry.item.applications.length,1);assert.equal(industry.item.applications[0].id,seed.id);assert.equal(industry.item.applications[0].problem,detail.item.task);
 assert.equal((await get('/api/public/applications?industry=manufacturing&task=art')).total,0);assert.equal((await fetch(s.baseUrl+'/api/public/applications?industry=not-a-real-industry')).status,400);
 const changed=JSON.parse(readFileSync(s.paths.content));changed.applications.find(a=>a.id===seed.id).published=false;writeFileSync(s.paths.content,JSON.stringify(changed));assert.equal((await fetch(s.baseUrl+'/api/public/applications/'+seed.id)).status,404);assert.equal((await get('/api/public/industries/research?applicationId='+seed.id)).item.applications.length,0);
});
test('malformed application fields retain the previous reliable catalog and show an honest read error',async t=>{
 const seed=config.cases[0],contentFixture={...emptyContent(),applications:[...emptyContent().applications,seed]},s=await startTestServer({contentFixture,applicationsFixture:config});t.after(s.stop);
 const before=await(await fetch(s.baseUrl+'/api/public/applications/'+seed.id)).json();assert.equal(before.item.inputExample,seed.inputExample);
 const broken=JSON.parse(readFileSync(s.paths.content));broken.applications.at(-1).inputExample={invalid:true};writeFileSync(s.paths.content,JSON.stringify(broken));
 const res=await fetch(s.baseUrl+'/api/public/applications/'+seed.id);assert.equal(res.status,200);const after=await res.json();assert.equal(after.item.inputExample,seed.inputExample);assert.equal(after.meta.hasError,true);
});
test('a withdrawn application cannot become a new public task reference while an existing guide ID remains valid',async t=>{
 const salt='application-context-fixture',password='Testing123!',user={id:'reader',name:'Isolated reader',email:'reader@applications.test',memberType:'publisher',isAdmin:false,isDemo:false,passwordSalt:salt,passwordHash:scryptSync(password,salt,64).toString('hex')},seed=config.cases[0];
 const s=await startTestServer({businessFixture:{users:[user],sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[]},contentFixture:{...emptyContent(),applications:[...emptyContent().applications,{...seed,published:false}]},applicationsFixture:config});t.after(s.stop);
 const login=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});assert.equal(login.status,200);const cookie=login.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];
 const body={title:'评估电商数据预测方案',description:'希望根据公开示例评估自己的历史数据，并明确输入清洗、测试和验收范围。',budget:100,deadline:'一周内',category:'project',tags:['AI应用']},post=patch=>fetch(s.baseUrl+'/api/demands',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({...body,...patch})});
 assert.equal((await post({context:{kind:'industry',industryId:seed.industryId,applicationId:seed.id,modelIds:[]}})).status,409);
 assert.equal((await post({journeyContext:{version:2,applicationId:seed.id,industryId:seed.industryId}})).status,409);assert.equal(JSON.parse(readFileSync(s.paths.business)).demands.length,0);
 const res=await post({context:{kind:'industry',industryId:'commerce',applicationId:'app-commerce',modelIds:[]}});assert.equal(res.status,201);assert.equal((await res.json()).context.applicationId,'app-commerce');
});
