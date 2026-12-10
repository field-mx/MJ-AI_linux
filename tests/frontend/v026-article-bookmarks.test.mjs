import assert from 'node:assert/strict';
import test from 'node:test';
import {listArticleBookmarks,loadArticleInteractions,setArticleBookmark} from '../../src/modules/article-bookmarks.js';

test('old article favorites import through the cancellation-aware endpoint',async t=>{
 const user={id:'member'},other={id:'other'},article='old-article';
 const key='mijie.articleFavorites.member.v1',otherKey='mijie.articleFavorites.other.v1';
 const bookmark='/api/me/news/'+article+'/bookmark';
 const interactions={comments:[],bookmarked:false,bookmarkCount:0};
 const storage=new Map();
 const previousStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)
 }});
 t.after(()=>{
  if(previousStorage)Object.defineProperty(globalThis,'localStorage',previousStorage);
  else Reflect.deleteProperty(globalThis,'localStorage');
 });
 const stored=(keyname=key)=>JSON.parse(storage.get(keyname));
 const seed=()=>{storage.set(key,JSON.stringify([article]));storage.set(otherKey,JSON.stringify(['unrelated']));};
 let signedIn=user,mode='cancelled',bookmarked=false,abort=null;
 const calls=[];
 t.mock.method(globalThis,'fetch',async (path,{method='GET'}={})=>{
  calls.push([method,path]);
  if(path==='/api/auth/me')return Response.json({user:signedIn});
  if(path==='/api/public/news/'+article+'/interactions')return Response.json({...interactions,bookmarked,bookmarkCount:Number(bookmarked)});
  if(path.startsWith('/api/me/news/bookmarks?')){
   const articleIds=bookmarked?[article]:[];
   return Response.json({articleIds,total:articleIds.length,page:1,pageSize:30});
  }
  if(path===bookmark&&method==='POST'){bookmarked=true;return Response.json({bookmarked,bookmarkCount:1});}
  assert.equal(path,bookmark+'?legacy=1');
  assert.equal(method,'POST');
  if(mode==='temporary')return Response.json({error:'稍后重试'},{status:503});
  if(mode==='missing')return Response.json({error:'资讯已下架'},{status:404});
  if(mode==='aborted')abort.abort();
  if(mode==='accepted')bookmarked=true;
  return Response.json({bookmarked,bookmarkCount:Number(bookmarked)});
 });

 seed();
 assert.deepEqual(await loadArticleInteractions(article,user),interactions);
 assert.deepEqual(stored(),[]);
 assert.deepEqual(stored(otherKey),['unrelated']);
 assert.ok(calls.some(([method,path])=>method==='POST'&&path===bookmark+'?legacy=1'));
 assert.ok(!calls.some(([method,path])=>method==='POST'&&path===bookmark));

 seed();
 assert.deepEqual(await listArticleBookmarks(user),{ids:[],total:0,migrationPending:false});
 assert.deepEqual(stored(),[]);
 assert.deepEqual(await setArticleBookmark(user,article,true),{bookmarked:true,bookmarkCount:1});
 assert.deepEqual(calls.at(-1),['POST',bookmark]);

 seed();bookmarked=false;mode='accepted';
 assert.deepEqual(await listArticleBookmarks(user),{ids:[article],total:1,migrationPending:false});
 assert.deepEqual(stored(),[]);

 seed();bookmarked=false;mode='temporary';
 assert.deepEqual(await loadArticleInteractions(article,user),interactions);
 assert.deepEqual(await listArticleBookmarks(user),{ids:[],total:0,migrationPending:true});
 assert.deepEqual(stored(),[article]);

 seed();mode='missing';
 assert.deepEqual(await listArticleBookmarks(user),{ids:[],total:0,migrationPending:false});
 assert.deepEqual(stored(),[]);

 seed();mode='aborted';abort=new AbortController();
 await assert.rejects(loadArticleInteractions(article,user,abort.signal),{name:'AbortError'});
 assert.deepEqual(stored(),[article]);

 seed();signedIn=other;
 const before=calls.length;
 assert.deepEqual(await listArticleBookmarks(user),{ids:[],total:0,migrationPending:true,readFailed:true});
 assert.deepEqual(calls.slice(before),[['GET','/api/auth/me']]);
 assert.deepEqual(stored(),[article]);
 assert.deepEqual(stored(otherKey),['unrelated']);
});
