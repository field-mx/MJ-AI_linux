import test from 'node:test';import assert from 'node:assert/strict';
import {scryptSync,randomUUID} from 'node:crypto';import {mkdirSync,writeFileSync,readFileSync,readdirSync,existsSync,rmSync} from 'node:fs';import {join,resolve,basename,sep} from 'node:path';import {tmpdir} from 'node:os';import http from 'node:http';
import {startTestServer} from '../helpers/test-server.mjs';import {createBusinessStore} from '../../server/storage/business-store.mjs';
import {handleCommunityAuthoring} from '../../server/routes/community-authoring.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvZkAAAAASUVORK5CYII=','base64'),at='2026-11-01T00:00:00Z';
function fixture(){const salt='explicit-t10-isolated',passwordHash=scryptSync('Testing123!',salt,64).toString('hex');return {users:['writer','other','operator','unverified','disabled','demo'].map(id=>({id,name:'隔离测试'+id,email:id+'@authoring.test',passwordSalt:salt,passwordHash,isAdmin:!['writer','other'].includes(id),isDemo:id==='demo',emailVerifiedAt:['operator','disabled','demo'].includes(id)?at:null,...(id==='disabled'?{disabledAt:at}:{})})),sellers:[],demands:[],rooms:[],messages:[{id:'private-message',body:'PRIVATE_CHAT'}],orders:[],portfolios:[]};}
const post=(patch={})=>({actorId:'writer',requestId:randomUUID(),expectedVersion:0,title:'【隔离测试】明确测试帖子',body:'仅用于隔离测试，不是真实用户发帖。',topic:'practice',imageIds:[],status:'published',...patch});
const media=(patch={})=>({actorId:'writer',requestId:randomUUID(),dataBase64:png.toString('base64'),mimeType:'image/png',width:1,height:1,alt:'自有隔离测试图片',...patch});
async function setup(t,business=fixture()){const s=await startTestServer({businessFixture:business,sourcesFixture:[],newsRefreshEnabled:false,timelineRefreshEnabled:false,companyRefreshEnabled:false,directionsRefreshEnabled:false,applicationsRefreshEnabled:false}),cookies={};t.after(async()=>{assert.ok(resolve(s.paths.dir).startsWith(resolve(tmpdir())+sep)&&basename(s.paths.dir).startsWith('mijie-test-'));await s.stop();});for(const id of ['writer','other','operator','unverified','disabled','demo']){const r=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:id+'@authoring.test',password:'Testing123!'})});assert.equal(r.status,200);cookies[id]=r.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];}const req=(path,{actor='writer',method='GET',body,headers={}}={})=>fetch(s.baseUrl+path,{method,headers:{cookie:cookies[actor]||'',origin:s.baseUrl,'content-type':'application/json',...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});return {...s,cookies,req,db:createBusinessStore(s.paths.business)};}
async function created(s,patch={}){const id=randomUUID(),body=post(patch),response=await s.req('/api/me/community/posts/'+id,{method:'PUT',body});assert.equal(response.status,200,await response.clone().text());return {id,body,result:await response.json()};}
async function uploaded(s,patch={}){const input=media(patch),r=await s.req('/api/me/community/media',{method:'POST',body:input});assert.equal(r.status,200,await r.clone().text());return {input,result:await r.json()};}

test('author writes enforce fresh real actor, same-origin JSON and typed private DTO, while public write remains405',async t=>{
 const s=await setup(t),id=randomUUID(),path='/api/me/community/posts/'+id;
 assert.equal((await s.req(path,{actor:'visitor',method:'PUT',body:post()})).status,401);
 for(const actor of ['demo','disabled']){assert.equal((await s.req('/api/me/community/posts',{actor})).status,403);assert.equal((await s.req(path,{actor,method:'PUT',body:post({actorId:actor})})).status,403);}
 assert.equal((await s.req(path,{method:'PUT',body:post({actorId:'other'})})).status,403);
 for(const headers of [{origin:''},{origin:'https://foreign.test'},{'sec-fetch-site':'cross-site'}])assert.equal((await s.req(path,{method:'PUT',body:post(),headers})).status,403);
 assert.equal((await s.req(path,{method:'PUT',body:post(),headers:{'content-type':'text/plain'}})).status,415);
 assert.equal((await s.req(path,{method:'PUT',body:'[]'})).status,400);
 assert.equal((await s.req('/api/public/community/posts',{method:'POST',body:post()})).status,405);
 const a=await created(s);assert.equal(a.result.item.authorId,'writer');assert.equal(a.result.item.isPublic,true);const list=await (await s.req('/api/me/community/posts')).json();assert.equal(list.total,1);assert.equal(list.canModerate,false);assert.equal(list.limits.images,9);assert.equal((await s.req('/api/me/community/posts/'+a.id,{actor:'other'})).status,403);
 assert.doesNotMatch(JSON.stringify(list),/PRIVATE_CHAT|password|fingerprint|requestId|reporter/);
});

