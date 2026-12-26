import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readdirSync, truncateSync} from 'node:fs';
import {join} from 'node:path';
import {startTestServer} from '../helpers/test-server.mjs';

const password='TestVideo42!';
const users=['owner','visitor'].map(id=>({id,name:id,email:id+'@example.test',passwordSalt:id,
  passwordHash:scryptSync(password,id,64).toString('hex')}));
const mp4=Buffer.alloc(2048,42);
mp4.writeUInt32BE(20,0);mp4.write('ftypisom',4);
const webm=Buffer.from('1a45dfa3a342868101','hex');
const privateBase='/api/me/community/',publicBase='/api/public/community/';
const postId='community_video_post_01';

test('stream uploads validate 32-byte signatures, enforce 25 MiB and authorize every playback range',async t=>{
 const server=await startTestServer({businessFixture:{users,sellers:[],demands:[],rooms:[],messages:[],orders:[],
  portfolios:[],communityMedia:[{id:'cover1',ownerId:'owner',mimeType:'image/png',status:'ready',width:1,height:1,byteSize:60}]}});
 t.after(server.stop);
 const dir=join(server.paths.dir,'community-media');
 const cookies={};
 async function api(path,status,{user='',method='GET',body,headers={},origin=server.baseUrl}={}){
  const response=await fetch(server.baseUrl+path,{method,headers:{origin,cookie:cookies[user]||'','content-type':'application/json',...headers},
   body:body?.[Symbol.asyncIterator]||Buffer.isBuffer(body)?body:JSON.stringify(body),duplex:'half'});
  if(response.status!==status)assert.fail(path+' expected '+status+', got '+response.status+' '+(await response.text()).slice(0,120));
  return response;
 }
 for(const user of users){
  const res=await api('/api/auth/login',200,{method:'POST',body:{identifier:user.email,password}});
  cookies[user.id]=res.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 }
 const upload=(body,status=201,ext='mp4',options={})=>api(privateBase+'videos',status,{user:'owner',method:'POST',
  body,headers:{'content-type':'video/'+ext,'x-file-name':'clip.'+ext},...options});
 await upload(mp4,401,'mp4',{user:''});
 await upload(mp4,403,'mp4',{origin:'https://foreign.example'});
 await upload(mp4,415,'mp4',{headers:{'content-type':'video/mp4','x-file-name':'video.webm'}});
 await upload(Buffer.from('<html>not a video</html>'),415);
 await upload(mp4,415,'webm');
 await upload(webm,415,'mp4');
 async function* tooLarge(){
  const chunk=Buffer.alloc(65536);
  yield mp4;
  for(let i=0;i<400;i++)yield chunk;
 }
 await upload(tooLarge(),413);
 assert.deepEqual(readdirSync(dir),[]);
 const video=await (await upload(mp4)).json();
 const second=await (await upload(webm,201,'webm')).json();
 assert.equal(second.mimeType,'video/webm');
 assert.equal(video.kind,'video');
 assert.equal(video.byteSize,mp4.length);
 const url=publicBase+'media/'+video.id;
 await api(url,404);
 await api(video.url,401);
 await api(video.url,404,{user:'visitor'});
 const range=(path,spec,status=206,user='')=>api(path,status,{user,headers:{range:'bytes='+spec}});
 assert.deepEqual(Buffer.from(await (await range(video.url,'0-1',206,'owner')).arrayBuffer()),mp4.subarray(0,2));
 const put=(user,patch,status=200)=>api(privateBase+'posts/'+postId,status,{method:'PUT',user,
  body:{requestId:'publish_video_post_'+user+'_'+(patch.expectedVersion||0),expectedVersion:0,actorId:user,
   topic:'practice',title:'',body:'',status:'published',videoId:video.id,...patch}});
 await put('visitor',{},403);
 await put('owner',{imageIds:['cover1','cover2']},400);
 const post=await (await put('owner',{})).json();
 assert.equal(post.item.video.url,video.url);
 assert.equal(post.item.body,'');
 const detail=await (await api(publicBase+'posts/'+postId,200)).json();
 assert.equal(detail.item.video.url,url);
 assert.equal(detail.item.video.ownerId,undefined);
 const first=await range(url,'0-1023');
 assert.equal(first.headers.get('content-range'),'bytes 0-1023/2048');
 assert.equal(first.headers.get('accept-ranges'),'bytes');
 assert.equal(first.headers.get('content-length'),'1024');
 assert.equal(first.headers.get('content-type'),'video/mp4');
 assert.deepEqual(Buffer.from(await first.arrayBuffer()),mp4.subarray(0,1024));
 assert.equal((await range(url,'2046-')).headers.get('content-length'),'2');
 assert.equal((await range(url,'-3')).headers.get('content-range'),'bytes 2045-2047/2048');
 for(const value of ['2048-','15-12','0-1,5-9','-0','-','xxx'])
  assert.equal((await range(url,value,416)).headers.get('content-range'),'bytes */2048');
 const head=await api(url,200,{method:'HEAD'});
 assert.equal(head.headers.get('content-length'),'2048');
 assert.equal((await head.arrayBuffer()).byteLength,0);
 assert.deepEqual(Buffer.from(await (await api(url,200)).arrayBuffer()),mp4);
 await put('owner',{expectedVersion:1,videoId:second.id,imageIds:['cover1']});
 await api(url,404);
 const item=(await (await api(publicBase+'posts/'+postId,200)).json()).item;
 assert.equal(item.video.posterUrl,publicBase+'media/cover1');
 assert.deepEqual(Buffer.from(await (await api(item.video.url,200)).arrayBuffer()),webm);
 truncateSync(join(dir,second.id+'.webm'),4);
 await api(item.video.url,404);
 await put('owner',{expectedVersion:2,status:'withdrawn',videoId:video.id});
 await api(url,404);
 assert.equal(readdirSync(dir).filter(name=>name.endsWith('.tmp')).length,0);
});
