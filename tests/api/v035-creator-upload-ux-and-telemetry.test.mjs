import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {startTestServer} from '../helpers/test-server.mjs';
import {makeWorkZip} from '../helpers/work-zip-fixture.mjs';
import {inspectWorkPackage} from '../../server/domain/work-media.mjs';
import {listOwnWorks} from '../../server/domain/works.mjs';

const archive=(...names)=>makeWorkZip(names.map(name=>({name,data:'private-payload',deflate:true})));
const baseWork={title:'照片转扫描件',summary:'照片裁切',usedModels:[{company:'Local',model:'本地裁切算法'}],type:'app',category:'coding',subCategory:'agent'};
const password='DemoUpload35!';
const account=(id,isAdmin=false)=>({
 id,name:id,email:id+'@example.test',passwordSalt:id,passwordHash:scryptSync(password,id,64).toString('hex'),isAdmin
});
async function fixture(t){
 const server=await startTestServer({businessFixture:{
  users:[account('creator'),account('moderator',true)],sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[],creatorWorks:[]
 }});
 t.after(()=>server.stop());
 function request(path,cookie,body,method=body?'POST':'GET',headers={}){
  return fetch(server.baseUrl+path,{
   method,headers:{origin:server.baseUrl,'content-type':'application/json',...(cookie?{cookie}:{}),...headers},
   body:Buffer.isBuffer(body)?body:JSON.stringify(body)
  });
 }
 async function login(id){
  const response=await request('/api/auth/login',null,{identifier:id+'@example.test',password});
  assert.equal(response.status,200);
  return response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
 }
 return {server,request,login};
}

test('ZIP recognition keeps static entry rules and identifies Python, Node and unknown packages',()=>{
 for(const [expected,...names] of [
  ['static_web','index.html','assets/main.js'],['static_web','app/index.html'],['static_web','index.html','package.json'],
  ['python_backend','main.py'],['python_backend','index.html','requirements.txt'],['python_backend','lib/pyproject.toml'],
  ['node_backend','server.js'],['node_backend','index.html','server.mjs'],['node_backend','server.cjs'],['node_backend','package.json'],
  ['unknown','index.htm'],['unknown','folder/app/index.html'],['unknown','index.html','start.sh']
 ]){
  const bytes=archive(...names),pkg=inspectWorkPackage(bytes,'test.zip','creator');
  assert.equal(pkg.detectedRuntime,expected,names.join(','));
  assert.equal(pkg.fileName,'test.zip');
  assert.equal(pkg.byteSize,bytes.length);
  assert.match(pkg.sha256,/^[0-9a-f]{64}$/);
  assert.equal(pkg.hasIndexHtml&&!pkg.hasServerScripts,expected==='static_web');
  assert.match(pkg.entryHint,/[\u4e00-\u9fff]/);
  if(expected==='unknown'&&!pkg.hasIndexHtml)assert.match(pkg.entryHint,/未检测到根目录 index\.html/);
  if(expected!=='static_web')assert.doesNotMatch(pkg.entryHint,/站内沙箱运行/);
 }
});

