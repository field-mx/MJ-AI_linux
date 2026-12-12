import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {startTestServer} from '../helpers/test-server.mjs';
import {createEasyWriteStore} from '../../server/storage/easywrite-store.mjs';

const at = '2026-12-12T00:00:00Z';
const password = 'LocalDiscussion1234!';
const accounts = ['creator','reader','admin','guest'].map(id => ({
  id, name:id, email:id + '@example.test', emailVerifiedAt:at, avatarAt:at,
  isAdmin:id === 'admin', passwordSalt:id, passwordHash:scryptSync(password,id,64).toString('hex')
}));
const works = Array.from({length:8}, (_,i) => ({
  id:'w'+i, workCode:'MJ:2612.0000'+i, type:'app', category:'research', title:'作品 '+i,
  authorId:'creator', status:i === 0 ? 'draft' : 'published', updatedAt:at,
  ...(i === 1 ? {visibility:'private'} : i === 2 ? {deletedAt:at} : {})
}));
const fixture = {
  users:accounts, sellers:[], demands:[], rooms:[], messages:[], orders:[], portfolios:[],
  creatorWorks:works, creatorProfiles:[{userId:'creator', schoolId:'tsinghua', bannerImageUrl:'preset:ocean',
    skills:['数学'], domains:['视觉'], bio:'甲\n乙', links:[
      {url:'javascript:invalid',label:'私密'}, {url:'https://example.test/',label:'主页'}
    ]}]
};
const root = '/api/public/works/';
const easy = root + 'easywrite/comments';
const ordinary = root + 'w3/comments';
const code = root + 'MJ%3A2612.00003/comments';

async function setup(t) {
  const server = await startTestServer({businessFixture:fixture});
  t.after(server.stop);
  const cookies = {};
  const request = async (path, method='GET', as, data, origin=server.baseUrl) => {
    const res = await fetch(server.baseUrl + path, {method,
      headers:{origin, 'content-type':'application/json', cookie:cookies[as] || ''},
      body:data === undefined ? undefined : JSON.stringify(data)});
    return res;
  };
  const json = async (path, method, as, data, status=200, origin) => {
    const res = await request(path,method,as,data,origin);
    const result = await res.json();
    assert.equal(res.status,status,path+' '+JSON.stringify(result.error));
    assert.doesNotMatch(JSON.stringify(result), /"(email|phone|passwordHash|passwordSalt|isAdmin)":/);
    return result;
  };
  async function login(id,credentials = {email:id+'@example.test',password}) {
    const res = await request('/api/auth/login','POST',null,credentials);
    assert.equal(res.status,200);
    cookies[id] = res.headers.getSetCookie().map(row => row.split(';')[0]).join('; ');
  }
  function bind() {
    const db = createEasyWriteStore(join(server.paths.dir,'easywrite.sqlite'));
    try { db.bindAuthor('creator'); } finally { db.close(); }
  }
  return {json,login,bind,request,paths:server.paths};
}

test('creator cards agree on identity, school, counts, HTTPS links and four public siblings', async t => {
  const {json,bind} = await setup(t);
  assert.equal((await json(root+'w3')).author.stats.worksCount,5);
  bind();
  const author = (await json('/api/easywrite')).author;
  const regular = (await json(root+'w3')).author;
  for (const card of [author,regular]) {
    assert.equal(card.bannerTheme,'ocean');
    assert.equal(card.schoolEmblemUrl,'/assets/schools/tsinghua.png');
    assert.deepEqual(card.links,[{label:'主页',url:'https://example.test/'}]);
    assert.deepEqual(card.stats,{followingCount:0,followersCount:0,likesAndFavoritesCount:0,worksCount:6});
    assert.equal(card.otherWorks.length,4);
    for (const sibling of card.otherWorks) {
      assert.deepEqual(Object.keys(sibling).sort(),['category','id','starsCount','title','type','workCode']);
      assert.doesNotMatch(sibling.id,/^w[012]$/);
    }
  }
  assert.ok(regular.otherWorks.every(item => item.id !== 'w3'));
  assert.deepEqual({...regular,otherWorks:[]},{...author,otherWorks:[]});
});

