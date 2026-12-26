import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {mergeSnapshotChanges} from '../../server/storage/business-store.mjs';
import {findSchool,listSchools,renderSchoolBadge} from '../../src/modules/school-badge.js';

const password='CreatorPass123!';
const date='2026-12-01T00:00:00Z';
const user=(id,options={})=>({
 id,name:id+' creator',email:id+'@example.test',phone:null,passwordSalt:id,
 passwordHash:scryptSync(password,id,64).toString('hex'),createdAt:date,...options
});
const users=['author','alice','bob','carol'].map(id=>user(id));
const fillerIds=Array.from({length:12},(_,index)=>'other-'+String(index).padStart(2,'0'));
const expectedRanking=['z-uses','a-tie','b-tie','c-older','z-stars','z-newer',...fillerIds];
const post=(id,options={})=>({
 id,authorId:'author',title:'Post '+id,body:'A public AI workflow.',topic:'general',status:'published',
 visibility:'public',version:1,publishedAt:date,updatedAt:date,imageIds:[],...options
});
const work=(id,options={})=>({
 id,authorId:'author',title:'Work '+id,summary:'A public AI work.',type:'app',category:'productivity',
 status:'published',approvedAt:date,updatedAt:date,currentVersion:1,...options
});
const star=(userId,workId)=>({id:userId+':'+workId,userId,workId,createdAt:date});
function fixture(){
 const creatorWorks=[
  work('z-stars',{workCode:'MJ:2612.00001',stats:{views:1}}),
  work('z-uses',{stats:{views:30,promptCopies:10,demoClicks:13,downloadClicks:7}}),
  work('z-newer',{approvedAt:null,updatedAt:'2026-12-06T00:00:00Z',stats:{views:10}}),
  work('a-tie',{approvedAt:'2026-12-05T00:00:00Z',stats:{downloadClicks:10}}),
  work('b-tie',{approvedAt:'2026-12-05T08:00:00+08:00',stats:{promptCopies:10}}),
  work('c-older',{approvedAt:'2026-12-04T00:00:00Z',stats:{demoClicks:10}}),
  ...fillerIds.map(id=>work(id)),work('draft',{status:'draft',rawSnippet:'secret draft'}),
  work('deleted-work',{deletedAt:date}),work('disabled-work',{authorId:'disabled',stats:{views:999}})
 ].reverse();
 const communityPosts=[
  post('liked-old',{publishedAt:'2026-11-30T00:00:00Z'}),
  ...Array.from({length:12},(_,i)=>post('public-'+i)),
  post('private-post',{visibility:'private'}),post('draft-post',{status:'draft'}),
  post('hidden-post',{moderationHidden:true}),post('deleted-post',{deletedAt:date})
 ];
 return {users:[...users,user('disabled',{disabledAt:date}),user('inactive',{active:false})],
  sellers:[],demands:[{id:'secret-demand',buyerId:'author',status:'matching',visibility:'private',description:'private demand'}],
  rooms:[],messages:[],orders:[],portfolios:[],creatorWorks,communityPosts,
  workStars:[...expectedRanking.slice(0,6).flatMap(id=>
   (id==='z-stars'?['alice','bob','carol']:['bob','carol']).map(actor=>star(actor,id))),star('alice','draft'),star('alice','deleted-work')],
  providerPublicProfiles:[{id:'legacy-author',ownerId:'author',published:true,displayName:'Legacy author'}],
  communityFollows:[{id:'bob:author',actorId:'bob',targetId:'author'}],
  communityLikes:[
   {id:'like-1',actorId:'alice',targetType:'post',targetId:'liked-old'},
   {id:'like-2',actorId:'bob',targetType:'post',targetId:'public-0'},
   {id:'like-3',actorId:'alice',targetType:'post',targetId:'private-post'},
   {id:'like-4',actorId:'alice',targetType:'reply',targetId:'reply-0'}
  ],
  communityBookmarks:[
   {id:'bookmark-1',actorId:'bob',postId:'liked-old'},
   {id:'bookmark-2',actorId:'alice',postId:'public-0'},
   {id:'bookmark-3',actorId:'alice',postId:'deleted-post'}
  ],
  communityMedia:[{id:'removed-banner',ownerId:'author',deletedAt:date},{id:'other-image',ownerId:'alice'}]
 };
}

