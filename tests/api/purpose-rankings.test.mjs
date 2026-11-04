import test from 'node:test';import assert from 'node:assert/strict';import {writeFileSync}from'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
const content={contentSchemaVersion:1,revision:5,sources:[{id:'lab',name:'专项测试来源',kind:'ranking',permissionStatus:'approved',status:'ready'}],news:[],models:[],priceOffers:[],rankings:[{id:'code',sourceId:'lab',dimension:'coding',metricName:'代码专项',higherIsBetter:true,entries:[{modelId:'one',sourceModelName:'国内模型',creatorRegion:'CN',score:89,taskCost:0},{modelId:'two',sourceModelName:'海外模型',creatorRegion:'US',score:95}]}]};
test('purpose ranking API is public and country/source filters do not depend on private business data',async t=>{
 const s=await startTestServer({contentFixture:content});t.after(s.stop);writeFileSync(s.paths.business,'private data unreadable');
 const r=await fetch(s.baseUrl+'/api/public/rankings/purposes?scope=domestic&source=lab');assert.equal(r.status,200);const data=await r.json();assert.equal(data.revision,5);assert.equal(data.rankings[0].entries.length,1);assert.equal(data.rankings[0].entries[0].taskCost,0);
 assert.equal((await fetch(s.baseUrl+'/api/public/rankings/purposes?source=unknown')).status,400);assert.equal((await fetch(s.baseUrl+'/api/public/rankings/purposes?scope=unknown')).status,400);
});
