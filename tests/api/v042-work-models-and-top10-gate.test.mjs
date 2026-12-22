import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {makeWorkZip} from '../helpers/work-zip-fixture.mjs';
import {computeWorkFingerprint} from '../../server/domain/works.mjs';
import {WORK_MODEL_CATALOG,LEGACY_DEFAULT_USED_MODELS,normalizeUsedModels,uniqueModelCompanies} from '../../src/modules/work-models-catalog.js';
import {easyWriteTool} from '../../src/modules/builtin-tools.js';

const password='TestAccess42!';
const users=['author','admin','viewer'].map(id=>({
 id,name:id,email:id+'@example.test',isAdmin:id==='admin',
 passwordSalt:id,passwordHash:scryptSync(password,id,64).toString('hex')
}));
const base={type:'app',category:'coding',subCategory:'agent',title:'模型选择',summary:'编辑与运行测试'};
const models=[{company:'OpenAI',model:'GPT-5'},{company:'OpenAI',model:'o3'},{company:'DeepSeek',model:'DeepSeek-R1'}];
const own='/api/me/works',pub='/api/public/works';
const invalidModels='请至少选择一个本案例使用的模型';

async function setup(t,creatorWorks=[]){
 const server=await startTestServer({businessFixture:{
  users,creatorWorks,sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[]
 }});
 t.after(server.stop);
 function request(path,{method='GET',cookie,body,headers={}}={}){
  return fetch(server.baseUrl+path,{method,headers:{
   origin:server.baseUrl,...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{}),...headers
  },body:Buffer.isBuffer(body)?body:JSON.stringify(body)});
 }
 async function json(path,options,status=200){
  const res=await request(path,options);
  const data=await res.json();
  assert.equal(res.status,status,path+' '+JSON.stringify(data));
  return data;
 }
 async function login(id){
  const res=await request('/api/auth/login',{method:'POST',body:{identifier:id+'@example.test',password}});
  assert.equal(res.status,200);
  return res.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
 }
 const disk=()=>JSON.parse(readFileSync(server.paths.business)).creatorWorks;
 return {request,json,login,disk};
}

test('catalog preserves independent model names, deduplicates companies and uses only local icons',()=>{
 assert.deepEqual(WORK_MODEL_CATALOG.map(group=>group.company),
  ['OpenAI','Anthropic','Google','DeepSeek','Alibaba','Z AI','Kimi','MiniMax','ByteDance','xAI','Meta','Local']);
 for(const {logoUrl} of WORK_MODEL_CATALOG){
  assert.match(logoUrl,/^\/assets\/portal\/logos\/[a-z]+\.svg$/);
  assert.match(readFileSync(new URL('../../src'+logoUrl,import.meta.url),'utf8'),/<svg\b/);
 }
 const input=[...models,{company:' openai ',model:' gpt-5 '},{company:' Qwen ',model:' Qwen3-Max '},
  {company:'通义千问 / Alibaba',model:'Qwen3-Max'},{company:'Custom',model:'A'},{company:'custom',model:'B'}];
 const before=structuredClone(input);
 const normalized=normalizeUsedModels(input);
 assert.deepEqual(normalized,[...models,{company:'Alibaba',model:'Qwen3-Max'},{company:'Custom',model:'A'},{company:'Custom',model:'B'}]);
 assert.deepEqual(input,before);
 assert.deepEqual(uniqueModelCompanies(input).map(item=>item.company),['OpenAI','DeepSeek','Alibaba','Custom']);
 assert.deepEqual(uniqueModelCompanies(input).at(-1),{company:'Custom',label:'Custom',logoUrl:'/assets/portal/logos/local.svg'});
 assert.equal(normalizeUsedModels(Array.from({length:11},(_,i)=>({company:'Local',model:String(i)}))).length,10);
 assert.deepEqual(LEGACY_DEFAULT_USED_MODELS,[{company:'OpenAI',model:'GPT-6.2 Astra'}]);
 assert.equal(easyWriteTool.canTryOnPlatform,true);
 assert.deepEqual(easyWriteTool.usedModels,[...LEGACY_DEFAULT_USED_MODELS,{company:'Local',model:'本地 ONNX 手写公式识别模型'}]);
});

