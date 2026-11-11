import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {normalizeJourneyContext,normalizeTaskSourceContext,validateJourneyContextRefs,validateTaskSourceContextRefs,validateJourneyContext,publicJourneyRefs} from '../../server/domain/journey-context.mjs';
import {validateTask} from '../../server/domain/task-category.mjs';

const content=()=>({news:[{id:'n'},{id:'second',published:true},{id:'hidden',published:false}],models:[{id:'m'},{id:'archive',active:false}],industries:[{id:'commerce'}],applications:[{id:'app',published:true},{id:'withdrawn',published:false}]});
const store=()=>({users:[{id:'provider-owner'}],providerPublicProfiles:[{id:'p',ownerId:'provider-owner',published:true},{id:'withdrawn-profile',ownerId:'provider-owner',published:false}]});
const bad=(fn,status)=>assert.throws(fn,error=>error.status===status);

test('normalization preserves the pre-split journey JSON and publication fingerprint bytes',()=>{
 const input={version:1,articleIds:[' n ','n','second'],modelIds:['m','m'],industryId:' commerce ',applicationId:' app ',preferredExpertId:' p ',goal:' private goal ',deliverables:[' step ','step'],constraints:{access:' public ',capability:[' edit ','edit'],budgetNote:' private budget '},ignored:'never'};
 const original=structuredClone(input),j=normalizeJourneyContext(input);
 const oldJSON='{"version":2,"articleIds":["n","second"],"modelIds":["m"],"industryId":"commerce","applicationId":"app","preferredExpertId":"p","goal":"private goal","deliverables":["step"],"constraints":{"access":["public"],"capability":["edit"],"budgetNote":"private budget"}}';
 assert.equal(JSON.stringify(j),oldJSON);
 assert.deepEqual(input,original);
 assert.deepEqual(validateJourneyContext(input,content(),store()),j);
 const context=normalizeTaskSourceContext({kind:'compare',articleId:'n',industryId:'commerce',applicationId:'app',modelIds:['m','m'],privateNote:'not retained'});
 assert.equal(JSON.stringify(context),'{"kind":"compare","articleId":"n","industryId":"commerce","applicationId":"app","modelIds":["m","m"]}');
 const task=validateTask({category:'project',title:' Compatibility ',description:' Stable bytes ',budget:123.45,deadline:'一周内',tags:['a','a'],requestId:'fixed-request'});
 const fingerprint=JSON.stringify({...task,context,journeyContext:j});
 assert.equal(createHash('sha256').update(fingerprint).digest('hex'),'f0879e73fa60af1b9975d835dc569abc2145554edf574d89486fcede952a6a56');
});

test('pure normalization does not consult source availability; refs use the supplied current snapshot',()=>{
 const j=normalizeJourneyContext({articleIds:['n'],applicationId:'app',preferredExpertId:'p'});
 const legacy=normalizeTaskSourceContext({kind:'article',articleId:'n',applicationId:'app'});
 assert.equal(validateJourneyContextRefs(j,content(),store()),j);
 assert.equal(validateTaskSourceContextRefs(legacy,content()),legacy);
 const withdrawn=content();withdrawn.news[0].published=false;
 bad(()=>validateJourneyContextRefs(j,withdrawn,store()),409);
 bad(()=>validateTaskSourceContextRefs(legacy,withdrawn),409);
 assert.equal(j.articleIds[0],'n');
 assert.equal(legacy.articleId,'n');
 bad(()=>validateJourneyContextRefs(j,content(),{providerPublicProfiles:[]}),409);
});

test('withdrawn news and applications and missing refs reject for both context forms',()=>{
 for(const [journey,legacy] of [
  [{articleIds:['hidden']},{kind:'article',articleId:'hidden'}],
  [{applicationId:'withdrawn'},{kind:'industry',applicationId:'withdrawn'}],
  [{articleIds:['missing']},{kind:'article',articleId:'missing'}],
  [{modelIds:['missing']},{kind:'model',modelIds:['missing']}],
  [{industryId:'missing'},{kind:'industry',industryId:'missing'}],
  [{applicationId:'missing'},{kind:'industry',applicationId:'missing'}]
 ]){
  bad(()=>validateJourneyContext(journey,content(),store()),409);
  bad(()=>validateTaskSourceContextRefs(normalizeTaskSourceContext(legacy),content()),409);
 }
});

