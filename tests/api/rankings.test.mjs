import test from 'node:test';import assert from 'node:assert/strict';
import {startTestServer} from '../helpers/test-server.mjs';
const content={contentSchemaVersion:1,revision:7,sources:[{id:'first',kind:'ranking',permissionStatus:'approved',status:'ready'},{id:'second',kind:'ranking',permissionStatus:'approved',status:'ready'}],models:[],news:[],priceOffers:[],rankings:[{id:'r1',sourceId:'first',dimension:'overall',higherIsBetter:true,entries:[{modelId:'a',score:168}]},{id:'r2',sourceId:'second',dimension:'coding',higherIsBetter:true,entries:[{modelId:'b',score:90}]}]};
test('guest dashboard supports independent sources and detects snapshot revisions',async t=>{
 const s=await startTestServer({contentFixture:content});t.after(s.stop);
 const result=await (await fetch(s.baseUrl+'/api/public/rankings?dashboard=1&sources=first,second')).json();assert.equal(result.boards.length,2);assert.equal(result.boards[0].snapshot.entries[0].score,168);assert.equal(result.syncPolicy.intervalSeconds,43200);
 assert.equal((await (await fetch(s.baseUrl+'/api/public/rankings/status')).json()).revision,7);
 assert.equal((await fetch(s.baseUrl+'/api/public/rankings?dashboard=1&sources=unknown')).status,400);
 const empty=await (await fetch(s.baseUrl+'/api/public/rankings?dashboard=1&sources=none')).json();assert.equal(empty.boards.length,0);
});
