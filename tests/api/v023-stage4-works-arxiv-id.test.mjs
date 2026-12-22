import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';
import {normalizeWorkCodeQuery,issueArxivWorkCode,computeWorkFingerprint,beijingYYMM} from '../../server/domain/works.mjs';
import {renderWorkDetailBody} from '../../src/pages/work-detail.js';

const user=(id,extras={})=>({
 id,
 name:id+' name',
 email:id+'@example.test',
 phone:null,
 passwordSalt:id,
 passwordHash:scryptSync('WorkPass123!',id,64).toString('hex'),
 company:'MJ Lab',
 createdAt:'2026-12-01T00:00:00Z',
 ...extras
});

function fixture(){
 return {
  users:[
   user('creator1'),
   user('other'),
   user('admin',{isAdmin:true,isDemo:false}),
   user('demoadmin',{isAdmin:true,isDemo:true})
  ],
  sellers:[],
  demands:[],
  rooms:[],
  messages:[],
  orders:[],
  portfolios:[],
  creatorWorks:[],
  workCodeCounters:{}
 };
}

function assertNoPrivateFields(payload){
 const forbidden=new Set(['email','phone','phoneMasked','passwordHash','passwordSalt','isAdmin','isDemo','sessions']);
 const walk=val=>{
  if(!val||typeof val!=='object')return;
  for(const [k,v] of Object.entries(val)){
   assert.ok(!forbidden.has(k),'Leaked private field: '+k);
   walk(v);
  }
 };
 walk(payload);
}

async function login(server,id){
 const res=await fetch(server.baseUrl+'/api/auth/login',{
  method:'POST',
  headers:{origin:server.baseUrl,'content-type':'application/json'},
  body:JSON.stringify({identifier:id+'@example.test',password:'WorkPass123!'})
 });
 assert.equal(res.status,200);
 return res.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
}

const req=(server,path,{cookie,method='GET',body,origin=server.baseUrl}={})=>fetch(server.baseUrl+path,{
 method,
 headers:{
  ...(cookie?{cookie}:{}),
  ...(body!==undefined?{origin,'content-type':'application/json'}:(method!=='GET'?{origin}:{}))
 },
 ...(body!==undefined?{body:JSON.stringify(body)}:{})
});

test('normalizeWorkCodeQuery and issueArxivWorkCode handle Beijing YYMM monotonically',()=>{
 const store={workCodeCounters:{}};
 const yymm=beijingYYMM(Date.now());
 assert.equal(issueArxivWorkCode(store,Date.now()),`MJ:${yymm}.00001`);
 assert.equal(issueArxivWorkCode(store,Date.now()),`MJ:${yymm}.00002`);
 assert.equal(normalizeWorkCodeQuery(`mj: ${yymm}.00001`),`MJ:${yymm}.00001`);
 assert.equal(normalizeWorkCodeQuery(`MJ${yymm}00002`),`MJ:${yymm}.00002`);
 assert.equal(normalizeWorkCodeQuery('not-a-code'),null);
});

