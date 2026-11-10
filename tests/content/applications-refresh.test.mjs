import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,dirname,resolve,basename} from 'node:path';
import {createApplicationsRefresh} from '../../server/content/applications-refresh.mjs';
import {parseApplicationSource} from '../../server/content/application-extract.mjs';
import {emptyContent,publishContentSnapshot} from '../../server/storage/content-store.mjs';
import {publicApplications} from '../../server/domain/applications.mjs';
const at='2026-11-10T11:00:00Z',endpoint='https://huggingface.co/blog/fixture/application';
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'applications-refresh-'));t.after(()=>{assert.equal(dirname(dir),resolve(tmpdir()));assert.ok(basename(dir).startsWith('applications-refresh-'));rmSync(dir,{recursive:true,force:true});});
 const outputPath=join(dir,'content.json'),fixture={title:'Fixture research example',method:'Representative public input is processed by the stated method.',result:'The author reports a scoped example, not a customer deployment.',published:'2020-01-01T00:00:00Z',updated:'2020-01-02T00:00:00Z',status:200,etag:'"fixture-v1"',invalid:false,fail:false,noise:'',hook:async()=>{}};
 const source={id:'application-fixture',applicationId:'app-source-fixture',name:'Fixture original source',endpoint,canonicalUrl:endpoint,allowedHosts:['huggingface.co'],format:'hf-blog',requiredText:['Fixture Lab'],titleIncludes:['Fixture'],verifiedLocator:true,sections:[{level:2,heading:'Method'},{level:2,heading:'Results'}],intervalSeconds:60,permissionStatus:'approved',enabled:true};
 const body=()=>fixture.invalid?'<title>Unexpected unavailable page</title>':`<title>${fixture.title}</title><link rel="canonical" href="${endpoint}"><script type="application/ld+json">${JSON.stringify({'@type':'SocialMediaPosting','@id':endpoint,url:endpoint,headline:fixture.title,datePublished:fixture.published,dateModified:fixture.updated})}</script>${fixture.noise}<div class="blog-content"><h1>${fixture.title}</h1><p>Fixture Lab</p><h2>Method</h2><p>${fixture.method}</p><h2>Results</h2><p>${fixture.result}</p></div>`;
 const parsed=parseApplicationSource(body(),source,at),seed={id:source.applicationId,kind:'source_case',title:'An independently edited application',industryId:'research',industryIds:['research','software'],taskIds:['research'],task:'A scoped research task',inputExample:'Public sample input',aiAssistedSteps:['Review source and run only in a suitable environment'],outputExample:'Author example result',limitations:'Not independently reproduced',sourceNature:'Author research example',sourceId:source.id,canonicalUrl:endpoint,evidenceUrls:[endpoint],sourceTitle:parsed.sourceTitle,sourceExcerpt:null,publishedAt:parsed.publishedAt,sourceUpdatedAt:parsed.sourceUpdatedAt,editorialSourceHash:parsed.sourceTextHash,curatedAt:'2026-11-10',editorial:true,published:true,relatedModelIds:[]};
 const config={cases:[seed],sources:[source]},requests=[];let clock=Date.parse(at);writeFileSync(outputPath,JSON.stringify(emptyContent()));
 const job=createApplicationsRefresh({config,outputPath,now:()=>clock,fetchImpl:async(url,options)=>{requests.push({url:String(url),headers:options.headers});await fixture.hook();if(fixture.fail)throw Error('Fixture failure with PRIVATE_CREDENTIAL');return fixture.status===304?new Response(null,{status:304,headers:{etag:fixture.etag}}):new Response(body(),{headers:{etag:fixture.etag}});}});t.after(()=>job.stop());
 const read=()=>JSON.parse(readFileSync(outputPath,'utf8')),write=value=>writeFileSync(outputPath,JSON.stringify(value)),run=async()=>{clock+=60001;job.trigger();await job.settled();assert.equal(job.status().lastError,null);return read();};
 return{job,source,seed,config,fixture,requests,body,read,write,run,outputPath,advance:ms=>clock+=ms};
}
const row=s=>s.applications.find(a=>a.id==='app-source-fixture'),state=s=>s.applicationSources[0];