test('new works and review reject missing or malformed models, edits and versions include normalized models',async t=>{
 const {json,login,disk}=await setup(t,[{...base,id:'old-draft',status:'draft',authorId:'author'}]);
 const cookie=await login('author'),admin=await login('admin');
 const post=(path,body,status)=>json(path,{method:'POST',cookie,body},status);
 const put=(id,body,status)=>json(own+'/'+id,{method:'PUT',cookie,body},status);
 for(const usedModels of [undefined,null,[],{},['OpenAI'],[{company:'',model:'o3'}],[...models,{company:'Local',model:' '}],
  [{company:'A'.repeat(41),model:'o3'}],[{company:'Local',model:'X'.repeat(81)}],[{company:'Local',model:'a\0b'}],
  Array.from({length:11},(_,i)=>({company:'OpenAI',model:String(i)}))]){
  for(const submit of [false,true])assert.equal((await post(own,{...base,usedModels,submit},400)).error,invalidModels);
 }
 for(const usedModels of [undefined,[]]){
  assert.equal((await post(own+'/old-draft/submit',{usedModels},400)).error,invalidModels);
  assert.equal((await put('old-draft',{usedModels,submit:true},400)).error,invalidModels);
 }
 assert.equal(disk().length,1);
 const {work}=await post(own,{...base,usedModels:[{company:' openai ',model:' GPT-5 '},...models]},201);
 assert.deepEqual(work.usedModels,models);
 assert.deepEqual(uniqueModelCompanies(work.usedModels).map(row=>row.company),['OpenAI','DeepSeek']);
 assert.equal((await post(own+'/'+work.id+'/submit',{usedModels:[]},400)).error,invalidModels);
 await post(own+'/'+work.id+'/submit',{});
 const approve=()=>json('/api/admin/works/'+work.id+'/review',{cookie:admin,method:'POST',body:{decision:'approve'}});
 const first=(await approve()).work;
 const live=(await json(pub+'/'+work.id)).work;
 assert.deepEqual(live.usedModels,models);
 assert.deepEqual(live.modelCompanies,['OpenAI','DeepSeek']);
 assert.equal(live.canTryOnPlatform,false);
 assert.equal((await put(work.id,{usedModels:[]},400)).error,invalidModels);
 const edited=(await put(work.id,{usedModels:models.slice(1)})).work;
 assert.equal(edited.status,'pending_review');
 assert.notEqual(edited.fingerprint,first.fingerprint);
 assert.equal(edited.fingerprint,computeWorkFingerprint(edited));
 assert.deepEqual(disk().find(row=>row.id===work.id).usedModels,models.slice(1));
 const second=(await approve()).work;
 assert.deepEqual(second.versions.map(row=>row.fingerprint),[first.fingerprint,edited.fingerprint]);
});

test('41 historical works use a read-only default in list, detail and author editor until saved',async t=>{
 const legacy=Array.from({length:41},(_,index)=>({
  ...base,id:'old-'+index,authorId:'author',status:'published',...(index%2?{usedModels:[]}:{}),fingerprint:'original-'+index
 }));
 const {json,login,disk}=await setup(t,legacy);
 const cookie=await login('author');
 const before=disk();
 const check=work=>{
  assert.deepEqual(work.usedModels,LEGACY_DEFAULT_USED_MODELS);
  assert.deepEqual(work.modelCompanies,['OpenAI']);
 };
 const listing=(await json(pub+'?pageSize=50')).items;
 const editor=(await json(own,{cookie})).items;
 assert.equal(listing.length,41);
 assert.equal(editor.length,41);
 for(const row of listing){
  check(row);
  check((await json(pub+'/'+row.id)).work);
  check(editor.find(item=>item.id===row.id));
 }
 assert.deepEqual(disk(),before);
 const {id,usedModels}=editor[0];
 await json(own+'/'+id,{cookie,method:'PUT',body:{usedModels,submit:false}});
 const after=disk();
 assert.deepEqual(after.find(row=>row.id===id).usedModels,LEGACY_DEFAULT_USED_MODELS);
 assert.deepEqual(after.filter(row=>row.id!==id),before.filter(row=>row.id!==id));
});

