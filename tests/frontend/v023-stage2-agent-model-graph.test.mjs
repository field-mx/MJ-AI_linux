import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,scryptSync} from 'node:crypto';
import {loadAgentMatrix,validateAgentMatrix,buildAgentMatrixPayload,saveAgentMatrix} from '../../server/content/agent-matrix.mjs';
import {filterAgentModelGraph,toggleAgentModelSelection,agentModelSelectedLinks,renderAgentModelGraph,orderedAgentModelNodes,moveAgentModelNode} from '../../src/modules/agent-model-graph.js';
import {startTestServer} from '../helpers/test-server.mjs';

const fixture=()=>({
 updatedAt:'2026-12-05',
 agents:[
  {id:'one',name:'One',region:'global',category:'coding',url:'https://example.org/one',tagline:'代码工具'},
  {id:'two',name:'Two',region:'cn',category:'general',url:'https://example.org/two'},
 ],
 models:[
  {id:'claude-sonnet',name:'Claude Sonnet',maker:'Anthropic',region:'global',matchKeywords:['claude','sonnet']},
  {id:'deepseek-v3',name:'DeepSeek V3',maker:'DeepSeek',region:'cn',matchKeywords:['deepseek','v3']},
  {id:'qwen',name:'Qwen3',maker:'Alibaba',region:'cn',matchKeywords:['qwen3']},
 ],
 links:[{agentId:'one',modelId:'claude-sonnet',sourceUrl:'https://example.org/docs'},{agentId:'one',modelId:'deepseek-v3'},{agentId:'two',modelId:'qwen'}],
});
test('matrix config has HTTPS official links, unique references and global contains every domestic node',()=>{
 const matrix=loadAgentMatrix();
 assert.equal(validateAgentMatrix(matrix),matrix);
 assert.ok(matrix.agents.length>=12);
 assert.ok(matrix.models.length>=14);
 const global=buildAgentMatrixPayload({matrix}),domestic=buildAgentMatrixPayload({matrix,scope:'domestic'});
 assert.ok(domestic.models.length>0);
 assert.ok(domestic.models.every(row=>row.region==='cn'&&global.models.some(candidate=>candidate.id===row.id)));
 assert.ok(domestic.agents.every(row=>domestic.links.some(link=>link.agentId===row.id)));
 for(const row of global.agents)assert.equal(new URL(row.url).protocol,'https:');
});
test('validator rejects dangling IDs, duplicate edges, invalid scopes, insecure URLs and non-native edges',()=>{
 const mutate=callback=>{const data=fixture();callback(data);return data;};
 for(const matrix of [
  mutate(data=>data.links.push({agentId:'absent',modelId:'qwen'})),
  mutate(data=>data.links.push({...data.links[0]})),
  mutate(data=>data.agents[0].url='javascript:alert(1)'),
  mutate(data=>data.agents[0].region='unknown'),
  mutate(data=>data.agents.push({...data.agents[0]})),
  mutate(data=>data.links[0].native=false),
  mutate(data=>data.links[0].sourceUrl='http://example.org/'),
 ])assert.throws(()=>validateAgentMatrix(matrix));
 assert.throws(()=>buildAgentMatrixPayload({scope:'other',matrix:fixture()}));
});
test('representative scores use matched maker and keywords from latest timestamp while unknown scores stay null',()=>{
 const matrix=fixture();
 const payload=buildAgentMatrixPayload({matrix,contentSnapshot:{rankings:[
  {sourceId:'old',dimension:'overall',metricName:'Old',fetchedAt:'2026-12-01T00:00:00Z',entries:[{sourceModelName:'Claude Sonnet 4',creatorName:'Anthropic',score:88}]},
  {sourceId:'new',dimension:'coding',metricName:'Code Index',scoreUnit:'points',fetchedAt:'2026-12-05T00:00:00Z',entries:[{sourceModelName:'Claude Sonnet 4.5',creatorName:'Anthropic',score:91},{sourceModelName:'DeepSeek V3',creatorName:'Other',score:100}]},
 ]}});
 assert.equal(payload.models[0].score,91);
 assert.equal(payload.models[0].metricName,'Code Index');
 assert.equal(payload.models[0].scoreSourceId,'new');
 assert.equal(payload.models[1].score,null);
 assert.ok(payload.models.every(row=>typeof row.makerColor==='string'));
 assert.equal(payload.agents[0].connectedCount,2);
});
test('atomic override reload persists public config without changing shipped defaults or leaking internal fields',()=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-matrix-'));
 const target=join(dir,'agent-model-matrix.json');
 const shipped=readFileSync(new URL('../../config/agent-model-matrix.json',import.meta.url));
 try{
  const data=fixture();data.privateKey='sensitive';
  saveAgentMatrix(target,data);
  const read=loadAgentMatrix({overridePath:target});
  assert.equal(read.agents[0].name,'One');
  assert.equal(read.privateKey,undefined);
  assert.deepEqual(readFileSync(new URL('../../config/agent-model-matrix.json',import.meta.url)),shipped);
  const previous=readFileSync(target);
  assert.throws(()=>saveAgentMatrix(target,{...data,updatedAt:'bad'}));
  assert.deepEqual(readFileSync(target),previous);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('graph selection is bidirectional, scoped and initially contains zero paths',()=>{
 const payload=buildAgentMatrixPayload({matrix:fixture()});
 const html=renderAgentModelGraph(payload);
 assert.doesNotMatch(html,/<path\b[^>]*class="amg-link"/);
 let selection=toggleAgentModelSelection(null,'agent','one');
 assert.deepEqual(agentModelSelectedLinks(payload,selection).map(row=>row.modelId).sort(),['claude-sonnet','deepseek-v3']);
 selection=toggleAgentModelSelection(selection,'model','qwen');
 assert.deepEqual(agentModelSelectedLinks(payload,selection).map(row=>row.agentId),['two']);
 assert.equal(toggleAgentModelSelection(selection,'model','qwen'),null);
 const scoped=filterAgentModelGraph(payload,{scope:'domestic'});
 assert.ok(scoped.models.every(row=>row.region==='cn'));
 assert.equal(scoped.links.length,2);
});
test('hostile graph labels are escaped with no inline event handlers or executable scripts',()=>{
 const payload=buildAgentMatrixPayload({matrix:fixture()});
 payload.agents[0].name='<script>alert(1)</script>';
 payload.models[0].name='<img src=x onerror=alert(2)>';
 const html=renderAgentModelGraph(payload);
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(html,/<script\b|onclick=|<img\b/i);
});
const user=(id,extras={})=>{
 const passwordSalt=randomBytes(16).toString('hex');
 return {id,email:id+'@example.test',name:id,company:'Tests',role:'member',memberType:'publisher',
  passwordSalt,passwordHash:scryptSync('Password123!',passwordSalt,64).toString('hex'),publicKey:null,createdAt:'2026-11-01T00:00:00Z',...extras};
};
async function cookie(server,id){
 const response=await fetch(server.baseUrl+'/api/auth/login',{method:'POST',headers:{origin:server.baseUrl,'content-type':'application/json'},body:JSON.stringify({email:id+'@example.test',password:'Password123!'})});
 assert.equal(response.status,200);
 return response.headers.getSetCookie().map(value=>value.split(';')[0]).find(value=>value.startsWith('mijie_session='));
}
test('public API scopes and guarded admin PUT persist an isolated override with auth and CSRF protection',async()=>{
 const server=await startTestServer({businessFixture:{users:[user('member'),user('admin',{isAdmin:true,emailVerifiedAt:'2026-11-01T00:00:00Z'}),user('unverified',{isAdmin:true})],demands:[],sellers:[],rooms:[],messages:[],orders:[],portfolios:[]}});
 try{
  const publicUrl=server.baseUrl+'/api/public/rankings/agent-matrix';
  const [globalResponse,domesticResponse]=await Promise.all([fetch(publicUrl+'?scope=global'),fetch(publicUrl+'?scope=domestic')]);
  assert.equal(globalResponse.status,200);assert.equal(domesticResponse.status,200);
  const global=await globalResponse.json(),domestic=await domesticResponse.json();
  assert.ok(domestic.models.every(row=>global.models.some(candidate=>candidate.id===row.id)));
  assert.equal((await fetch(publicUrl+'?scope=invalid')).status,400);
  assert.equal((await fetch(publicUrl,{method:'POST'})).status,405);
  const member=await cookie(server,'member'),admin=await cookie(server,'admin'),unverified=await cookie(server,'unverified');
  const write=(session,origin=server.baseUrl,body=fixture())=>fetch(server.baseUrl+'/api/editorial/agent-matrix',{method:'PUT',headers:{'content-type':'application/json',origin,...(session?{cookie:session}:{})},body:JSON.stringify(body)});
  assert.equal((await write()).status,401);
  assert.equal((await write(member)).status,403);
  assert.equal((await write(unverified)).status,403);
  assert.equal((await write(admin,'https://foreign.example')).status,403);
  assert.equal((await write(admin,server.baseUrl,{...fixture(),links:[{agentId:'missing',modelId:'qwen'}]})).status,400);
  assert.equal((await write(admin)).status,200);
  const changed=await (await fetch(publicUrl)).json();
  assert.equal(changed.agents[0].name,'One');
  assert.equal(loadAgentMatrix({overridePath:join(server.paths.dir,'agent-model-matrix.json')}).agents[0].name,'One');
 }finally{await server.stop();}
});


test('version-specific representative scores reject older versions and date suffixes',()=>{
 const matrix=fixture();
 matrix.models.push(
  {id:'gemini-4',name:'Gemini 4',maker:'Google',region:'global',matchKeywords:['gemini','4']},
  {id:'glm-5',name:'GLM 5',maker:'Z AI',region:'cn',matchKeywords:['glm','5']},
  {id:'kimi-k3',name:'Kimi K3',maker:'Kimi',region:'cn',matchKeywords:['kimi','k3']});
 const snapshot={rankings:[{metricName:'Fixture',fetchedAt:'2026-12-06T00:00:00Z',entries:[
  {sourceModelName:'Gemini 2.5 Pro Preview 04-17',creatorName:'Google',score:99},
  {sourceModelName:'Gemini 2.5 4',creatorName:'Google',score:98},
  {sourceModelName:'GLM-4.5',creatorName:'Z AI',score:97},
  {sourceModelName:'GLM-4 Preview 2025-05-05',creatorName:'Z AI',score:96},
  {sourceModelName:'Kimi K30',creatorName:'Kimi',score:95}]}]};
 let result=buildAgentMatrixPayload({matrix,contentSnapshot:snapshot});
 for(const id of ['gemini-4','glm-5','kimi-k3'])assert.equal(result.models.find(row=>row.id===id).score,null,id);
 snapshot.rankings[0].entries.push(
  {sourceModelName:'Gemini 4 Pro',creatorName:'Google',score:91},
  {sourceModelName:'GLM-5.1',creatorName:'Z AI',score:90},
  {sourceModelName:'Kimi K3',creatorName:'Kimi',score:89});
 result=buildAgentMatrixPayload({matrix,contentSnapshot:snapshot});
 assert.equal(result.models.find(row=>row.id==='gemini-4').score,91);
 assert.equal(result.models.find(row=>row.id==='glm-5').score,90);
 assert.equal(result.models.find(row=>row.id==='kimi-k3').score,89);
});

test('user-requested platform editions are present with native evidence for every connected edge',()=>{
 const matrix=loadAgentMatrix();
 for(const id of ['workbuddy-cn','workbuddy-global','trae-cn','trae-global','qoder','antigravity','claude-code','codex'])assert.ok(matrix.agents.some(row=>row.id===id),id);
});
test('matching owner platforms share model tint while unrelated platforms remain neutral',()=>{
 const matrix=fixture();
 matrix.agents[0].maker='Anthropic';
 const payload=buildAgentMatrixPayload({matrix});
 const agent=payload.agents.find(row=>row.id==='one'),model=payload.models.find(row=>row.id==='claude-sonnet');
 assert.equal(agent.makerColor,model.makerColor);
 assert.equal(payload.agents.find(row=>row.id==='two').makerColor,undefined);
 const domestic=buildAgentMatrixPayload({matrix,scope:'domestic'});
 assert.equal(domestic.agents.find(row=>row.id==='one').makerColor,undefined);
 matrix.agents[0].maker=123;
 assert.throws(()=>validateAgentMatrix(matrix));
});
test('compact graph colors complete cards without manufacturer text and keeps zero links by default',()=>{
 const payload=buildAgentMatrixPayload({matrix:fixture()});
 payload.agents[0].makerColor=payload.models[0].makerColor;
 const html=renderAgentModelGraph(payload);
 assert.match(html,/amg-node-tinted/);
 assert.match(html,/--amg-maker:/);
 assert.doesNotMatch(html,/<small>Anthropic<\/small>|amg-maker-dot|<path\b[^>]*class="amg-link"/);
 assert.match(html,/aria-keyshortcuts="Alt\+ArrowUp Alt\+ArrowDown"/);
});
test('custom order handles partial scope lists, appends new IDs and reorders each column independently',()=>{
 const rows=[{id:'a'},{id:'b'},{id:'c'}];
 assert.deepEqual(orderedAgentModelNodes(rows,['b','a']).map(row=>row.id),['b','a','c']);
 assert.deepEqual(orderedAgentModelNodes(rows.filter(row=>row.id!=='b'),['b','c','a']).map(row=>row.id),['c','a']);
 const reordered=moveAgentModelNode(['a','b','c'],'a','c',true);
 assert.deepEqual(reordered,['b','c','a']);
 assert.deepEqual(moveAgentModelNode(reordered,'a','b'),['a','b','c']);
 assert.deepEqual(moveAgentModelNode(reordered,'absent','b'),reordered);
});

test('new domestic agent platforms retain sourced edges and exact model scores',()=>{
 const matrix=loadAgentMatrix();
 const result=buildAgentMatrixPayload({scope:'domestic',matrix,contentSnapshot:{rankings:[{
  metricName:'Fixture',fetchedAt:'2026-12-06T01:00:00Z',
  entries:[
   {sourceModelName:'Step 5 Preview',creatorName:'StepFun',score:29},
   {sourceModelName:'Step 5',creatorName:'StepFun',score:40},
   {sourceModelName:'GLM-5.4',creatorName:'Zhipu AI',score:55},
   {sourceModelName:'MiniMax-M3.1-Flash',creatorName:'MiniMax',score:48},
  ]
 }]}});
 for(const [agentId,modelId] of [['zcode','glm-5-4'],['minimax-code','minimax-m3-1-flash'],['step-code','step-5']]){
  const agent=result.agents.find(row=>row.id===agentId),model=result.models.find(row=>row.id===modelId);
  assert.equal(agent.makerColor,model.makerColor);
  const link=result.links.find(row=>row.agentId===agentId&&row.modelId===modelId);
  assert.equal(new URL(link.sourceUrl).protocol,'https:');
 }
 const scores=Object.fromEntries(result.models.map(row=>[row.id,row.score]));
 assert.equal(scores['step-5'],40);
 assert.equal(scores['step-5-preview'],29);
 assert.equal(scores['glm-5-4'],55);
 assert.equal(scores['minimax-m3-1-flash'],48);
 assert.equal(scores['minimax-m3'],null);
});
