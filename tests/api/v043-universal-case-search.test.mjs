import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempDisposableSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startTestServer } from '../helpers/test-server.mjs';
import { createCaseSearch } from '../../server/domain/case-search.mjs';
import { rulePlan } from '../../server/domain/case-search-query.mjs';
import { saveAdminConfig } from '../../server/domain/admin-runtime-config.mjs';
import { createSearchCache } from '../../server/domain/case-search-cache.mjs';
import { publishedWorkMetrics } from '../../server/domain/works.mjs';

test('pins replace auto selections and cached search always rechecks public works',async t=>{
  const dir=mkdtempDisposableSync(join(tmpdir(),'case-search-'));
  const original={...process.env};
  process.env.DATA_PATH=join(dir.path,'store.json');
  const cache=createSearchCache(':memory:');
  t.after(()=>{cache.close();dir.remove();process.env=original;});
  const creatorWorks=Array.from({length:13},(_,i)=>({
    id:'w'+i,title:'OCR '+i,authorId:'author',status:'published',stats:{views:100-i},
    allowDemoEmbed:true,demoUrl:'https://example.org'
  }));
  const store={creatorWorks,users:[{id:'author',email:'author@example.test'}]};
  const ids=creatorWorks.map(w=>w.id);
  const pin=pinnedWorkIds=>saveAdminConfig({caseDeployment:{pinnedWorkIds}},{publishedWorkIds:ids});
  const selected=()=>publishedWorkMetrics(store).ranked.filter(x=>x.canTryOnPlatform).map(x=>x.work.id);
  saveAdminConfig({externalSearch:{githubToken:'fake-github-key',webSearchApiKey:'fake-web-key',webSearchProvider:'brave'}});
  pin(ids.slice(10));
  assert.deepEqual(selected(),[...ids.slice(0,7),...ids.slice(10)]);
  let calls=0;
  const search=createCaseSearch({cache,fetchImpl:async (url,options)=>{
    calls++;
    assert.equal(options.redirect,'error');
    const host=new URL(url).hostname;
    if(host==='api.github.com')return Response.json({items:[
      {html_url:'https://github.com/a/b',full_name:'a/b',homepage:'http://bad.test'},
      {html_url:'https://github.com/c/d',description:'fake-github-key'}]});
    if(host==='huggingface.co')return Response.json([{id:'a/ocr',runtime:{stage:'RUNNING'}}]);
    if(host==='api.search.brave.com')return Response.json({web:{results:[
      {title:'duplicate',url:'https://github.com/a/b/?utm_source=x'},
      {title:'unsafe',url:'javascript:alert(1)'},{title:'Web',url:'https://example.org/ocr'}]}});
    throw Error('unexpected request');
  }});
  const run=()=>search({query:'OCR',readSite:()=>({store})});
  const first=await run();
  assert.deepEqual([...new Set(first.items.map(x=>x.source))],['site','github','huggingface','curated','web']);
  assert.doesNotMatch(JSON.stringify(first),/fake-|duplicate|unsafe|bad.test/);
  assert.ok(first.items.find(x=>x.id==='w12').canTryOnPlatform);
  pin(ids.slice(3));
  assert.deepEqual(selected(),ids.slice(3));
  pin([]);
  assert.deepEqual(selected(),ids.slice(0,10));
  creatorWorks[0].status='draft';
  const second=await run();
  assert.equal(second.cacheHit,true);
  assert.ok(!second.items.some(x=>x.id==='w0'));
  assert.equal(second.items.find(x=>x.id==='w12').canTryOnPlatform,false);
  assert.equal(calls,3);
  const queries=[];
 const formula=createCaseSearch({cache,fetchImpl:async url=>{
  const target=new URL(url);
  queries.push(target.searchParams.get('q')||target.searchParams.get('search'));
  return target.hostname==='huggingface.co'?Response.json([{id:'demo/latex'}]):Response.json({items:[{html_url:'https://github.com/demo/latex'}]});
 }});
 const match=await formula({query:'手写公式转LaTeX',readSite:()=>({store})});
 assert.deepEqual(queries.slice(0,2),['(latex ocr) in:name,description,topics archived:false stars:>=20','latex']);
 assert.ok(match.items.some(x=>x.id==='easywrite'));
 assert.ok(match.items.some(x=>x.title==='Mathpix'));
 assert.ok(match.items.some(x=>x.source==='github'));
 assert.ok(match.items.some(x=>x.source==='huggingface'));
 const degraded=createCaseSearch({cache,fetchImpl:async url=>url.includes('github')?new Promise(()=>{}):new Response('',{status:503})});
  const result=await degraded({query:'LaTeX',readSite:()=>({store})});
  assert.deepEqual(result.degradedSources,['github','huggingface','web']);
  assert.ok(result.items.some(x=>x.title==='Mathpix'));
});

