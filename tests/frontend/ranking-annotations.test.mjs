import test from 'node:test';
import assert from 'node:assert/strict';
import {landscape,vertical} from '../../src/modules/leaderboard-overview.js';
const make=(id,sourceModelName,creatorName,score,taskCost,configurationLabel)=>({modelId:id,sourceModelName,creatorName,score,taskCost,configurationLabel});
const s={id:'s',sourceId:'aa',metricName:'Score',entries:[make('a','GPT 6 <test>','OpenAI',90,1,'High'),make('b','Claude Sonnet','Anthropic',80,2),make('c','Gemini Neon','Google DeepMind',80,2),make('d','Llama Base','Meta',91,3)]};
const svgPlot=(html,mobile)=>html.match(new RegExp(`<div class="lb-scatter-variant ${mobile?'mobile-data':'desktop-data'}">([\\s\\S]*?)<\\/div>`))[1];
test('priority configurations have discoverable names; other dots have detail targets without permanent labels',()=>{
 const plot=landscape(s,'cost');
 for(const mobile of [false,true]){
  const variant=svgPlot(plot,mobile);
  assert.deepEqual([...variant.matchAll(/data-point-label="([^"]+)"/g)].map(x=>x[1]).sort(),['a','b','c']);
  assert.match(variant,/GPT 6 &lt;test&gt; · High/);assert.match(variant,/Claude Sonnet/);assert.match(variant,/Gemini Neon/);
  assert.match(variant,/data-point-ids="\[&quot;d&quot;\]"[^>]*data-scatter-dot/);
 }
 const bars=vertical(s,'score');assert.equal((bars.match(/data-company-logo=/g)||[]).length,4);assert.ok(bars.includes('logos/openai.svg'));assert.ok(bars.includes('logos/anthropic.svg'));
});

test('coincident points share one actionable location in both layouts',()=>{
 const html=landscape(s,'cost');
 for(const mobile of [false,true]){
  const variant=svgPlot(html,mobile);
  assert.equal((variant.match(/data-scatter-dot /g)||[]).length,3);
  assert.match(variant,/data-point-ids="\[&quot;b&quot;,&quot;c&quot;\]"[^>]*data-overlap-count="2"/);
 }
});
test('densely packed names all belong to a numbered group that remains inside each layout',()=>{
 const entries=Array.from({length:50},(_,i)=>make(`g-${i}`,`Gemini 4 variant with distinct configuration ${i}`,'Google',80+i/100,20+i/100));
 for(const mobile of [false,true]){
  const variant=svgPlot(landscape({...s,entries},'cost'),mobile),viewBox=variant.match(/viewBox="0 0 (\d+) (\d+)"/),ys=[...variant.matchAll(/<circle cx="\d+" cy="([^"]+)" r="10"/g)].map(m=>+m[1]).sort((a,b)=>a-b);
  assert.equal((variant.match(/data-point-label=/g)||[]).length,50);
  assert.ok(ys.length>20);assert.ok(ys[0]>=10);assert.ok(ys.at(-1)<=+viewBox[2]-10);
  assert.ok(ys.slice(1).every((y,i)=>y-ys[i]>=17.9));
 }
});
