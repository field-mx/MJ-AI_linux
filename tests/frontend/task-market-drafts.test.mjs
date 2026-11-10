import test from 'node:test';import assert from 'node:assert/strict';
import {createDraftFromContext,restoreTaskDraft,mergeLoginTaskDraft,removeDraftSource,draftSourceReferences} from '../../src/modules/task-drafts.js';
import {readDraftReferences,renderDraftReferences,readPublicTaskReferences,renderPublicTaskReferences} from '../../src/modules/task-source-references.js';
import {renderPublish} from '../../src/pages/publish.js';
const now=Date.parse('2026-11-10T10:00:00Z'),fresh={ownerId:'alice',expiresAt:'2026-11-15T00:00:00Z',id:'draft-one',requestId:'request-one',title:'我的手工标题',description:'我的交付要求',budget:'123',industryId:'commerce',tags:['人工确认'],journeyContext:{goal:'私有目标',deliverables:['第一项','第二项'],constraints:{budgetNote:'私有预算'},modelIds:['a'],articleIds:['n']},context:{kind:'model',articleId:null,industryId:null,applicationId:null,modelIds:['a']}};
test('all entry points can reject expired, malformed and another account draft while retaining valid owner text',()=>{
 assert.equal(restoreTaskDraft(fresh,{ownerId:'bob',now}),null);assert.equal(restoreTaskDraft(fresh,{now}),null);
 for(const expiresAt of ['2020-01-01T00:00:00Z','broken',null])assert.equal(restoreTaskDraft({...fresh,expiresAt},{ownerId:'alice',now}),null);
 assert.equal(restoreTaskDraft([],{ownerId:'alice',now}),null);const restored=restoreTaskDraft(fresh,{ownerId:'alice',now});assert.equal(restored.title,fresh.title);assert.equal(restored.requestId,fresh.requestId);assert.equal(restored.expiresAt,fresh.expiresAt);
});
test('login joins new chosen source with owned draft without replacing manual fields or publication identity',()=>{
 const guest=createDraftFromContext({kind:'model',ids:['b'],title:'模板标题',description:'模板要求',journeyContext:{goal:'模板目标',deliverables:['模板交付']}});guest.expiresAt='2026-11-15T00:00:00Z';
 const result=mergeLoginTaskDraft(fresh,guest,'alice',now);assert.equal(result.title,fresh.title);assert.equal(result.description,fresh.description);assert.equal(result.journeyContext.goal,'私有目标');assert.deepEqual(result.journeyContext.deliverables,['第一项','第二项']);assert.equal(result.journeyContext.constraints.budgetNote,'私有预算');assert.equal(result.requestId,'request-one');assert.deepEqual(result.context.modelIds,['b']);assert.deepEqual(result.journeyContext.modelIds,['a','b']);assert.equal(result.ownerId,'alice');
 const other=mergeLoginTaskDraft(fresh,null,'bob',now);assert.equal(other.title,'');assert.equal(other.ownerId,'bob');assert.notEqual(other.id,fresh.id);
});
test('single and full reference removal synchronize both forms while preserving manual draft and original object',()=>{
 const single=removeDraftSource(fresh,'model','a');assert.equal(single.context,null);assert.deepEqual(single.journeyContext.modelIds,[]);assert.deepEqual(single.journeyContext.articleIds,['n']);assert.deepEqual(fresh.context.modelIds,['a']);
 const all=removeDraftSource(fresh);assert.equal(all.context,null);assert.deepEqual(draftSourceReferences(all),[]);for(const key of ['title','description','budget','industryId','id','requestId'])assert.equal(all[key],fresh[key]);assert.equal(all.journeyContext.goal,'私有目标');assert.deepEqual(all.journeyContext.deliverables,['第一项','第二项']);assert.equal(all.journeyContext.constraints.budgetNote,'私有预算');
});
test('same-owner reauthentication preserves newer valid in-memory text when storage has an older draft',()=>{
 const current={...fresh,title:'本页最新而未落盘的标题',description:'本页最新交付要求'};
 assert.equal(mergeLoginTaskDraft(fresh,null,'alice',now,current).title,current.title);assert.equal(mergeLoginTaskDraft(fresh,null,'alice',now,current).description,current.description);
 assert.equal(mergeLoginTaskDraft(fresh,null,'alice',now,{...current,expiresAt:'2020-01-01T00:00:00Z'}).title,fresh.title);
 const other=mergeLoginTaskDraft(null,null,'bob',now,current);assert.equal(other.title,'');assert.equal(other.ownerId,'bob');
 const guest={...current,ownerId:null};assert.equal(mergeLoginTaskDraft(fresh,null,'alice',now,guest).title,fresh.title);
 const cleared=removeDraftSource(current),oldGuest={...fresh,ownerId:null};assert.deepEqual(draftSourceReferences(mergeLoginTaskDraft(fresh,oldGuest,'alice',now,cleared)),[]);assert.equal(mergeLoginTaskDraft(fresh,oldGuest,'alice',now,cleared).title,current.title);
});
test('source review shows union of both reference forms without double counting or hiding a distinct legacy choice',()=>{
 const draft={...fresh,context:{kind:'model',modelIds:['a','b','b']}};assert.deepEqual(draftSourceReferences(draft),[{kind:'model',id:'a'},{kind:'model',id:'b'},{kind:'article',id:'n'}]);assert.deepEqual(draftSourceReferences({context:{modelIds:'invalid'},journeyContext:{articleIds:null}}),[]);
});
test('source lookups use public detail only and distinguish archive, withdrawal, temporary and invalid payloads',async()=>{
 const calls=[],c={get:async path=>{calls.push(path);if(path.endsWith('/a'))return{item:{displayName:'Archive model',active:false}};if(path.endsWith('/b'))throw Object.assign(Error('PRIVATE_NETWORK_DETAIL'),{status:503});if(path.endsWith('/n'))throw Object.assign(Error('PRIVATE_STORAGE_PATH'),{status:404});return{};}};
 const refs=await readDraftReferences({...fresh,context:{kind:'model',modelIds:['a','b']}},c);assert.ok(calls.every(path=>path.startsWith('/api/public/')));assert.deepEqual(refs.map(r=>r.status),['available','read_error','unavailable']);assert.equal(refs[0].archived,true);const html=renderDraftReferences(refs);assert.match(html,/历史归档/);assert.match(html,/暂时读取失败/);assert.match(html,/已撤回或不可访问/);assert.doesNotMatch(html,/PRIVATE_NETWORK_DETAIL|PRIVATE_STORAGE_PATH/);
});
test('source titles and identifiers are escaped and source removal is separate from public task text',()=>{
 const html=renderDraftReferences([{kind:'model',id:'"<bad>',status:'available',title:'<img onerror=attack>',route:{view:'model',id:'"<bad>'}}]);assert.doesNotMatch(html,/<img onerror/);assert.match(html,/&lt;img onerror=attack&gt;/);assert.match(html,/data-source-kind="model"/);assert.match(html,/移除全部引用，保留需求文字/);
});
test('publish form lists specific readable references and keeps editable private goal and delivery lines',async()=>{
 const c={draft:restoreTaskDraft(fresh,{ownerId:'alice',now}),get:async path=>path==='/api/public/industries'?{items:[{id:'commerce',name:'电商'}]}:{item:path.includes('/models/')?{displayName:'核对型号A'}:{displayTitle:'核对报道N'}},draftNotice:'保留原文字'};
 const html=await renderPublish({},c);assert.match(html,/核对型号A/);assert.match(html,/核对报道N/);assert.match(html,/第一项\n第二项/);assert.match(html,/我的手工标题/);assert.match(html,/消息中心/);assert.match(html,/点击发布后/);assert.doesNotMatch(html,/来自模型，预填文字可以修改|候选模型 1 个/);
 assert.match(html,/不随公开任务展示/);c.draftSaveFailed=true;const failed=await renderPublish({},c);assert.match(failed,/浏览器未能保存草稿/);assert.doesNotMatch(failed,/草稿按账号保存在当前设备，有效期7天/);
});
test('public task background resolves an application link even when the author removed its industry reference',async()=>{
 const calls=[],input={context:{kind:'industry',applicationId:'speech',industryId:null,modelIds:[]},journeyContext:{applicationId:'speech',industryId:null,preferredExpertId:'PRIVATE_EXPERT',goal:'PRIVATE_GOAL',constraints:{budgetNote:'PRIVATE_NOTE'}}},c={get:async path=>{calls.push(path);return{item:{id:'speech',industryId:'office',title:'公开语音应用资料'}};}};
 const refs=await readPublicTaskReferences(input,c);assert.equal(refs.length,1);assert.equal(refs[0].kind,'application');assert.deepEqual(calls,['/api/public/applications/speech']);const html=renderPublicTaskReferences(refs);assert.match(html,/公开语音应用资料/);assert.match(html,/view=industry/);assert.match(html,/id=office/);assert.match(html,/applicationId=speech/);assert.doesNotMatch(html,/PRIVATE_|remove-draft-source|remove-journey-refs|journeyGoal/);
});
test('public background keeps last readable name on a transient error but removes it for known withdrawal',async()=>{
 const task={context:{kind:'model',modelIds:['a']}},previous=[{kind:'model',id:'a',title:'已公开型号',route:{view:'model',id:'a'},status:'available'}];
 let status=503,c={get:async()=>{throw Object.assign(Error('PRIVATE_TRANSPORT'),{status});}};
 const stale=await readPublicTaskReferences(task,c,previous);assert.match(renderPublicTaskReferences(stale),/已公开型号/);assert.match(renderPublicTaskReferences(stale),/保留上次可读/);status=404;const withdrawn=await readPublicTaskReferences(task,c,stale),html=renderPublicTaskReferences(withdrawn);assert.match(html,/已撤回或不可访问/);assert.doesNotMatch(html,/已公开型号|PRIVATE_TRANSPORT|view=model/);assert.equal(renderPublicTaskReferences([]),'');
});
