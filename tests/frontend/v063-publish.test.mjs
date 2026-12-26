import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {renderPublish,pendingTaskTags} from '../../src/pages/publish.js';
import {beijingTaskDay,validTaskDeadline} from '../../src/modules/task-deadline.js';
import {createDraftFromContext,restoreTaskDraft,validateTaskDraft} from '../../src/modules/task-drafts.js';

const get=async path=>path==='/api/public/industries'?{items:[{id:'research',name:'科研辅助'}]}:{item:{title:'关联资料'}};
const valid={title:'示例',description:'任务说明',category:'project',budget:'200.45',deadline:'一周内',tags:['表格']};

test('v063 deadline enforces Beijing midnight and rejects normalized or malformed calendar values',()=>{
 const midnight=Date.parse('2032-02-29T16:00:00Z');
 assert.equal(beijingTaskDay(midnight-1),'2032-02-29');
 assert.equal(beijingTaskDay(midnight),'2032-03-01');
 assert.ok(validTaskDeadline('2032-02-29',midnight-1));
 assert.equal(validTaskDeadline('2032-02-29',midnight),false);
 assert.ok(validTaskDeadline('2032-03-01',midnight));
 for(const value of ['今天','3 天内','一周内','1 周内','2 周内','一个月内'])assert.ok(validTaskDeadline(value,midnight));
 for(const value of [null,{},['2033-01-01'],'2033-02-29','2100-02-29','2032-04-31','2033-00-01','2033-1-02','2033-01-02T00:00:00Z'])
  assert.equal(validTaskDeadline(value,midnight),false);
});

test('v063 publisher has no native selects, keeps private notes and escapes prefilled content',async()=>{
 const draft=createDraftFromContext({kind:'model',ids:['one'],existingDraft:{...valid,title:'"><svg>',industryId:'research',
  deadline:'2400-02-29',tags:['<img>'],journeyContext:{goal:'<script>',deliverables:['第一项','第二项'],constraints:{budgetNote:'私有内容'}}}});
 const html=await renderPublish({},{draft,get});
 assert.doesNotMatch(html,/<select|<script>|<img>|<svg>|。联系|草稿按账号|点击发布后|<\w+[^>]*\son\w+=/i);
 assert.match(html,/name="industryId" value="research" checked/);
 assert.match(html,/name="category" value="project" checked/);
 assert.match(html,/data-task-date aria-pressed="true"[\s\S]*2400-02-29/);
 assert.equal(html.match(/data-task-budget=/g)?.length,4);
 const css=readFileSync(new URL('../../src/styles/task-authoring.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/:is\([^)]*\.task-writing input[^)]*#/);
 assert.match(css,/\.task-writing \[name=title\]\s*\{[^}]*font-size:21px; font-weight:700;[^}]*border-bottom:1px/);
 assert.match(html,/#&lt;img&gt;/);
 assert.match(html,/data-source-kind="model" data-source-id="one"/);
 assert.match(html,/仅自己可见[\s\S]*&lt;script&gt;[\s\S]*第一项\n第二项[\s\S]*私有内容/);
});

test('v063 legacy deadlines, expired dates and owner-scoped edits survive draft restoration',async()=>{
 for(const deadline of ['今天','一个月内','一周内','3 天内','2 周内','2001-01-01']){
  const saved=createDraftFromContext({existingDraft:{...valid,ownerId:'me',deadline}});
  assert.equal(restoreTaskDraft(saved,{ownerId:'other'}),null);
  const draft=restoreTaskDraft(saved,{ownerId:'me'});
  const html=await renderPublish({},{draft,get});
  assert.ok(html.includes('name="deadline" type="hidden" value="'+deadline+'"'));
  assert.equal(draft.requestId,saved.requestId);
  assert.equal(validateTaskDraft(draft).valid,deadline!=='2001-01-01');
 }
});

test('v063 field validation preserves decimal amounts, first error order, tag limits and unsent tag text',()=>{
 for(const budget of ['1','920.35',1000000])assert.ok(validateTaskDraft({...valid,budget}).valid);
 for(const budget of ['',0,-1,'1.005',1000001,'NaN'])assert.ok(validateTaskDraft({...valid,budget}).fieldErrors.budget);
 assert.deepEqual(Object.keys(validateTaskDraft({...valid,title:' ',description:'',budget:'0'}).fieldErrors),['title','description','budget']);
 assert.deepEqual(pendingTaskTags(['AI'],'#AI, #图表，数据、#计划'),['AI','图表','数据','计划']);
 assert.ok(validateTaskDraft({...valid,tags:Array(9).fill('x')}).fieldErrors.tags);
 assert.ok(validateTaskDraft({...valid,tags:['x'.repeat(31)]}).fieldErrors.tags);
});