test('first source fields are a real local addition, preserve original publication and six guides; repeats/304 do not republish',async t=>{
 const h=setup(t);let s=await h.run();assert.equal(s.applications.length,7);assert.equal(s.applications.filter(a=>a.id.startsWith('app-')&&!a.id.startsWith('app-source-')).length,6);assert.equal(row(s).publishedAt,h.seed.publishedAt);assert.equal(row(s).sourceTextHash,h.seed.editorialSourceHash);assert.ok(row(s).sourceExcerpt);assert.equal(state(s).lastCheckOutcome,'ready');const changed=s.applicationsRefresh.lastContentChangeAt,first=row(s).firstSeenAt;
 assert.ok(changed);h.fixture.noise='<nav>Changed unrelated navigation</nav><script>nonce=99</script>';s=await h.run();assert.equal(s.applicationsRefresh.lastContentChangeAt,changed);assert.equal(row(s).lastChangedAt,changed);assert.equal(row(s).firstSeenAt,first);
 h.fixture.status=304;s=await h.run();assert.equal(state(s).lastCheckOutcome,'ready');assert.equal(s.applicationsRefresh.lastContentChangeAt,changed);assert.equal(h.requests.at(-1).headers['if-none-match'],'"fixture-v1"');
});

test('definite source text changes publish automatically while independent Chinese annotations stay on their original hash',async t=>{
 const h=setup(t);let s=await h.run();const originalHash=row(s).sourceTextHash;h.fixture.result='The author now reports a different scoped experimental result.';s=await h.run();assert.notEqual(row(s).sourceTextHash,originalHash);assert.equal(row(s).editorialSourceHash,originalHash);assert.equal(row(s).outputExample,h.seed.outputExample);assert.equal(row(s).curatedAt,h.seed.curatedAt);assert.equal(publicApplications(s,h.config,h.job.status()).items.find(a=>a.id===h.seed.id).annotationMayBeOutdated,true);assert.equal(state(s).lastCheckOutcome,'ready');
});

test('parse failures discard validators, preserve reliable content and cannot recover on an unsolicited 304',async t=>{
 const h=setup(t);let s=await h.run(),success=state(s).lastSuccessAt,changed=s.applicationsRefresh.lastContentChangeAt,excerpt=row(s).sourceExcerpt;h.fixture.invalid=true;h.fixture.etag='"bad-new-body"';s=await h.run();assert.equal(state(s).lastCheckOutcome,'content_issue');assert.deepEqual(state(s).validators,{});assert.equal(state(s).validatedSourceHash,undefined);assert.equal(state(s).lastSuccessAt,success);assert.equal(row(s).sourceExcerpt,excerpt);assert.equal(s.applicationsRefresh.lastContentChangeAt,changed);
 h.fixture.status=304;s=await h.run();assert.equal(h.requests.at(-1).headers['if-none-match'],undefined);assert.equal(state(s).lastCheckOutcome,'content_issue');assert.equal(state(s).lastSuccessAt,success);
 h.fixture.status=200;h.fixture.invalid=false;h.fixture.etag='"recovered"';s=await h.run();assert.equal(state(s).lastCheckOutcome,'ready');assert.equal(state(s).validators.etag,'"recovered"');assert.equal(s.applicationsRefresh.lastContentChangeAt,changed);
});

