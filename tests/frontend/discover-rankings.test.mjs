import {directions,topics,contentTypes} from '../../server/domain/content-taxonomy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderInfo} from '../../src/pages/info.js';
const entries=[
 {modelId:'o1',sourceModelName:'Model O lower',creatorName:'OpenAI',creatorRegion:'US',score:40},
 {modelId:'o2',sourceModelName:'Model O best <safe>',creatorName:'OpenAI',creatorRegion:'US',score:80},
 {modelId:'q1',sourceModelName:'Qwen strongest',creatorName:'Alibaba / Qwen',creatorRegion:'CN',score:70},
 {modelId:'q2',sourceModelName:'Qwen lower',creatorName:'Alibaba',creatorRegion:'CN',score:60},
 {modelId:'d',sourceModelName:'DeepSeek example',creatorName:'DeepSeek',creatorRegion:'CN',score:0},
 {modelId:'missing',sourceModelName:'Missing score',creatorName:'Google',creatorRegion:'US',score:null}
];
const meta={sourceStates:[{id:'aa',name:'Verified source',homepageUrl:'https://example.org/rank',lastSuccessAt:'2026-10-27T04:00:00Z'}]};
const c={get:async(path,q)=>path.endsWith('/taxonomy')?{directions,topics,contentTypes}:path.endsWith('/news')?{items:[],meta}:path.endsWith('/industries')?{items:[]}:q.scope==='global'?{snapshot:{sourceId:'aa',metricName:'Intelligence Index',scoreUnit:'points',higherIsBetter:true,fetchedAt:'2026-10-27T04:00:00Z',entries},meta}:{snapshot:null,meta}};
test('discover shows both company bar charts from the same global snapshot, including zero scores',async()=>{
 const html=await renderInfo({scope:'domestic'},c);
 assert.equal((html.match(/data-discover-ranking="/g)||[]).length,2);
 assert.equal((html.match(/data-company-bar="OpenAI"/g)||[]).length,1);
 assert.equal((html.match(/data-company-bar="Alibaba"/g)||[]).length,2);
 assert.equal((html.match(/data-company-bar="DeepSeek"/g)||[]).length,2);
 assert.ok(!html.includes('data-company-bar="Google"'));
 assert.ok(!html.includes('Model O lower'));assert.ok(!html.includes('Qwen lower'));assert.ok(html.includes('Model O best &lt;safe&gt;'));
 assert.ok(html.includes('Verified source'));assert.ok(html.includes('Intelligence Index'));
 const limits=[...html.matchAll(/data-score-max="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(limits,['90','90']);
 assert.ok(html.includes('scope=domestic'));assert.ok(!html.includes('rd-rank-preview'));
});
test('missing public ranking data displays an honest empty state for both scopes',async()=>{
 const html=await renderInfo({}, {...c,get:async(path,q)=>path.endsWith('/rankings')?{snapshot:null,reason:'暂缺评测',meta}:c.get(path,q)});
 assert.equal((html.match(/data-discover-ranking="/g)||[]).length,2);assert.ok(!html.includes('data-company-bar='));assert.ok(html.includes('暂缺'));
});
