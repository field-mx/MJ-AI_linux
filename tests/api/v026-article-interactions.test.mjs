import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {startTestServer} from '../helpers/test-server.mjs';
import {mergeSnapshotChanges} from '../../server/storage/business-store.mjs';

const config=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url),'utf8'));
const [sourceImage]=config.sourceImages;
const firstId=sourceImage.newsId;
const at='2025-10-25T00:00:00Z';
const password='LocalFixturePass123!';
const user=(id,extra={})=>({
  id,name:`Member ${id}`,email:`${id}@example.test`,phone:'+8613800138000',
  passwordSalt:id,passwordHash:scryptSync(password,id,64).toString('hex'),createdAt:at,...extra
});
const users=[user('alice',{avatarAt:at}),user('bob'),user('operator',{isAdmin:true,emailVerifiedAt:at}),
  user('unverified',{isAdmin:true})];
const businessFixture=()=>({users,sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[]});
const article=(id,extra={})=>({id,sourceId:'fixture-news',displayTitle:`Article ${id}`,
  canonicalUrl:`https://example.test/news/${id}`,published:true,publishedAt:at,dataMode:'live_cache',...extra});
const contentFixture=()=>({contentSchemaVersion:1,news:[
  article(firstId,{displayTitle:sourceImage.originalTitle,canonicalUrl:sourceImage.canonicalUrl}),
  article('second'),article('withdrawn',{published:false}),article('private',{visibility:'private'}),
  article('future',{publishedAt:'2100-01-01T00:00:00Z'}),article('demo',{dataMode:'demo'})
],sources:[],models:[],priceOffers:[],rankings:[],industries:[],applications:[]});

const interactions=(id=firstId)=>`/api/public/news/${encodeURIComponent(id)}/interactions`;
const member=(path,id=firstId)=>`/api/me/news/${encodeURIComponent(id)}/${path}`;
const bookmarks='/api/me/news/bookmarks';
const feed='/api/public/application-search?presentation=feed';
const ownState=server=>JSON.parse(readFileSync(server.paths.business,'utf8'));

