import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempDisposableSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startTestServer } from '../helpers/test-server.mjs';
import { createCaseSearch } from '../../server/domain/case-search.mjs';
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
 assert.deepEqual(queries.slice(0,2),['latex ocr','latex']);
 assert.ok(match.items.some(x=>x.id==='easywrite'));
 assert.ok(match.items.some(x=>x.title==='Mathpix'));
 assert.ok(match.items.some(x=>x.source==='github'));
 assert.ok(match.items.some(x=>x.source==='huggingface'));
 const degraded=createCaseSearch({cache,fetchImpl:async url=>url.includes('github')?new Promise(()=>{}):new Response('',{status:503})});
  const result=await degraded({query:'LaTeX',readSite:()=>({store})});
  assert.deepEqual(result.degradedSources,['github','huggingface','web']);
  assert.ok(result.items.some(x=>x.title==='Mathpix'));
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