test('already submitted legacy works can finish review without adding a default to the signed record',async t=>{
 const pending={...base,id:'pending',authorId:'author',status:'pending_review'};
 pending.fingerprint=computeWorkFingerprint(pending);
 const {json,login,disk}=await setup(t,[pending]);
 const cookie=await login('admin');
 await json('/api/admin/works/pending/review',{cookie,method:'POST',body:{decision:'approve'}});
 const [stored]=disk();
 assert.equal(Object.hasOwn(stored,'usedModels'),false);
 assert.equal(stored.fingerprint,pending.fingerprint);
 assert.deepEqual((await json(pub+'/pending')).work.usedModels,LEGACY_DEFAULT_USED_MODELS);
});

test('12 real static ZIP releases enforce the current top 10 on every file, with uncached owner/admin previews',async t=>{
 const {json,login,request}=await setup(t);
 const author=await login('author'),admin=await login('admin'),viewer=await login('viewer');
 const zip=makeWorkZip([{name:'index.html',data:'<main>Sandbox test</main>'},{name:'style.css',data:'main{color:green}'}]);
 const {packageFile}=await json(own+'/upload-package',{cookie:author,method:'POST',body:zip,
  headers:{'content-type':'application/zip','x-file-name':'fixture.zip'}},201);
 for(let i=0;i<12;i++){
  const {work}=await json(own,{cookie:author,method:'POST',body:{...base,usedModels:models,submit:true,
   deployMode:['local_package'],runtimeType:'static_web',packageFile:packageFile.id}},201);
  await json('/api/admin/works/'+work.id+'/review',{cookie:admin,method:'POST',body:{decision:'approve'}});
 }
 const {items,top10Ids}=await json(pub+'/leaderboard?limit=12');
 assert.equal(items.length,12);
 assert.deepEqual(top10Ids,items.slice(0,10).map(row=>row.id));
 const sandbox=id=>'/sandbox/works/'+id+'/';
 for(const [i,row] of items.entries()){
  const {work}=await json(pub+'/'+row.id);
  for(const item of [row,work]){
   assert.equal(item.starRank,i+1);
   assert.equal(item.hostedEligible,i<10);
   assert.equal(item.canTryOnPlatform,i<10);
  }
  const path=sandbox(row.id);
  const index=await request(path+'index.html');
  if(i<10){
   assert.equal(index.status,200);
   assert.equal(await index.text(),'<main>Sandbox test</main>');
   continue;
  }
  assert.equal(index.status,403);
  assert.match((await index.json()).error,/10/);
  assert.equal((await request(path+'style.css',{cookie:viewer})).status,403);
  assert.equal((await request(path,{method:'HEAD'})).status,403);
  for(const cookie of [author,admin]){
   const preview=await request(path+'index.html',{cookie});
   assert.equal(preview.status,200);
   assert.equal(await preview.text(),'<main>Sandbox test</main>');
   assert.equal(preview.headers.get('cache-control'),'private, no-store');
   assert.equal(preview.headers.get('referrer-policy'),'no-referrer');
   assert.match(preview.headers.get('content-security-policy'),/sandbox allow-scripts allow-forms;/);
   assert.match(preview.headers.get('content-security-policy'),/connect-src 'none'/);
  }
 }
 const tenth=items[9].id,eleventh=items[10].id;
 await json(pub+'/'+eleventh+'/track',{method:'POST',body:{event:'view'}});
 assert.equal((await request(sandbox(eleventh))).status,200);
 assert.equal((await request(sandbox(tenth))).status,403);
 await json(own+'/'+tenth+'/star',{method:'POST',cookie:viewer});
 assert.equal((await request(sandbox(tenth))).status,200);
 assert.equal((await json(pub+'/'+tenth)).work.starRank,1);
});

test('embedded live services require top 10 and a valid HTTPS target while demonstration media stays public',async t=>{
 const works=Array.from({length:11},(_,i)=>({
  ...base,authorId:'author',status:'published',id:'live-'+i,stats:{views:i},allowDemoEmbed:i!==9,
  demoUrl:'https://app.example.test/',videoUrl:'https://media.example.test/clip.mp4'
 }));
 const {request,json}=await setup(t,works);
 const path=id=>pub+'/live-'+id+'/embed/';
 assert.equal((await json(pub+'/live-9')).work.canTryOnPlatform,false);
 assert.equal((await json(pub+'/live-10')).work.canTryOnPlatform,true);
 assert.equal((await request(path(10)+'tryout')).status,200);
 assert.equal((await request(path(0)+'tryout')).status,403);
 assert.equal((await request(path(0)+'media')).status,200);
});
