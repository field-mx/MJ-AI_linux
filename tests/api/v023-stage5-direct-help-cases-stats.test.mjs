import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';
import {renderWorkDetailBody} from '../../src/pages/work-detail.js';
import {renderCreatorEdit,renderCreatorProfileBody} from '../../src/pages/creator-profile.js';
import {renderDirectHelpForm} from '../../src/pages/direct-request.js';

const user=(id,extras={})=>({
 id,
 name:id+' name',
 email:id+'@example.test',
 phone:null,
 passwordSalt:id,
 passwordHash:scryptSync('Stage5Pass123!',id,64).toString('hex'),
 company:'Test Co',
 createdAt:'2026-12-01T00:00:00Z',
 ...extras
});

function fixture(){
 return {
  users:[user('requester'),user('author'),user('outsider')],
  sellers:[],
  demands:[
   {id:'leaked-direct-demand',buyerId:'requester',title:'Should stay hidden',description:'secret',budget:500,deadline:'一周内',category:'project',lane:'expert',status:'matching',visibility:'direct',createdAt:'2026-12-01T00:00:00Z'}
  ],
  rooms:[],
  messages:[],
  orders:[],
  portfolios:[],
  creatorWorks:[
   {
    id:'work-pub-1',
    workCode:'MJ:2612.00001',
    authorId:'author',
    type:'skill',
    category:'office-writing',
    subCategory:'doc-summary',
    title:'公文智能摘要 Skill',
    summary:'一键提炼长文档核心要点',
    description:'支持多轮提炼',
    installPrompt:'Summarize carefully.',
    videoUrl:'',
    demoUrl:'https://example.org/demo',
    downloadUrl:'https://example.org/download',
    tags:['办公'],
    coverImages:[],
    status:'published',
    currentVersion:1,
    fingerprint:'abc123',
    versions:[{version:1,fingerprint:'abc123',publishedAt:'2026-12-01T00:00:00Z',title:'公文智能摘要 Skill',summary:'一键提炼长文档核心要点',changeNote:'首次过审'}],
    stats:{views:0,promptCopies:0,demoClicks:0,downloadClicks:0},
    monetization:{mode:'free',freeQuota:null,priceCents:null,creatorShareRate:null},
    approvedAt:'2026-12-01T00:00:00Z',
    createdAt:'2026-12-01T00:00:00Z',
    updatedAt:'2026-12-01T00:00:00Z',
    deletedAt:null
   }
  ],
  workCodeCounters:{'2612':1}
 };
}

async function login(server,id){
 const res=await fetch(server.baseUrl+'/api/auth/login',{
  method:'POST',
  headers:{origin:server.baseUrl,'content-type':'application/json'},
  body:JSON.stringify({identifier:id+'@example.test',password:'Stage5Pass123!'})
 });
 assert.equal(res.status,200);
 return res.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
}

const api=(server,path,{cookie,method='GET',body,origin=server.baseUrl}={})=>
 fetch(server.baseUrl+path,{
  method,
  headers:{
   ...(cookie?{cookie}:{}),
   ...(body!==undefined?{origin,'content-type':'application/json'}:(method!=='GET'&&method!=='HEAD'?{origin}:{}))
  },
  ...(body!==undefined?{body:JSON.stringify(body)}:{})
 });