test('aliases, permissions, nested replies, ranking, idempotent likes and pruning across works', async t => {
  const {json,login,bind,paths,request} = await setup(t);
  bind();
  await Promise.all(['reader','creator','admin','guest'].map(id => login(id)));
  for (const key of ['w0','w1','w2','w0-missing']) await json(root+key+'/comments','GET',null,undefined,404);
  assert.deepEqual(await json(easy),{workId:'easywrite',sort:'hot',viewer:null,items:[],total:0});
  await json(ordinary,'POST',null,{body:'登录'},401);
  await json(ordinary,'POST','reader',{body:'跨域'},403,'https://other.test');
  await json(easy+'?sort=none','GET',null,undefined,400);
  for (const data of [{body:'   '},{body:'文'.repeat(1001)},{body:'测试',authorId:'creator'},{body:2}]) {
    await json(ordinary,'POST','reader',data,400);
  }
  const avatar = '/api/public/community/avatars/reader?v=1';
  mkdirSync(join(paths.dir,'avatars'),{recursive:true});
  writeFileSync(join(paths.dir,'avatars/reader.jpg'),Buffer.from([255,216,255,217]));
  assert.equal((await request(avatar)).status,404);
  assert.equal((await request(avatar,'GET','reader')).status,200);
  const add = async (path,as,body,parentId) => (await json(path,'POST',as,{body,parentId},201)).comment;
  const first = await add(code,'reader','留言');
  assert.equal(first.workId,'w3');
  assert.equal(first.rootId,first.id);
  assert.equal((await request(avatar)).status,200);
  await json(easy,'POST','reader',{body:'错误父级',parentId:first.id},404);
  const reply = await add(ordinary,'creator','回复',first.id);
  const leaf = await add(code,'reader','多层回复',reply.id);
  const branch = await add(code,'guest','并列',first.id);
  assert.equal(reply.isWorkAuthor,true);
  assert.equal(leaf.replyToAuthor.id,'creator');
  assert.equal(leaf.rootId,first.id);
  assert.deepEqual(Object.keys(leaf.author).sort(),['avatarUrl','id','name']);
  const newest = await add(ordinary,'guest','新评论');
  assert.equal((await json(code+'?sort=newest')).items[0].id,newest.id);
  const tree = await json(ordinary,'GET','reader');
  assert.equal(tree.items[0].replyCount,3);
  assert.deepEqual(tree.items[0].replies.map(c=>c.id),[reply.id,branch.id]);
  assert.equal(tree.items[0].replies[0].replies[0].id,leaf.id);
  assert.equal(tree.viewer.id,'reader');
  const like = ordinary+'/'+newest.id+'/like';
  await json(like,'POST','reader',undefined,403,'https://other.test');
  for (let k=0;k<2;k++) assert.deepEqual(await json(like,'POST','reader'),{liked:true,likeCount:1});
  assert.equal((await json(code,'GET','reader')).items[0].liked,true);
  assert.equal((await json(code)).items[0].liked,false);
  for (let k=0;k<2;k++) assert.deepEqual(await json(like,'DELETE','reader'),{liked:false,likeCount:0});
  const drop = (item,as,status=200) => json(ordinary+'/'+item.id,'DELETE',as,undefined,status);
  await drop(first,'guest',403);
  await json(ordinary+'/'+first.id,'DELETE','reader',undefined,403,'https://other.test');
  assert.equal((await drop(first,'creator')).total,4);
  await json(ordinary+'/'+first.id+'/like','POST','reader',undefined,404);
  await json(code,'POST','creator',{parentId:first.id,body:'已删除'},404);
  const hidden = (await json(code)).items[0];
  assert.ok(hidden.deletedAt);
  assert.equal(hidden.author,null);
  assert.equal(hidden.body,'');
  assert.equal(hidden.replies[0].replyToAuthor,null);
  await drop(reply,'admin');
  await drop(branch,'guest');
  assert.equal((await drop(leaf,'reader')).total,1);
  assert.equal((await request(avatar)).status,404);
  assert.deepEqual((await json(code)).items.map(node=>node.id),[newest.id]);
  const builtin = await add(easy,'creator','手写');
  assert.ok(builtin.isWorkAuthor);
  await json(easy+'/'+builtin.id,'DELETE','creator');
  assert.equal(JSON.parse(readFileSync(paths.business)).workComments.length,1);
});

test('demo sessions cannot post or react and active accounts share a bounded posting quota', async t => {
  const {login,request,json} = await setup(t);
  await login('demo',{email:'publisher@mijie.demo',password:'Demo123456'});
  await json(easy,'POST','demo',{body:'测试'},403);
  await login('reader');
  const {comment} = await json(ordinary,'POST','reader',{body:'文'.repeat(1000)},201);
  await json(ordinary+'/'+comment.id+'/like','POST','demo',undefined,403);
  await json(ordinary+'/'+comment.id,'DELETE','demo',undefined,403);
  for (let i=1;i<30;i++) await json(easy,'POST','reader',{body:'评论'+i},201);
  const response = await request(ordinary,'POST','reader',{body:'限流测试'});
  assert.equal(response.status,429);
  assert.ok(Number(response.headers.get('retry-after')) > 0);
});
