import test from 'node:test';import assert from 'node:assert/strict';
import {renderLearn} from '../../src/pages/learn.js';
import {loadLearnJourney} from '../../src/modules/learn-experience-data.js';
const response=path=>path.endsWith('landscape')?{locations:[],conferences:[],stories:[],meta:{}}:{items:[],total:0,meta:{}};
test('one knowledge document contains all three eras, a single reading rail and one shared landscape request',async()=>{
 const calls=[],context={get:async(path,query)=>{calls.push([path,query]);return response(path);}};
 const html=await renderLearn({view:'learn',section:'present',scope:'domestic'},context);
 assert.deepEqual(calls.map(([path])=>path).sort(),['/api/public/companies','/api/public/landscape','/api/public/timeline']);
 assert.equal(calls.find(([path])=>path.endsWith('companies'))[1].scope,'domestic');assert.deepEqual(Object.keys(context.learnJourneySnapshots),['past','present','future']);
 assert.equal((html.match(/data-learn-journey\b/g)||[]).length,1);assert.equal((html.match(/data-learn-era=/g)||[]).length,3);assert.ok(html.indexOf('data-learn-chapter="past"')<html.indexOf('data-learn-chapter="present"'));assert.ok(html.indexOf('data-learn-chapter="present"')<html.indexOf('data-learn-chapter="future"'));
 for(const section of ['past','present','future'])assert.match(html,new RegExp('aria-labelledby="learn-dialog-title-'+section+'"'));
 assert.match(html,/scope=domestic/);assert.match(html,/从我的想法开始/);
});
test('a failed shared source leaves independent eras readable and cancellation is never turned into empty data',async()=>{
 const calls=[];const data=await loadLearnJourney({},async path=>{calls.push(path);if(path.endsWith('landscape'))throw Error('offline');return response(path);});
 assert.equal(calls.filter(path=>path.endsWith('landscape')).length,1);assert.deepEqual(data.past.failed,['/api/public/landscape']);assert.deepEqual(data.present.failed,['/api/public/landscape']);assert.deepEqual(data.future.failed,[]);assert.ok(data.past.timeline);assert.ok(data.present.companies);
 await assert.rejects(loadLearnJourney({},async()=>{throw Object.assign(Error('cancelled'),{name:'AbortError'});}),{name:'AbortError'});
});