test('Stage 5 direct requests: private isolation, RBAC, self-request rejection & full state flows',async()=>{
 const server=await startTestServer({businessFixture:fixture()});
 try{
  const reqCookie=await login(server,'requester');
  const authCookie=await login(server,'author');
  const outCookie=await login(server,'outsider');

  // Unauthenticated access returns 401
  assert.equal((await api(server,'/api/me/direct-requests')).status,401);

  // Cannot send direct request to self -> 400
  const selfRes=await api(server,'/api/me/direct-requests',{
   cookie:reqCookie,method:'POST',
   body:{targetUserId:'requester',title:'Self',description:'Self desc',budget:100,deadline:'一周内'}
  });
  assert.equal(selfRes.status,400);

  // Create direct request with workCode
  const createRes=await api(server,'/api/me/direct-requests',{
   cookie:reqCookie,method:'POST',
   body:{targetUserId:'author',workCode:'MJ:2612.00001',title:'私有定制：合同审查 Skill',description:'需要适配制造业采购合同条款',budget:2000,deadline:'一周内'}
  });
  assert.equal(createRes.status,201);
  const {request:dr1}=await createRes.json();
  assert.ok(dr1.id);
  assert.equal(dr1.visibility,'direct');
  assert.equal(dr1.status,'pending');
  assert.equal(dr1.workCode,'MJ:2612.00001');

  // Public task plaza MUST NOT leak directRequests or visibility:'direct' demands
  const pubTasksRes=await api(server,'/api/public/tasks');
  assert.equal(pubTasksRes.status,200);
  const pubTasks=await pubTasksRes.json();
  assert.equal(pubTasks.items.length,0);
  assert.equal((await api(server,'/api/public/tasks/leaked-direct-demand')).status,404);
  assert.equal((await api(server,'/api/public/tasks/'+dr1.id)).status,404);

  // Outsider (3rd party) gets 403 on read/respond/convert/complete/consent
  assert.equal((await api(server,'/api/me/direct-requests/'+dr1.id,{cookie:outCookie})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/'+dr1.id+'/respond',{cookie:outCookie,method:'POST',body:{action:'accept'}})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/'+dr1.id+'/convert-public',{cookie:outCookie,method:'POST',body:{}})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/'+dr1.id+'/complete',{cookie:outCookie,method:'POST',body:{}})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/'+dr1.id+'/publish-case-consent',{cookie:outCookie,method:'POST',body:{agree:true}})).status,403);

  // Boxes return only relevant user records
  const sentList=await (await api(server,'/api/me/direct-requests?box=sent',{cookie:reqCookie})).json();
  assert.equal(sentList.items.length,1);
  const recList=await (await api(server,'/api/me/direct-requests?box=received',{cookie:authCookie})).json();
  assert.equal(recList.items.length,1);
  const outList=await (await api(server,'/api/me/direct-requests?box=all',{cookie:outCookie})).json();
  assert.equal(outList.items.length,0);

  // Flow 1: author accepts -> auto roomId -> complete
  const acceptRes=await api(server,'/api/me/direct-requests/'+dr1.id+'/respond',{
   cookie:authCookie,method:'POST',body:{action:'accept',note:'可以承接，已开聊'}
  });
  assert.equal(acceptRes.status,200);
  const accepted=await acceptRes.json();
  assert.equal(accepted.request.status,'accepted');
  assert.ok(accepted.request.roomId);
  assert.equal(accepted.room.id,accepted.request.roomId);

  const completeRes=await api(server,'/api/me/direct-requests/'+dr1.id+'/complete',{
   cookie:reqCookie,method:'POST',body:{}
  });
  assert.equal(completeRes.status,200);
  assert.equal((await completeRes.json()).request.status,'completed');

  // Flow 2: suggest_public -> requester convert-public -> appears in public plaza
  const createRes2=await api(server,'/api/me/direct-requests',{
   cookie:reqCookie,method:'POST',
   body:{targetUserId:'author',title:'公开招募测试需求',description:'需要多模型对比评测',budget:1200,deadline:'3 天内'}
  });
  const {request:dr2}=await createRes2.json();
  const suggestRes=await api(server,'/api/me/direct-requests/'+dr2.id+'/respond',{
   cookie:authCookie,method:'POST',body:{action:'suggest_public',note:'建议公开招募'}
  });
  assert.equal(suggestRes.status,200);
  assert.equal((await suggestRes.json()).request.status,'suggest_public');

  const convRes=await api(server,'/api/me/direct-requests/'+dr2.id+'/convert-public',{
   cookie:reqCookie,method:'POST',body:{}
  });
  assert.equal(convRes.status,201);
  const convData=await convRes.json();
  assert.equal(convData.request.status,'converted_public');
  assert.ok(convData.demand.id);
  const pubAfter=await (await api(server,'/api/public/tasks')).json();
  assert.equal(pubAfter.items.length,1);
  assert.equal(pubAfter.items[0].id,convData.demand.id);
 }finally{
  await server.stop();
 }
});

