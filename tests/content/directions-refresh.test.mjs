import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,dirname,resolve,basename} from 'node:path';
import {createDirectionsRefresh} from '../../server/content/directions-refresh.mjs';
import {emptyContent,publishContentSnapshot} from '../../server/storage/content-store.mjs';
import {directionHash} from '../../server/domain/company-directions.mjs';
const at='2026-11-10T08:00:00Z',original='Our mission is to support useful scientific research.',operator={id:'real-operator',isAdmin:true,isDemo:false,emailVerifiedAt:'2026-01-01T00:00:00Z'};
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'directions-refresh-'));t.after(()=>{assert.equal(dirname(dir),resolve(tmpdir()));assert.ok(basename(dir).startsWith('directions-refresh-'));rmSync(dir,{recursive:true,force:true});});
 const outputPath=join(dir,'content.json'),source={id:'direction-source',companyId:'isolated',name:'Isolated official mission',endpoint:'https://example.com/about',allowedHosts:['example.com'],fields:['statedGoal'],requiredText:['Isolated Company'],verifiedLocator:true,extractor:{kind:'h1'},semanticMarkers:['mission'],intervalSeconds:60};
 const seed={id:'isolated',name:'Isolated Company',region:'CN',products:[],directions:{statedGoal:{status:'supported',editorialSummary:'An independently curated summary.',curatedAt:'2026-01-01',sourceId:source.id,sourceUrl:source.endpoint,sourceQuote:original,sourcePublishedAt:null,editorialSourceHash:directionHash(original),references:[]}}};
 const config={companies:[seed],sources:[],directionSources:[source]},fixture={text:original,fail:false,status:200,etag:'"fixture"',extra:'',hook:async()=>{}},requests=[];let clock=Date.parse(at);
 writeFileSync(outputPath,JSON.stringify(emptyContent()));
 const job=createDirectionsRefresh({config,outputPath,now:()=>clock,fetchImpl:async(url,options)=>{requests.push({url:String(url),headers:options.headers});await fixture.hook();if(fixture.fail)throw Error('Fixture transport failure');return fixture.status===304?new Response(null,{status:304,headers:{etag:fixture.etag}}):new Response(`<title>Isolated Company</title>${fixture.extra}<h1>${fixture.text}</h1>`,{headers:{etag:fixture.etag}});}});
 t.after(()=>job.stop());const read=()=>JSON.parse(readFileSync(outputPath,'utf8')),write=snapshot=>writeFileSync(outputPath,JSON.stringify(snapshot));
 const run=async()=>{clock+=60001;job.trigger();await job.settled();assert.equal(job.status().lastError,null);return read();};
 return{job,config,source,seed,fixture,requests,read,write,run,advance:()=>clock+=60001,outputPath};
}
const field=s=>s.companyDirections[0].fields.statedGoal;
const pending=s=>(s.directionCandidates||[]).filter(c=>c.status==='pending');
const input=(s,action='accept')=>{const c=pending(s)[0];return{id:c.id,fingerprint:c.fingerprint,expectedRevision:s.revision,action,confirmMeaning:true}};

test('normal changes publish automatically; unchanged unknown update dates do not fabricate content changes',async t=>{
 const h=setup(t);let s=await h.run();assert.equal(field(s).officialText,original);assert.equal(s.directionsRefresh.lastContentChangeAt,undefined);assert.equal(field(s).lastChangedAt,undefined);
 h.fixture.text='Our mission is to make scientific tools more accessible.';s=await h.run();const changed=s.directionsRefresh.lastContentChangeAt,first=field(s).firstSeenAt;
 assert.ok(changed);assert.equal(field(s).editorialSummary,h.seed.directions.statedGoal.editorialSummary);assert.equal(field(s).curatedAt,'2026-01-01');assert.equal(field(s).officialText,h.fixture.text);
 s=await h.run();assert.equal(s.directionsRefresh.lastContentChangeAt,changed);assert.equal(field(s).firstSeenAt,first);assert.equal(pending(s).length,0);
 h.fixture.fail=true;s=await h.run();assert.equal(s.directionSources[0].status,'stale');assert.equal(field(s).officialText,h.fixture.text);
 h.fixture.fail=false;h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].status,'ready');assert.equal(s.directionSources[0].needsCheck,false);assert.equal(s.directionsRefresh.lastContentChangeAt,changed);assert.equal(h.requests.at(-1).headers['if-none-match'],'"fixture"');
});

