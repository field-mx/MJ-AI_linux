import {taskPoster} from '../modules/task-poster.js';
import {readerIcon} from '../modules/mobile-reader-shell.js';
import {creatorIdentity} from '../modules/creator-link.js';
import {taskExamples,filterTaskExamples} from '../modules/task-examples.js';
import {taskExampleCard,taskExampleDetail} from '../modules/task-example-view.js';
import {h,link,button,date,money,pageHeading,empty,pager,categoryLabels} from '../modules/shared-ui.js';
import {validateTaskPayload,taskReadError} from '../modules/task-market-data.js';
import {readPublicTaskReferences,renderPublicTaskReferences} from '../modules/task-source-references.js';
function renderTaskCardActions(task,c){
 const favorite=Boolean(c.isFavorite('task',task.id));
 return `<button type="button" class="task-favorite" data-action="favorite" data-kind="task" data-id="${h(task.id)}" aria-label="${favorite?'取消收藏':'收藏任务'}" aria-pressed="${h(favorite)}">${readerIcon('heart')}</button>`;
}
export function syncTaskCardActions(root,c){
 const template=root.ownerDocument.createElement('template');
 for(const task of c.marketSnapshot?.payload?.items||[]){
  const actions=root.querySelector('.task-card[data-task-id="'+CSS.escape(task.id)+'"] .rd-card-actions');
  if(!actions)continue;
  template.innerHTML=renderTaskCardActions(task,c);
  for(const [index,next] of [...template.content.children].entries()){
   const current=actions.children[index];
   if(current&&!current.isEqualNode(next))current.replaceWith(next);
  }
 }
}
export function taskCard(t,c){
 return `<article class="rd-card task-card" data-card-reader="${h(t.id)}" data-task-id="${h(t.id)}">
  ${taskPoster(t)}
  <h3>${link(t.title,{view:'task',id:t.id},'task-card-title')}</h3>
  <div class="task-card-footer">${creatorIdentity(t.publisher)}<div class="rd-card-actions">${renderTaskCardActions(t,c)}</div></div>
 </article>`;
}
export const marketQuery=route=>({industry:route.industry||'all',q:route.q,category:route.category||'all',sort:route.sort||'newest',page:route.page||1,minBudget:route.minBudget,maxBudget:route.maxBudget});
const taskTypes=[['all','全部'],['quick','快速求助'],['project','项目协作'],['qa','问答']];
const taskSorts=[['newest','最新发布'],['budget_desc','预算由高到低'],['budget_asc','预算由低到高']];
function marketOptions(route){
 const options=(items,value)=>items.map(([key,label])=>`<option value="${key}"${value===key?' selected':''}>${label}</option>`).join('');
 const filtered=(route.category||'all')!=='all'||(route.sort||'newest')!=='newest'||[route.minBudget,route.maxBudget].some(v=>v!=null&&v!=='');
 return `<button type="button" class="plaza-filter-toggle" aria-label="筛选任务${filtered?'，已筛选':''}" aria-controls="plaza-options" aria-haspopup="dialog" aria-expanded="false"${filtered?' data-filtered':''}>
   <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>
  </button>
  <dialog id="plaza-options" aria-labelledby="plaza-options-title">
   <form method="dialog" autocomplete="off">
    <header><h2 id="plaza-options-title">筛选任务</h2><button type="button" data-close-options aria-label="关闭筛选">×</button></header>
    <label>任务类型<select name="category">${options(taskTypes,route.category||'all')}</select></label>
    <label>排序<select name="sort">${options(taskSorts,route.sort||'newest')}</select></label>
    <fieldset><legend>预算区间（元）</legend><div class="plaza-budget">
     <input type="number" name="minBudget" min="0" step="any" inputmode="decimal" aria-label="最低预算" placeholder="最低预算" value="${h(route.minBudget??'')}">
     <span aria-hidden="true">至</span>
     <input type="number" name="maxBudget" min="0" step="any" inputmode="decimal" aria-label="最高预算" placeholder="最高预算" value="${h(route.maxBudget??'')}">
    </div></fieldset>
    <footer><button type="button" class="secondary-button" data-reset-options>重置</button><button type="submit" class="primary-button">应用筛选</button></footer>
   </form>
  </dialog>`;
}
export function renderTaskResults(tasks,route,c,industries){
 const examples=Number(route.page||1)===1?filterTaskExamples(route,industries.map(i=>i.id)):[];
 const selected=industries.find(i=>i.id===route.industry);
 const summary=`<h2 class="sr-only">${h(selected?.name||'全部任务')} · ${h(tasks.total)} 个真实任务${examples.length?' · '+h(examples.length)+' 个演示任务':''}</h2>`;
 if(!tasks.items.length&&!examples.length)return summary+empty('没有符合条件的任务。','reset');
 return `${summary}<div class="rd-grid tasks-grid">${tasks.items.map(t=>taskCard(t,c)).join('')}${examples.map(taskExampleCard).join('')}</div>${pager(tasks)}`;
}
export async function renderMarket(route,c){
 const query=marketQuery(route);let tasks,industry,filterError;try{const [taskRead,industryRead]=await Promise.allSettled([c.get('/api/public/tasks',query),c.get('/api/public/industries')]);if(industryRead.status==='rejected')throw industryRead.reason;industry=industryRead.value;if(!Array.isArray(industry?.items)||industry.items.some(item=>!item||typeof item.id!=='string'||typeof item.name!=='string'))throw Error('Invalid public industries');if(taskRead.status==='rejected'){if(taskRead.reason?.status!==400)throw taskRead.reason;filterError=taskReadError(taskRead.reason);}else tasks=validateTaskPayload(taskRead.value);}catch(error){throw taskReadError(error);}c.marketSnapshot={query,payload:tasks||null,validationError:Boolean(filterError)};c.marketIndustries=industry.items;
 const results=filterError?`<div class="rd-empty" role="alert"><strong>${h(filterError.message)}</strong>${button('清除筛选','reset')}</div>`:renderTaskResults(tasks,route,c,industry.items);
 const industryLinks=[{id:'all',name:'全部'},...industry.items].map(i=>{
  const active=(route.industry||'all')===i.id;
  return link(i.name,{...route,view:'market',industry:i.id==='all'?undefined:i.id,page:1},'plaza-industry')
   .replace('<a ',`<a data-industry="${h(i.id)}" aria-current="${active?'true':'false'}" `);
 }).join('');
 const search=route.q?`<p class="plaza-query"><span>“${h(route.q)}”的搜索结果</span> · ${link('清除',{...route,q:undefined,page:1},'plaza-clear')}</p>`:'';
 return `<div class="plaza-shell"><h1 class="sr-only">任务广场</h1>${search}
  <div class="plaza-toolbar"><nav aria-label="任务行业">${industryLinks}</nav>${marketOptions(route)}</div>
  <section class="plaza-results" aria-label="公开任务列表">
   <div data-task-refresh-notice tabindex="-1" role="status"></div>
   <div data-task-results>${results}</div>
  </section></div>`;
}
export function renderTaskBody(t,c,refs=c.taskReferences?.taskId===t.id?c.taskReferences.items:[]){const own=t.publisher.id===c.user?.id;return `${pageHeading(t.title,'任务详情 · '+(categoryLabels[t.category]||'未分类'))}<article class="rd-detail"><div class="rd-section-title"><div><span class="tag">${t.status==='matching'?'招募中':'已关闭招募'}</span><p>${creatorIdentity(t.publisher)} · ${date(t.createdAt)}</p></div><strong class="rd-task-budget">${money(t.budget)}</strong></div><h2>需求说明</h2><p class="rd-prose">${h(t.description)}</p><p>期望交付：${h(t.deadline)}</p><div class="rd-chip-row">${(t.tags||[]).map(x=>`<span class="tag">${h(x)}</span>`).join('')}</div>${renderPublicTaskReferences(refs)}<div class="rd-action-row">${button('带这项公开任务到社区讨论','community-compose',`data-kind="task" data-id="${h(t.id)}"`,'secondary-button')}${own&&c.inviteAfterPublish?.taskId===t.id&&c.inviteAfterPublish?.profileId?button('邀请意向服务者沟通','provider-invite',`data-id="${h(c.inviteAfterPublish.profileId)}"`,'primary-button'):''}${own?button('查看相关会话','task-rooms',`data-task-id="${h(t.id)}"`)+button('发布同类任务','duplicate-task')+(t.status==='matching'?button('关闭招募','close-task',`data-task-id="${h(t.id)}"`):''):button(t.status==='matching'?'联系发布者 / 沟通接单':'查看已有会话','contact',`data-task-id="${h(t.id)}"`,'primary-button')}${button(c.isFavorite('task',t.id)?'取消收藏':'收藏任务','favorite',`data-kind="task" data-id="${h(t.id)}"`)}</div><p class="rd-note">联系表示开始沟通关闭招募不会删除既有会话和订单；后续回复可在${link('消息中心',{view:'rooms'})}查看。</p></article>`;}
export async function renderTask(route,c){const example=taskExamples.find(t=>t.id===route.id);if(example){c.task=example;return taskExampleDetail(example);}let payload;try{payload=validateTaskPayload(await c.get('/api/public/tasks/'+encodeURIComponent(route.id)),{detail:true});if(payload.item.id!==route.id)throw Error('Mismatched public task');}catch(error){throw taskReadError(error,{detail:true});}const t=payload.item,refs=await readPublicTaskReferences(t,c);c.task=t;c.taskReferences={taskId:t.id,items:refs};return `<section data-task-page><p class="rd-note" data-task-refresh-notice tabindex="-1" role="status">招募状态会自动核对；已有会话可在消息中心继续。</p><div data-task-detail>${renderTaskBody(t,c)}</div></section>`;}
