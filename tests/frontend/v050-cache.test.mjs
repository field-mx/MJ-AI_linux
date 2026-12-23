import test from 'node:test';
import assert from 'node:assert/strict';
import {request,setReadOwner} from '../../src/modules/api-client.js';

test('public reads coalesce, clone, revalidate, evict and isolate account changes',async t=>{
 let calls=0,now=0;
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'fetch',async()=>Response.json({calls:++calls}));
 setReadOwner({id:'A'});
 const path='/api/public/news?limit=12';
 const [first,other]=await Promise.all([request(path),request(path)]);
 assert.equal(calls,1);
 first.calls=99;
 assert.equal(other.calls,1);
 assert.equal((await request(path)).calls,1);
 now=47000;
 assert.equal((await request(path)).calls,1);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await request(path)).calls,2);
 await request('/api/public/community/posts');
 await request('/api/me/news/1/like',{method:'POST'});
 assert.equal((await request('/api/public/community/posts')).calls,3);
 assert.equal((await request(path)).calls,5);
 setReadOwner({id:'B'});
 assert.equal((await request(path)).calls,6);
 for(let i=0;i<50;i++)await request('/api/public/news/'+i);
 assert.equal((await request(path)).calls,57);
 await request('/api/auth/me');await request('/api/auth/me');
 assert.equal(calls,59);
 for(const path of ['/api/public/news/status','/api/public/rankings/status','/api/me/news/id/interactions','/api/public/learn-capital/chart']){
  const previous=await request(path);
  assert.notEqual((await request(path)).calls,previous.calls);
 }
 const previous=await request(path);
 assert.notEqual((await request(path,{cache:'reload'})).calls,previous.calls);
});

test('a pending read cannot refill the cache after a write or account change',async t=>{
 let resolve;
 const path='/api/public/community/posts';
 t.mock.method(globalThis,'fetch',async(url,options)=>options.method==='DELETE'?Response.json({}):new Promise(done=>{resolve=done;}));
 setReadOwner({id:'A'});
 const old=request(path);
 await request('/api/me/community/posts/1',{method:'DELETE'});
 resolve(Response.json({stale:true}));
 await old;
 const fresh=request(path);
 resolve(Response.json({stale:false}));
 assert.equal((await fresh).stale,false);
 setReadOwner(null);
 const switched=request(path);
 setReadOwner({id:'B'});
 resolve(Response.json({}));
 await assert.rejects(switched,{name:'AbortError'});
});