test('both upload endpoints correlate success and failure with one sanitized timing event per request',async t=>{
 const {request,server,login}=await fixture(t),author=await login('creator');
 const requests=new Map();
 for(const [kind,bytes,status,cookie] of [
  ['package',archive('index.html'),201,author],
  ['media',Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'),201,author],
  ['package',Buffer.from('private-payload'),400,author],
  ['package',archive('index.html'),401,null]
 ]){
  const response=await request('/api/me/works/upload-'+kind,cookie,bytes,'POST',{
   'content-type':kind==='package'?'application/zip':'image/gif',
   'x-file-name':'private-name.'+(kind==='package'?'zip':'gif'),'x-request-id':'client-supplied'
  });
  const id=response.headers.get('x-request-id'),data=await response.json();
  assert.equal(response.status,status);
  assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.ok(!requests.has(id));
  requests.set(id,{kind,status,byteSize:status===401?0:bytes.length});
  if(status===201&&kind==='package')assert.equal(data.packageFile.detectedRuntime,'static_web');
 }
 const events=()=>server.logs.split(/\r?\n/).filter(line=>line.includes('"work_upload"'));
 for(let n=0;n<50&&events().length<requests.size;n++)await wait(20);
 assert.equal(events().length,requests.size);
 for(const line of events()){
  assert.doesNotMatch(line,/private-payload|private-name|creator|example\.test|password|cookie|token|session|client-supplied/i);
  assert.ok(!line.includes(password)&&!line.includes(author));
  const log=JSON.parse(line);
  assert.equal(log.event,'work_upload');
  assert.deepEqual(requests.get(log.requestId),{kind:log.kind,status:log.status,byteSize:log.byteSize});
  requests.delete(log.requestId);
  const allowed=['event','kind','requestId','byteSize','receiveMs','inspectMs','writeMs','totalMs','status'];
  if(log.kind==='package'&&log.status===201){
   allowed.push('detectedRuntime');
   assert.equal(log.detectedRuntime,'static_web');
  }
  assert.deepEqual(Object.keys(log).sort(),allowed.sort());
  for(const field of ['receiveMs','inspectMs','writeMs','totalMs']){
   assert.ok(Number.isFinite(log[field])&&log[field]>=0&&log[field]<=log.totalMs);
   if(log.status===201)assert.ok(log[field]>0);
  }
 }
 assert.equal(requests.size,0);
});

test('creator can track submit, reject, resubmit and approval with private read receipts',async t=>{
 const {request,login}=await fixture(t),creator=await login('creator'),admin=await login('moderator');
 const works='/api/me/works',inbox='/api/me/community/notifications';
 async function json(...args){
  const response=await request(...args),data=await response.json();
  assert.ok(response.ok,JSON.stringify(data));
  return data;
 }
 const draft=(await json(works,creator,baseWork)).work;
 assert.equal(draft.submittedAt,null);
 const item=works+'/'+draft.id,review='/api/admin/works/'+draft.id+'/review';
 const pending=(await json(item+'/submit',creator,{})).work;
 assert.ok(Date.parse(pending.submittedAt)>=Date.parse(draft.createdAt));
 assert.equal(pending.reviewedAt,null);
 const rejected=(await json(review,admin,{decision:'reject',note:'请补一张展示图'})).work;
 assert.ok(Date.parse(rejected.reviewedAt)>=Date.parse(pending.submittedAt));
 assert.equal(rejected.reviewedAt,rejected.updatedAt);
 const resubmitted=(await json(item,creator,{submit:true},'PUT')).work;
 assert.ok(Date.parse(resubmitted.submittedAt)>=Date.parse(rejected.reviewedAt));
 assert.equal(resubmitted.reviewedAt,null);
 assert.equal(resubmitted.reviewNote,'');
 const approved=(await json(review,admin,{decision:'approve',note:'private-admin-note'})).work;
 const [listed]=(await json(works,creator)).items;
 assert.equal(listed.submittedAt,resubmitted.submittedAt);
 for(const key of ['approvedAt','reviewedAt','updatedAt'])assert.equal(listed[key],approved.approvedAt);
 assert.ok(Date.parse(listed.reviewedAt)>=Date.parse(listed.submittedAt));
 const notices=(await json(inbox+'?category=works',creator));
 assert.equal(notices.unreadByCategory.works,2);
 assert.equal(notices.items.length,2);
 const yes=notices.items.find(row=>row.type==='work_approved'),no=notices.items.find(row=>row.type==='work_rejected');
 for(const row of [yes,no]){
  assert.equal(row.workTitle,baseWork.title);
  assert.equal(row.workId,draft.id);
  assert.equal(row.readAt,null);
  assert.doesNotMatch(JSON.stringify(row),/private-admin-note|moderator|email|passwordHash|isAdmin|actorId|recipientId/);
 }
 assert.equal(yes.workCode,approved.workCode);
 assert.equal(yes.href,'/?view=work&id='+encodeURIComponent(approved.workCode));
 assert.equal(yes.createdAt,approved.reviewedAt);
 assert.equal(no.createdAt,rejected.reviewedAt);
 assert.equal(no.reason,'请补一张展示图');
 assert.equal((await json(inbox,admin)).total,0);
 assert.equal((await request(inbox+'/'+yes.id,admin)).status,404);
 await json(inbox+'/'+yes.id+'/read',creator,{actorId:'creator',requestId:'read-notification-v035'});
 assert.equal((await json(inbox,creator)).unreadByCategory.works,1);
 const next=(await json(item,creator,{summary:'照片自动裁切'},'PUT')).work;
 assert.equal(next.status,'pending_review');
 assert.ok(Date.parse(next.submittedAt)>=Date.parse(approved.reviewedAt));
 assert.equal(next.reviewedAt,null);
 const direct=(await json(works,creator,{...baseWork,submit:true})).work;
 assert.equal(direct.submittedAt,direct.createdAt);
 const {submittedAt,reviewedAt,...legacy}=approved;
 const [old]=listOwnWorks({creatorWorks:[legacy]},'creator');
 assert.equal(old.submittedAt,draft.createdAt);
 assert.equal(old.reviewedAt,approved.approvedAt);
});

test('a missing entry cannot be published as a static app by overriding the ZIP metadata',async t=>{
 const {request,login}=await fixture(t),creator=await login('creator');
 const uploaded=await request('/api/me/works/upload-package',creator,archive('styles.css'),'POST',{
  'content-type':'application/zip','x-file-name':'missing-entry.zip'
 });
 assert.equal(uploaded.status,201);
 const {packageFile}=await uploaded.json();
 assert.equal(packageFile.detectedRuntime,'unknown');
 assert.match(packageFile.entryHint,/根目录 index\.html/);
 const body={...baseWork,submit:true,deployMode:['local_package'],
  packageFile:{id:packageFile.id,hasIndexHtml:true,detectedRuntime:'static_web'}};
 for(const [runtimeType,expected] of [['none',/程序类型/],['static_web',/index\.html/]]){
  const result=await request('/api/me/works',creator,{...body,runtimeType});
  assert.equal(result.status,400);
  assert.match((await result.json()).error,expected);
 }
 assert.deepEqual((await (await request('/api/me/works',creator)).json()).items,[]);
});