test('original dates, operator edits and withdrawal survive collection; bad dates never become publishable proposals',async t=>{
 const h=setup(t);h.fixture.extra='<meta property="article:published_time" content="2020-01-01">';let s=await h.run();assert.equal(field(s).sourcePublishedAt,'2020-01-01T00:00:00.000Z');
 h.fixture.extra='<meta property="article:published_time" content="2020-02-01">';h.fixture.text='Our mission is to support a new research direction.';s=await h.run();assert.equal(field(s).officialText,original);assert.equal(pending(s)[0].reason,'publication_date_conflict');assert.equal(field(s).sourcePublishedAt,'2020-01-01T00:00:00.000Z');
 h.fixture.extra='<meta property="article:published_time" content="2020-01-01">';s=await h.run();const edited='Our mission is a deliberately edited local statement.';field(s).officialText=edited;h.write(s);h.fixture.text='Our mission is a different upstream statement.';s=await h.run();assert.equal(field(s).officialText,edited);assert.equal(pending(s)[0].reason,'editorial_conflict');
 s.companyDirections[0].published=false;h.write(s);h.fixture.text='Our mission is another upstream statement.';s=await h.run();assert.equal(s.companyDirections[0].published,false);assert.equal(field(s).officialText,edited);
 s.companyDirections[0].published=true;field(s).published=false;h.write(s);s=await h.run();assert.equal(field(s).published,false);assert.equal(field(s).officialText,edited);
 field(s).published=true;h.write(s);h.fixture.extra='<meta property="article:modified_time" content="2099-01-01">';s=await h.run();assert.equal(pending(s)[0].reason,'invalid_date');assert.equal(pending(s)[0].canApprove,false);
});

test('semantic candidates dedupe, supersede and reactivate; 304 cannot clear semantic failure',async t=>{
 const h=setup(t);await h.run();h.fixture.text='Release pricing details are available for customers.';let s=await h.run(),a=pending(s)[0];assert.equal(a.reason,'unrecognized_statement');assert.equal(a.canApprove,true);
 s=await h.run();assert.equal(s.directionCandidates.length,1);assert.equal(pending(s)[0].id,a.id);
 h.fixture.text='Commercial product announcements are available here.';s=await h.run();assert.equal(pending(s).length,1);assert.equal(s.directionCandidates.find(c=>c.id===a.id).status,'superseded');
 h.fixture.text='Release pricing details are available for customers.';s=await h.run();assert.equal(pending(s)[0].id,a.id);assert.equal(pending(s).length,1);
 h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].needsCheck,true);assert.equal(pending(s)[0].id,a.id);assert.equal(field(s).officialText,original);
 h.fixture.status=200;h.fixture.text='Our mission is to make useful AI available to researchers.';s=await h.run();assert.equal(pending(s).length,0);assert.equal(field(s).officialText,h.fixture.text);assert.equal(s.directionSources[0].needsCheck,false);
});

test('unrelated concurrent content is retained and startup/stop scheduling is bounded',async t=>{
 const h=setup(t);await h.run();h.fixture.text='Our mission is to serve researchers across the world.';
 h.fixture.hook=async()=>{const current=h.read();current.models=[{id:'concurrent-model'}];publishContentSnapshot({...current,revision:current.revision+1},{targetPath:h.outputPath,expectedRevision:current.revision});};let s=await h.run();assert.equal(s.models[0].id,'concurrent-model');assert.equal(field(s).officialText,h.fixture.text);
 let scheduled=0,cleared=0;const scheduledJob=createDirectionsRefresh({config:{companies:[],directionSources:[]},outputPath:h.outputPath,setIntervalImpl:()=>{scheduled++;return{unref(){}}},clearIntervalImpl:()=>cleared++});scheduledJob.start();scheduledJob.start();assert.equal(scheduledJob.status().scheduled,true);await scheduledJob.settled();scheduledJob.stop();assert.equal(scheduledJob.status().scheduled,false);assert.equal(scheduled,1);assert.equal(cleared,1);
});

