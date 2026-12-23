import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempDisposableSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startTestServer } from '../helpers/test-server.mjs';
import { createCaseSearch } from '../../server/domain/case-search.mjs';
import { rulePlan, compileSearchPlan } from '../../server/domain/case-search-query.mjs';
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
  return target.hostname==='huggingface.co'?Response.json([{id:'demo/latex'}]):Response.json({items:[{html_url:'https://github.com/demo/latex',language:'Python'}]});
 }});
 const match=await formula({query:'手写公式转LaTeX',readSite:()=>({store})});
 assert.deepEqual(queries.slice(0,2),['latex ocr archived:false','latex']);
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
      return Response.json({items:[
        {html_url:'https://github.com/cirosantilli/china-dictatorship',full_name:'cirosantilli/china-dictatorship',description:'spam',language:'Python',stargazers_count:9999},
        {html_url:'https://github.com/pxvr-official/1',full_name:'pxvr-official/1',description:'spam',language:'JavaScript',stargazers_count:500},
        {html_url:'https://github.com/demo/Some-Many-Books',full_name:'demo/Some-Many-Books',description:'书单'.repeat(100),language:null,stargazers_count:300},
        {html_url:'https://github.com/demo/no-lang-seo',full_name:'demo/no-lang-seo',description:'meeting transcription summary',language:null,stargazers_count:200},
        {html_url:'https://github.com/openai/whisper',full_name:'openai/whisper',description:'Robust Speech Recognition',language:'Python',stargazers_count:70000}
      ]});
    }
    if(u.hostname==='huggingface.co')return Response.json([]);
    return Response.json({});
  }});
  const meetingRes=await spamAndRelaxSearch({query:'帮我把会议录音整理成纪要',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.equal(ghCalls,2);
  const titles=meetingRes.items.map(x=>x.title);
  assert.ok(titles.includes('openai/whisper'));
  assert.ok(titles.includes('通义听悟'));
  assert.ok(titles.includes('飞书妙记'));
  assert.doesNotMatch(JSON.stringify(meetingRes.items),/cirosantilli|china-dictatorship|pxvr-official|Some-Many-Books/);

  let relaxCalls=0;
  const relaxSearch=createCaseSearch({cache,fetchImpl:async url=>{
    const u=new URL(url);
    if(u.hostname==='api.github.com'){
      relaxCalls++;
      if(relaxCalls===1)return Response.json({items:[]});
      return Response.json({items:[{html_url:'https://github.com/demo/calc-rul',full_name:'demo/calc-rul',description:'remaining useful life',language:'Python',stargazers_count:3}]});
    }
    return u.hostname==='huggingface.co'?Response.json([]):Response.json({});
  }});
  const relaxRes=await relaxSearch({query:'钙钛矿寿命预测',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.equal(relaxCalls,2);
  assert.ok(relaxRes.items.some(x=>x.title==='demo/calc-rul'));

  const emptySearch=createCaseSearch({cache,fetchImpl:async url=>{
    return url.includes('huggingface.co')?Response.json([]):Response.json({items:[]});
  }});
  const e1=await emptySearch({query:'quantum-circuit-xyz',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  const e2=await emptySearch({query:'quantum-circuit-xyz',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.equal(e1.cacheHit,false);
  assert.equal(e2.cacheHit,false);
});

test('v0.45 relevance-first ranking, <=6 char unknown-Han LLM trigger and anti-collapse',async t=>{
  const cache=createSearchCache(':memory:');
  t.after(()=>cache.close());
  const dir=mkdtempDisposableSync(join(tmpdir(),'case-search-v45-'));
  const original={...process.env};
  process.env.DATA_PATH=join(dir.path,'store.json');
  t.after(()=>{dir.remove();process.env=original;});

  // 1. 2-star domain+task repo must outrank 30k-star generic repo
  const rankSearch=createCaseSearch({cache,fetchImpl:async url=>{
    const u=new URL(url);
    if(u.hostname==='api.github.com'){
      assert.equal(u.searchParams.get('sort'),null);
      assert.ok(!u.searchParams.get('q').includes('stars:>=20'));
      return Response.json({items:[
        {html_url:'https://github.com/big/ts-lib',full_name:'big/ts-lib',description:'General time series library',language:'Python',stargazers_count:30000},
        {html_url:'https://github.com/lab/electrolyzer-ts',full_name:'lab/electrolyzer-ts',description:'Electrolyzer time series forecasting',language:'Python',stargazers_count:2}
      ]});
    }
    return u.hostname==='huggingface.co'?Response.json([]):Response.json({});
  }});
  const rankRes=await rankSearch({query:'电解槽时序预测',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  const ghTitles=rankRes.items.filter(x=>x.source==='github').map(x=>x.title);
  assert.deepEqual(ghTitles,['lab/electrolyzer-ts','big/ts-lib']);

  // 2. <=6 char Chinese query with unknown Han chars triggers LLM compiler when enabled
  let llmCalled=0;
  const compiled=await compileSearchPlan('钙钛矿预测',{
    config:{
      searchLlm:{enabled:true,baseUrl:'https://api.openai.com/v1',model:'gpt-4o-mini',apiKey:'sk-test-key',dailyLimit:10},
      externalSearch:{}
    },
    cache,
    fetchImpl:async ()=>{
      llmCalled++;
      return Response.json({choices:[{message:{content:JSON.stringify({
        zhKeywords:['钙钛矿','寿命预测'],enKeywords:['perovskite','forecasting'],
        githubTopics:['perovskite'],needType:'open_source',preferRunnable:false
      })}}]});
    }
  });
  assert.equal(llmCalled,1);
  assert.equal(compiled.enKeywords[0],'perovskite');

  // 3. Different domain queries without LLM do not collapse to identical GitHub queries
  const sentQueries=[];
  const noCollapse=createCaseSearch({cache,fetchImpl:async url=>{
    const u=new URL(url);
    if(u.hostname==='api.github.com')sentQueries.push(u.searchParams.get('q'));
    return u.hostname==='huggingface.co'?Response.json([]):Response.json({items:[
      {html_url:'https://github.com/demo/r1',full_name:'demo/r1',language:'Python',stargazers_count:1},
      {html_url:'https://github.com/demo/r2',full_name:'demo/r2',language:'Python',stargazers_count:2},
      {html_url:'https://github.com/demo/r3',full_name:'demo/r3',language:'Python',stargazers_count:3}
    ]});
  }});
  await noCollapse({query:'钙钛矿寿命预测',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  await noCollapse({query:'质子膜寿命预测',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.notEqual(sentQueries[0],sentQueries[1]);
  assert.match(sentQueries[0],/钙钛矿/);
  assert.match(sentQueries[1],/质子膜/);

  // 4. Generic suffix words like '模型' are stripped from residualZh and <3 primary results merge fallback
  const modelPlan=rulePlan('电解槽时序预测模型');
  assert.deepEqual(modelPlan.residualZh,[]);
  assert.equal(modelPlan.hasResidualUnknownHan,false);
  const electrolyzerQueries=[];
  const electrolyzerSearch=createCaseSearch({cache,fetchImpl:async url=>{
    const u=new URL(url);
    if(u.hostname==='api.github.com'){
      const q=u.searchParams.get('q');
      electrolyzerQueries.push(q);
      if(electrolyzerQueries.length===1){
        return Response.json({items:[{html_url:'https://github.com/a/elec-1',full_name:'a/elec-1',description:'electrolyzer forecasting',language:'Python',stargazers_count:5}]});
      }
      return Response.json({items:[{html_url:'https://github.com/NatLabRockies/electrolyzer',full_name:'NatLabRockies/electrolyzer',description:'electrolyzer model',language:'Python',stargazers_count:40}]});
    }
    return u.hostname==='huggingface.co'?Response.json([]):Response.json({});
  }});
  const elecRes=await electrolyzerSearch({query:'电解槽时序预测模型',readSite:()=>({store:{creatorWorks:[],users:[]}})});
  assert.equal(electrolyzerQueries[0],'electrolyzer forecasting archived:false');
  assert.equal(electrolyzerQueries[1],'electrolyzer archived:false');
  assert.ok(elecRes.items.some(x=>x.title==='NatLabRockies/electrolyzer'));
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
