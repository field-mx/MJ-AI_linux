import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';import {tmpdir} from 'node:os';
const now='2026-10-22T11:00:00.000Z';
test('CSV handles quoted commas, multiline fields and rejects truncated rows',async()=>{
 const {parseCsv}=await import('../../server/content/ranking-sources.mjs');
 assert.deepEqual(parseCsv('name,value\r\n"model, a","two\nlines"\r\n'),[{name:'model, a',value:'two\nlines'}]);
 assert.throws(()=>parseCsv('name,value\n"unterminated,3'),/CSV/);
});
test('Epoch keeps ECI scale, confidence intervals, country and model release date',async()=>{
 const {normalizeEpoch}=await import('../../server/content/ranking-sources.mjs');
 const batch=normalizeEpoch('Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization)\na,A,168.3,165,172,2026-09-01,Example,China\nb,B,,0,0,2026-10-01,Other,USA\n',{id:'epoch',homepageUrl:'https://epoch.ai/eci'},now);
 assert.equal(batch.rankings[0].entries.length,1);const e=batch.rankings[0].entries[0];assert.equal(e.score,168.3);assert.equal(e.creatorRegion,'CN');assert.equal(e.scoreLow,165);assert.equal(e.taskCost,null);
 assert.equal(batch.rankings[0].publishedAt,null);assert.equal(e.releasedAt,'2026-09-01T00:00:00.000Z');
});
test('LiveBench follows category mean and question-weighted cost without inventing missing costs',async()=>{
 const {normalizeLiveBench}=await import('../../server/content/ranking-sources.mjs');
 const batch=normalizeLiveBench({table:'model,coding,research\nqwen-test,80,60\nclaude-test,100,\n',categories:{Coding:['coding'],Research:['research']},cost:'model,coding,research,nq_coding,nq_research\nqwen-test,10,30,2,3\n',release:'20261014',updatedAt:'2026-10-20T07:18:12Z'},{id:'lb',homepageUrl:'https://livebench.ai/'},now);
 const s=batch.rankings.find(s=>s.dimension==='overall');assert.equal(s.entries.find(e=>e.sourceModelName==='qwen-test').score,70);assert.equal(s.entries.find(e=>e.sourceModelName==='qwen-test').taskCost,8);
 assert.equal(s.entries.find(e=>e.sourceModelName==='claude-test').taskCost,null);assert.equal(s.publishedAt,'2026-10-14T00:00:00.000Z');
 assert.ok(batch.rankings.find(s=>s.dimension==='coding').scenarioIds.includes('programming'));
});
test('LiveCodeBench uses a common full question window and retains zero scores',async()=>{
 const {normalizeLiveCodeBench}=await import('../../server/content/ranking-sources.mjs');
 const batch=normalizeLiveCodeBench({performances:[{question_id:'q1',model:'DeepSeek-test',date:1700000000000,'pass@1':0},{question_id:'q2',model:'DeepSeek-test',date:1700100000000,'pass@1':100},{question_id:'q1',model:'partial',date:1700000000000,'pass@1':100}]},{id:'lcb',homepageUrl:'https://livecodebench.github.io/'},now);
 assert.equal(batch.rankings[0].entries.length,1);assert.equal(batch.rankings[0].entries[0].score,50);assert.equal(batch.rankings[0].entries[0].sampleCount,2);
});
test('public fetch metadata honors 304 and CSV response',async()=>{
 const {fetchSource}=await import('../../server/content/fetch-source.mjs');
 const source={endpoint:'https://epoch.ai/data/eci_scores.csv',format:'csv',allowedHosts:['epoch.ai']};
 const raw=await fetchSource(source,{metadata:true,fetchImpl:async()=>new Response('a,b\nx,2',{headers:{etag:'v1','last-modified':'Tue, 20 Oct 2026 07:18:12 GMT'}})});
 assert.equal(raw.body,'a,b\nx,2');assert.equal(raw.etag,'v1');
 const checked=await fetchSource(source,{metadata:true,validators:{etag:'v1'},fetchImpl:async(_,opts)=>{assert.equal(opts.headers['if-none-match'],'v1');return new Response(null,{status:304});}});assert.equal(checked.notModified,true);
});
test('scheduled 304 checks retain scores and update successful-check time',async()=>{
 const {runIngestion}=await import('../../server/content/ingestion.mjs');
 const dir=mkdtempSync(join(tmpdir(),'ranking-ingest-')),outputPath=join(dir,'content.json');
 const sources=[{id:'eci',kind:'ranking',adapter:'epoch',format:'csv',endpoint:'https://epoch.ai/data/eci_scores.csv',homepageUrl:'https://epoch.ai/eci',allowedHosts:['epoch.ai'],permissionStatus:'approved'}];
 try{await runIngestion({sources,outputPath,clock:()=>now,fetchImpl:async()=>new Response('Model,eci\nModel A,168\n',{headers:{etag:'stable'}})});
  const first=JSON.parse(readFileSync(outputPath));
  const report=await runIngestion({sources,outputPath,clock:()=> '2026-10-22T11:05:00.000Z',fetchImpl:async(_,options)=>{assert.equal(options.headers['if-none-match'],'stable');return new Response(null,{status:304});}});
  const second=JSON.parse(readFileSync(outputPath));assert.deepEqual(second.rankings,first.rankings);assert.equal(second.sources[0].lastSuccessAt,'2026-10-22T11:05:00.000Z');assert.equal(report.sources[0].notModified,true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('verified StepFun and O3 configurations retain their organization for scope filtering',async()=>{
 const {normalizeLiveBench,normalizeLiveCodeBench}=await import('../../server/content/ranking-sources.mjs');
 const lb=normalizeLiveBench({table:'model,coding\nstep-5-preview,80\n',categories:{Coding:['coding']},release:'20261014'},{id:'lb'},now);
 assert.equal(lb.rankings[0].entries[0].creatorRegion,'CN');assert.equal(lb.models[0].creatorName,'StepFun');
 const lcb=normalizeLiveCodeBench({performances:[{question_id:'q',model:'O3 (High)','pass@1':80}]},{id:'lcb'},now);
 assert.equal(lcb.models[0].creatorName,'OpenAI');
});