function request(server,path,{cookie,method='GET',origin=server.baseUrl,body}={}){
 return fetch(server.baseUrl+path,{method,headers:{...(cookie?{cookie}:{}),
  ...(method!=='GET'?{origin}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},
  ...(body!==undefined?{body:JSON.stringify(body)}:{})});
}
async function login(server,id){
 const response=await request(server,'/api/auth/login',{method:'POST',body:{identifier:id+'@example.test',password}});
 assert.equal(response.status,200);
 return response.headers.getSetCookie().map(value=>value.split(';',1)[0]).join('; ');
}
async function json(server,path,options,expectedStatus=200){
 const response=await request(server,path,options);
 const body=await response.json();
 assert.equal(response.status,expectedStatus,JSON.stringify(body));
 assert.match(response.headers.get('cache-control'),/no-store/);
 return body;
}
async function serverWithFixture(t){
 const server=await startTestServer({businessFixture:fixture()});
 t.after(server.stop);
 return server;
}
const creatorPath='/api/public/creators/author';
const rankPath='/api/public/works/leaderboard';
const profilePath='/api/me/creator-profile';
const toFollow=id=>'/api/me/follows/'+id;
const toStar=id=>'/api/me/works/'+encodeURIComponent(id)+'/star';
const disk=server=>JSON.parse(readFileSync(server.paths.business,'utf8'));
const workFields=({starsCount,usesCount,viewerStarred,starRank,hostedEligible})=>({starsCount,usesCount,viewerStarred,starRank,hostedEligible});

function assertPublic(value){
 if(!value||typeof value!=='object')return;
 const privateFields=new Set(['email','phone','passwordHash','passwordSalt','isAdmin','rawSnippet','ownerId','reviewedBy']);
 for(const [key,item] of Object.entries(value)){
  assert.ok(!privateFields.has(key),'Private field '+key);
  assertPublic(item);
 }
}

test('follows require same-origin active creators and preserve idempotent, viewer-specific state',async t=>{
 const server=await serverWithFixture(t);
 assert.deepEqual(disk(server).follows,[]);
 const alice=await login(server,'alice'),bob=await login(server,'bob'),inactive=await login(server,'inactive');
 const postFollow=(id,cookie=alice,origin)=>({path:toFollow(id),options:{method:'POST',cookie,origin}});
 const apply=({path,options},status)=>json(server,path,options,status);
 await json(server,toFollow('author'),{method:'POST'},401);
 await json(server,toFollow('author'),{method:'DELETE'},401);
 await apply(postFollow('author',alice,'https://elsewhere.example'),403);
 await json(server,toFollow('author'),{method:'DELETE',cookie:alice,origin:'https://elsewhere.example'},403);
 await apply(postFollow('author',inactive),403);
 assert.equal((await apply(postFollow('alice'),400)).error,'不能关注自己');
 for(const id of ['missing','disabled','inactive'])await apply(postFollow(id),404);
 assert.deepEqual((await json(server,creatorPath,{cookie:alice})).viewerState,{following:false,friendStatus:'none',friendRequestId:null});

 const added=await Promise.all([apply(postFollow('author')),apply(postFollow('legacy-author'))]);
 assert.deepEqual(added,Array(2).fill({following:true,followersCount:1,followingCount:1}));
 assert.deepEqual(await apply(postFollow('author',bob)),{following:true,followersCount:2,followingCount:1});
 assert.deepEqual(await apply(postFollow('bob')),{following:true,followersCount:1,followingCount:2});
 assert.deepEqual(disk(server).follows.map(row=>row.id).sort(),['alice:author','alice:bob','bob:author']);
 assert.ok(disk(server).follows.every(row=>Number.isFinite(Date.parse(row.createdAt))));
 assert.deepEqual(disk(server).communityFollows,fixture().communityFollows);
 const profile=await json(server,creatorPath,{cookie:alice});
 assert.deepEqual(profile.viewerState,{following:true,friendStatus:'none',friendRequestId:null});
 assert.equal(profile.creator.stats.followersCount,2);
 assert.equal((await json(server,'/api/public/creators/alice')).creator.stats.followingCount,2);
 assert.deepEqual((await json(server,creatorPath)).viewerState,{following:false,friendStatus:'none',friendRequestId:null});

 for(const id of ['legacy-author','author']){
  assert.deepEqual(await json(server,toFollow(id),{method:'DELETE',cookie:alice}),
   {following:false,followersCount:1,followingCount:1});
 }
 assert.deepEqual((await json(server,creatorPath,{cookie:alice})).viewerState,{following:false,friendStatus:'none',friendRequestId:null});
 assert.deepEqual((await json(server,creatorPath,{cookie:bob})).viewerState,{following:true,friendStatus:'none',friendRequestId:null});
});

test('stars resolve ID and work code with same-origin authentication and persist one record',async t=>{
 const server=await serverWithFixture(t),alice=await login(server,'alice');
 const id='z-stars',code='MJ:2612.00001';
 await json(server,toStar(id),{method:'POST'},401);
 await json(server,toStar(id),{method:'DELETE'},401);
 for(const method of ['POST','DELETE']){
  await json(server,toStar(id),{method,cookie:alice,origin:'https://elsewhere.example'},403);
  for(const unavailable of ['missing','draft','deleted-work','disabled-work']){
   await json(server,toStar(unavailable),{method,cookie:alice},404);
  }
 }
 assert.deepEqual(await json(server,toStar(code),{method:'DELETE',cookie:alice}),{starred:false,starsCount:2});
 assert.deepEqual(await json(server,toStar(id),{method:'DELETE',cookie:alice}),{starred:false,starsCount:2});
 const writes=await Promise.all([id,'mj 2612.00001'].map(key=>json(server,toStar(key),{method:'POST',cookie:alice})));
 assert.deepEqual(writes,Array(2).fill({starred:true,starsCount:3}));
 assert.deepEqual(disk(server).workStars.filter(row=>row.userId==='alice'&&row.workId===id).map(row=>row.id),['alice:z-stars']);
 const detail=(await json(server,'/api/public/works/'+encodeURIComponent(code),{cookie:alice})).work;
 assert.deepEqual(workFields(detail),{starsCount:3,usesCount:1,viewerStarred:true,starRank:5,hostedEligible:true});
 assert.equal((await json(server,'/api/public/works/'+id)).work.viewerStarred,false);
 const mine=(await json(server,'/api/public/works?q='+encodeURIComponent(code),{cookie:alice})).items[0];
 assert.deepEqual(workFields(mine),workFields(detail));
});

test('leaderboard sorts published works by points, stars, uses, date and ID, and all public surfaces share the ranks',async t=>{
 const server=await serverWithFixture(t),alice=await login(server,'alice');
 const rank=await json(server,rankPath+'?limit=50',{cookie:alice});
 assert.deepEqual(rank.items.map(row=>row.id),expectedRanking);
 assert.deepEqual(rank.items.map(row=>row.starRank),expectedRanking.map((_,i)=>i+1));
 assert.deepEqual(rank.items.map(row=>row.hostedEligible),expectedRanking.map((_,i)=>i<10));
 assert.deepEqual(rank.items.slice(0,6).map(row=>row.usesCount),[60,10,10,10,1,10]);
 assert.deepEqual(rank.items.slice(0,6).map(row=>row.starsCount),[2,2,2,2,3,2]);
 assert.deepEqual(rank.items.slice(0,6).map(row=>row.points),[119,76,76,76,59,57]);
 assert.deepEqual(rank.items.filter(row=>row.viewerStarred).map(row=>row.id),['z-stars']);
 assert.deepEqual(rank.top5,rank.items.slice(0,5));
 assert.deepEqual(rank.top10Ids,expectedRanking.slice(0,10));
 assert.equal(rank.total,expectedRanking.length);
 assertPublic(rank);
 assert.deepEqual(await json(server,rankPath),await json(server,rankPath+'?limit=10'));
 const one=await json(server,rankPath+'?limit=1');
 assert.equal(one.items.length,1);
 assert.deepEqual(one.top5,one.items);
 assert.deepEqual(one.top10Ids,rank.top10Ids);
 for(const query of ['limit=0','limit=-1','limit=51','limit=3.5','limit=nan','limit=','limit=1e1','limit=4&limit=5']){
  await json(server,rankPath+'?'+query,undefined,400);
 }
 const works=(await json(server,'/api/public/works?pageSize=50',{cookie:alice})).items;
 const late=expectedRanking[10],early=expectedRanking[9];
 assert.deepEqual(workFields(works.find(row=>row.id===late)),
  {starsCount:0,usesCount:0,viewerStarred:false,starRank:11,hostedEligible:false});
 assert.equal(works.find(row=>row.id===early).starRank,10);
 const detail=await json(server,'/api/public/works/'+late,{cookie:alice});
 assert.deepEqual(workFields(detail.work),workFields(works.find(row=>row.id===late)));
 for(const row of detail.otherWorks)assert.deepEqual(workFields(row),workFields(works.find(work=>work.id===row.id)));

 await json(server,'/api/public/works/'+late+'/track',{method:'POST',body:{event:'view'}});
 const updated=await json(server,rankPath+'?limit=50');
 assert.equal(updated.items.find(row=>row.id===late).usesCount,1);
 assert.equal(updated.items.find(row=>row.id===late).starRank,7);
 assert.equal((await json(server,'/api/public/works/'+late)).work.stats.views,1);
 const creator=await json(server,creatorPath,{cookie:alice});
 assert.equal(creator.creator.stats.totalWorkUses,102);
 for(const row of creator.works){
  const ranked=updated.items.find(item=>item.id===row.id);
  assert.equal(row.starRank,ranked.starRank);
  assert.equal(row.viewerStarred,row.id==='z-stars');
 }
});

test('creator totals count engagement with every public post and published work, across card limits',async t=>{
 const server=await serverWithFixture(t);
 const profile=await json(server,creatorPath);
 assert.equal(profile.posts.length,12);
 assert.equal(profile.works.length,12);
 assert.ok(profile.posts.every(row=>row.id!=='liked-old'));
 assert.deepEqual(profile.creator.stats,{
  worksCount:18,postsCount:13,tasksCount:0,casesCount:0,followersCount:0,followingCount:0,
  likesAndFavoritesCount:17,totalWorkStars:13,totalWorkUses:101
 });
 assertPublic(profile);
 assert.deepEqual((await json(server,'/api/public/creators/legacy-author')).creator.stats,profile.creator.stats);
});

test('creator profile accepts only public fields and publishes a selected owner-uploaded banner',async t=>{
 const server=await serverWithFixture(t);
 const cookie=await login(server,'author');
 const update=(body,status)=>json(server,profilePath,{cookie,method:'PUT',body},status);
 const schools=(await json(server,'/api/public/schools')).items;
 assert.deepEqual(schools,listSchools());
 assert.equal((await json(server,profilePath,{cookie})).profile.bannerImageUrl,'');
 await json(server,profilePath,{cookie,method:'PUT',body:{schoolId:'pku'},origin:'https://elsewhere.example'},403);
 for(const bannerImageUrl of ['https://evil.com/x.jpg','javascript:alert(1)','data:image/png;base64,AA',
  'preset:unknown','/api/public/community/media/missing','/api/public/community/media/other-image',
  '/api/public/community/media/removed-banner','/api/public/community/media/other-image#fragment',null]){
  await update({bannerImageUrl},400);
 }
 for(const body of [{email:'private@example.test'},{rawSnippet:'private'},{schoolId:'unknown'},
  {schoolId:'x'.repeat(65)},{schoolId:'custom'},{schoolId:'mit'},{schoolName:'x'.repeat(61)},{major:'x'.repeat(61)},{signature:'x'.repeat(121)}]){
  await update(body,400);
 }
 const profile=(await update({
  schoolId:'tsinghua',schoolName:'ignored',major:' AI ',signature:'研发\u0000工具',bannerImageUrl:'preset:emerald'
 })).profile;
 assert.equal(profile.schoolName,'清华大学');
 assert.equal(profile.major,'AI');
 assert.equal(profile.signature,'研发工具');
 assert.equal(profile.bannerImageUrl,'preset:emerald');
 assert.equal((await update({signature:'持续创作'})).profile.schoolName,'清华大学');
 const workAuthor=(await json(server,'/api/public/works/z-stars')).author;
 assert.equal(workAuthor.schoolId,'tsinghua');
 assert.equal(workAuthor.schoolName,'清华大学');
 assert.equal(workAuthor.major,'AI');
 assertPublic(workAuthor);

 const dataBase64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jAnEAAAAASUVORK5CYII=';
 const {image}=await json(server,'/api/me/community/media',{method:'POST',cookie,body:{
  actorId:'author',requestId:'banner-upload-for-test',dataBase64,mimeType:'image/png',width:1,height:1
 }});
 const bannerUrl='/api/public/community/media/'+image.id;
 assert.equal((await request(server,bannerUrl)).status,404);
 const alice=await login(server,'alice');
 await json(server,profilePath,{cookie:alice,method:'PUT',body:{bannerImageUrl:bannerUrl}},400);
 await update({bannerImageUrl:bannerUrl,schoolId:'tju',schoolName:' 自定\u0001义大学 '});
 const shown=await json(server,creatorPath);
 assertPublic(shown);
 assert.equal(shown.creator.bannerImageUrl,bannerUrl);
 assert.equal(shown.creator.schoolName,'天津大学');
 const response=await request(server,bannerUrl);
 assert.equal(response.status,200);
 assert.equal(response.headers.get('content-type'),'image/png');
 assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'),dataBase64);
 for(const schoolId of [null,'']){
  await update({schoolId:'hku'});
  const cleared=(await update({schoolId,schoolName:'随意校名'})).profile;
  assert.equal(cleared.schoolId,'');
  assert.equal(cleared.schoolName,'');
 }
 await update({bannerImageUrl:''});
 assert.equal((await request(server,bannerUrl)).status,404);
});

test('snapshot merges preserve independent follows and stars, and collapse retries by stable ID',()=>{
 const base={follows:[],workStars:[]};
 const first={follows:[{id:'alice:author',followerId:'alice',targetUserId:'author'}],workStars:[star('alice','first')]};
 const second={follows:[{id:'bob:author',followerId:'bob',targetUserId:'author'}],workStars:[star('bob','first')]};
 const merged=mergeSnapshotChanges(base,first,second);
 assert.deepEqual(merged.follows.map(row=>row.id),['bob:author','alice:author']);
 assert.deepEqual(merged.workStars.map(row=>row.id),['bob:first','alice:first']);
 assert.deepEqual(mergeSnapshotChanges(base,first,merged),merged);
 assert.deepEqual(mergeSnapshotChanges(first,base,merged),second);
});

test('local badge inventory matches server config and renders verified accessible images',async t=>{
 const schools=JSON.parse(readFileSync(new URL('../../config/schools.json',import.meta.url),'utf8'));
 assert.deepEqual(listSchools(),schools);
 const server=await serverWithFixture(t);
 for(const id of ['tsinghua','tju','hku']){
  const school=findSchool(id);
  assert.ok(school.verified);
  const html=renderSchoolBadge({schoolId:id,schoolName:'<script>ignored</script>'});
  assert.ok(html.includes('alt="'+school.name+'校徽"'));
  assert.ok(html.includes('src="'+school.emblemUrl+'"'));
  assert.doesNotMatch(html,/<(?:svg|script)/);
  const response=await request(server,school.emblemUrl);
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/^image\//);
  assert.equal(response.headers.get('cache-control'),'no-cache, must-revalidate');
  assert.ok(response.headers.get('etag'));
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  assert.ok((await response.arrayBuffer()).byteLength>200);
 }
 assert.equal((await request(server,'/assets/schools/missing.png')).status,404);
 assert.equal(findSchool('unknown'),undefined);
 assert.equal(renderSchoolBadge({}), '');
 assert.equal(renderSchoolBadge({schoolId:'custom',schoolName:'<img onerror="bad">校'}),'');
 assert.equal(renderSchoolBadge({schoolName:'自定义大学'}),'');
});
