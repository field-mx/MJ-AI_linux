import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempDisposableSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isOwnerAdmin, saveAdminConfig, resolveEffectiveSearchConfig, publicAdminConfigView } from '../../server/domain/admin-runtime-config.mjs';
import { createRateLimiter, createSearchCache } from '../../server/domain/case-search-cache.mjs';
import { compileSearchPlan, rulePlan, normalizeQuery } from '../../server/domain/case-search-query.mjs';

test('runtime config is private, hot, redacted and bound to destination', t => {
  const dir = mkdtempDisposableSync(join(tmpdir(),'mijie-config-'));
  t.after(() => dir.remove());
  const env = {...process.env};
  t.after(() => { process.env = env; });
  process.env.DATA_PATH = join(dir.path,'store.json');
  process.env.SEARCH_LLM_API_KEY = 'fake-env-key';
  process.env.SEARCH_LLM_BASE_URL = 'https://api.deepseek.com';
  const secrets = ['fake-private-key','fake-github-token','fake-web-token'];
  assert.equal(resolveEffectiveSearchConfig().searchLlm.apiKey,'fake-env-key');
  saveAdminConfig({searchLlm:{apiKey:secrets[0]},externalSearch:{
    githubToken:secrets[1],webSearchProvider:'brave',webSearchApiKey:secrets[2]
  },caseDeployment:{pinnedWorkIds:['a','a','b']}},{publishedWorkIds:['b','a']});
  const view = publicAdminConfigView();
  assert.deepEqual(view.caseDeployment.pinnedWorkIds,['a','b']);
  assert.equal(view.searchLlm.hasApiKey,true);
  for (const secret of secrets) assert.ok(!JSON.stringify(view).includes(secret));
  const mode = statSync(join(dir.path,'admin-runtime-config.json')).mode & 0o777;
  if (process.platform !== 'win32') assert.equal(mode,0o600);
  assert.ok(!existsSync(process.env.DATA_PATH));
  saveAdminConfig({searchLlm:{apiKey:''}});
  assert.equal(resolveEffectiveSearchConfig().searchLlm.apiKey,secrets[0]);
  saveAdminConfig({searchLlm:{baseUrl:'https://example.org'},externalSearch:{webSearchProvider:'tavily',clearGithubToken:true}});
  assert.equal(resolveEffectiveSearchConfig().searchLlm.apiKey,'');
  assert.equal(resolveEffectiveSearchConfig().externalSearch.webSearchApiKey,'');
  assert.equal(resolveEffectiveSearchConfig().externalSearch.githubToken,'');
  assert.throws(() => saveAdminConfig({searchLlm:{baseUrl:'https://127.0.0.1'}}),{status:400});
  assert.throws(() => saveAdminConfig({caseDeployment:{pinnedWorkIds:['private']}}),{status:400});
});

test('owner requires active administrator and trusted identity', () => {
  const owner = {email:'3200969770@example.org',isAdmin:true};
  assert.ok(isOwnerAdmin(owner));
  for (const changes of [{isAdmin:false},{isDemo:true},{disabledAt:1},{deletedAt:1},
    {email:'a@example.org',name:'3200969770',username:'3200969770'}]) assert.ok(!isOwnerAdmin({...owner,...changes}));
});

test('cache expiry, capacity and atomic daily quota',t => {
  const c = createSearchCache(':memory:');
  t.after(() => c.close());
  c.set('a',[1],0);
  assert.deepEqual(c.get('a',86399999),[1]);
  assert.equal(c.get('a',86400000),null);
  for (let i=0;i<=2000;i++) c.set(String(i),i,i);
  assert.equal(c.get('0',2001),null);
  assert.equal(c.get('1',2001),1);
  c.recordQuery(false,0);
  c.recordQuery(true,0);
  assert.ok(c.reserveLlm(1,0));
  assert.ok(!c.reserveLlm(1,0));
  assert.ok(c.reserveLlm(1,86400000));
  assert.deepEqual(c.stats(86400000)[1],{day:'1970-01-01',total_queries:2,cache_hits:1,llm_calls:1});
});

test('per guest and authenticated sliding windows', () => {
  const check = createRateLimiter({trustCloudflare:true});
  const req = {headers:{'cf-connecting-ip':'192.0.2.1'}};
  for (const user of [null,{id:'a'}]) {
    for (let i=0;i<(user ? 15 : 6);i++) check(req,user,0);
    assert.throws(() => check(req,user,59999),{status:429});
    check(req,user,60000);
  }
});

test('compiler rejects malformed responses and times out',async t => {
  const cache = createSearchCache(':memory:');
  t.after(() => cache.close());
  const config = {searchLlm:{enabled:true,model:'test',apiKey:'fake',dailyLimit:5,baseUrl:'https://example.org/v1'}};
  const query = '我想从论文中识别数学公式';
  assert.equal(normalizeQuery('ＯＣＲ\0'),'OCR');
  assert.throws(() => normalizeQuery('长'.repeat(201)),{status:400});
  let calls = 0;
  const run = (q,content) => compileSearchPlan(q,{cache,config,fetchImpl:async () => {
    calls++;
    if (!content) return new Promise(() => {});
    return Response.json({choices:[{message:{content}}]});
  }});
  for (const q of ['EasyWrite','OCR','LaTeX','MJ:2601.00001','公式']) await run(q,'bad');
  assert.equal(calls,0);
  const valid = {enKeywords:['latex'],zhKeywords:['公式'],githubTopics:[],needType:'any',preferRunnable:false};
  assert.deepEqual(await run(query,JSON.stringify(valid)),valid);
  for (const content of ['invalid',JSON.stringify({...valid,extra:true}),
    JSON.stringify({...valid,enKeywords:['https://example.org']}),null]) {
    assert.deepEqual(await run(query,content),rulePlan(query));
  }
  assert.deepEqual(await run(query,JSON.stringify(valid)),rulePlan(query));
  assert.equal(calls,5);
});