test('natural language planning, spam filtering, relaxed retry and no empty-external cache deadlock',async t=>{
  const cache=createSearchCache(':memory:');
  t.after(()=>cache.close());
  const meetingPlan=rulePlan('帮我把会议录音整理成纪要');
  assert.equal(meetingPlan.hasEnglishTerms,true);
  assert.ok(meetingPlan.enKeywords.some(k=>/meeting|transcription|summary/i.test(k)));
  assert.ok(!meetingPlan.enKeywords.some(k=>/[\p{Script=Han}]/u.test(k)));
  const pdfPlan=rulePlan('把PDF里的表格批量提取出来');
  assert.equal(pdfPlan.hasEnglishTerms,true);
  assert.ok(pdfPlan.enKeywords.some(k=>/pdf|table|spreadsheet/i.test(k)));
  const unmappedPlan=rulePlan('我想找个赛博算命看相的');
  assert.equal(unmappedPlan.hasEnglishTerms,false);
  assert.deepEqual(unmappedPlan.enKeywords,[]);

  let unmappedExternalCalls=0;
  const unmappedSearch=createCaseSearch({cache,fetchImpl:async url=>{
    if(url.includes('api.github.com')||url.includes('huggingface.co'))unmappedExternalCalls++;
    return Response.json({items:[]});
  }});
  await unmappedSearch({query:'我想找个赛博算命看相的',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.equal(unmappedExternalCalls,0);

  let ghCalls=0;
  const spamAndRelaxSearch=createCaseSearch({cache,fetchImpl:async url=>{
    const u=new URL(url);
    if(u.hostname==='api.github.com'){
      ghCalls++;
      if(ghCalls===1){
        return Response.json({items:[
          {html_url:'https://github.com/cirosantilli/china-dictatorship',full_name:'cirosantilli/china-dictatorship',description:'spam',stargazers_count:9999},
          {html_url:'https://github.com/pxvr-official/1',full_name:'pxvr-official/1',description:'spam',stargazers_count:500},
          {html_url:'https://github.com/demo/Some-Many-Books',full_name:'demo/Some-Many-Books',description:'书单'.repeat(100),language:null,stargazers_count:300},
          {html_url:'https://github.com/openai/whisper',full_name:'openai/whisper',description:'Robust Speech Recognition',language:'Python',stargazers_count:70000}
        ]});
      }
      return Response.json({items:[
        {html_url:'https://github.com/ggerganov/whisper.cpp',full_name:'ggerganov/whisper.cpp',description:'Port of Whisper in C/C++',language:'C++',stargazers_count:35000}
      ]});
    }
    if(u.hostname==='huggingface.co')return Response.json([]);
    return Response.json({});
  }});
  const meetingRes=await spamAndRelaxSearch({query:'帮我把会议录音整理成纪要',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.equal(ghCalls,2);
  const titles=meetingRes.items.map(x=>x.title);
  assert.ok(titles.includes('openai/whisper'));
  assert.ok(titles.includes('ggerganov/whisper.cpp'));
  assert.ok(titles.includes('通义听悟'));
  assert.ok(titles.includes('飞书妙记'));
  assert.doesNotMatch(JSON.stringify(meetingRes.items),/cirosantilli|china-dictatorship|pxvr-official|Some-Many-Books/);

  const emptySearch=createCaseSearch({cache,fetchImpl:async url=>{
    return url.includes('huggingface.co')?Response.json([]):Response.json({items:[]});
  }});
  const e1=await emptySearch({query:'quantum-circuit-xyz',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  const e2=await emptySearch({query:'quantum-circuit-xyz',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.equal(e1.cacheHit,false);
  assert.equal(e2.cacheHit,false);
});

test('public HTTP endpoint enforces scope, cache and guest limit',async t=>{
  const server=await startTestServer();
  t.after(server.stop);
  const get=()=>fetch(server.baseUrl+'/api/public/case-search?q=EasyWrite&scope=site');
  const first=await get();
  assert.equal(first.status,200);
  assert.equal((await first.json()).items[0].id,'easywrite');
  assert.equal((await (await get()).json()).cacheHit,true);
  for(let i=0;i<4;i++)assert.equal((await get()).status,200);
  assert.equal((await get()).status,429);
});