test('Stage 5 dual-source creator cases: dual-consent precipitation & manual CRUD with RBAC',async()=>{
 const server=await startTestServer({businessFixture:fixture()});
 try{
  const reqCookie=await login(server,'requester');
  const authCookie=await login(server,'author');
  const outCookie=await login(server,'outsider');

  // Create -> accept -> complete a direct request
  const {request:dr}=await (await api(server,'/api/me/direct-requests',{
   cookie:reqCookie,method:'POST',
   body:{targetUserId:'author',workCode:'MJ:2612.00001',title:'财务报表自动化',description:'私密财务数据背景（脱敏前）',budget:3000,deadline:'一周内'}
  })).json();
  await api(server,'/api/me/direct-requests/'+dr.id+'/respond',{cookie:authCookie,method:'POST',body:{action:'accept'}});
  await api(server,'/api/me/direct-requests/'+dr.id+'/complete',{cookie:authCookie,method:'POST',body:{}});

  // Single-side consent MUST NOT publish case to creator profile
  const c1=await api(server,'/api/me/direct-requests/'+dr.id+'/publish-case-consent',{
   cookie:reqCookie,method:'POST',
   body:{agree:true,publicSummary:{title:'脱敏案例：财报自动抽取',problem:'多格式报表人工整理耗时',approach:'基于规则与大模型结构化提取',outcome:'整理效率提升 80%'}}
  });
  assert.equal(c1.status,200);
  assert.equal((await c1.json()).publishedCase,null);
  const pubBefore=await (await api(server,'/api/public/creators/author')).json();
  assert.equal(pubBefore.cases.length,0);

  // Second-side consent triggers precipitation
  const c2=await api(server,'/api/me/direct-requests/'+dr.id+'/publish-case-consent',{
   cookie:authCookie,method:'POST',body:{agree:true}
  });
  assert.equal(c2.status,200);
  const c2Json=await c2.json();
  assert.ok(c2Json.publishedCase?.id);
  assert.equal(c2Json.publishedCase.source,'platform_task');

  // Manual CRUD by author
  const manualRes=await api(server,'/api/me/creator-cases',{
   cookie:authCookie,method:'POST',
   body:{title:'手工案例：质检助手',problem:'质检报告分散',approach:'搭建检索与归因流水线',outcome:'人工复核时间减半',relatedWorkCode:'MJ:2612.00001'}
  });
  assert.equal(manualRes.status,201);
  const {case:manualCase}=await manualRes.json();
  assert.equal(manualCase.source,'manual');

  // Outsider cannot update or delete author's case -> 403
  assert.equal((await api(server,'/api/me/creator-cases/'+manualCase.id,{cookie:outCookie,method:'PUT',body:{title:'hack'}})).status,403);
  assert.equal((await api(server,'/api/me/creator-cases/'+manualCase.id,{cookie:outCookie,method:'DELETE'})).status,403);

  // Public creator profile merges both sources
  const pubAfter=await (await api(server,'/api/public/creators/author')).json();
  assert.equal(pubAfter.cases.length,2);
  assert.ok(pubAfter.cases.some(c=>c.source==='platform_task'&&c.title==='脱敏案例：财报自动抽取'));
  assert.ok(pubAfter.cases.some(c=>c.source==='manual'&&c.title==='手工案例：质检助手'));

  // Author updates and deletes manual case
  assert.equal((await api(server,'/api/me/creator-cases/'+manualCase.id,{cookie:authCookie,method:'PUT',body:{title:'手工案例：质检助手 v2'}})).status,200);
  assert.equal((await api(server,'/api/me/creator-cases/'+manualCase.id,{cookie:authCookie,method:'DELETE'})).status,200);
  const pubFinal=await (await api(server,'/api/public/creators/author')).json();
  assert.equal(pubFinal.cases.length,1);
 }finally{
  await server.stop();
 }
});

test('Stage 5 work tracking: 30-min dedupe per IP+work+event, independent events & monetization field',async()=>{
 const server=await startTestServer({businessFixture:fixture()});
 try{
  const authCookie=await login(server,'author');

  // 5 consecutive view hits from same IP -> counted once (+1)
  for(let i=0;i<5;i++){
   const res=await api(server,'/api/public/works/MJ:2612.00001/track',{method:'POST',body:{event:'view'}});
   assert.equal(res.status,200);
   const data=await res.json();
   assert.equal(data.counted,i===0);
   assert.equal(data.stats.views,1);
  }

  // Different event types count independently
  const copyRes=await api(server,'/api/public/works/work-pub-1/track',{method:'POST',body:{event:'copy_prompt'}});
  assert.equal(copyRes.status,200);
  assert.equal((await copyRes.json()).stats.promptCopies,1);

  const demoRes=await api(server,'/api/public/works/work-pub-1/track',{method:'POST',body:{event:'demo_click'}});
  assert.equal(demoRes.status,200);
  assert.equal((await demoRes.json()).stats.demoClicks,1);

  // Immediately visible in /api/me/works and /api/public/works/:id with monetization field
  const own=await (await api(server,'/api/me/works',{cookie:authCookie})).json();
  assert.deepEqual(own.items[0].stats,{views:1,promptCopies:1,demoClicks:1,downloadClicks:0});
  assert.equal(own.items[0].monetization.mode,'free');

  const pubDetail=await (await api(server,'/api/public/works/MJ:2612.00001')).json();
  assert.equal(pubDetail.work.stats.views,1);
  assert.equal(pubDetail.work.monetization.mode,'free');
 }finally{
  await server.stop();
 }
});

