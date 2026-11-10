import test from 'node:test';import assert from 'node:assert/strict';
import {directionKeys,directionHash,publicCompanyDirections,shortDirectionQuote,validateDirections} from '../../server/domain/company-directions.mjs';
import {emptyContent} from '../../server/storage/content-store.mjs';
const url='https://example.com/mission',quote='one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone twentytwo twentythree twentyfour twentyfive twentysix';
function fixture(){const company={id:'example',name:'Example Company',region:'CN',products:[],directions:Object.fromEntries(directionKeys.map(key=>[key,{status:'supported',sourceUrl:url,sourceId:'source',sourceQuote:'seed quote',editorialSummary:'Curated summary',references:[{url,publishedAt:null,quote:'Never return full reference quotes'}]}]))};const snapshot={...emptyContent(),companyDirections:[{companyId:'example',fields:Object.fromEntries(directionKeys.map(key=>[key,{officialText:quote,sourceSnapshot:{text:'PRIVATE_FULL_BODY'},sourceBaseline:{officialText:'PRIVATE_BASELINE'},summarySourceHash:directionHash('old summary source')}]))}],directionSources:[{id:'source',companyId:'example',name:'Official source',status:'ready',validators:{etag:'PRIVATE_ETAG'},policyHash:'PRIVATE_POLICY'}],directionCandidates:[{proposalText:'PRIVATE_CANDIDATE'}]};return{snapshot,config:{companies:[company],sources:[],directionSources:[]}}}

test('public DTO accumulates the real current quote budget across every field and company sharing a source URL',()=>{
 const {snapshot,config}=fixture();config.companies.push({...structuredClone(config.companies[0]),id:'other',name:'Other Company'});snapshot.companyDirections.push({...structuredClone(snapshot.companyDirections[0]),companyId:'other'});
 const dto=publicCompanyDirections(snapshot,config,null),excerpts=dto.items.flatMap(c=>c.fields.map(f=>f.sourceExcerpt)).filter(Boolean);assert.equal(excerpts.reduce((n,s)=>n+s.replace(/…/g,'').trim().split(/\s+/).length,0),25);assert.equal(excerpts.length,1);
});

test('public DTO clips Chinese conservatively and strips private candidates/baselines/snapshots/validators',()=>{
 const {snapshot,config}=fixture();snapshot.companyDirections[0].fields.foundingIdea.officialText='使命愿景目标理念研究社会价值服务用户创造技术智能安全可靠开放协作共同进步';
 const dto=publicCompanyDirections(snapshot,config,null),json=JSON.stringify(dto);assert.ok(!json.includes('PRIVATE_'));assert.ok(!json.includes('Never return full reference quotes'));assert.ok(!json.includes('proposalText'));assert.equal(dto.items[0].fields[0].sourceExcerpt.replace(/…/g,'').length,25);assert.equal(dto.items[0].fields[1].sourceExcerpt,null);
 assert.equal(shortDirectionQuote(quote,0),null);assert.equal(shortDirectionQuote(quote,0.5),null);assert.equal(shortDirectionQuote(quote,Infinity),null);
});

test('DTO reuses company identity, retains unknown dates, marks edited-summary staleness and respects withdrawal',()=>{
 const {snapshot,config}=fixture();let dto=publicCompanyDirections(snapshot,config,null,{scope:'domestic'});assert.equal(dto.items[0].id,'example');assert.equal(dto.items[0].fields[0].sourcePublishedAt,null);assert.equal(dto.items[0].fields[0].summaryMayBeOutdated,true);
 snapshot.companyDirections[0].fields.foundingIdea.published=false;dto=publicCompanyDirections(snapshot,config,null);assert.equal(dto.items[0].fields[0].status,'withdrawn');assert.equal(dto.items[0].fields[0].sourceExcerpt,null);assert.equal(dto.items[0].fields[0].editorialSummary,null);
 snapshot.companyDirections[0].published=false;dto=publicCompanyDirections(snapshot,config,null);assert.ok(dto.items[0].fields.every(f=>f.status==='withdrawn'));snapshot.companies=[{id:'example',published:false}];assert.equal(publicCompanyDirections(snapshot,config,null).items.length,0);
});

test('validation rejects malformed public and private direction fields instead of trusting nested values',()=>{
 const base={companyDirections:[{companyId:'example',fields:{statedGoal:{status:'supported',sourceUrl:url,officialText:'A supported original statement.',sourcePublishedAt:null}}}],directionSources:[],directionCandidates:[]};assert.doesNotThrow(()=>validateDirections(base));
 for(const change of[
  s=>s.companyDirections[0].fields.statedGoal.officialText={},
  s=>s.companyDirections[0].fields.statedGoal.sourceQuote=[],
  s=>s.companyDirections[0].fields.statedGoal.sourcePublishedAt='2026-02-30',
  s=>s.companyDirections[0].fields.statedGoal.sourceBaseline={officialText:[]},
  s=>s.companyDirections[0].fields.statedGoal.sourceSnapshot={text:{},hash:'hash'},
  s=>s.companyDirections[0].fields.statedGoal.sourceApproval={sourceId:'source',sourceVersionHash:'invalid'},
  s=>s.companyDirections[0].fields.statedGoal.sourceConflict='false',
  s=>s.directionsRefresh={lastCompletedAt:{unexpected:'object'}},
  s=>s.companyDirections.push(structuredClone(s.companyDirections[0])),
  s=>s.companyDirections[0].fields.statedGoal.references=[{url:'javascript:alert(1)',quote:'invalid'}],
 ]){const snapshot=structuredClone(base);change(snapshot);assert.throws(()=>validateDirections(snapshot));}
 const candidate={id:'candidate',companyId:'example',fieldKey:'statedGoal',sourceId:'source',fingerprint:directionHash('candidate'),baseFieldHash:directionHash('base'),status:'pending',proposalText:'An original statement for operator review.',sourceUrl:url,identityVerified:true,canApprove:true};assert.doesNotThrow(()=>validateDirections({...base,directionCandidates:[candidate]}));
 for(const extra of[{canApprove:'true'},{identityVerified:'true'},{proposalText:'x'.repeat(1501)},{sourceUpdatedAt:{}},{sourceUrl:'http://example.com/'},{canApprove:true,identityVerified:false},{baseFieldHash:{}},{sourceVersionHash:'invalid'}])assert.throws(()=>validateDirections({...base,directionCandidates:[{...candidate,...extra}]}));
});

test('check outcome is optional for old caches, strictly typed and the only public failure category',()=>{
 const {snapshot,config}=fixture();let dto=publicCompanyDirections(snapshot,config,null);assert.equal(dto.items[0].fields[0].check.lastCheckOutcome,null);
 for(const outcome of['ready','content_issue','fetch_error']){snapshot.directionSources[0].lastCheckOutcome=outcome;snapshot.directionSources[0].internalReason='PRIVATE_HTTP_DETAILS';dto=publicCompanyDirections(snapshot,config,null);assert.equal(dto.items[0].fields[0].check.lastCheckOutcome,outcome);assert.ok(!JSON.stringify(dto).includes('PRIVATE_HTTP_DETAILS'));}
 const source={id:'source',companyId:'example',name:'Official source'};for(const bad of[null,{},[],1,'timeout','FETCH_ERROR'])assert.throws(()=>validateDirections({directionSources:[{...source,lastCheckOutcome:bad}]}));assert.doesNotThrow(()=>validateDirections({directionSources:[source]}));for(const value of['ready','content_issue','fetch_error'])assert.doesNotThrow(()=>validateDirections({directionSources:[{...source,lastCheckOutcome:value}]}));
});