test('parallel identical creation is one post; request retry returns current state after withdrawal, mismatch/stale versions cannot overwrite',async t=>{
 const s=await setup(t),id=randomUUID(),input=post(),path='/api/me/community/posts/'+id;
 const results=await Promise.all([s.req(path,{method:'PUT',body:input}),s.req(path,{method:'PUT',body:input})]);for(const r of results)assert.equal(r.status,200);assert.equal(s.db.readStore().communityPosts.length,1);assert.equal(s.db.readStore().communityOperations.length,1);
 const withdraw={actorId:'writer',requestId:randomUUID(),expectedVersion:1,status:'withdrawn'};assert.equal((await s.req(path,{method:'PUT',body:withdraw})).status,200);
 const retry=await s.req(path,{method:'PUT',body:input});const replay=await retry.json();assert.equal(replay.replayed,true);assert.equal(replay.item.status,'withdrawn');assert.equal(replay.item.version,2);
 assert.equal((await s.req(path,{method:'PUT',body:{...input,title:'same key changed'}})).status,409);assert.equal((await s.req(path,{method:'PUT',body:post({expectedVersion:1})})).status,409);
 assert.equal((await s.req(path,{actor:'other',method:'PUT',body:{...input,actorId:'other'}})).status,403);assert.equal((await s.req('/api/public/community/posts/'+id)).status,404);
});

test('fresh invalid author names cannot claim public success, while legacy own records remain readable and withdrawable',async t=>{
 const s=await setup(t),a=await created(s);assert.equal(a.result.item.isPublic,true);
 for(const name of ['   ','x'.repeat(81)]){s.db.mutateBusinessStore(store=>{store.users.find(x=>x.id==='writer').name=name;});
  const own=await s.req('/api/me/community/posts');assert.equal(own.status,200);assert.equal((await own.json()).items[0].isPublic,false);assert.equal((await s.req('/api/public/community/posts/'+a.id)).status,404);
  const result=await s.req('/api/me/community/posts/'+randomUUID(),{method:'PUT',body:post()});assert.equal(result.status,400);assert.equal(s.db.readStore().communityPosts.length,1);
 }
 const withdrawn=await s.req('/api/me/community/posts/'+a.id,{method:'PUT',body:{actorId:'writer',requestId:randomUUID(),expectedVersion:1,status:'withdrawn'}});assert.equal(withdrawn.status,200);
 s.db.mutateBusinessStore(store=>{store.users.find(x=>x.id==='writer').name='有效未额外验证测试作者';});assert.equal((await created(s)).result.item.isPublic,true);
});

test('native image upload is owner-private until explicitly referenced and withdrawal revokes public bytes but preserves owner preview',async t=>{
 const s=await setup(t),u=await uploaded(s),image=u.result.image;assert.match(image.url,/^\/api\/me\/community\/media\//);assert.equal((await s.req(image.url,{actor:'other'})).status,404);
 let r=await s.req(image.url);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await r.arrayBuffer()),png);assert.equal((await s.req('/api/public/community/media/'+image.id)).status,404);
 r=await s.req('/api/me/community/media',{method:'POST',body:u.input});assert.equal((await r.json()).replayed,true);assert.equal(s.db.readStore().communityMedia.length,1);assert.equal(readdirSync(join(s.paths.dir,'community-media')).length,1);
 const a=await created(s,{imageIds:[image.id]});r=await s.req('/api/public/community/posts/'+a.id);const publicItem=(await r.json()).item;assert.equal(publicItem.images[0].url,'/api/public/community/media/'+image.id);assert.doesNotMatch(JSON.stringify(publicItem),/byteSize|contentHash|reporter|moderationNote|password/);
 assert.equal((await s.req('/api/public/community/media/'+image.id)).status,200);
 assert.equal((await s.req('/api/me/community/posts/'+a.id,{method:'PUT',body:{actorId:'writer',requestId:randomUUID(),expectedVersion:1,status:'withdrawn'}})).status,200);assert.equal((await s.req('/api/public/community/media/'+image.id)).status,404);assert.equal((await s.req(image.url)).status,200);
});

