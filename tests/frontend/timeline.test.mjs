import test from 'node:test';import assert from 'node:assert/strict';
import {timelineCard,timelineDateLabel,renderTimeline} from '../../src/pages/timeline.js';
import {timelineVisual,timelineEditorFields} from '../../src/modules/timeline-visuals.js';
test('timeline cards keep date precision, explain source provenance and escape text in illustrations',()=>{
 assert.equal(timelineDateLabel('1956'),'1956年');assert.equal(timelineDateLabel('1950-10'),'1950年10月');
 const html=timelineCard({contentId:'ct_fixture',eventDate:'2020',dateRole:'reference',timelineCategory:'concept',organization:'<script>',displayTitle:'<img onerror=bad>',summary:'Plain explanation',evidenceUrl:'javascript:bad',sourceTitle:'Original',visualKind:'network',visualSteps:['<script>','two','three'],provenance:{mode:'user_authorized_catalog'}});
 assert.ok(html.includes('参考资料'));assert.ok(html.includes('不是该概念的诞生时间'));assert.ok(html.includes('科普示意'));assert.ok(html.includes('AI辅助'));assert.ok(!html.includes('href="javascript:'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img onerror'));
 assert.equal(timelineVisual({visualKind:'<svg onload=bad>'}),'');assert.ok(timelineEditorFields({eventDate:'1956'}).includes('value="1956"'));
});
test('timeline filters preserve category, company, dates and do not invent records on empty data',async()=>{
 const html=await renderTimeline({category:'model',q:'DeepSeek',organization:'DeepSeek',year:'2025',sort:'asc'},{get:async(path,params)=>{assert.equal(path,'/api/public/timeline');assert.equal(params.page,1);assert.equal(params.category,'model');return {items:[],total:0,categories:[{id:'model',name:'公司与模型',count:0}],organizations:['DeepSeek'],availableYears:['2025'],page:1,pageSize:12};}});
 assert.ok(html.includes('没有符合筛选条件'));assert.ok(html.includes('value="DeepSeek"'));assert.ok(html.includes('name="category" value="model"'));assert.ok(!html.includes('class="tl-card"'));
});
