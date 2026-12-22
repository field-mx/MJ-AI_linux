import test from 'node:test';
import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { mkdtempDisposableSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer } from '../helpers/test-server.mjs';
import { testCompiler } from '../../server/routes/admin-console.mjs';
import { saveAdminConfig, resolveEffectiveSearchConfig } from '../../server/domain/admin-runtime-config.mjs';
import { createSearchCache } from '../../server/domain/case-search-cache.mjs';

const password='TestsOnly42!';
const secret='test-only-private-credential';
const searchLlm={enabled:true,model:'test-model',preset:'deepseek',baseUrl:'https://api.deepseek.com',dailyLimit:5,apiKey:secret};
test('admin console enforces owner, same origin, masked secrets and live deployments',async t=>{
 const users=['owner','other','demo','member'].map(id=>({
  id,name:'3200969770',email:(id==='owner'?'3200969770':id)+'@example.test',isAdmin:id!=='member',isDemo:id==='demo',
  passwordSalt:id,passwordHash:scryptSync(password,id,64).toString('hex'),createdAt:new Date().toISOString()
 }));
 const creatorWorks=Array.from({length:12},(_,i)=>({
  id:'w'+i,title:'OCR '+i,authorId:'member',status:'published',stats:{demoClicks:12-i},
  allowDemoEmbed:true,demoUrl:'https://example.org'
 }));
 const server=await startTestServer({businessFixture:{users,creatorWorks,sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[]}});
 t.after(server.stop);
 const request=(path,cookie='',method='GET',body,origin=server.baseUrl)=>fetch(server.baseUrl+path,{
  method,headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)
 });
 const api=(path,...args)=>request('/api/admin/console/'+path,...args);
 assert.equal((await api('overview')).status,401);
 let owner;
 for(const u of users){
  const login=await request('/api/auth/login','','POST',{identifier:u.email,password});
  assert.equal(login.status,200);
  assert.equal((await login.json()).user.canAccessAdminConsole,u.id==='owner');
  const cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
  if(u.id==='owner')owner=cookie;
  else for(const path of ['overview','deployments','api-config','api-config/test']){
   assert.equal((await api(path,cookie,path.endsWith('test')?'POST':'GET')).status,403);
  }
 }
 assert.equal((await api('api-config',owner,'PUT',{},'https://example.test')).status,403);
 for(const patch of [{dailyLimit:50001},{baseUrl:'http://example.org'},{baseUrl:'https://localhost'}])
  assert.equal((await api('api-config',owner,'PUT',{searchLlm:patch})).status,400);
 const saved=await api('api-config',owner,'PUT',{searchLlm,externalSearch:{githubToken:'fake-token-here'}});
 assert.equal(saved.status,200);
 const data=await saved.json();
 assert.ok(data.searchLlm.apiKeyMask&&data.externalSearch.githubTokenMask);
 assert.ok(!JSON.stringify(data).includes(secret));
 assert.deepEqual(await (await api('api-config',owner)).json(),data);
 const probe=await api('api-config/test',owner,'POST',{searchLlm:{baseUrl:'https://example.org',apiKey:''}});
 assert.equal(probe.status,200);
 assert.equal((await probe.json()).usedLlm,false);
 assert.ok(!readFileSync(server.paths.business,'utf8').includes(secret));
 for(const ids of [['private'],creatorWorks.slice(0,11).map(w=>w.id)])
  assert.equal((await api('deployments',owner,'PUT',{pinnedWorkIds:ids})).status,400);
 const deploy=await api('deployments',owner,'PUT',{pinnedWorkIds:['w11']});
 assert.equal(deploy.status,200);
 assert.deepEqual((await deploy.json()).summary,{limit:10,pinnedCount:1,autoCount:9,activeCount:10});
 const works=await (await request('/api/public/works')).json();
 assert.equal(works.items.find(w=>w.id==='w11').deploymentMode,'pinned');
 assert.equal(works.items.find(w=>w.id==='w9').canTryOnPlatform,false);
 await request('/api/public/case-search?scope=site&q=OCR');
 const overview=await api('overview',owner);
 assert.equal(overview.status,200);
 const {business,search,health}=await overview.json();
 assert.equal(business.totalTrials,78);
 assert.equal(business.topWorks.length,10);
 assert.equal(search.today.totalQueries,1);
 assert.equal(search.llm.dailyLimit,5);
 assert.ok(health.memoryTotal>0&&health.rss>0&&health.diskFree>0);
});

test('compiler test never forwards old key on destination changes or reflects provider errors',async t=>{
 const dir=mkdtempDisposableSync(join(tmpdir(),'mijie-test-config-'));
 const env={...process.env};
 process.env.DATA_PATH=join(dir.path,'store.json');
 const cache=createSearchCache(':memory:');
 t.after(()=>{cache.close();process.env=env;dir.remove();});
 saveAdminConfig({searchLlm});
 let calls=0;
 const mock=async()=>{
  calls++;
  return Response.json({choices:[{message:{content:JSON.stringify({zhKeywords:['公式'],enKeywords:['latex'],githubTopics:[],needType:'any',preferRunnable:false})}}]});
 };
 const probe=await testCompiler({},cache,mock);
 assert.ok(probe.ok&&probe.usedLlm&&probe.latencyMs>=0);
 assert.deepEqual(probe.samplePlan.enKeywords,['latex']);
 for(const apiKey of ['',secret]){
  const changed=await testCompiler({searchLlm:{baseUrl:'https://example.org',apiKey}},cache,mock);
  assert.equal(changed.ok,false);
 }
 assert.equal(calls,1);
 assert.equal(resolveEffectiveSearchConfig().searchLlm.apiKey,secret);
 const failed=await testCompiler({},cache,async()=>{throw Error(secret);});
 assert.ok(!failed.ok&&!JSON.stringify(failed).includes(secret));
});