test('reports snapshot only public posts; operator-only handling and scoped image review survive author withdrawal without forcing restore',async t=>{
 const s=await setup(t),u=await uploaded(s),unrelated=await uploaded(s),a=await created(s,{imageIds:[u.result.image.id]}),reportInput={actorId:'other',requestId:randomUUID(),postId:a.id,reason:'rights',detail:'明确隔离举报说明'};
 let r=await s.req('/api/me/community/reports',{actor:'other',method:'POST',body:reportInput});assert.equal(r.status,200);const report=(await r.json()).item;r=await s.req('/api/me/community/reports',{actor:'other',method:'POST',body:{...reportInput,requestId:randomUUID()}});assert.equal((await r.json()).changed,false);
 for(const actor of ['writer','other','demo','unverified','disabled'])assert.equal((await s.req('/api/admin/community/reports',{actor})).status,403);
 const path='/api/admin/community/reports/'+report.id;let item=(await (await s.req(path,{actor:'operator'})).json()).item;assert.equal(item.snapshot.body,a.result.item.body);assert.equal(item.currentPost.body,undefined);assert.equal(item.reporter.id,'other');
 assert.equal((await s.req(item.snapshot.images[0].url,{actor:'operator'})).status,200);assert.equal((await s.req(path+'/media/'+unrelated.result.image.id,{actor:'operator'})).status,404);
 const originalUpdated=a.result.item.updatedAt,hide={actorId:'operator',requestId:randomUUID(),expectedReportVersion:1,expectedPostVersion:1,action:'hide',note:'测试管理隐藏说明'};
 r=await s.req(path,{actor:'operator',method:'POST',body:hide});assert.equal(r.status,200);item=(await r.json()).item;assert.equal(item.currentPost.moderationHidden,true);assert.equal((await s.req('/api/public/community/posts/'+a.id)).status,404);assert.equal((await s.req('/api/public/community/media/'+u.result.image.id)).status,404);
 let owned=(await (await s.req('/api/me/community/posts/'+a.id)).json()).item;assert.equal(owned.updatedAt,originalUpdated);assert.equal(owned.canPublish,false);assert.doesNotMatch(JSON.stringify(owned),/明确隔离举报说明|reporter|snapshot|events/);
 assert.equal((await s.req('/api/me/community/posts/'+a.id,{method:'PUT',body:post({expectedVersion:2})})).status,409);
 r=await s.req(path,{actor:'operator',method:'POST',body:hide});assert.equal((await r.json()).replayed,true);assert.equal(s.db.readStore().communityModerationEvents.length,1);
 r=await s.req('/api/me/community/posts/'+a.id,{method:'PUT',body:{actorId:'writer',requestId:randomUUID(),expectedVersion:2,status:'withdrawn'}});assert.equal(r.status,200);owned=(await r.json()).item;
 r=await s.req(path,{actor:'operator',method:'POST',body:{actorId:'operator',requestId:randomUUID(),expectedReportVersion:2,expectedPostVersion:3,action:'restore',note:'测试恢复说明'}});assert.equal(r.status,200);assert.equal((await r.json()).item.currentPost.status,'withdrawn');assert.equal((await s.req('/api/public/community/posts/'+a.id)).status,404);
 const after=(await (await s.req('/api/me/community/posts/'+a.id)).json()).item;assert.equal(after.updatedAt,owned.updatedAt);assert.equal(after.publishedAt,a.result.item.publishedAt);assert.equal(after.canPublish,true);
});

