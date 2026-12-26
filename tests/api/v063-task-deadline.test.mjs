import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startTestServer} from '../helpers/test-server.mjs';
import {beijingTaskDay} from '../../src/modules/task-deadline.js';

test('v063 publishing preserves exact deadline strings, rejects past and impossible dates, and replays once',async t=>{
 const s=await startTestServer();
 t.after(s.stop);
 const headers={'content-type':'application/json',origin:s.baseUrl};
 const login=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers,
  body:JSON.stringify({email:'publisher@mijie.demo',password:'Demo123456'})});
 assert.equal(login.status,200);
 const cookie=login.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];
 const body={category:'project',industryId:'research',title:'任务测试',description:'整理三份资料',budget:'300.45',tags:['数据','图表']};
 const post=(deadline,id,extra={})=>fetch(s.baseUrl+'/api/demands',{method:'POST',headers:{...headers,cookie},
  body:JSON.stringify({...body,deadline,requestId:'deadline-'+id,...extra})});
 const past=beijingTaskDay(Date.now()-86400000);
 for(const [i,value] of [past,'2100-02-29','2400-04-31','2400-01-00','2400-1-1','明天','2400-01-01T16:00:00Z'].entries())
  assert.equal((await post(value,'bad'+i)).status,400);
 assert.equal((await post('一周内','cents',{budget:100.001})).status,400);
 for(const [i,value] of ['3 天内','一周内','2 周内','一个月内','今天','2400-02-29'].entries()){
  const response=await post(value,i);
  assert.equal(response.status,201);
  const task=await response.json();
  assert.equal(task.deadline,value);
  assert.equal(task.budget,300.45);
  assert.deepEqual(task.tags,body.tags);
  if(value==='2400-02-29'){
   assert.equal((await (await post(value,i)).json()).id,task.id);
   assert.equal((await post('2400-03-01',i)).status,409);
  }
 }
});
