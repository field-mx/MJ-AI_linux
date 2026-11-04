import test from 'node:test';
import assert from 'node:assert/strict';
import {buildComparisonMatrix} from '../../server/domain/model-comparison.mjs';
test('comparison includes actual same-configuration task cost and output speed with missing values retained',()=>{
 const c={models:[{id:'a'},{id:'b'}],rankings:[{id:'r',sourceId:'aa',scoreUnit:'points',taskCostUnit:'USD/test',entries:[{modelId:'a',score:90,taskCost:0,outputTokensPerSecond:123},{modelId:'b',score:80,taskCost:null}]}]};const group=buildComparisonMatrix(c,['a','b']).groups.find(g=>g.id==='benchmark:r');
 assert.deepEqual(group.rows.find(r=>r.id==='r:taskCost')?.cells.map(c=>c.value),[0,null]);assert.deepEqual(group.rows.find(r=>r.id==='r:outputTokensPerSecond')?.cells.map(c=>c.value),[123,null]);
});