function request(server,path,{method='GET',cookie,origin=server.baseUrl,body,key}={}){
  const headers={};
  if(cookie)headers.cookie=cookie;
  if(method!=='GET'&&origin)headers.origin=origin;
  if(body!==undefined)headers['content-type']='application/json';
  if(key)headers['idempotency-key']=key;
  return fetch(server.baseUrl+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
}

async function json(response,status=200){
  const result=await response;
  const data=await result.json();
  assert.equal(result.status,status,JSON.stringify(data));
  return data;
}

async function login(server,id){
  const demo=id==='demo';
  const response=await request(server,'/api/auth/login',{method:'POST',body:{
    identifier:demo?'publisher@mijie.demo':`${id}@example.test`,password:demo?'Demo123456':password
  }});
  assert.equal(response.status,200);
  return response.headers.getSetCookie().find(value=>value.startsWith('mijie_session=')).split(';',1)[0];
}

test('article likes and bookmarks are idempotent, viewer-specific and persisted by article and user',async t=>{
  const server=await startTestServer({businessFixture:businessFixture(),contentFixture:contentFixture()});
  t.after(server.stop);
  const [alice,bob]=await Promise.all(['alice','bob'].map(id=>login(server,id)));
  const mutate=(path,method='POST',cookie=alice,id=firstId)=>json(request(server,member(path,id),{method,cookie}));
  const read=cookie=>json(request(server,interactions(),{cookie}));

  assert.deepEqual(await read(),{likeCount:0,bookmarkCount:0,commentCount:0,liked:false,bookmarked:false,comments:[]});
  await Promise.all(Array.from({length:3},()=>mutate('like')));
  const [liked]=ownState(server).articleLikes;
  assert.deepEqual(await mutate('like'),{liked:true,likeCount:1});
  assert.deepEqual(ownState(server).articleLikes,[liked]);
  assert.deepEqual(await mutate('like','POST',bob),{liked:true,likeCount:2});
  assert.deepEqual(await mutate('bookmark'),{bookmarked:true,bookmarkCount:1});
  assert.deepEqual(await mutate('bookmark'),{bookmarked:true,bookmarkCount:1});
  await mutate('bookmark','POST',bob,'second');

  const publicState=await read();
  const bobState=await read(bob);
  assert.equal(publicState.likeCount,2);
  assert.equal(publicState.bookmarkCount,1);
  assert.equal(publicState.liked,false);
  assert.equal(publicState.bookmarked,false);
  assert.equal(bobState.liked,true);
  assert.equal(bobState.bookmarked,false);
  assert.equal((await read(alice)).bookmarked,true);
  assert.deepEqual(await json(request(server,bookmarks+'?limit=1',{cookie:alice})),{articleIds:[firstId],total:1,page:1,pageSize:1});
  await mutate('bookmark','POST',alice,'second');
  const alicePages=await Promise.all([1,2].map(page=>json(request(server,`${bookmarks}?limit=1&page=${page}`,{cookie:alice}))));
  assert.deepEqual(alicePages.map(page=>page.total),[2,2]);
  assert.deepEqual(new Set(alicePages.flatMap(page=>page.articleIds)),new Set([firstId,'second']));
  await mutate('bookmark','DELETE',alice,'second');
  assert.deepEqual((await json(request(server,bookmarks,{cookie:bob}))).articleIds,['second']);
  await json(request(server,bookmarks),401);

  assert.deepEqual(await mutate('like','DELETE'),{liked:false,likeCount:1});
  assert.deepEqual(await mutate('like','DELETE'),{liked:false,likeCount:1});
  assert.deepEqual(await mutate('bookmark','DELETE'),{bookmarked:false,bookmarkCount:0});
  assert.deepEqual(await mutate('bookmark','DELETE'),{bookmarked:false,bookmarkCount:0});
  assert.deepEqual((await json(request(server,bookmarks,{cookie:alice}))).articleIds,[]);
  assert.deepEqual(ownState(server).articleBookmarks.map(row=>row.userId),['bob']);
  assert.deepEqual(ownState(server).articleLikes.map(row=>row.userId),['bob']);
});

test('comments and replies use a two-level public DTO and preserve replies when the root is deleted',async t=>{
  const server=await startTestServer({businessFixture:businessFixture(),contentFixture:contentFixture()});
  t.after(server.stop);
  const [alice,bob,operator,unverified]=await Promise.all(users.map(({id})=>login(server,id)));
  const make=(cookie,body,{id=firstId,status=201,key}={})=>json(request(server,member('comments',id),{method:'POST',cookie,body,key}),status);
  const remove=(commentId,cookie,status=200)=>json(request(server,member(`comments/${commentId}`),{method:'DELETE',cookie}),status);
  const react=(commentId,cookie,method='POST',status=200)=>json(request(server,member(`comments/${commentId}/like`),{method,cookie}),status);
  const discussion=cookie=>json(request(server,interactions(),{cookie}));
  const avatar='/api/public/community/avatars/alice';
  mkdirSync(join(server.paths.dir,'avatars'),{recursive:true});
  writeFileSync(join(server.paths.dir,'avatars','alice.jpg'),readFileSync(new URL('../../src/assets/portal/source-images/granite-speech-04b703ae111c.png',import.meta.url)));
  assert.equal((await request(server,avatar)).status,404);

  const key='local-comment-request-001';
  const body='  例子记号 <样例> 与 ＆ 号  ';
  const {item:root}=await make(alice,{body},{key});
  assert.equal(root.body,body.trim());
  assert.deepEqual(root.author,{id:'alice',name:'Member alice',avatarUrl:avatar+'?v='+encodeURIComponent(at)});
  assert.equal((await request(server,root.author.avatarUrl)).status,200);
  const replay=await make(alice,{body},{key,status:200});
  assert.equal(replay.replayed,true);
  assert.equal(replay.item.id,root.id);
  await make(alice,{body:'Changed wording'},{key,status:409});
  await make(alice,{body:' \n '},{status:400});
  await make(alice,{body:'\u200b'},{status:400});
  await make(alice,{body:'字'.repeat(2001)},{status:400});
  await make(alice,{body:' '.repeat(2000)+'字'},{status:400});
  await make(alice,{body:'Reply to another article',replyToId:root.id},{id:'second',status:404});
  await make(alice,{body:'Unknown parent',replyToId:'missing-comment'},{status:404});

  const {item:child}=await make(bob,{body:'实际回复',replyToId:root.id});
  await make(alice,{body:'One level deeper',replyToId:child.id},{status:400});
  await remove(root.id,bob,403);
  await remove(root.id,unverified,403);
  await json(request(server,member(`comments/${child.id}/like`,'second'),{method:'POST',cookie:alice}),404);
  assert.deepEqual(await react(child.id,alice),{liked:true,likeCount:1});
  assert.deepEqual(await react(child.id,alice),{liked:true,likeCount:1});
  assert.equal(ownState(server).articleCommentLikes.length,1);

  const publicRead=await request(server,interactions());
  assert.match(publicRead.headers.get('cache-control'),/no-store/);
  const publicDiscussion=await json(publicRead);
  assert.equal(publicDiscussion.commentCount,2);
  assert.equal(publicDiscussion.comments[0].replies[0].replyToId,root.id);
  assert.equal(publicDiscussion.comments[0].replies[0].likeCount,1);
  assert.equal(publicDiscussion.comments[0].replies[0].liked,false);
  assert.deepEqual(Object.keys(publicDiscussion.comments[0].author).sort(),['avatarUrl','id','name']);
  assert.doesNotMatch(JSON.stringify(publicDiscussion),/email|phone|password|isAdmin|@example\.test|13800138000/);
  assert.equal((await discussion(alice)).comments[0].canDelete,true);
  assert.equal((await discussion(alice)).comments[0].replies[0].liked,true);
  assert.equal((await discussion(operator)).comments[0].replies[0].canDelete,true);
  assert.deepEqual(await react(child.id,alice,'DELETE'),{liked:false,likeCount:0});
  assert.deepEqual(await react(child.id,alice,'DELETE'),{liked:false,likeCount:0});

  await remove(root.id,operator);
  await remove(root.id,alice);
  await react(root.id,bob,'POST',404);
  await make(bob,{body:'Deleted parent',replyToId:root.id},{status:404});
  await make(alice,{body},{key,status:409});
  const afterRoot=await discussion();
  assert.equal(afterRoot.commentCount,1);
  assert.equal(afterRoot.comments[0].deleted,true);
  assert.equal(afterRoot.comments[0].author,null);
  assert.equal(afterRoot.comments[0].body,null);
  assert.equal(afterRoot.comments[0].replies[0].id,child.id);
  assert.equal((await request(server,avatar)).status,404);
  await remove(child.id,bob);
  assert.deepEqual((await discussion()).comments,[]);
  assert.equal((await discussion()).commentCount,0);
  assert.ok(ownState(server).articleComments.every(row=>row.deleted===true));
});

test('comment publication observes the persisted per-account quota, including deleted comments',async t=>{
  const fixture=businessFixture();
  const madeAt=new Date().toISOString();
  fixture.articleComments=Array.from({length:20},(_,index)=>({
    id:`recent-${index}`,articleId:firstId,authorId:'alice',body:'Earlier comment',
    replyToId:null,createdAt:madeAt,deleted:true
  }));
  const server=await startTestServer({businessFixture:fixture,contentFixture:contentFixture()});
  t.after(server.stop);
  const [alice,bob]=await Promise.all(['alice','bob'].map(id=>login(server,id)));
  const publish=cookie=>request(server,member('comments'),{method:'POST',cookie,body:{body:'New comment'}});
  await json(publish(alice),429);
  await json(publish(bob),201);
  assert.equal((await json(request(server,interactions()))).commentCount,1);
});

test('article writes require same-origin real accounts and a current public article',async t=>{
  const server=await startTestServer({businessFixture:businessFixture(),contentFixture:contentFixture()});
  t.after(server.stop);
  const [alice,demo]=await Promise.all(['alice','demo'].map(id=>login(server,id)));
  const initial=readFileSync(server.paths.business,'utf8');
  await json(request(server,member('like'),{method:'POST'}),401);
  await json(request(server,member('like'),{method:'POST',cookie:alice,origin:null}),403);
  await json(request(server,member('bookmark'),{method:'POST',cookie:alice,origin:'https://example.test'}),403);
  await json(request(server,member('bookmark'),{method:'POST',cookie:demo}),403);
  await json(request(server,member('comments'),{method:'POST',cookie:demo,body:{body:'Demo comment'}}),403);
  await json(request(server,member('comments'),{method:'POST',cookie:alice}),415);
  await json(request(server,member('comments'),{method:'POST',cookie:alice,body:{body:'字'.repeat(6000)}}),413);
  assert.equal((await request(server,member('like'),{method:'PUT',cookie:alice})).headers.get('allow'),'POST, DELETE');
  for(const id of ['withdrawn','private','future','demo','missing']){
    await json(request(server,interactions(id)),404);
    await json(request(server,member('like',id),{method:'POST',cookie:alice}),404);
  }
  assert.equal(readFileSync(server.paths.business,'utf8'),initial);
  await json(request(server,interactions()));
  writeFileSync(server.paths.content,'unreadable news cache');
  await json(request(server,interactions()),503);
  await json(request(server,member('like'),{method:'POST',cookie:alice}),503);
  assert.equal(readFileSync(server.paths.business,'utf8'),initial);
});

test('feed exposes lightweight likes only for news and stays readable during a business store failure',async t=>{
  const server=await startTestServer({businessFixture:businessFixture(),contentFixture:contentFixture()});
  t.after(server.stop);
  const [alice,bob]=await Promise.all(['alice','bob'].map(id=>login(server,id)));
  const list=async cookie=>(await json(request(server,feed,{cookie}))).items.find(item=>item.id===firstId);
  assert.equal((await list()).likeCount,0);
  await json(request(server,member('like'),{method:'POST',cookie:alice}));
  assert.equal((await list()).likeCount,1);
  assert.equal(Object.hasOwn(await list(),'liked'),false);
  assert.equal((await list(alice)).liked,true);
  assert.equal((await list(bob)).liked,false);

  const section='/api/public/application-search?presentation=section&section=industry';
  const applicationItems=(await json(request(server,section,{cookie:alice}))).items;
  assert.ok(applicationItems.length>0);
  assert.ok(applicationItems.every(item=>!Object.hasOwn(item,'likeCount')&&!Object.hasOwn(item,'liked')));
  writeFileSync(server.paths.business,'unreadable private store');
  assert.equal((await list()).likeCount,0);
});

test('feed suppresses existing article likes after the article becomes private or its visibility cannot be read',async t=>{
  const fixture=contentFixture();
  const server=await startTestServer({production:true,businessFixture:businessFixture(),contentFixture:fixture});
  t.after(server.stop);
  const [alice,bob]=await Promise.all(['alice','bob'].map(id=>login(server,id)));
  const feedArticle=async cookie=>(await json(request(server,feed,{cookie}))).items.find(item=>item.id===firstId);
  await Promise.all([alice,bob].map(cookie=>json(request(server,member('like'),{method:'POST',cookie}))));
  assert.equal((await feedArticle(alice)).likeCount,2);
  assert.equal((await feedArticle(alice)).liked,true);

  fixture.news.find(row=>row.id===firstId).visibility='private';
  writeFileSync(server.paths.content,JSON.stringify(fixture));
  await json(request(server,interactions(),{cookie:alice}),404);
  for(const cookie of [undefined,alice]){
    const row=await feedArticle(cookie);
    assert.equal(row.likeCount,0);
    assert.equal(Object.hasOwn(row,'liked'),false);
  }
  assert.equal(ownState(server).articleLikes.length,2);

  fixture.news.find(row=>row.id===firstId).visibility='public';
  writeFileSync(server.paths.content,JSON.stringify(fixture));
  assert.equal((await feedArticle(alice)).likeCount,2);
  writeFileSync(server.paths.content,'unreadable news cache');
  await json(request(server,interactions(),{cookie:alice}),503);
  const stale=await feedArticle(alice);
  assert.equal(stale.likeCount,0);
  assert.equal(Object.hasOwn(stale,'liked'),false);
});

test('a member can remove only their own withdrawn or vanished bookmarks without seeing the total',async t=>{
  const fixture=contentFixture();
  const server=await startTestServer({production:true,businessFixture:businessFixture(),contentFixture:fixture});
  t.after(server.stop);
  const [alice,bob]=await Promise.all(['alice','bob'].map(id=>login(server,id)));
  const write=(id,method,cookie,status=200)=>json(request(server,member('bookmark',id),{method,cookie}),status);
  const own=cookie=>json(request(server,bookmarks,{cookie}));
  await write(firstId,'POST',alice);
  await write(firstId,'POST',bob);
  await write('second','POST',alice);

  fixture.news.find(row=>row.id===firstId).published=false;
  fixture.news=fixture.news.filter(row=>row.id!=='second');
  writeFileSync(server.paths.content,JSON.stringify(fixture));
  assert.deepEqual(new Set((await own(alice)).articleIds),new Set([firstId,'second']));
  for(const id of [firstId,'second']){
    await json(request(server,interactions(id)),404);
    await write(id,'POST',alice,404);
    await write(id,'DELETE',undefined,401);
    await json(request(server,member('bookmark',id),{method:'DELETE',cookie:alice,origin:null}),403);
    assert.deepEqual(await write(id,'DELETE',alice),{bookmarked:false,bookmarkCount:0});
    assert.deepEqual(await write(id,'DELETE',alice),{bookmarked:false,bookmarkCount:0});
  }
  assert.deepEqual((await own(alice)).articleIds,[]);
  assert.deepEqual((await own(bob)).articleIds,[firstId]);
  assert.deepEqual(ownState(server).articleBookmarks.map(row=>[row.articleId,row.userId]),[[firstId,'bob']]);
  assert.deepEqual(new Set(ownState(server).articleBookmarkRemovals.map(row=>row.articleId)),new Set([firstId,'second']));
  assert.ok(ownState(server).articleBookmarkRemovals.every(row=>row.userId==='alice'));

  fixture.news.find(row=>row.id===firstId).published=true;
  writeFileSync(server.paths.content,JSON.stringify(fixture));
  assert.equal((await json(request(server,interactions()))).bookmarkCount,1);
  assert.deepEqual(await json(request(server,member('bookmark')+'?legacy=1',{method:'POST',cookie:alice})),
    {bookmarked:false,bookmarkCount:1});
});

test('a stale device cannot restore a durably removed bookmark and an explicit re-add still works',async t=>{
  const content=contentFixture();
  const server=await startTestServer({production:true,businessFixture:businessFixture(),contentFixture:content});
  t.after(server.stop);
  const [alice,aliceDevice,bob]=await Promise.all(['alice','alice','bob'].map(id=>login(server,id)));
  const path=member('bookmark');
  const importBookmark=(host,cookie)=>json(request(host,path+'?legacy=1',{method:'POST',cookie}));
  const setBookmark=(host,cookie,method)=>json(request(host,path,{method,cookie}));
  assert.deepEqual(await importBookmark(server,aliceDevice),{bookmarked:true,bookmarkCount:1});
  assert.deepEqual(await importBookmark(server,alice),{bookmarked:true,bookmarkCount:1});
  await importBookmark(server,bob);
  assert.deepEqual(await setBookmark(server,alice,'DELETE'),{bookmarked:false,bookmarkCount:1});
  assert.deepEqual(await importBookmark(server,aliceDevice),{bookmarked:false,bookmarkCount:1});
  const persisted=ownState(server);
  assert.deepEqual(persisted.articleBookmarkRemovals.map(row=>[row.articleId,row.userId]),[[firstId,'alice']]);

  const restarted=await startTestServer({production:true,businessFixture:persisted,contentFixture:content});
  t.after(restarted.stop);
  const restartedSession=await login(restarted,'alice');
  assert.deepEqual(await importBookmark(restarted,restartedSession),{bookmarked:false,bookmarkCount:1});
  assert.deepEqual((await json(request(restarted,bookmarks,{cookie:restartedSession}))).articleIds,[]);
  assert.deepEqual(await setBookmark(restarted,restartedSession,'POST'),{bookmarked:true,bookmarkCount:2});
  assert.deepEqual(await importBookmark(restarted,restartedSession),{bookmarked:true,bookmarkCount:2});
  assert.equal(Object.hasOwn(ownState(restarted).articleBookmarks.find(row=>row.userId==='alice'),'legacy'),false);
  assert.deepEqual(await setBookmark(restarted,restartedSession,'DELETE'),{bookmarked:false,bookmarkCount:1});
  assert.deepEqual(await importBookmark(restarted,restartedSession),{bookmarked:false,bookmarkCount:1});
  assert.deepEqual(ownState(restarted).articleBookmarkRemovals,persisted.articleBookmarkRemovals);
  const view=await json(request(restarted,interactions(),{cookie:restartedSession}));
  assert.equal(view.bookmarked,false);
  assert.equal(view.bookmarkCount,1);
  assert.equal(Object.hasOwn(view,'articleBookmarkRemovals'),false);
});

test('legacy import keeps existing write protections and a public removal prevails in either request order',async t=>{
  const server=await startTestServer({businessFixture:businessFixture(),contentFixture:contentFixture()});
  t.after(server.stop);
  const [alice,demo]=await Promise.all(['alice','demo'].map(id=>login(server,id)));
  const change=(id,method,query='',cookie=alice,origin=server.baseUrl)=>request(server,member('bookmark',id)+query,{method,cookie,origin});
  const before=readFileSync(server.paths.business,'utf8');
  await json(request(server,member('bookmark')+'?legacy=1',{method:'POST'}),401);
  await json(change(firstId,'POST','?legacy=1',demo),403);
  await json(change(firstId,'POST','?legacy=1',alice,null),403);
  for(const query of ['?legacy=','?legacy=0','?legacy=1&legacy=1','?legacy=1&unused=1','?unused=1']){
    await json(change(firstId,'POST',query),400);
  }
  await json(change(firstId,'DELETE','?legacy=1'),400);
  for(const id of ['not-an-article','withdrawn','private']){
    await json(change(id,'POST','?legacy=1'),404);
    assert.deepEqual(await json(change(id,'DELETE')),{bookmarked:false,bookmarkCount:0});
  }
  assert.equal(readFileSync(server.paths.business,'utf8'),before);

  // A pending import and a removal can reach the server in either order.
  await Promise.all([json(change(firstId,'POST','?legacy=1')),json(change(firstId,'DELETE'))]);
  await Promise.all([json(change('second','DELETE')),json(change('second','POST','?legacy=1'))]);
  for(const id of [firstId,'second']){
    assert.deepEqual(await json(change(id,'POST','?legacy=1')),{bookmarked:false,bookmarkCount:0});
    assert.equal((await json(request(server,interactions(id),{cookie:alice}))).bookmarked,false);
  }
  assert.equal(ownState(server).articleBookmarkRemovals.length,2);
  assert.deepEqual((await json(request(server,bookmarks,{cookie:alice}))).articleIds,[]);
});

test('snapshot merge initializes article collections without dropping concurrent rows and deduplicates by pair',()=>{
  const one={id:'alternate-id',articleId:'article',userId:'alice',createdAt:at};
  const two={id:'article:bob',articleId:'article',userId:'bob',createdAt:at};
  const duplicate={...one,id:'article:alice'};
  const reply={id:'comment',articleId:'article',authorId:'alice',body:'Sample comment',replyToId:null,createdAt:at,deleted:false};
  const reaction={id:'comment:alice',commentId:'comment',userId:'alice',createdAt:at};
  const base={users:[]};
  const current={...base,articleLikes:[one],articleBookmarks:[one],articleComments:[reply],articleCommentLikes:[reaction]};
  const local={...base,articleLikes:[duplicate,two],articleBookmarks:[duplicate,two],
    articleComments:[{...reply,id:'different-comment'}],articleCommentLikes:[{...reaction,id:'alternative-comment:alice'}]};
  const result=mergeSnapshotChanges(base,local,current);
  assert.deepEqual(result.articleLikes,[one,two]);
  assert.deepEqual(result.articleBookmarks,[one,two]);
  assert.deepEqual(result.articleComments,[reply,{...reply,id:'different-comment'}]);
  assert.deepEqual(result.articleCommentLikes,[reaction]);
  assert.deepEqual(mergeSnapshotChanges(result,{...result,articleLikes:[two]},{...result,articleLikes:[duplicate,two]}).articleLikes,[two]);
  assert.deepEqual(mergeSnapshotChanges(result,{...result,articleComments:[{...reply,deleted:true}]},result).articleComments,[{...reply,deleted:true}]);
});

test('snapshot merge preserves removal barriers and rejects stale legacy rows in either merge order',()=>{
  const removal={id:'article:alice',articleId:'article',userId:'alice',createdAt:at};
  const imported={...removal,legacy:true};
  const explicit={...removal,createdAt:'2025-10-26T00:00:00Z'};
  const otherImport={...imported,id:'article:bob',userId:'bob'};
  const old={users:[]};
  const importing={...old,articleBookmarks:[imported,otherImport]};
  const removing={...old,articleBookmarkRemovals:[removal]};
  for(const [local,current] of [[importing,removing],[removing,importing]]){
    const result=mergeSnapshotChanges(old,local,current);
    assert.deepEqual(result.articleBookmarkRemovals,[removal]);
    assert.deepEqual(result.articleBookmarks,[otherImport]);
  }
  const readded={...removing,articleBookmarks:[explicit]};
  assert.deepEqual(mergeSnapshotChanges(old,importing,readded).articleBookmarks,[explicit,otherImport]);
  assert.deepEqual(mergeSnapshotChanges(old,readded,importing).articleBookmarks,[explicit,otherImport]);
  assert.deepEqual(mergeSnapshotChanges(old,removing,{...old,articleBookmarkRemovals:[{...removal,id:'earlier-removal'}]})
    .articleBookmarkRemovals.map(row=>row.id),['earlier-removal']);
});
