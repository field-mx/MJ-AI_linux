import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scryptSync} from 'node:crypto';
import {startTestServer} from '../helpers/test-server.mjs';
import {publicCreatorProfile,saveCreatorProfile,createDirectMessage} from '../../server/domain/creator-profile.mjs';
import {renderCreatorProfileBody} from '../../src/pages/creator-profile.js';
import {creatorIdentity} from '../../src/modules/creator-link.js';

const user=(id,extras={})=>({id,name:id+' name',email:id+'@example.test',phone:null,passwordSalt:id,
 passwordHash:scryptSync('CreatorPass123!',id,64).toString('hex'),company:'Research team',createdAt:'2026-12-01T00:00:00Z',...extras});
function business(){
 const author='phone-author';
 const post=(id,extra={})=>({id,authorId:author,title:'Public post '+id,body:'A public documented AI workflow.',topic:'general',status:'published',visibility:'public',version:1,publishedAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-01T00:00:00Z',imageIds:[],...extra});
 return {users:[user('alice'),user(author,{email:null,phone:'+8613800138000'}),user('stranger'),user('demo',{isDemo:true}),user('disabled',{disabledAt:'2026-12-01'}),user('deleted',{deletedAt:'2026-12-01'}),user('robot',{communityPlatformRole:'bot',isBot:true})],
  sellers:[],demands:[
   {id:'public-task',buyerId:author,title:'Public task',description:'Public description',budget:100,deadline:'1 week',category:'project',status:'matching',createdAt:'2026-12-01',context:{secret:'private context'},journeyContext:{secret:'private journey'}},
   {id:'direct-task',buyerId:author,title:'Private direct task',description:'hidden',status:'matching',visibility:'direct'},
   {id:'draft-task',buyerId:author,title:'Draft task',status:'draft'},
   {id:'private-task',buyerId:author,title:'Private task',status:'matching',visibility:'private'},
  ],rooms:[{id:'legacy-direct',type:'direct',chatMode:'standard',buyerId:'alice',sellerId:author,demandId:null,createdAt:'2026-12-01'}],
  messages:[],orders:[],portfolios:[],
  providerPublicProfiles:[{id:'old-expert',ownerId:author,published:true,displayName:'Public old display',headline:'Published headline',bio:'Public old bio',skills:['AI'],industries:['科研']}],
  communityPosts:[post('post-public'),post('post-draft',{status:'draft'}),post('post-hidden',{moderationHidden:true}),post('post-private',{visibility:'private'}),post('post-deleted',{deletedAt:'2026-12-02'})],
  publicCases:[{id:'public-case',providerProfileId:'old-expert',published:true,title:'Public case',problem:'Problem',approach:'Method',outcome:'Result',updatedAt:'2026-12-01',consentBasis:'private consent',reviewedBy:'admin'},
   {id:'hidden-case',providerProfileId:'old-expert',published:true,moderationHidden:true,title:'Hidden case'}],
  cases:[{id:'legacy-case',ownerId:author,published:true,title:'Legacy case',problem:'Problem',approach:'Method',outcome:'Result'},
   {id:'legacy-summary-only',ownerId:author,published:true,title:'Legacy summary only',problem:'Problem only'},
   {id:'legacy-private',ownerId:author,published:true,visibility:'private',title:'Private legacy case'},
   {id:'legacy-deleted',ownerId:author,published:true,deletedAt:'2026-12-01',title:'Deleted legacy case'}]};
}
function checkPrivateKeys(data){
 const forbidden=new Set(['email','phone','phoneMasked','passwordHash','passwordSalt','isAdmin','isDemo','sessions','context','journeyContext','consentBasis','reviewedBy']);
 const walk=value=>{if(!value||typeof value!=='object')return;for(const [key,item] of Object.entries(value)){assert.ok(!forbidden.has(key),'Private field '+key);walk(item);}};
 walk(data);
}
async function login(server,id){
 const response=await fetch(server.baseUrl+'/api/auth/login',{method:'POST',headers:{origin:server.baseUrl,'content-type':'application/json'},body:JSON.stringify({identifier:id==='phone-author'?'+8613800138000':id+'@example.test',password:'CreatorPass123!'})});
 assert.equal(response.status,200);
 return response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
}
const request=(server,path,{cookie,method='GET',body,origin=server.baseUrl}={})=>fetch(server.baseUrl+path,{method,headers:{...(cookie?{cookie}:{}),...(body!==undefined?{origin,'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});

test('creator public projection handles phone users and legacy IDs without exposing draft, private or account fields',()=>{
 const store=business(),profile=publicCreatorProfile(store,'phone-author');
 checkPrivateKeys(profile);
 assert.equal(profile.creator.id,'phone-author');assert.equal(profile.creator.headline,'Published headline');
 assert.deepEqual(profile.works,[]);
 assert.deepEqual(profile.posts.map(row=>row.id),['post-public']);
 assert.deepEqual(profile.tasks.map(row=>row.id),['public-task']);
 assert.deepEqual(profile.cases.map(row=>row.id).sort(),['legacy-case','legacy-summary-only','public-case']);
 assert.equal(profile.cases.find(row=>row.id==='legacy-case').detailAvailable,true);
 assert.equal(profile.cases.find(row=>row.id==='legacy-summary-only').detailAvailable,false);
 assert.deepEqual(profile.creator.stats,{worksCount:0,postsCount:1,tasksCount:1,casesCount:3,
  followingCount:0,followersCount:0,likesAndFavoritesCount:0,totalWorkStars:0,totalWorkUses:0});
 assert.equal(publicCreatorProfile(store,'old-expert').creator.id,'phone-author');
 for(const id of ['missing','demo','disabled','deleted','robot'])assert.throws(()=>publicCreatorProfile(store,id),{status:404});
});
test('partial creator update never publishes an omitted unpublished legacy profile field',()=>{
 const store=business();store.providerPublicProfiles[0].published=false;
 store.providerPublicProfiles[0].bio='secret legacy draft bio';store.providerPublicProfiles[0].skills=['private skill'];store.providerPublicProfiles[0].industries=['private domain'];
 saveCreatorProfile(store,'phone-author',{headline:'Explicit public headline'});
 const output=publicCreatorProfile(store,'phone-author');
 assert.equal(output.creator.headline,'Explicit public headline');assert.equal(output.creator.bio,'');
 assert.deepEqual(output.creator.skills,[]);assert.deepEqual(output.creator.domains,[]);
 assert.ok(!JSON.stringify(output).includes('secret legacy'));
 assert.ok(store.creatorProfiles[0].id);assert.equal(store.creatorProfiles[0].userId,'phone-author');
 assert.throws(()=>saveCreatorProfile(store,'phone-author',{links:[{label:'Bad',url:'javascript:alert(1)'}]}),{status:400});
 assert.throws(()=>saveCreatorProfile(store,'phone-author',{userId:'alice',bio:'malicious'}),{status:400});
 assert.throws(()=>saveCreatorProfile(store,'phone-author',{skills:Array(13).fill('x')}),{status:400});
});
test('direct message domain reuses legacy direct rooms and creates one room with one initial message for new pairs',()=>{
 const store=business();
 const reused=createDirectMessage(store,'alice',{targetUserId:'phone-author',initialMessage:'Hello'});
 const repeatLegacy=createDirectMessage(store,'phone-author',{targetUserId:'alice',initialMessage:'Other retry'});
 assert.equal(reused.room.id,'legacy-direct');assert.equal(reused.created,false);assert.equal(repeatLegacy.room.id,'legacy-direct');assert.equal(repeatLegacy.created,false);
 assert.equal(reused.room.kind,'direct_dm');assert.equal(reused.room.directKey,'alice:phone-author');assert.equal(store.rooms.length,1);
 const first=createDirectMessage(store,'alice',{targetUserId:'stranger',initialMessage:'Hello'});
 const repeat=createDirectMessage(store,'stranger',{targetUserId:'alice',initialMessage:'Other retry'});
 assert.equal(first.room.id,repeat.room.id);assert.equal(first.created,true);assert.equal(repeat.created,false);
 assert.equal(first.room.kind,'direct_dm');assert.equal(first.room.type,'direct');assert.equal(first.room.demandId,null);
 assert.equal(store.rooms.filter(row=>row.kind==='direct_dm').length,2);assert.equal(store.rooms.length,2);
 assert.equal(store.messages.length,1);assert.ok(store.messages[0].id);
 assert.throws(()=>createDirectMessage(store,'alice',{targetUserId:'alice'}),{status:400});
 assert.throws(()=>createDirectMessage(store,'alice',{targetUserId:'demo'}),{status:404});
});
test('creator APIs enforce authentication, CSRF, strict validation, canonical IDs and safe public aggregation',async()=>{
 const server=await startTestServer({businessFixture:business()});
 try{
  const publicProfile=await request(server,'/api/public/creators/phone-author');assert.equal(publicProfile.status,200);
  checkPrivateKeys(await publicProfile.json());
  const legacyCaseRes=await request(server,'/api/public/cases/legacy-case');assert.equal(legacyCaseRes.status,200);
  const legacyCasePayload=await legacyCaseRes.json();
  assert.equal(legacyCasePayload.item.id,'legacy-case');assert.equal(legacyCasePayload.item.providerProfileId,'phone-author');
  for(const hiddenCase of ['legacy-private','legacy-deleted','hidden-case','legacy-summary-only'])assert.equal((await request(server,'/api/public/cases/'+hiddenCase)).status,404);
  assert.equal((await request(server,'/api/public/creators/old-expert')).status,200);
  for(const id of ['unknown','demo','robot','deleted','disabled'])assert.equal((await request(server,'/api/public/creators/'+id)).status,404);
  assert.equal((await request(server,'/api/me/creator-profile')).status,401);
  const author=await login(server,'phone-author');
  assert.equal((await request(server,'/api/me/creator-profile',{cookie:author})).status,200);
  const patch={headline:'AI engineer',bio:'A profile',skills:['Node'],domains:['Research'],links:[{label:'Portfolio',url:'https://example.org/me'}]};
  assert.equal((await request(server,'/api/me/creator-profile',{cookie:author,method:'PUT',body:patch,origin:'https://foreign.example'})).status,403);
  assert.equal((await request(server,'/api/me/creator-profile',{cookie:author,method:'PUT',body:{links:[{label:'bad',url:'javascript:alert(1)'}]}})).status,400);
  assert.equal((await request(server,'/api/me/creator-profile',{cookie:author,method:'PUT',body:patch})).status,200);
  const profile=await (await request(server,'/api/public/creators/phone-author')).json();
  assert.equal(profile.creator.headline,'AI engineer');assert.equal(profile.creator.bio,'A profile');checkPrivateKeys(profile);
  const disk=JSON.parse(readFileSync(server.paths.business));
  assert.ok(disk.creatorProfiles[0].id);assert.equal(disk.demands.length,4);
 }finally{await server.stop();}
});
test('opposite-direction concurrent private messages stay idempotent, notify via activity, and exclude unrelated room access',async()=>{
 const server=await startTestServer({businessFixture:business()});
 try{
  const alice=await login(server,'alice'),author=await login(server,'phone-author'),stranger=await login(server,'stranger');
  const post=(cookie,targetUserId,initialMessage)=>request(server,'/api/me/direct-messages',{cookie,method:'POST',body:{targetUserId,...(initialMessage?{initialMessage}:{})}});
  assert.equal((await post(undefined,'phone-author')).status,401);
  assert.equal((await request(server,'/api/me/direct-messages',{cookie:alice,method:'POST',body:{targetUserId:'phone-author'},origin:'https://foreign.example'})).status,403);
  assert.equal((await post(alice,'alice')).status,400);
  for(const id of ['missing','disabled','robot'])assert.equal((await post(alice,id)).status,404);
  const reusedLegacy=await post(alice,'phone-author','Hello legacy');
  assert.equal(reusedLegacy.status,200);
  const reusedPayload=await reusedLegacy.json();
  assert.equal(reusedPayload.room.id,'legacy-direct');
  assert.equal(reusedPayload.room.kind,'direct_dm');
  const responses=await Promise.all([post(author,'stranger','Hello creator'),post(stranger,'phone-author','Hello back')]);
  assert.deepEqual(responses.map(row=>row.status).sort(),[200,201]);
  const rooms=await Promise.all(responses.map(row=>row.json()));
  assert.equal(rooms[0].room.id,rooms[1].room.id);
  const room=rooms[0].room;
  assert.equal((await post(author,'stranger','Retry')).status,200);
  const disk=JSON.parse(readFileSync(server.paths.business));
  assert.equal(disk.rooms.filter(row=>row.kind==='direct_dm').length,2);assert.equal(disk.messages.length,1);
  for(const [cookie,peerId] of [[author,'stranger'],[stranger,'phone-author']]){
   const bootstrap=await (await request(server,'/api/bootstrap',{cookie})).json();
   const mine=bootstrap.rooms.find(row=>row.id===room.id);
   assert.equal(mine.peer.id,peerId);assert.equal(mine.title,'私信');assert.ok(mine.latestMessageAt);
   assert.equal((await request(server,'/api/rooms/'+room.id+'/messages',{cookie})).status,200);
  }
  const unrelated=await (await request(server,'/api/bootstrap',{cookie:alice})).json();
  assert.ok(!unrelated.rooms.some(row=>row.id===room.id));
  assert.equal((await request(server,'/api/rooms/'+room.id+'/messages',{cookie:alice})).status,403);
  assert.equal((await request(server,'/api/rooms/'+room.id+'/messages',{cookie:stranger,method:'POST',body:{text:'Reply'}})).status,201);
  const messages=await (await request(server,'/api/rooms/'+room.id+'/messages',{cookie:author})).json();
  assert.equal(messages.length,2);assert.equal(messages[1].text,'Reply');
 }finally{await server.stop();}
});
test('frontend creator profile escapes XSS payloads, avoids inline handlers, renders profile tabs and guards non-linkable identities',()=>{
 const payload={
  creator:{id:'u1',name:'<img src=x onerror=alert(1)>',headline:'<script>alert(1)</script>',bio:'" onclick="alert(1)',skills:['<b>Skill</b>'],domains:['<i>Domain</i>'],links:[{label:'Site<script>',url:'https://example.org/ok'},{label:'Bad',url:'javascript:alert(1)'}],stats:{worksCount:0,postsCount:1,tasksCount:1,casesCount:2}},
  works:[],
  posts:[{id:'p1',title:'Post <svg onload=alert(1)>',excerpt:'Body',publishedAt:'2026-12-01'}],
  tasks:[{id:'t1',title:'Task <script>',description:'Desc',createdAt:'2026-12-01'}],
  cases:[{id:'c1',title:'Linkable case',problem:'Prob',detailAvailable:true},{id:'c2',title:'Inline legacy case',problem:'Prob2',approach:'App2',outcome:'Out2',detailAvailable:false}]
 };
 const html=renderCreatorProfileBody(payload,{viewerId:'other'});
 for(const tab of ['作品','帖子','履历/任务'])assert.ok(html.includes('>'+tab+'</button>'),'Missing tab '+tab);
 assert.ok(html.includes('解决案例')&&html.includes('发布的任务'));
 assert.ok(html.includes('data-action="creator-message"'));
 assert.ok(html.includes('data-help="true"'));
 assert.ok(html.includes('?view=case&amp;id=c1'));
 assert.ok(!html.includes('?view=case&amp;id=c2'));
 assert.ok(html.includes('App2')&&html.includes('Out2'));
 assert.ok(!/<script/i.test(html));
 assert.ok(!/<[^>]*\son(?:click|error|load)\s*=/i.test(html));
 assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
 assert.ok(html.includes('&quot; onclick=&quot;alert(1)'));
 assert.ok(!html.includes('javascript:alert(1)'));
 const siteLink=creatorIdentity({id:'u1',name:'Alice'});
 assert.ok(siteLink.includes('?view=creator&amp;id=u1')&&siteLink.includes('class="creator-link'));
 const botSpan=creatorIdentity({id:'bot1',name:'Bot',isBot:true});
 assert.ok(!botSpan.includes('<a ')&&botSpan.includes('class="creator-identity'));
});

