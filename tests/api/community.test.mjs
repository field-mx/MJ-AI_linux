import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve,basename,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {startTestServer} from '../helpers/test-server.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvZkAAAAASUVORK5CYII=','base64');
const date='2026-11-01T00:00:00.000Z';
const fixture=()=>({users:[{id:'writer',name:'隔离测试作者',email:'private@example.test',passwordHash:'PRIVATE_PASSWORD'}],sellers:[],demands:[],rooms:[],messages:[{id:'private-message',text:'PRIVATE_CHAT'}],orders:[],portfolios:[],communityPosts:[{id:'test-post',authorId:'writer',title:'明确隔离测试帖子',body:'这是隔离测试正文，不是真实用户内容。',topic:'practice',status:'published',visibility:'public',imageIds:['test-image'],createdAt:date,publishedAt:date,updatedAt:date,version:1,isTest:true},{id:'draft',authorId:'writer',title:'PRIVATE_TITLE',body:'PRIVATE_BODY',topic:'general',status:'draft',visibility:'public',imageIds:[],publishedAt:date,updatedAt:date,version:1}],communityMedia:[{id:'test-image',ownerId:'writer',mimeType:'image/png',byteSize:png.length,width:1,height:1,status:'ready',alt:'隔离测试图'}]});
async function setup(t,businessFixture=fixture()){
 const s=await startTestServer({businessFixture,sourcesFixture:[],newsRefreshEnabled:false,timelineRefreshEnabled:false,companyRefreshEnabled:false,directionsRefreshEnabled:false,applicationsRefreshEnabled:false});
 t.after(async()=>{const dir=resolve(s.paths.dir);assert.ok(dir.startsWith(resolve(tmpdir())+sep)&&basename(dir).startsWith('mijie-test-'));await s.stop();});
 const dir=join(s.paths.dir,'community-media');mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'test-image.png'),png);
 const update=change=>{const store=JSON.parse(readFileSync(s.paths.business));change(store);writeFileSync(s.paths.business,JSON.stringify(store));};
 return {...s,update};
}
test('anonymous community list/detail are minimal and independent of the external content store',async t=>{
 const s=await setup(t);writeFileSync(s.paths.content,'BROKEN_EXTERNAL_CONTENT');
 let r=await fetch(s.baseUrl+'/api/public/community/posts');assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
 const list=await r.json();assert.equal(list.total,1);assert.equal(list.items[0].body,undefined);assert.equal(list.items[0].cover.url,'/api/public/community/media/test-image');assert.match(list.revision,/^[a-f0-9]{64}$/);assert.equal(list.items[0].isTest,true);
 r=await fetch(s.baseUrl+'/api/public/community/posts/test-post');assert.equal(r.status,200);const detail=await r.json();assert.equal(detail.item.body,'这是隔离测试正文，不是真实用户内容。');assert.deepEqual(detail.item.author,{id:'writer',name:'隔离测试作者'});
 assert.doesNotMatch(JSON.stringify({list,detail}),/PRIVATE|email|passwordHash|storageFile/);
 for(const path of ['/posts/draft','/posts/absent','/posts/%2e%2e%2ffile'])assert.equal((await fetch(s.baseUrl+'/api/public/community'+path)).status,404);
 assert.equal((await fetch(s.baseUrl+'/api/public/community/posts?limit=41')).status,400);
 assert.equal((await fetch(s.baseUrl+'/api/public/community/posts?topic=bogus')).status,400);
 assert.equal((await fetch(s.baseUrl+'/api/public/community/posts',{method:'POST',body:'{}'})).status,405);
});
test('public media is locally typed and latest withdrawal or ownership change revokes access',async t=>{
 const s=await setup(t),url=s.baseUrl+'/api/public/community/media/test-image';
 let r=await fetch(url);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/png');assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await r.arrayBuffer()),png);
 s.update(store=>store.communityPosts[0].status='withdrawn');assert.equal((await fetch(url)).status,404);assert.equal((await fetch(s.baseUrl+'/api/public/community/posts/test-post')).status,404);
 s.update(store=>{store.communityPosts[0].status='published';store.communityMedia[0].ownerId='other';});assert.equal((await fetch(url)).status,404);
 s.update(store=>store.communityMedia[0].ownerId='writer');writeFileSync(join(s.paths.dir,'community-media','test-image.png'),Buffer.from('<svg onload="bad()"/>'));assert.equal((await fetch(url)).status,404);
 assert.equal((await fetch(s.baseUrl+'/api/public/community/media/%2e%2e%2fuploads%2fprivate')).status,404);
});
test('read/schema faults are503 without paths and legacy stores remain empty without fixture injection',async t=>{
 const s=await setup(t),url=s.baseUrl+'/api/public/community/posts';
 s.update(store=>{delete store.communityPosts;delete store.communityMedia;});let r=await fetch(url);assert.equal(r.status,200);assert.equal((await r.json()).total,0);
 s.update(store=>store.communityPosts={bad:'PRIVATE'});r=await fetch(url);assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/PRIVATE|store.json|[A-Z]:\\|SyntaxError/);
 writeFileSync(s.paths.business,'BROKEN_PRIVATE_STORE');r=await fetch(url);assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'no-store');assert.doesNotMatch(await r.text(),/BROKEN_PRIVATE|store.json|[A-Z]:\\|SyntaxError/);
});