test('Stage 5 CSRF guard: foreign Origin returns 403 on all new write endpoints',async()=>{
 const server=await startTestServer({businessFixture:fixture()});
 try{
  const reqCookie=await login(server,'requester');
  const foreign='https://evil.example';
  assert.equal((await api(server,'/api/me/direct-requests',{cookie:reqCookie,method:'POST',origin:foreign,body:{targetUserId:'author',title:'x',description:'y',budget:10,deadline:'今天'}})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/dr_1/respond',{cookie:reqCookie,method:'POST',origin:foreign,body:{action:'accept'}})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/dr_1/convert-public',{cookie:reqCookie,method:'POST',origin:foreign,body:{}})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/dr_1/complete',{cookie:reqCookie,method:'POST',origin:foreign,body:{}})).status,403);
  assert.equal((await api(server,'/api/me/direct-requests/dr_1/publish-case-consent',{cookie:reqCookie,method:'POST',origin:foreign,body:{agree:true}})).status,403);
  assert.equal((await api(server,'/api/me/creator-cases',{cookie:reqCookie,method:'POST',origin:foreign,body:{title:'t',problem:'p',approach:'a',outcome:'o'}})).status,403);
  assert.equal((await api(server,'/api/me/creator-cases/case_1',{cookie:reqCookie,method:'PUT',origin:foreign,body:{title:'t'}})).status,403);
  assert.equal((await api(server,'/api/me/creator-cases/case_1',{cookie:reqCookie,method:'DELETE',origin:foreign})).status,403);
  assert.equal((await api(server,'/api/public/works/work-pub-1/track',{method:'POST',origin:foreign,body:{event:'view'}})).status,403);
 }finally{
  await server.stop();
 }
});

test('Stage 5 frontend views escape XSS payloads and avoid inline handlers',async()=>{
 const workHtml=renderWorkDetailBody({
  work:{id:'w1',workCode:'MJ:2612.00001',type:'skill',category:'office-writing',subCategory:'doc-summary',title:'<img src=x onerror=alert(1)>',summary:'<script>alert(1)</script>',installPrompt:'echo hi',demoUrl:'https://example.org',downloadUrl:'https://example.org/dl'},
  author:{id:'u1',name:'<b>Author</b>'},
  versions:[],
  otherWorks:[]
 });
 assert.ok(!workHtml.includes('<script>'));
 assert.ok(!workHtml.includes('onclick='));
 assert.ok(workHtml.includes('view=direct-help'));

 const platformCase={id:'c1',title:'<script>xss</script>',problem:'p',approach:'a',outcome:'o',source:'platform_task',detailAvailable:false};
 const profileHtml=renderCreatorProfileBody({
  creator:{id:'u1',name:'Author',stats:{worksCount:0,postsCount:1,tasksCount:0,casesCount:1}},
  cases:[platformCase],posts:[{id:'post1',title:'<script>post</script>'}]
 },{viewerId:'u2',fromWork:'MJ:2612.00001',tab:'posts'});
 assert.ok(!profileHtml.includes('<script>xss</script>'));
 assert.ok(profileHtml.includes('&lt;script&gt;post&lt;/script&gt;'));
 assert.ok(!profileHtml.includes('<script>post</script>'));
 assert.ok(profileHtml.includes('view=direct-help'));

 // The unified profile shows public posts. The creator editor now renders the case source and title.
 const editorHtml=await renderCreatorEdit({view:'provider-edit'},{
  get:async path=>{
   if(path==='/api/me/creator-cases')return {items:[platformCase]};
   assert.equal(path,'/api/me/creator-profile');
   return {profile:{}};
  }
 });
 assert.ok(editorHtml.includes('站内实单交付'));
 assert.ok(editorHtml.includes('&lt;script&gt;xss&lt;/script&gt;'));
 assert.ok(!editorHtml.includes('<script>xss</script>'));
 for(const html of [workHtml,profileHtml,editorHtml])assert.doesNotMatch(html,/<[a-z][^<>]*\son[a-z]+\s*=/i);

 const formHtml=await renderDirectHelpForm({view:'direct-help',target:'u1',work:'MJ:2612.00001'},{
  user:{id:'u2'},
  get:async path=>path.includes('creators')?{creator:{id:'u1',name:'<script>a</script>',headline:'AI'}}:{work:{title:'Work'}}
 });
 assert.ok(!formHtml.includes('<script>a</script>'));
 assert.ok(!formHtml.includes('onclick='));
 assert.ok(formHtml.includes('仅发送给该作者本人，不会公开展示在任务广场'));
});
