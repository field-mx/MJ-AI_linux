import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,scryptSync} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';

const at='2025-10-25T00:00:00Z', password='TestImages42!';
const users=['owner','visitor'].map(id=>({id,name:id,email:id+'@example.test',passwordSalt:id,
  passwordHash:scryptSync(password,id,64).toString('hex')}));
const post={id:'post',authorId:'owner',title:'社区讨论',body:'示例正文',topic:'practice',version:1,
  status:'published',visibility:'public',publishedAt:at,updatedAt:at};
const news={id:'news',displayTitle:'资讯',sourceId:'source',canonicalUrl:'https://example.test/article',
  published:true,publishedAt:at,dataMode:'live_cache'};
const gif=Buffer.from('47494638396101000100800000000000ffffff2c00000000010001000002024401003b','hex').toString('base64');
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const upload='/api/me/community/comment-images',media=id=>'/api/public/community/media/'+id;
const forum='/api/me/community/posts/post/replies',article='/api/me/news/news/comments';

test('comment media stay private until linked and visibility follows each article, reply and deletion',async t=>{
 const contentFixture={contentSchemaVersion:1,news:[news],sources:[],models:[],priceOffers:[],rankings:[],industries:[],applications:[]};
 const server=await startTestServer({businessFixture:{users,sellers:[],demands:[],rooms:[],messages:[],orders:[],
  portfolios:[],communityPosts:[post]},contentFixture});
 t.after(server.stop);
 const cookies={};
 async function api(path,status,body,{user='owner',method=body?'POST':'GET',key,origin=server.baseUrl}={}){
  const r=await fetch(server.baseUrl+path,{method,headers:{origin,cookie:cookies[user]||'','content-type':'application/json',
    ...(key?{'idempotency-key':key}:{})},body:JSON.stringify(body)});
  if(r.status!==status)assert.fail(path+' expected '+status+', got '+r.status+' '+(await r.text()).slice(0,190));
  return r;
 }
 for(const user of users){
  const res=await api('/api/auth/login',200,{identifier:user.email,password},{user:''});
  cookies[user.id]=res.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 }
 const imageBody=(mimeType='image/gif',dataBase64=gif)=>({actorId:'owner',requestId:randomUUID(),width:1,height:1,mimeType,dataBase64});
 const get=(path,status=200)=>api(path,status,undefined,{user:''});
 await api(upload,401,imageBody(),{user:''});
 await api(upload,403,imageBody(),{origin:'https://example.test'});
 await api(upload,400,imageBody('image/jpeg',gif));
 await api(upload,400,imageBody('image/gif',Buffer.from('GIF89a malformed data').toString('base64')));
 await api(upload,413,imageBody('image/png',Buffer.alloc(5*1024*1024+1).toString('base64')));
 const ids=[];
 for(const data of [imageBody(),imageBody('image/png',png),imageBody(),imageBody()]){
  const {image}=await (await api(upload,200,data)).json();
  assert.equal(image.url,'/api/me/community/media/'+image.id);
  assert.equal((await (await api(upload,200,data)).json()).image.id,image.id);
  await get(media(image.id),404);
  await api(image.url,200);
  await api(image.url,404,undefined,{user:'visitor'});
  ids.push(image.id);
 }
 for(const path of [forum,article]){
  const key=randomUUID(), id=ids[path===forum?0:1];
  await api(path,400,{body:'   ',imageIds:[]});
  await api(path,400,{imageIds:ids});
  await api(path,400,{imageIds:[id,id]});
  await api(path,403,{imageIds:[id]},{user:'visitor'});
  const payload={imageIds:[id]};
  const {item}=await (await api(path,201,payload,{key})).json();
  assert.equal(item.body,'');
  assert.equal(item.images[0].id,id);
  const retry=await (await api(path,200,payload,{key})).json();
  assert.equal(retry.item.id,item.id);
  assert.equal(retry.replayed,true);
  await api(path,409,{imageIds:[ids[3]]},{key});
  const publicData=await (await get(path===forum?'/api/public/community/posts/post/discussion?threaded=1':'/api/public/news/news/interactions')).json();
  const row=path===forum?publicData.replies.items[0]:publicData.comments[0];
  assert.equal(row.images[0].url,media(id));
  assert.equal(row.imageIds,undefined);
  const res=await get(media(id));
  assert.equal(res.headers.get('content-type'),path===forum?'image/gif':'image/png');
  await res.arrayBuffer();
  const del=path===forum?'/api/me/community/replies/'+item.id:article+'/'+item.id;
  await api(del,403,undefined,{method:'DELETE',user:'visitor'});
  await api(del,200,undefined,{method:'DELETE'});
  await get(media(id),404);
  const mixed=await (await api(path,201,{body:'配图',imageIds:ids.slice(1)})).json();
  assert.equal(mixed.item.images.length,3);
  await get(media(ids[3]));
  if(path===forum){
   const own='/api/me/community/replies/'+mixed.item.id;
   const edit={actorId:'owner',requestId:randomUUID(),expectedVersion:1,status:'published',body:'已移除配图',imageIds:[]};
   await api(own,200,edit,{method:'PUT'});
   await get(media(ids[3]),404);
  }
 }
 writeFileSync(server.paths.content,JSON.stringify({...contentFixture,news:[{...news,published:false}]}));
 await get(media(ids[3]),404);
});
