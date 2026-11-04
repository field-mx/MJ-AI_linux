import test from 'node:test';import assert from'node:assert/strict';import{startTestServer}from'../helpers/test-server.mjs';
test('news refresh status is public, isolated from private data; foreign origins and arbitrary source URLs cannot trigger collection',async t=>{
 const s=await startTestServer();t.after(s.stop);
 const response=await fetch(s.baseUrl+'/api/public/news/status');assert.equal(response.status,200);const state=await response.json();assert.equal(state.intervalSeconds,60);assert.equal(state.status,'idle');assert.equal(state.sourceCount,4);assert.ok(!JSON.stringify(state).includes('users'));
 const foreign=await fetch(s.baseUrl+'/api/public/news/refresh',{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:'{}'});assert.equal(foreign.status,403);
 const arbitrary=await fetch(s.baseUrl+'/api/public/news/refresh',{method:'POST',headers:{origin:s.baseUrl,'content-type':'application/json'},body:JSON.stringify({url:'http://127.0.0.1/'})});assert.equal(arbitrary.status,400);
 const get=await fetch(s.baseUrl+'/api/public/news/refresh');assert.equal(get.status,405);
});
