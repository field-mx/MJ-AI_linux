import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalMaker,makerColor,preparePlotPoints,leaderConnections} from '../../src/modules/ranking-identity.js';
test('company colors remain distinct and stable across alias, order and filtering',()=>{
 const companies=['Anthropic','OpenAI','Google','Meta','Kimi','Alibaba','DeepSeek','Z AI','MiniMax','StepFun','Xiaomi','NVIDIA'];
 assert.equal(new Set(companies.map(makerColor)).size,companies.length);
 assert.equal(makerColor('Moonshot AI'),makerColor('Kimi'));assert.equal(makerColor('Alibaba / Qwen'),makerColor('Alibaba'));assert.equal(canonicalMaker('Z.AI'),'Z AI');
 const before=makerColor('Independent Lab');companies.reverse().forEach(makerColor);assert.equal(makerColor('Independent Lab'),before);
});
test('overlap dims only lower ranked points and retains the true coordinates',()=>{
 const entries=[{modelId:'a',score:100,taskCost:2},{modelId:'b',score:95,taskCost:3},{modelId:'c',score:95,taskCost:3},{modelId:'d',score:80,taskCost:4}];
 const rows=preparePlotPoints(entries,'cost');assert.deepEqual(rows.map(e=>e.position),[1,2,3,4]);assert.equal(rows[1].opacity,1);assert.ok(rows[2].opacity<rows[1].opacity);assert.equal(rows[3].opacity,1);assert.equal(rows[1].xValue,rows[2].xValue);assert.deepEqual(rows[1].overlapIds,['b','c']);
});
test('three leading companies each connect their own models with matching colors',()=>{
 const e=(modelId,creatorName,score,taskCost)=>({modelId,creatorName,score,taskCost});
 const rows=preparePlotPoints([e('solo','Meta',110,1),e('a1','Anthropic',100,4),e('a2','Anthropic',80,2),e('o1','OpenAI',99,3),e('o2','OpenAI',75,1),e('g1','Google',98,4),e('g2','Google DeepMind',70,1),e('d1','DeepSeek',90,2),e('d2','DeepSeek',60,0),e('unknown1',null,120,2),e('unknown2',null,110,3)],'cost');
 const lines=leaderConnections(rows);
 assert.deepEqual(lines.map(l=>l.maker),['Anthropic','OpenAI','Google']);
 assert.deepEqual(lines.map(l=>l.points.map(p=>p.modelId)),[['a2','a1'],['o2','o1'],['g2','g1']]);
 for(const line of lines)assert.ok(line.points.every(p=>makerColor(p.creatorName)===makerColor(line.maker)));
});
test('missing coordinates and fewer than three multi-model companies never create fake lines',()=>{
 const rows=preparePlotPoints([{modelId:'missing',creatorName:'Google',score:120,taskCost:null},{modelId:'g',creatorName:'Google',score:100,taskCost:1},{modelId:'o1',creatorName:'OpenAI',score:90,taskCost:3},{modelId:'o2',creatorName:'OpenAI',score:80,taskCost:0}],'cost');
 assert.deepEqual(leaderConnections(rows).map(l=>l.maker),['OpenAI']);assert.equal(leaderConnections([]).length,0);
});

test('major source companies use visibly separated chart colors',()=>{
 const names=['Anthropic','OpenAI','Google','Meta','Kimi','Alibaba','DeepSeek','Z AI','MiniMax','StepFun','Xiaomi','NVIDIA','Mistral','xAI','Microsoft','Reflection','Thinking Machines','Institute of Foundation Models'];
 const rgb=names.map(n=>{const c=makerColor(n);assert.match(c,/^#[0-9a-f]{6}$/i);return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16));});
 for(let i=0;i<rgb.length;i++)for(let j=i+1;j<rgb.length;j++)assert.ok(Math.hypot(...rgb[i].map((v,k)=>v-rgb[j][k]))>=80,names[i]+' and '+names[j]+' need clearer separation');
});
