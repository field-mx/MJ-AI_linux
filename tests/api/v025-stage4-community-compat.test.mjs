import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {newCommunityDraft, prepareCommunityEditorPublication} from '../../src/modules/community-drafts.js';

const password = 'Stage4-Test-2026!';
const at = '2026-12-09T10:00:00Z';
const postId = 'stage4_compat_public';
const user = id => ({id, name:id, email:id+'@example.test', role:'member',
  passwordSalt:id, passwordHash:scryptSync(password,id,64).toString('hex'), createdAt:at});
const post = (id,authorId,visibility='public') => ({id,authorId,title:'社区讨论',body:'验证公开社区关注和资料引用',topic:'general',
  status:'published',visibility,version:1,publishedAt:at,updatedAt:at,imageIds:[]});
const fixture = () => ({
  users:['reader','author','other','private-author'].map(user),
  sellers:[],rooms:[],messages:[],orders:[],portfolios:[],
  demands:[{id:'public-source',buyerId:'author',title:'验证反馈的公开任务',visibility:'public',status:'matching'}],
  communityPosts:[post(postId,'author'),post('other_post','other'),post('priv_post','private-author','private')],
  communityFollows:[
    {id:'reader:author',actorId:'reader',targetId:'author'},
    {id:'other:author',actorId:'other',targetId:'author'}
  ],
  follows:[{id:'reader:private-author',followerId:'reader',targetUserId:'private-author',createdAt:at}]
});

function request(server,path,{method='GET',cookie,body,origin=server.baseUrl}={}) {
  return fetch(server.baseUrl+path,{method,headers:{
    ...(cookie?{cookie}:{}),...(method==='GET'?{}:{origin}),
    ...(body===undefined?{}:{'content-type':'application/json'})
  },...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function login(server,id) {
  const response=await request(server,'/api/auth/login',{method:'POST',body:{identifier:id+'@example.test',password}});
  assert.equal(response.status,200);
  return response.headers.getSetCookie().map(value=>value.split(';',1)[0]).join('; ');
}
async function setup(t) {
  const server=await startTestServer({businessFixture:fixture()});
  t.after(server.stop);
  const cookie=await login(server,'reader');
  const body=async (path,options={},status=200)=>{
    const response=await request(server,path,{cookie,...options});
    assert.equal(response.status,status,await response.clone().text());
    return response.json();
  };
  return {server,body};
}

test('旧关注点亮新社区，两个端点可幂等撤销当前账号的同一公开作者关系',async t=>{
  const {server,body}=await setup(t);
  const old='/api/me/community/follows',modern='/api/me/follows/author';
  const discussion='/api/public/community/posts/'+postId+'/discussion';
  const items=[{id:'author',name:'author',avatarUrl:null}];
  const oldPut=(id,following)=>body(old+'/'+id,{method:'PUT',body:{following}});
  assert.deepEqual(await body(old),{items,limit:100});
  assert.equal((await body(discussion)).item.author.following,true);
  assert.equal((await body(discussion,{cookie:null})).item.author.following,false);
  await body(modern,{method:'DELETE',origin:'https://elsewhere.example'},403);
  assert.equal((await body(discussion)).item.author.following,true);
  for(let i=0;i<2;i++)assert.equal((await body(modern,{method:'DELETE'})).following,false);
  assert.deepEqual(await body(old),{items:[],limit:100});
  assert.equal((await body(discussion)).item.author.following,false);
  assert.equal((await body(discussion,{cookie:await login(server,'other')})).item.author.following,true);
  assert.equal((await body(modern,{method:'POST'})).following,true);
  assert.deepEqual(await body(old),{items,limit:100});
  assert.deepEqual(await oldPut('author',false),{following:false});
  assert.equal((await body(discussion)).item.author.following,false);
  assert.deepEqual(await oldPut('author',true),{following:true});
  assert.equal((await body(discussion)).item.author.following,true);
  assert.deepEqual(await oldPut('private-author',false),{following:false});
  const data=JSON.parse(readFileSync(server.paths.business,'utf8'));
  assert.equal(data.follows.some(row=>row.id==='reader:private-author'),true);
  assert.equal(data.communityFollows.some(row=>row.id==='other:author'),true);
});

test('明确带入的资料可公开，撤回的资料由服务端拒绝，普通旧稿残留可直接发',async t=>{
  const {body}=await setup(t);
  const publicRef={kind:'task',id:'public-source'};
  const staleRef={kind:'task',id:'missing-source'};
  const draft={...newCommunityDraft('reader','stage4_selected_post'),title:'带入资料',body:'保留明确选择',references:[staleRef]};
  const submit=(current,status=200)=>body('/api/me/community/posts/'+current.id,
    {method:'PUT',body:prepareCommunityEditorPublication(current).payload},status);
  const published=id=>body('/api/public/community/posts/'+id);
  const blocked=await submit({...draft,selectedReferences:[staleRef]},409);
  assert.match(blocked.error,/引用资料已撤回或不可公开/);
  await body('/api/public/community/posts/'+draft.id,{},404);
  await submit({...draft,selectedReferences:[publicRef]});
  assert.deepEqual((await published(draft.id)).item.references,[publicRef]);
  const legacy={...draft,id:'stage4_legacy_draft'};
  await submit(legacy);
  assert.deepEqual((await published(legacy.id)).item.references,[]);
});
