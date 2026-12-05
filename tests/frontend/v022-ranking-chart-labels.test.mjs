import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutPointLabels} from '../../src/modules/ranking-label-layout.js';
import {landscape} from '../../src/modules/leaderboard-overview.js';
import {renderInfoRankingPreview} from '../../src/modules/info-ranking-preview.js';

const intersects=(a,b)=>a.left<b.left+b.width+3&&a.left+a.width+3>b.left&&a.top<b.top+b.height+3&&a.top+a.height+3>b.top;
const make=(id,sourceModelName,creatorName,score,taskCost,releasedAt='2026-01-15',configurationLabel)=>({
 modelId:id,sourceModelName,creatorName,score,taskCost,releasedAt,configurationLabel
});

test('v0.22: global and domestic models get 100% labels in cost and release modes across desktop and mobile',()=>{
 const entries=[
  make('ds-r1','DeepSeek R1','DeepSeek',92,0.8,'2026-01-20'),
  make('qwen3-max','Qwen3 Max','Alibaba',90,1.2,'2026-02-01'),
  make('kimi-k2','Kimi K2','Kimi',88,1.0,'2026-02-10'),
  make('minimax-m1','MiniMax M1','MiniMax',86,0.6,'2026-02-15'),
  make('glm-5','GLM-5','Z AI',87,0.9,'2026-02-18'),
  make('gpt-5','GPT-5.2','OpenAI',95,4.2,'2026-01-10','max')
 ];
 const snapshot={id:'s1',sourceId:'aa-public-page',metricName:'综合智能',scoreUnit:'分',taskCostUnit:'USD/评测任务',entries};
 for(const mode of ['cost','release']){
  const html=landscape(snapshot,mode);
  assert.match(html,/class="lb-maker-legend"/);
  assert.match(html,/class="lb-landscape-scroll"/);
  assert.match(html,/class="lb-scroll-tip"/);
  const desktop=html.match(/<div class="lb-scatter-variant desktop-data">([\s\S]*?)<\/div>\s*<div class="lb-scatter-variant mobile-data">/)?.[1];
  const mobile=html.match(/<div class="lb-scatter-variant mobile-data">([\s\S]*?)<\/div>\s*<p class="lb-chart-note"/)?.[1];
  assert.ok(desktop&&mobile);
  for(const variant of [desktop,mobile]){
   for(const e of entries){
    assert.match(variant,new RegExp(`data-point-label="${e.modelId}"`),`${mode} missing label for ${e.modelId}`);
    assert.ok(variant.includes(e.sourceModelName),`${mode} missing model name text ${e.sourceModelName}`);
   }
  }
 }
});

test('v0.22: dense cluster (>=25) and coincident coordinates (3 models) have 100% labels, zero overlap, and selective leader lines',()=>{
 const dense=Array.from({length:26},(_,i)=>({
  modelId:`c-${i}`,
  sourceModelName:`Cluster Model ${i}`,
  px:700+(i%5)*4,
  py:140+Math.floor(i/5)*4,
  radius:5
 }));
 const coincident=[
  {modelId:'same-1',sourceModelName:'Coincident A',px:420,py:260,radius:5},
  {modelId:'same-2',sourceModelName:'Coincident B',px:420,py:260,radius:5},
  {modelId:'same-3',sourceModelName:'Coincident C',px:420,py:260,radius:5}
 ];
 const isolated={modelId:'iso-1',sourceModelName:'Isolated Star',px:140,py:480,radius:5};
 const all=[isolated,...coincident,...dense];
 const labels=layoutPointLabels(all,{left:64,right:1085,top:14,bottom:680},{requireAll:true,marginRight:195,leaderThreshold:14,maxWidth:175});
 assert.equal(labels.size,all.length);
 const boxes=[...labels.values()];
 for(let i=0;i<boxes.length;i++){
  for(let j=i+1;j<boxes.length;j++){
   assert.equal(intersects(boxes[i],boxes[j]),false,`label ${i} and ${j} overlap`);
  }
 }
 assert.equal(labels.get('iso-1').needsLeader,false,'isolated close-in label should not draw redundant leader line');
 assert.ok([...labels.values()].some(l=>l.needsLeader),'crowded points should draw leader lines');

 // Verify full HTML output with coincident + isolated points
 const entries=[
  make('iso-1','Isolated Star','DeepSeek',40,0.2,'2026-01-01'),
  make('same-1','Coincident A','OpenAI',90,5.0,'2026-03-01'),
  make('same-2','Coincident B','Anthropic',90,5.0,'2026-03-01'),
  make('same-3','Coincident C','Alibaba',90,5.0,'2026-03-01'),
  ...Array.from({length:24},(_,i)=>make(`d-${i}`,`Dense ${i}`,'Google',88+i*0.05,4.8+i*0.01,'2026-03-02'))
 ];
 const html=landscape({id:'s2',sourceId:'aa',metricName:'Score',entries},'cost');
 const desktop=html.match(/<div class="lb-scatter-variant desktop-data">([\s\S]*?)<\/div>\s*<div class="lb-scatter-variant mobile-data">/)?.[1];
 assert.equal((desktop.match(/data-point-label="/g)||[]).length,entries.length);
 assert.match(desktop,/class="lb-label-guide"/);
 assert.doesNotMatch(desktop,/data-label-guide="iso-1"/);
});

test('v0.22: info-ranking-preview lineChart labels 100% of plotted points without maxLabels truncation',()=>{
 const entries=Array.from({length:18},(_,i)=>make(`p-${i}`,`Preview Model ${i}`,i%2?'DeepSeek':'OpenAI',70+i,1+i*0.3,`2026-01-${String(i+1).padStart(2,'0')}`));
 const data={
  activeSourceId:'aa-public-page',
  boards:[{source:{id:'aa-public-page',name:'AA',accessMode:'public_page'},snapshot:{id:'snap',metricName:'Index',scoreUnit:'分',entries}}]
 };
 const html=renderInfoRankingPreview(data,{});
 const count=(html.match(/class="info-preview-point-label"/g)||[]).length;
 assert.equal(count,18);
});

test('v0.22: hostile model names are escaped and zero inline script or onclick is emitted',()=>{
 const entries=[
  make('xss','Evil <script>alert(1)</script>','OpenAI',95,2.0,'2026-02-01'),
  make('cn','<img onerror=alert(1)> 模型','DeepSeek',91,1.0,'2026-02-05')
 ];
 const html=landscape({id:'sx',sourceId:'aa',metricName:'Score',entries},'cost');
 assert.doesNotMatch(html,/<script\b/i);
 assert.doesNotMatch(html,/\bonclick\s*=/i);
 assert.match(html,/Evil &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.match(html,/&lt;img onerror=alert\(1\)&gt; 模型/);
});
