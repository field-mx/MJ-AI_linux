import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync}from'node:fs';import {startTestServer}from'../helpers/test-server.mjs';
test('demo IDs cannot create real collaboration records or appear as private tasks',async t=>{
 const s=await startTestServer();t.after(s.stop);const item={id:'example_task_commerce_quick_1'};const r=await fetch(s.baseUrl+'/api/public/tasks/'+item.id);assert.equal(r.status,400);
 const login=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:s.baseUrl},body:JSON.stringify({email:'provider@mijie.demo',password:'Demo123456'})});const cookie=login.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];const before=readFileSync(s.paths.business,'utf8');
 const accept=await fetch(s.baseUrl+'/api/demands/'+item.id+'/accept',{method:'POST',headers:{cookie,origin:s.baseUrl,'content-type':'application/json'},body:'{"chatMode":"standard"}'});assert.equal(accept.status,400);assert.equal(readFileSync(s.paths.business,'utf8'),before);assert.equal((await(await fetch(s.baseUrl+'/api/public/tasks')).json()).total,0);
});