test('candidate processing requires real operator; uses semantic rebase and protects stale fields/config',async t=>{
 const h=setup(t);await h.run();h.fixture.text='New unrecognized official direction for review.';let s=await h.run(),action=input(s);
 for(const actor of[null,{...operator,isAdmin:false},{...operator,isDemo:true},{...operator,emailVerifiedAt:null}])await assert.rejects(h.job.reviewCandidate(action,actor),e=>e.status===403);
 await assert.rejects(h.job.reviewCandidate({...action,expectedRevision:-1},operator),e=>e.status===400);
 await assert.rejects(h.job.reviewCandidate({...action,expectedRevision:s.revision+1},operator),e=>e.status===409);
 await assert.rejects(h.job.reviewCandidate({...action,fingerprint:directionHash('wrong candidate version')},operator),e=>e.status===409);
 // A periodic check changes only revision: fingerprint and the protected public field still match.
 s=await h.run();const accepted=await h.job.reviewCandidate(action,operator);assert.equal(accepted.status,'accepted');assert.equal(field(h.read()).officialText,h.fixture.text);const revision=h.read().revision;
 const again=await h.job.reviewCandidate(action,operator);assert.equal(again.alreadyProcessed,true);assert.equal(h.read().revision,revision);
 h.fixture.text='Another unrecognized direction for separate review.';s=await h.run();action=input(s);field(s).officialText='Our mission was edited after candidate discovery.';h.write(s);await assert.rejects(h.job.reviewCandidate(action,operator),e=>e.status===409);
 assert.equal(field(h.read()).officialText,'Our mission was edited after candidate discovery.');
});

test('ignored candidates are idempotent; changed source policy and withdrawn fields cannot be accepted',async t=>{
 const h=setup(t);await h.run();h.fixture.text='An unfamiliar official statement to review.';let s=await h.run(),action=input(s,'ignore');await h.job.reviewCandidate(action,operator);assert.equal((await h.job.reviewCandidate(action,operator)).alreadyProcessed,true);s=await h.run();assert.equal(pending(s).length,0);
 h.fixture.text='Another unfamiliar official statement to review.';s=await h.run();action=input(s);h.source.endpoint='https://example.com/changed-about';await assert.rejects(h.job.reviewCandidate(action,operator),e=>e.status===409);h.source.endpoint='https://example.com/about';h.source.semanticMarkers=['different intent'];await assert.rejects(h.job.reviewCandidate(action,operator),e=>e.status===409);h.source.semanticMarkers=['mission'];
 s=h.read();field(s).published=false;h.write(s);await assert.rejects(h.job.reviewCandidate(action,operator),e=>[400,409].includes(e.status));
});

test('a first unsuccessful semantic body stays unresolved on 304 until an operator verifies its proposal',async t=>{
 const h=setup(t);h.fixture.text='An unfamiliar initial official statement for review.';let s=await h.run();assert.equal(s.directionSources[0].lastSuccessAt,undefined);assert.equal(pending(s).length,1);const action=input(s);
 h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].needsCheck,true);assert.equal(s.directionSources[0].status,'unavailable');await h.job.reviewCandidate(action,operator);
 s=await h.run();assert.equal(s.directionSources[0].status,'ready');assert.equal(s.directionSources[0].needsCheck,false);assert.equal(field(s).officialText,h.fixture.text);
});

