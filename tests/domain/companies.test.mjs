import test from 'node:test';import assert from 'node:assert/strict';
import {companyAttribution,publicCompanies} from '../../server/domain/companies.mjs';import {emptyContent} from '../../server/storage/content-store.mjs';
import {readFileSync} from 'node:fs';
const config={companies:[{id:'a',name:'Company A',region:'CN',creatorAliases:['A Models','a-provider'],sourceId:'a-source'},{id:'b',name:'Company B',region:'US',creatorAliases:['B Models','b-provider'],sourceId:'b-source'}],sources:[]};
test('company attribution uses explicit creator evidence and refuses conflicting or fuzzy model names',()=>{
 assert.equal(companyAttribution({creatorName:' A MODELS '},config).companyId,'a');
 assert.equal(companyAttribution({creatorName:'Unknown',sourceKey:'a-provider/model-one'},config).companyId,'a');
 assert.equal(companyAttribution({displayName:'A Models Super Model'},config).companyId,null);
 assert.equal(companyAttribution({creatorName:'B Models',sourceKey:'a-provider/model'},config).companyRelationshipStatus,'conflict');
 assert.equal(companyAttribution({creatorName:'A Models'},config,{companies:[{id:'a',published:false}]}).companyId,null);
});
test('observed catalog/archived creator variants map without treating unverified publisher namespaces as official owners',()=>{
 const registry=JSON.parse(readFileSync(new URL('../../config/ai-companies.json',import.meta.url),'utf8'));
 for(const [creatorName,expected] of [['Alibaba / Qwen','alibaba'],['bytedance-seed','bytedance'],['Z AI','zhipu'],['mistralai','mistral'],['meta-llama','meta']])assert.equal(companyAttribution({creatorName},registry).companyId,expected);
 for(const creatorName of ['~openai','~deepseek','Unknown Publisher','Seed'])assert.equal(companyAttribution({creatorName},registry).companyId,null);
});
test('global companies include domestic, model versions stay distinct, and internal notes never enter public DTO',()=>{
 const snapshot={...emptyContent(),models:[{id:'v1',displayName:'One',creatorName:'A Models'},{id:'v2',displayName:'One (different config)',creatorName:'A Models'},{id:'unknown',displayName:'Company B invented label'}],companies:[{id:'a',name:'Company A',sourceSnapshot:{secret:'PRIVATE'},sourceBaseline:{private:'PRIVATE'},privateNote:'PRIVATE'}],companySources:[{id:'a-source',name:'Source A',validators:{etag:'PRIVATE'},lastError:'PRIVATE',needsCheck:true}]};
 const global=publicCompanies(snapshot,config);assert.equal(global.items.length,2);assert.equal(global.items[0].modelCount,2);assert.equal(global.items[1].modelCount,0);assert.equal(global.items[0].source.needsCheck,true);assert.ok(!JSON.stringify(global).includes('PRIVATE'));
 assert.equal(publicCompanies(snapshot,config,null,{scope:'domestic'}).items.length,1);
 assert.equal(publicCompanies(snapshot,config,null,{company:'missing'}).meta.selectionMissing,true);
});
