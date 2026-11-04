import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutPointLabels} from '../../src/modules/ranking-label-layout.js';
const intersects=(a,b)=>a.left<b.left+b.width+3&&a.left+a.width+3>b.left&&a.top<b.top+b.height+3&&a.top+a.height+3>b.top;
test('coincident and clustered point labels stay legible, nearby and inside the chart',()=>{
 const points=Array.from({length:8},(_,i)=>({modelId:'m'+i,sourceModelName:'Model family '+i+' reasoning',px:120+(i%2)*2,py:200+Math.floor(i/2)*28,radius:5}));
 const labels=layoutPointLabels(points,{left:72,right:1320,top:28,bottom:680});
 assert.equal(labels.size,8);
 for(const p of points){const a=labels.get(p.modelId);assert.ok(a.left>=72&&a.left+a.width<=1320&&a.top>=28&&a.top+a.height<=680);const distance=Math.hypot(Math.max(a.left-p.px,0,p.px-a.left-a.width),Math.max(a.top-p.py,0,p.py-a.top-a.height));assert.ok(distance<=180,'labels remain next to the actual point');assert.ok(a.lines.join(' ').includes(p.sourceModelName));}
 const boxes=[...labels.values()];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)assert.equal(intersects(boxes[i],boxes[j]),false);
});
test('long and hostile model names remain complete without moving source coordinates',()=>{
 const p={modelId:'x',sourceModelName:'A very long model name <script> with a precise configuration label',px:1300,py:32,radius:6},before=structuredClone(p);
 const label=layoutPointLabels([p],{left:72,right:1320,top:28,bottom:680}).get('x');assert.deepEqual(p,before);assert.equal(label.lines.join(' '),p.sourceModelName);assert.ok(label.left+label.width<=1320&&label.top>=28);
});