test('identity mismatch and transport failure preserve public content without fabricating approvable text',async t=>{
 const h=setup(t);await h.run();h.source.requiredText=['Other Organization'];let s=await h.run();assert.equal(field(s).officialText,original);assert.equal(pending(s)[0].identityVerified,false);assert.equal(pending(s)[0].canApprove,false);assert.equal(pending(s)[0].proposalText,null);
 const count=s.directionCandidates.length;h.fixture.fail=true;s=await h.run();assert.equal(s.directionCandidates.length,count);assert.equal(s.directionSources[0].needsCheck,true);
});

test('accepted semantic version survives identical 200, unrelated HTML changes and 304 without republishing',async t=>{
 const h=setup(t);await h.run();h.fixture.text='An unfamiliar official direction for explicit operator review.';let s=await h.run();await h.job.reviewCandidate(input(s),operator);s=h.read();const changed=s.directionsRefresh.lastContentChangeAt;
 for(const extra of['','<script>nonce = 42</script><nav>Unrelated navigation update</nav>']){h.fixture.extra=extra;s=await h.run();assert.equal(pending(s).length,0);assert.equal(s.directionSources[0].needsCheck,false);assert.equal(s.directionsRefresh.lastContentChangeAt,changed);assert.equal(field(s).officialText,h.fixture.text);}
 h.fixture.status=304;s=await h.run();assert.equal(pending(s).length,0);assert.equal(s.directionSources[0].needsCheck,false);
});

test('accepted date-conflict version retains original date across 200/304; new remote dates reopen review',async t=>{
 const h=setup(t);h.fixture.extra='<meta property="article:published_time" content="2020-01-01">';await h.run();h.fixture.extra='<meta property="article:published_time" content="2020-02-01">';h.fixture.text='Our mission is to support a new scientific direction.';let s=await h.run();await h.job.reviewCandidate(input(s),operator);
 s=await h.run();assert.equal(pending(s).length,0);assert.equal(s.directionSources[0].needsCheck,false);assert.equal(field(s).sourcePublishedAt,'2020-01-01T00:00:00.000Z');
 h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].needsCheck,false);h.fixture.status=200;h.fixture.extra+='<meta property="article:modified_time" content="2020-03-01">';s=await h.run();assert.equal(pending(s).length,1);assert.equal(field(s).sourcePublishedAt,'2020-01-01T00:00:00.000Z');assert.equal(pending(s)[0].sourceUpdatedAt,'2020-03-01T00:00:00.000Z');
});

test('approval does not authorize new semantic text, new source policy or later manual field edits',async t=>{
 const h=setup(t);await h.run();h.fixture.text='An unfamiliar direction initially checked by an operator.';let s=await h.run();await h.job.reviewCandidate(input(s),operator);const receipt=h.read().companyDirections[0].fields.statedGoal.sourceApproval;
 assert.ok(receipt);h.fixture.text='A genuinely different unfamiliar direction requiring review.';s=await h.run();assert.equal(pending(s).length,1);await h.job.reviewCandidate(input(s),operator);
 h.source.semanticMarkers=['another intent'];s=await h.run();assert.equal(pending(s).length,1);await h.job.reviewCandidate(input(s),operator);
 s=h.read();field(s).editorialSummary='A later deliberate editorial change.';h.write(s);h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].needsCheck,true);assert.equal(field(s).editorialSummary,'A later deliberate editorial change.');h.fixture.status=200;s=await h.run();assert.equal(pending(s).length,1);
});

test('new recognized content still updates automatically after an earlier accepted semantic exception',async t=>{
 const h=setup(t);await h.run();h.fixture.text='An unfamiliar direction initially checked by an operator.';let s=await h.run();await h.job.reviewCandidate(input(s),operator);h.fixture.text='Our mission is to provide a new clearly stated research direction.';s=await h.run();assert.equal(pending(s).length,0);assert.equal(field(s).officialText,h.fixture.text);assert.equal(field(s).sourceApproval,undefined);
});

