import test from 'node:test';
import assert from 'node:assert/strict';
import {renderRankingComparison} from '../../src/modules/ranking-comparison.js';
test('inline comparison loads before any model is chosen and after the first choice',async()=>{
 for(const comparison of [[],['a']]){
  const c={comparison,get:async path=>path==='/api/public/models'?{items:[],total:0,page:1,pageSize:12}:{item:{id:'a',displayName:'A'}}};
  const html=await renderRankingComparison({},c);assert.ok(html.includes('data-ranking-compare'));assert.ok(html.includes('选择至少两个模型'));assert.ok(!html.includes('comparison-matrix'));
 }
});