test('readable archived models and legacy published-unknown news remain valid',()=>{
 const j=validateJourneyContext({articleIds:['n'],modelIds:['archive']},content(),store());
 assert.deepEqual(j.modelIds,['archive']);
 const legacy=normalizeTaskSourceContext({kind:'compare',articleId:'n',modelIds:['archive','m']});
 assert.equal(validateTaskSourceContextRefs(legacy,content()),legacy);
 const missingArrays={};
 bad(()=>validateJourneyContextRefs(j,missingArrays,store()),409);
 bad(()=>validateTaskSourceContextRefs(legacy,missingArrays),409);
});

test('legacy normalization keeps established defaults and whitelist without exposing arbitrary fields',()=>{
 assert.equal(normalizeTaskSourceContext(null),null);
 assert.equal(normalizeTaskSourceContext(undefined),null);
 assert.equal(JSON.stringify(normalizeTaskSourceContext({kind:'model'})),'{"kind":"model","articleId":null,"industryId":null,"applicationId":null,"modelIds":[]}');
 const raw={kind:'model',articleId:'',industryId:null,modelIds:['m','m'],goal:'private',constraints:{budgetNote:'private'}};
 const before=structuredClone(raw),normalized=normalizeTaskSourceContext(raw);
 assert.deepEqual(raw,before);
 assert.deepEqual(Object.keys(normalized),['kind','articleId','industryId','applicationId','modelIds']);
 assert.deepEqual(normalized.modelIds,['m','m']);
 normalized.modelIds.push('archive');
 assert.equal(raw.modelIds.length,2);
 assert.deepEqual(normalizeTaskSourceContext({kind:'model',modelIds:null}).modelIds,[]);
});

test('legacy context enforces object/kind, identifier types and bounds and model cardinality',()=>{
 for(const input of [false,0,'model',[],{}, {kind:'unknown'},{kind:'model',modelIds:{}},{kind:'model',modelIds:'m'}, {kind:'model',modelIds:['a','b','c','d','e']}, {kind:'model',modelIds:[null]}, {kind:'model',modelIds:['']}, {kind:'model',modelIds:[{}]}])bad(()=>normalizeTaskSourceContext(input),400);
 for(const field of ['articleId','industryId','applicationId']){
  for(const value of [123,false,[],{},' '.repeat(2),'a'.repeat(101),'bad\nref'])bad(()=>normalizeTaskSourceContext({kind:'article',[field]:value}),400);
  assert.equal(normalizeTaskSourceContext({kind:'article',[field]:'a'.repeat(100)})[field].length,100);
 }
 bad(()=>normalizeTaskSourceContext({kind:'model',modelIds:['a'.repeat(101)]}),400);
 assert.equal(normalizeTaskSourceContext({kind:'model',modelIds:['a','b','c','d']}).modelIds.length,4);
});

test('journey null/defaults and existing structural bounds are retained independently of refs',()=>{
 assert.equal(normalizeJourneyContext(null),null);
 assert.equal(validateJourneyContext(null),null);
 assert.equal(validateJourneyContextRefs(null),null);
 assert.equal(validateTaskSourceContextRefs(null),null);
 assert.equal(JSON.stringify(normalizeJourneyContext({})),'{"version":2,"articleIds":[],"modelIds":[],"industryId":null,"applicationId":null,"preferredExpertId":null,"goal":"","deliverables":[],"constraints":{"access":[],"capability":[],"budgetNote":""}}');
 for(const input of [[],false,'bad',{articleIds:'n'},{modelIds:[1]},{articleIds:Array(6).fill('n')},{modelIds:Array(5).fill('m')},{applicationId:'a'.repeat(101)},{goal:'a'.repeat(501)},{deliverables:Array(9).fill('step')},{constraints:{access:Array(6).fill('web')}},{constraints:{budgetNote:'a'.repeat(201)}}])bad(()=>normalizeJourneyContext(input),400);
});

test('preferred expert is checked separately while public journey remains reference-only',()=>{
 const input={articleIds:['n'],modelIds:['archive'],industryId:'commerce',applicationId:'app',preferredExpertId:'p',goal:'private-goal',deliverables:['private-output'],constraints:{budgetNote:'private-budget',access:'private-access',capability:['private-capability']}};
 const j=validateJourneyContext(input,content(),store());
 const publicRefs=publicJourneyRefs(j);
 assert.deepEqual(Object.keys(publicRefs),['version','articleIds','modelIds','industryId','applicationId']);
 assert.ok(!JSON.stringify(publicRefs).includes('private-'));
 assert.ok(!JSON.stringify(publicRefs).includes('preferredExpertId'));
 assert.equal(publicJourneyRefs(null),null);
 for(const preferredExpertId of ['missing','withdrawn-profile'])bad(()=>validateJourneyContext({...input,preferredExpertId},content(),store()),409);
});