test('Stage 4 full workflow: submission, URL guard, RBAC/CSRF, monotonic MJ code, v1->v2 fingerprint & creator sync',async()=>{
 const server=await startTestServer({businessFixture:fixture()});
 try{
  const creator=await login(server,'creator1');
  const other=await login(server,'other');
  const admin=await login(server,'admin');
  const demoAdmin=await login(server,'demoadmin');

  // 1. Invalid URLs blocked with 400
  for(const badUrl of [
   'javascript:alert(1)',
   'http://127.0.0.1/app',
   'https://127.0.0.1/app',
   'https://192.168.1.10/app',
   'https://localhost:3000/app',
   'https://[::1]/app',
   'data:text/html,<script>alert(1)</script>'
  ]){
   const bad=await req(server,'/api/me/works',{
    cookie:creator,method:'POST',
    body:{type:'app',category:'coding',subCategory:'agent',title:'Bad URL App',summary:'Test',usedModels:[{company:'OpenAI',model:'GPT-5'}],demoUrl:badUrl,submit:true}
   });
   assert.equal(bad.status,400,'Expected 400 for URL: '+badUrl);
  }

  // 2. Creator submits Skill (with installPrompt) and App (without demoUrl)
  const skillRes=await req(server,'/api/me/works',{
   cookie:creator,method:'POST',
   body:{
    type:'skill',category:'research',subCategory:'science',
    title:'论文综述助手 Skill',summary:'一键整理 ArXiv 论文核心结论',
    description:'适用于科研人员快速阅读文献。',
    installPrompt:'You are a research paper summarizer...',
    usedModels:[{company:'DeepSeek',model:'DeepSeek-R1'}],tags:['科研','DeepSeek'],submit:true
   }
  });
  assert.equal(skillRes.status,201);
  const skill=(await skillRes.json()).work;
  assert.equal(skill.status,'pending_review');
  assert.equal(skill.workCode,null);

  const appRes=await req(server,'/api/me/works',{
   cookie:creator,method:'POST',
   body:{
    type:'app',category:'office',subCategory:'doc',
    title:'本地会议纪要生成器',summary:'不填部署链接也能正常过审的 App',
    description:'展示截图和效果说明即可。',usedModels:[{company:'Local',model:'本地语音识别'}],
    submit:true
   }
  });
  assert.equal(appRes.status,201);
  const app=(await appRes.json()).work;
  assert.equal(app.status,'pending_review');

  // Before approval: invisible in public list, 404 on public detail
  const pubBefore=await (await req(server,'/api/public/works')).json();
  assert.equal(pubBefore.items.length,0);
  assert.equal((await req(server,'/api/public/works/'+skill.id)).status,404);
  assert.equal((await req(server,'/api/public/works/'+app.id)).status,404);

  // 3. RBAC & CSRF checks on admin review
  assert.equal((await req(server,'/api/admin/works',{cookie:other})).status,403);
  assert.equal((await req(server,'/api/admin/works',{cookie:demoAdmin})).status,403);
  assert.equal((await req(server,`/api/admin/works/${skill.id}/review`,{cookie:other,method:'POST',body:{decision:'approve'}})).status,403);
  assert.equal((await req(server,`/api/admin/works/${skill.id}/review`,{cookie:demoAdmin,method:'POST',body:{decision:'approve'}})).status,403);
  assert.equal((await req(server,`/api/admin/works/${skill.id}/review`,{cookie:admin,method:'POST',body:{decision:'approve'},origin:'https://evil.example'})).status,403);
  assert.equal((await req(server,'/api/me/works',{cookie:creator,method:'POST',body:{type:'app',category:'office',subCategory:'doc',title:'x',summary:'y'},origin:'https://evil.example'})).status,403);

  // 4. Admin approves 2 works -> strict monotonic MJ:YYMM.00001 and MJ:YYMM.00002
  const approve1=await req(server,`/api/admin/works/${skill.id}/review`,{cookie:admin,method:'POST',body:{decision:'approve',note:'质量优秀'}});
  assert.equal(approve1.status,200);
  const w1=(await approve1.json()).work;

  const approve2=await req(server,`/api/admin/works/${app.id}/review`,{cookie:admin,method:'POST',body:{decision:'approve'}});
  assert.equal(approve2.status,200);
  const w2=(await approve2.json()).work;

  const yymm=beijingYYMM(Date.now());
  assert.equal(w1.workCode,`MJ:${yymm}.00001`);
  assert.equal(w2.workCode,`MJ:${yymm}.00002`);
  assert.match(w1.fingerprint,/^[a-f0-9]{64}$/);
  assert.match(w2.fingerprint,/^[a-f0-9]{64}$/);
  assert.equal(w1.currentVersion,1);
  assert.equal(w1.versions.length,1);
  assert.equal(w1.versions[0].version,1);

  // 5. Public lookup by MJ code & normalized query
  const byCodeRes=await req(server,`/api/public/works/${encodeURIComponent(w1.workCode)}`);
  assert.equal(byCodeRes.status,200);
  const byCode=await byCodeRes.json();
  assertNoPrivateFields(byCode);
  assert.equal(byCode.work.id,w1.id);
  assert.equal(byCode.otherWorks.length,1);

  const searchRes=await req(server,`/api/public/works?q=${encodeURIComponent(`mj: ${yymm}.00001`)}`);
  assert.equal(searchRes.status,200);
  const searchJson=await searchRes.json();
  assertNoPrivateFields(searchJson);
  assert.equal(searchJson.items.length,1);
  assert.equal(searchJson.items[0].workCode,w1.workCode);

  // 6. Edit approved work & re-approve -> workCode preserved, currentVersion=2, new fingerprint
  const editRes=await req(server,`/api/me/works/${skill.id}`,{
   cookie:creator,method:'PUT',
   body:{installPrompt:'You are an upgraded v2 research paper summarizer...',changeNote:'升级提示词模板',submit:true}
  });
  assert.equal(editRes.status,200);
  const edited=(await editRes.json()).work;
  assert.equal(edited.status,'pending_review');
  assert.equal(edited.workCode,w1.workCode);

  const reapproveRes=await req(server,`/api/admin/works/${skill.id}/review`,{cookie:admin,method:'POST',body:{decision:'approve'}});
  assert.equal(reapproveRes.status,200);
  const v2=(await reapproveRes.json()).work;
  assert.equal(v2.workCode,w1.workCode);
  assert.equal(v2.currentVersion,2);
  assert.equal(v2.versions.length,2);
  assert.notEqual(v2.versions[0].fingerprint,v2.versions[1].fingerprint);
  assert.equal(v2.fingerprint,computeWorkFingerprint(v2));

  // 7. Creator profile sync check
  const creatorPub=await (await req(server,'/api/public/creators/creator1')).json();
  assertNoPrivateFields(creatorPub);
  assert.equal(creatorPub.creator.stats.worksCount,2);
  assert.equal(creatorPub.works.length,2);

  // Verify persistence in store.json
  const disk=JSON.parse(readFileSync(server.paths.business,'utf8'));
  assert.equal(disk.workCodeCounters[yymm],2);
  assert.ok(disk.creatorWorks.every(w=>typeof w.id==='string'&&w.id));
 }finally{
  await server.stop();
 }
});

test('frontend work detail escapes XSS payloads and avoids inline handlers',()=>{
 const html=renderWorkDetailBody({
  work:{
   id:'w1',workCode:'MJ:2612.00001',type:'skill',category:'coding',subCategory:'agent',
   title:'<img src=x onerror=alert(1)>',summary:'<script>alert(1)</script>',
   installPrompt:'prompt <script>x</script>',demoUrl:'javascript:alert(1)',downloadUrl:'https://example.org/dl',
   currentVersion:1,fingerprint:'a'.repeat(64),approvedAt:'2026-12-06T00:00:00Z'
  },
  author:{id:'u1',name:'<b>Author</b>'},
  versions:[{version:1,fingerprint:'a'.repeat(64),publishedAt:'2026-12-06T00:00:00Z',changeNote:'init'}],
  otherWorks:[]
 });
 assert.ok(!html.includes('<script'));
 assert.ok(!/<[^>]*\bon\w+\s*=/i.test(html));
 assert.ok(!html.includes('javascript:alert'));
 assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
 assert.ok(html.includes('MJ:2612.00001'));
});
