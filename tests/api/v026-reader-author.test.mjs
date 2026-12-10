import assert from 'node:assert/strict';
import test from 'node:test';
import {startTestServer} from '../helpers/test-server.mjs';

test('article author lookup projects only a public author ID from a visible article',async t=>{
 const users=[
  {id:'author',name:'公开作者',email:'author@example.test'},
  {id:'private',name:'私密账户',email:'private@example.test',visibility:'private'},
  {id:'disabled',name:'已停用账户',email:'disabled@example.test',disabledAt:'2026-01-01'},
  {id:'demo-author',name:'演示作者',email:'demo@example.test',isDemo:true},
 ];
 const article=(id,authorUser,options={})=>({id,sourceId:'fixture',authorUser,displayTitle:'文章 '+id,canonicalUrl:'https://example.test/'+id,published:true,...options});
 const server=await startTestServer({
  businessFixture:{users,sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[]},
  contentFixture:{contentSchemaVersion:1,sources:[],models:[],priceOffers:[],rankings:[],industries:[],applications:[],news:[
   article('public',{id:'author',name:'草稿标记',email:'hidden@example.test',phone:'hidden'}),
   article('private',{id:'private'}),article('disabled',{id:'disabled'}),article('demo-author',{id:'demo-author'}),
   article('unlinked',{name:'公开作者'}),
   article('hidden-article',{id:'author'},{moderationHidden:true}),
   article('withdrawn',{id:'author'},{published:false})
  ]}
 });
 t.after(server.stop);
 const fetchRef=(id,extra='&include=author')=>fetch(server.baseUrl+'/api/public/references?kind=article&id='+id+extra);
 const visible=await fetchRef('public'),payload=await visible.json();
 assert.equal(visible.status,200);
 assert.equal(payload.authorId,'author');
 assert.deepEqual(Object.keys(payload).sort(),['authorId','item']);
 assert.doesNotMatch(JSON.stringify(payload),/hidden|草稿标记|authorUser|email|phone/);
 for(const id of ['private','disabled','demo-author','unlinked','hidden-article']){
  const response=await fetchRef(id);
  assert.equal(response.status,200);
  assert.equal((await response.json()).authorId,null);
 }
 assert.equal((await fetchRef('withdrawn')).status,404);
 assert.equal((await fetchRef('public','&include=unexpected')).status,400);
 assert.equal(Object.hasOwn(await (await fetchRef('public','')).json(),'authorId'),false);
});