test('transport failure keeps prior proof for valid 304 recovery without inventing success times or leaking errors',async t=>{
 const h=setup(t);let s=await h.run();const success=state(s).lastSuccessAt,changed=s.applicationsRefresh.lastContentChangeAt;h.fixture.fail=true;s=await h.run();assert.equal(state(s).lastCheckOutcome,'fetch_error');assert.equal(state(s).lastSuccessAt,success);assert.equal(s.applicationsRefresh.lastContentChangeAt,changed);assert.ok(!JSON.stringify(s).includes('PRIVATE_CREDENTIAL'));assert.equal(h.job.status().lastError,null);
 h.fixture.fail=false;h.fixture.status=304;s=await h.run();assert.equal(state(s).lastCheckOutcome,'ready');assert.notEqual(state(s).lastSuccessAt,success);assert.equal(s.applicationsRefresh.lastContentChangeAt,changed);
});

test('original date conflicts survive 304 and recover only when the source is consistent again',async t=>{
 const h=setup(t);let s=await h.run();const success=state(s).lastSuccessAt;h.fixture.published='2020-02-01T00:00:00Z';h.fixture.updated='2020-02-02T00:00:00Z';s=await h.run();assert.equal(row(s).publishedAt,h.seed.publishedAt);assert.ok(row(s).sourceConflict.fields.includes('publishedAt'));assert.equal(state(s).lastCheckOutcome,'content_issue');assert.equal(state(s).lastSuccessAt,success);
 h.fixture.status=304;s=await h.run();assert.equal(state(s).lastCheckOutcome,'content_issue');assert.equal(state(s).needsCheck,true);h.fixture.status=200;h.fixture.published=h.seed.publishedAt;h.fixture.updated=h.seed.sourceUpdatedAt;s=await h.run();assert.equal(state(s).lastCheckOutcome,'ready');assert.equal(row(s).sourceConflict,undefined);
});

test('manual annotations, classification, source overlaps and withdrawal receive three-way protection',async t=>{
 const h=setup(t);let s=await h.run();Object.assign(row(s),{title:'Locally edited title',industryIds:['education'],taskIds:['office'],sourceExcerpt:'Locally edited original-source excerpt.'});h.write(s);h.fixture.method='The source now explains another method with different input.';s=await h.run();assert.equal(row(s).title,'Locally edited title');assert.deepEqual(row(s).industryIds,['education']);assert.deepEqual(row(s).taskIds,['office']);assert.equal(row(s).sourceExcerpt,'Locally edited original-source excerpt.');assert.ok(row(s).sourceConflict.fields.includes('sourceExcerpt'));assert.equal(state(s).lastCheckOutcome,'content_issue');
 h.fixture.status=304;s=await h.run();assert.equal(state(s).needsCheck,true);row(s).sourceExcerpt=row(s).sourceSnapshot.sourceExcerpt;h.write(s);s=await h.run();assert.equal(state(s).lastCheckOutcome,'ready');row(s).published=false;h.write(s);h.fixture.status=200;h.fixture.result='A further source-original result changes its selected text.';s=await h.run();assert.equal(row(s).published,false);assert.ok(!publicApplications(s,h.config,h.job.status()).items.some(a=>a.id===h.seed.id));
});

test('source and case policy changes invalidate conditional requests; editorial updates merge only when unedited',async t=>{
 const h=setup(t);await h.run();h.seed.title='An authorized updated editorial title';let s=await h.run();assert.equal(h.requests.at(-1).headers['if-none-match'],undefined);assert.equal(row(s).title,h.seed.title);row(s).title='A manual local title';h.write(s);h.seed.title='A second configuration edit';s=await h.run();assert.equal(row(s).title,'A manual local title');assert.ok(row(s).sourceConflict.fields.includes('title'));assert.equal(state(s).lastCheckOutcome,'content_issue');
});

test('same-ID source impersonation and corrupted source proof cannot overwrite another record or legitimize 304',async t=>{
 const h=setup(t);let s=await h.run();row(s).canonicalUrl='https://example.org/another-source';h.write(s);const count=h.requests.length;s=await h.run();assert.equal(h.requests.length,count);assert.equal(row(s).canonicalUrl,'https://example.org/another-source');assert.equal(state(s).lastCheckOutcome,'content_issue');
 row(s).canonicalUrl=endpoint;h.write(s);s=await h.run();row(s).sourceSnapshot.sourceTextHash='a'.repeat(64);h.write(s);h.fixture.status=304;s=await h.run();assert.equal(h.requests.at(-1).headers['if-none-match'],undefined);assert.equal(state(s).lastCheckOutcome,'content_issue');
});

