import test from 'node:test';import assert from 'node:assert/strict';import {renderCompanies} from '../../src/pages/companies.js';import {renderModelAssessments,offerText} from '../../src/pages/models.js';
test('company cards distinguish products from model families and preserve raw source limits',()=>{
 const html=renderCompanies({items:[{id:'a',name:'Company A',region:'CN',summary:'Factual editorial summary',features:['Feature'],products:[{kind:'product',name:'App A',url:'https://example.com/app'},{kind:'model-family',name:'Model A',url:'https://example.com/model'}],officialTitle:'Account A',officialDescription:null,modelCount:0,evidenceUrls:['https://example.com/evidence'],source:{name:'Official project profile',needsCheck:true}}],meta:{scope:'global'}},{view:'learn',section:'present'});
 assert.match(html,/全球（含国内）/);assert.match(html,/模型家族/);assert.match(html,/产品/);assert.match(html,/来源未提供说明/);assert.match(html,/companyId=a/);assert.match(html,/非独立能力评测/);assert.doesNotMatch(html,/注册后|付费后/);
});
test('a model presents only its exact assessment records without blending source units',()=>{
 const model={id:'one',rankings:[{id:'r1',sourceId:'s1',metricName:'Original ECI',scoreUnit:'ECI',entries:[{modelId:'one',score:145},{modelId:'two',score:999}]},{id:'r2',sourceId:'s2',metricName:'Original percent',scoreUnit:'%',entries:[{modelId:'one',score:65}]}]};
 const html=renderModelAssessments(model);assert.match(html,/145 ECI/);assert.match(html,/65 %/);assert.doesNotMatch(html,/999/);assert.match(html,/不同来源/);
});
test('model prices hide binary floating tails while retaining small positive prices and unknown values',()=>{
 const offer={pricingMode:'api',currency:'USD',inputPerMillion:0.12,outputPerMillion:0.7999999999999999};assert.equal(offerText(offer),'USD 0.12 / 0.8 每百万输入/输出 token');assert.equal(offer.outputPerMillion,0.7999999999999999);
 assert.match(offerText({...offer,inputPerMillion:1e-12,outputPerMillion:null}),/0\.000000000001 \/ 未知/);
});