test('actual wire bytes, strict image data and namespace/file errors fail honestly without stale public metadata',async t=>{
 const s=await setup(t),path='/api/me/community/posts/'+randomUUID();const oversized=JSON.stringify(post({body:'字'.repeat(35000)}));assert.ok(Buffer.byteLength(oversized)>100*1024);assert.ok(oversized.length<100*1024);assert.equal((await s.req(path,{method:'PUT',body:oversized})).status,413);
 const chunked=await new Promise((resolveResponse,reject)=>{const req=http.request(s.baseUrl+path,{method:'PUT',headers:{cookie:s.cookies.writer,origin:s.baseUrl,'content-type':'application/json'}},res=>{res.resume();res.on('end',()=>resolveResponse(res.statusCode));});req.on('error',reject);req.write(oversized.slice(0,100));req.end(oversized.slice(100));});assert.equal(chunked,413);
 for(const patch of [{dataBase64:'<svg/>'},{mimeType:'image/svg+xml'},{width:2},{dataBase64:png.toString('base64')+'\n'},{actorId:'other'}])assert.ok([400,403].includes((await s.req('/api/me/community/media',{method:'POST',body:media(patch)})).status));
 const directory=join(s.paths.dir,'community-media');writeFileSync(directory,'explicit isolated file blocking the image directory');const r=await s.req('/api/me/community/media',{method:'POST',body:media()});assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/store.json|EACCES|ENOTDIR|[A-Z]:\\/);assert.equal(s.db.readStore().communityMedia,undefined);
});

test('published rate limits and exact retry survive starting a new isolated process from the committed business snapshot',async t=>{
 const first=await setup(t);const saved=[];for(let i=0;i<5;i++)saved.push(await created(first));
 const before=first.db.readStore();const next=await setup(t,before),old=saved[0];assert.equal((await next.req('/api/me/community/posts/'+old.id,{method:'PUT',body:old.body})).status,200);
 assert.equal((await next.req('/api/me/community/posts/'+randomUUID(),{method:'PUT',body:post()})).status,429);assert.equal(next.db.readStore().communityPosts.length,5);assert.equal(next.db.readStore().communityOperations.length,5);
});

test('slow body cannot use a disabled actor captured before the final fresh transaction',async t=>{
 const s=await setup(t),path='/api/me/community/posts/'+randomUUID(),input=JSON.stringify(post());const response=new Promise((resolveResponse,reject)=>{const req=http.request(s.baseUrl+path,{method:'PUT',headers:{cookie:s.cookies.writer,origin:s.baseUrl,'content-type':'application/json','content-length':Buffer.byteLength(input)}},res=>{let body='';res.on('data',x=>body+=x);res.on('end',()=>resolveResponse({status:res.statusCode,body}));});req.on('error',reject);req.write(input.slice(0,20));setTimeout(()=>{s.db.mutateBusinessStore(store=>{store.users.find(x=>x.id==='writer').disabledAt=at;store.messages.push({id:'fresh-unrelated',body:'explicit isolated fact'});});req.end(input.slice(20));},50);});
 assert.equal((await response).status,403);assert.equal(s.db.readStore().communityPosts,undefined);assert.equal(s.db.readStore().messages.length,2);
});

test('file compensation distinguishes failed commit from unknown/confirmed committed metadata',async t=>{
 // In-process native route fixture lets disk/commit errors be injected without changing production modules.
 const s=await setup(t),directory=join(s.paths.dir,'compensation-media');let mode='uncommitted',store={users:[{id:'writer',name:'明确隔离作者'}]},lastResponse;
 const c={communityMediaDir:directory,siteOrigin:s.baseUrl,readStore:()=>{if(mode==='unknown')throw Error('isolated reread failure');return store;},requireAuth:(_req,current)=>current.users[0],sendJson:(_res,status,body)=>lastResponse={status,body},mutateBusinessStore:fn=>{const fresh=structuredClone(store);fn(fresh);if(mode==='committed')store=fresh;throw Error('isolated commit failure');}};
 const invoke=async()=>{const {Readable}=await import('node:stream');const req=Readable.from([Buffer.from(JSON.stringify(media()))]);req.method='POST';req.headers={origin:s.baseUrl,'content-type':'application/json'};await handleCommunityAuthoring(req,{},new URL('/api/me/community/media',s.baseUrl),c);assert.equal(lastResponse.status,503);};
 await invoke();assert.equal(readdirSync(directory).length,0);mode='committed';await invoke();assert.equal(readdirSync(directory).length,1);assert.equal(store.communityMedia.length,1);mode='unknown';await invoke();assert.equal(readdirSync(directory).length,2);assert.equal(store.communityMedia.length,1);
 // The second retained orphan is deliberately inaccessible: no metadata/public reference was committed.
 assert.equal(store.communityOperations.length,1);
});