test('concurrent editorial and unrelated news/model/company writes survive latest-revision publication',async t=>{
 const h=setup(t);await h.run();h.fixture.result='The newly captured result is different from the initial source.';h.fixture.hook=async()=>{const s=h.read();row(s).title='Edited during fetch';s.models=[{id:'concurrent-model'}];s.news=[{id:'concurrent-news',sourceId:'fixture-news',canonicalUrl:'https://example.org/news'}];s.companies=[{id:'concurrent-company',name:'Concurrent Company'}];s.applications.push({id:'app-unrelated',kind:'editorial_guide',title:'Other retained application'});publishContentSnapshot({...s,revision:s.revision+1},{targetPath:h.outputPath,expectedRevision:s.revision});};const s=await h.run();assert.equal(row(s).title,'Edited during fetch');assert.equal(s.models[0].id,'concurrent-model');assert.equal(s.news[0].id,'concurrent-news');assert.equal(s.companies[0].id,'concurrent-company');assert.ok(s.applications.some(a=>a.id==='app-unrelated'));assert.ok(row(s).sourceExcerpt.includes('newly captured'));
});

test('daily source eligibility, idempotent scheduler start and generic corrupted-cache failure are bounded',async t=>{
 const h=setup(t);h.source.intervalSeconds=86400;await h.run();const count=h.requests.length,revision=h.read().revision;await h.run();assert.equal(h.requests.length,count);assert.equal(h.read().revision,revision);
 let scheduled=0,cleared=0;const job=createApplicationsRefresh({config:{cases:[],sources:[]},outputPath:h.outputPath,setIntervalImpl:()=>{scheduled++;return{unref(){}}},clearIntervalImpl:()=>cleared++});job.start();job.start();await job.settled();assert.equal(scheduled,1);job.stop();assert.equal(cleared,1);assert.equal(job.status().scheduled,false);
 writeFileSync(h.outputPath,'PRIVATE_INVALID_JSON');h.advance(86400001);h.job.trigger();await h.job.settled();assert.equal(h.job.status().lastError,'应用资料核对暂未完成，已保留可靠内容。');assert.equal(readFileSync(h.outputPath,'utf8'),'PRIVATE_INVALID_JSON');
});

test('a policy-changing fetch failure cannot relabel old validators/proof as valid for a subsequent 304',async t=>{
 const h=setup(t);await h.run();h.source.titleIncludes=['Fixture','research'];h.fixture.fail=true;let s=await h.run();assert.equal(state(s).lastCheckOutcome,'fetch_error');assert.deepEqual(state(s).validators,{});assert.equal(state(s).validatedSourceHash,undefined);
 h.fixture.fail=false;h.fixture.status=304;s=await h.run();assert.equal(h.requests.at(-1).headers['if-none-match'],undefined);assert.equal(state(s).lastCheckOutcome,'content_issue');h.fixture.status=200;s=await h.run();assert.equal(state(s).lastCheckOutcome,'ready');
});

test('a first 304 is rejected, and the configured original publication is protected even before the first cached source row',async t=>{
 const h=setup(t);h.fixture.status=304;let s=await h.run();assert.equal(row(s),undefined);assert.equal(state(s).lastSuccessAt,undefined);assert.equal(state(s).lastCheckOutcome,'content_issue');
 h.fixture.status=200;h.fixture.published='2020-03-01T00:00:00Z';h.fixture.updated='2020-03-02T00:00:00Z';s=await h.run();assert.equal(row(s).publishedAt,h.seed.publishedAt);assert.equal(state(s).lastCheckOutcome,'content_issue');assert.ok(row(s).sourceConflict.fields.includes('publishedAt'));
});
