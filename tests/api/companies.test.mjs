import test from 'node:test';import assert from 'node:assert/strict';import {writeFileSync,readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';import {emptyContent} from '../../server/storage/content-store.mjs';
test('public companies retain global/domestic meaning and filter exact model owners without private-store access',async t=>{
 const companyFixture={companies:[{id:'a',name:'Isolated Company A',region:'CN',creatorAliases:['A Publisher'],sourceId:'source-a'},{id:'b',name:'Isolated Company B',region:'global',creatorAliases:['B Publisher'],sourceId:'source-b'}],sources:[]};
 const contentFixture={...emptyContent(),models:[{id:'a1',displayName:'Version One',creatorName:'A Publisher',capabilityEvidence:[],accessModes:['api'],sourceRefs:[]},{id:'a2',displayName:'Version Two',creatorName:'A Publisher',capabilityEvidence:[],accessModes:['web'],sourceRefs:[]},{id:'b1',displayName:'Other',creatorName:'B Publisher',capabilityEvidence:[],accessModes:[],sourceRefs:[]}],companies:[{id:'a',name:'Isolated Company A',sourceSnapshot:{token:'PRIVATE'},sourceBaseline:{token:'PRIVATE'},editorNote:'PRIVATE'}]};
 const server=await startTestServer({companyFixture,contentFixture});t.after(server.stop);writeFileSync(server.paths.business,'broken private store');
 const get=async path=>{const res=await fetch(server.baseUrl+path);assert.equal(res.status,200);return res.json();};
 const global=await get('/api/public/companies?scope=global');assert.equal(global.items.length,2);assert.equal(global.items[0].modelCount,2);assert.equal(global.meta.scheduled,false);assert.ok(!JSON.stringify(global).includes('PRIVATE'));
 assert.equal((await get('/api/public/companies?scope=domestic')).items.length,1);
 const models=await get('/api/public/models?companyId=a&access=api');assert.deepEqual(models.items.map(m=>m.id),['a1']);assert.equal(models.meta.companyFilter.name,'Isolated Company A');assert.equal(models.items[0].companyName,'Isolated Company A');
 const detail=await get('/api/public/models/a2');assert.equal(detail.item.companyId,'a');
 assert.equal((await get('/api/public/models?companyId=a&scope=domestic')).total,2);
 assert.equal((await get('/api/public/models?companyId=unknown')).total,0);
 assert.equal((await get('/api/public/companies?company=unknown')).meta.selectionMissing,true);
 const broken=JSON.parse(readFileSync(server.paths.content));broken.companies[0].features={invalid:'shape'};writeFileSync(server.paths.content,JSON.stringify(broken));
 const retained=await get('/api/public/companies');assert.equal(retained.items[0].name,'Isolated Company A');assert.equal(retained.meta.hasError,true);assert.equal(retained.items[0].features,null);
});