test('unrecognized semantics cannot hide future or malformed source dates behind approvable text',async t=>{
 const h=setup(t);await h.run();h.fixture.text='An unfamiliar statement with an unsafe source date.';h.fixture.extra='<meta property="article:modified_time" content="2099-01-01">';let s=await h.run();assert.equal(pending(s)[0].reason,'invalid_date');assert.equal(pending(s)[0].canApprove,false);assert.equal(field(s).officialText,original);
});

test('returning to adopted A supersedes pending B; retained B form stays stale through network failure and 304',async t=>{
 const h=setup(t);await h.run();const a='A source direction explicitly adopted after meaning review.',b='A different remote direction waiting for operator review.';h.fixture.text=a;let s=await h.run();const adoptedA=input(s);await h.job.reviewCandidate(adoptedA,operator);const changed=h.read().directionsRefresh.lastContentChangeAt;
 h.fixture.text=b;s=await h.run();const retainedB=input(s);assert.equal(pending(s).length,1);h.fixture.text=a;s=await h.run();assert.equal(pending(s).length,0);assert.equal(s.directionCandidates.find(c=>c.id===retainedB.id).status,'superseded');assert.equal(s.directionSources[0].needsCheck,false);assert.equal(field(s).officialText,a);assert.equal(s.directionsRefresh.lastContentChangeAt,changed);
 const revision=s.revision;await assert.rejects(h.job.reviewCandidate(retainedB,operator),e=>e.status===409);assert.equal(h.read().revision,revision);assert.equal((await h.job.reviewCandidate(adoptedA,operator)).alreadyProcessed,true);
 h.fixture.fail=true;s=await h.run();assert.equal(s.directionSources[0].status,'stale');await assert.rejects(h.job.reviewCandidate(retainedB,operator),e=>e.status===409);assert.equal(field(h.read()).officialText,a);
 h.fixture.fail=false;h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].needsCheck,false);assert.equal(pending(s).length,0);await assert.rejects(h.job.reviewCandidate(retainedB,operator),e=>e.status===409);
});

test('adoption checks latest source version even if a stale pending status survives; versionless legacy is bounded',async t=>{
 const h=setup(t);await h.run();h.fixture.text='An unfamiliar captured statement for adoption.';let s=await h.run(),form=input(s),c=pending(s)[0];
 // Defence in depth: stale cache status or a retained form must not override a newer checked version.
 s.directionSources[0].fieldVersions.statedGoal=directionHash('a newer checked semantic version');h.write(s);await assert.rejects(h.job.reviewCandidate(form,operator),e=>e.status===409);
 delete c.sourceVersionHash;h.write(s);await assert.rejects(h.job.reviewCandidate(form,operator),e=>e.status===409);
 delete s.directionSources[0].fieldVersions;h.write(s);await assert.rejects(h.job.reviewCandidate(form,operator),e=>e.status===409);
 // Legacy has neither semantic receipt/baseline metadata nor any newer source-version observation.
 delete c.baseSemanticHash;h.write(s);await h.job.reviewCandidate(form,operator);assert.equal(field(h.read()).officialText,h.fixture.text);assert.equal(field(h.read()).sourceApproval,undefined);assert.equal((await h.job.reviewCandidate(form,operator)).alreadyProcessed,true);
});

test('last check outcome distinguishes content issues from fetch errors through 304 and normal recovery',async t=>{
 const h=setup(t);let s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'ready');const changed=s.directionsRefresh.lastContentChangeAt;
 h.fixture.text='An unfamiliar source direction still requires meaning review.';s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'content_issue');const candidate=pending(s)[0].id;assert.equal(s.directionsRefresh.lastContentChangeAt,changed);
 h.fixture.fail=true;s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'fetch_error');assert.equal(pending(s)[0].id,candidate);assert.equal(s.directionsRefresh.lastContentChangeAt,changed);
 h.fixture.fail=false;h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'content_issue');assert.equal(s.directionSources[0].needsCheck,true);assert.equal(s.directionsRefresh.lastContentChangeAt,changed);
 h.fixture.status=200;h.fixture.text='Our mission is to support a clear public research direction.';s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'ready');assert.equal(pending(s).length,0);
 h.fixture.fail=true;s=await h.run();const latestChange=s.directionsRefresh.lastContentChangeAt;assert.equal(s.directionSources[0].lastCheckOutcome,'fetch_error');h.fixture.fail=false;h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'ready');assert.equal(s.directionsRefresh.lastContentChangeAt,latestChange);
});

