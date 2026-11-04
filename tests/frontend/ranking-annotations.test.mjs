import test from 'node:test';
import assert from 'node:assert/strict';
import {landscape,vertical} from '../../src/modules/leaderboard-overview.js';
const s={id:'s',sourceId:'aa',metricName:'Score',entries:[{modelId:'a',sourceModelName:'Alpha model <test>',creatorName:'OpenAI',score:90,taskCost:1},{modelId:'b',sourceModelName:'Beta model',creatorName:'Anthropic',score:80,taskCost:2}]};
test('every scatter point has its own permanent escaped model label and bar names carry company logos',()=>{
 const plot=landscape(s,'cost');assert.equal((plot.match(/data-point-label=/g)||[]).length,2);assert.ok(plot.includes('Alpha model &lt;test&gt;'));assert.ok(plot.includes('Beta model'));
 const bars=vertical(s,'score');assert.equal((bars.match(/data-company-logo=/g)||[]).length,2);assert.ok(bars.includes('logos/openai.svg'));assert.ok(bars.includes('logos/anthropic.svg'));
});

test('model names stay near their own points instead of a separate name column',()=>{
 const html=landscape(s,'cost');let count=0;
 for(const group of html.matchAll(/<g [^>]*data-point-rank=[\s\S]*?<\/g>/g)){
  const dot=group[0].match(/<circle cx="([^"]+)" cy="([^"]+)"/),label=group[0].match(/data-point-label="[^"]+" x="([^"]+)" y="([^"]+)"/);
  assert.ok(dot&&label);assert.ok(Math.hypot(Number(dot[1])-Number(label[1]),Number(dot[2])-Number(label[2]))<240,'name must be adjacent to its own point');count++;
 }assert.equal(count,2);
});