test('accept clears a resolved content outcome; ignore preserves it and never claims a content update',async t=>{
 const h=setup(t);await h.run();h.fixture.text='A source statement needing explicit operator meaning review.';let s=await h.run();const unchanged=s.directionsRefresh.lastContentChangeAt;await h.job.reviewCandidate(input(s,'ignore'),operator);s=h.read();assert.equal(s.directionSources[0].lastCheckOutcome,'content_issue');assert.equal(s.directionsRefresh.lastContentChangeAt,unchanged);
 h.fixture.text='A different source statement needing explicit meaning review.';s=await h.run();await h.job.reviewCandidate(input(s),operator);s=h.read();assert.equal(s.directionSources[0].lastCheckOutcome,'ready');assert.equal(s.directionSources[0].needsCheck,false);
});

test('adopting a checked candidate preserves the latest fetch failure and timestamps until a real 200 or 304 recovers',async t=>{
 for(const recoveryStatus of[200,304]){
  const h=setup(t);await h.run();h.fixture.text='A captured source statement requiring operator meaning review.';let s=await h.run();const form=input(s);h.fixture.fail=true;s=await h.run();const failed={...s.directionSources[0]};h.advance();await h.job.reviewCandidate(form,operator);s=h.read();
  assert.equal(field(s).officialText,h.fixture.text);assert.equal(s.directionSources[0].lastCheckOutcome,'fetch_error');assert.equal(s.directionSources[0].status,failed.status);assert.equal(s.directionSources[0].needsCheck,true);assert.equal(s.directionSources[0].hasContentIssue,false);assert.equal(s.directionSources[0].lastAttemptAt,failed.lastAttemptAt);assert.equal(s.directionSources[0].lastSuccessAt,failed.lastSuccessAt);const changed=s.directionsRefresh.lastContentChangeAt;
  h.fixture.fail=false;h.fixture.status=recoveryStatus;s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'ready');assert.equal(s.directionSources[0].status,'ready');assert.equal(s.directionSources[0].needsCheck,false);assert.notEqual(s.directionSources[0].lastSuccessAt,failed.lastSuccessAt);assert.equal(s.directionsRefresh.lastContentChangeAt,changed);
 }
});

test('after adoption and fetch recovery, a remaining semantic issue still requires content review',async t=>{
 const h=setup(t);h.source.fields=['principles','statedGoal'];h.seed.directions.principles={status:'supported',sourceQuote:'An explicitly stated original principle.',sourceId:h.source.id,sourceUrl:h.source.endpoint,references:[]};await h.run();h.fixture.text='A captured unfamiliar direction needing operator confirmation.';let s=await h.run();const candidate=pending(s).find(c=>c.fieldKey==='statedGoal'),form={id:candidate.id,fingerprint:candidate.fingerprint,expectedRevision:s.revision,action:'accept',confirmMeaning:true};h.fixture.fail=true;s=await h.run();await h.job.reviewCandidate(form,operator);s=h.read();assert.equal(s.directionSources[0].lastCheckOutcome,'fetch_error');assert.equal(s.directionSources[0].hasContentIssue,true);
 h.fixture.fail=false;h.fixture.status=304;s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'content_issue');assert.equal(s.directionSources[0].needsCheck,true);assert.equal(pending(s)[0].fieldKey,'principles');
 h.fixture.status=200;h.fixture.extra='<p>An explicitly stated original principle.</p>';s=await h.run();assert.equal(s.directionSources[0].lastCheckOutcome,'ready');assert.equal(s.directionSources[0].needsCheck,false);assert.equal(pending(s).length,0);
});
