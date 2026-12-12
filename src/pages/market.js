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
export function renderTaskResults(tasks,route,c,industries){
 const examples=Number(route.page||1)===1?filterTaskExamples(route,industries.map(i=>i.id)):[],selected=industries.find(i=>i.id===route.industry);
 return `<div class="rd-section-title"><h2>${h(selected?.name||'全部任务')}${route.category&&route.category!=='all'?' · '+h(categoryLabels[route.category]):''} <small>${h(tasks.total)} 个真实任务${examples.length?' · '+h(examples.length)+' 个演示任务':''}</small></h2><span class="portal-muted">查看需求，直接沟通</span></div>${tasks.items.length||examples.length?`<div class="rd-grid tasks-grid">${tasks.items.map(t=>taskCard(t,c)).join('')}${examples.map(taskExampleCard).join('')}</div>${pager(tasks)}`:empty((selected?.name||'全部任务')+'下暂时没有符合条件的任务，试试其他任务类型或清除筛选。','reset')}`;
}
export async function renderMarket(route,c){
 const query=marketQuery(route);let tasks,industry,filterError;try{const [taskRead,industryRead]=await Promise.allSettled([c.get('/api/public/tasks',query),c.get('/api/public/industries')]);if(industryRead.status==='rejected')throw industryRead.reason;industry=industryRead.value;if(!Array.isArray(industry?.items)||industry.items.some(item=>!item||typeof item.id!=='string'||typeof item.name!=='string'))throw Error('Invalid public industries');if(taskRead.status==='rejected'){if(taskRead.reason?.status!==400)throw taskRead.reason;filterError=taskReadError(taskRead.reason);}else tasks=validateTaskPayload(taskRead.value);}catch(error){throw taskReadError(error);}c.marketSnapshot={query,payload:tasks||null,validationError:Boolean(filterError)};c.marketIndustries=industry.items;
 const results=filterError?`<div class="rd-empty" role="alert"><strong>${h(filterError.message)}</strong><p>上方筛选条件已保留。请直接修改后搜索，无需重选行业、类型或关键词。</p></div>`:renderTaskResults(tasks,route,c,industry.items);
 const industryLinks=[{id:'all',name:'全部任务'},...industry.items].map(i=>{const active=(route.industry||'all')===i.id;return link(i.name,{...route,view:'market',industry:i.id==='all'?undefined:i.id,page:1},'rd-chip'+(active?' is-active':'')).replace('<a ',`<a data-industry="${h(i.id)}" aria-current="${active?'true':'false'}" `);}).join('');
 return `<div class="plaza-shell"><section class="portal-usecases"><div><span class="portal-kicker">从你的工作出发</span><h2>先找到一件想交给 AI 的事</h2><p>不用先懂技术，先想清楚你希望得到什么。</p>${link('三步整理我的想法',{view:'guide'},'primary-button plaza-guide-link').replace('<a ','<a data-guide-entry ')}</div><nav class="usecase-links" aria-label="任务大分类">${industryLinks}</nav></section><div class="plaza-intro">${pageHeading('任务广场','发现正在招募的 AI 任务，找到适合你的机会。',false)}${button('发布需求','publish','','primary-button')}</div>
 <form id="task-filters" class="rd-filter-row plaza-filters"><input type="hidden" name="industry" value="${h(route.industry||'all')}"><input type="hidden" name="category" value="${h(route.category||'all')}"><label class="plaza-search">搜索任务<input name="q" value="${h(route.q||'')}" placeholder="搜索任务名称、技能或需求"/></label><label>最低预算（元）<input name="minBudget" type="number" min="0" value="${h(route.minBudget||'')}"/></label><label>最高预算（元）<input name="maxBudget" type="number" min="0" value="${h(route.maxBudget||'')}"/></label><label>排序<select name="sort">${[['newest','最新发布'],['budget_asc','预算从低到高'],['budget_desc','预算从高到低']].map(([v,l])=>`<option value="${v}" ${v===(route.sort||'newest')?'selected':''}>${l}</option>`).join('')}</select></label><button class="secondary-button" type="submit">搜索</button>${button('清除筛选','reset','','text-button')}</form>
 <div class="plaza-layout"><nav class="rd-category-panel" aria-label="任务类型">${[['all','全部类型'],...Object.entries(categoryLabels).filter(([k])=>k!=='unknown')].map(([k,label])=>button(label,'category',`data-category="${k}" aria-pressed="${(route.category||'all')===k}"`,(route.category||'all')===k?'is-active':'')).join('')}</nav><section class="plaza-results" aria-label="公开任务列表"><p class="rd-note" data-task-refresh-notice tabindex="-1" role="status">${filterError?'筛选条件需要调整，修改后点击搜索。':'任务会随发布与招募状态自动核对，未提交筛选不会自动应用。'}</p><div data-task-results>${results}</div></section></div></div>`;
}
export function renderTaskBody(t,c,refs=c.taskReferences?.taskId===t.id?c.taskReferences.items:[]){const own=t.publisher.id===c.user?.id;return `${pageHeading(t.title,'任务详情 · '+(categoryLabels[t.category]||'未分类'))}<article class="rd-detail"><div class="rd-section-title"><div><span class="tag">${t.status==='matching'?'招募中':'已关闭招募'}</span><p>${creatorIdentity(t.publisher)} · ${date(t.createdAt)}</p></div><strong class="rd-task-budget">${money(t.budget)}</strong></div><h2>需求说明</h2><p class="rd-prose">${h(t.description)}</p><p>期望交付：${h(t.deadline)}</p><div class="rd-chip-row">${(t.tags||[]).map(x=>`<span class="tag">${h(x)}</span>`).join('')}</div>${renderPublicTaskReferences(refs)}<div class="rd-action-row">${button('带这项公开任务到社区讨论','community-compose',`data-kind="task" data-id="${h(t.id)}"`,'secondary-button')}${own&&c.inviteAfterPublish?.taskId===t.id&&c.inviteAfterPublish?.profileId?button('邀请意向服务者沟通','provider-invite',`data-id="${h(c.inviteAfterPublish.profileId)}"`,'primary-button'):''}${own?button('查看相关会话','task-rooms',`data-task-id="${h(t.id)}"`)+button('发布同类任务','duplicate-task')+(t.status==='matching'?button('关闭招募','close-task',`data-task-id="${h(t.id)}"`):''):button(t.status==='matching'?'联系发布者 / 沟通接单':'查看已有会话','contact',`data-task-id="${h(t.id)}"`,'primary-button')}${button(c.isFavorite('task',t.id)?'取消收藏':'收藏任务','favorite',`data-kind="task" data-id="${h(t.id)}"`)}</div><p class="rd-note">联系表示开始沟通关闭招募不会删除既有会话和订单；后续回复可在${link('消息中心',{view:'rooms'})}查看。</p></article>`;}
export async function renderTask(route,c){const example=taskExamples.find(t=>t.id===route.id);if(example){c.task=example;return taskExampleDetail(example);}let payload;try{payload=validateTaskPayload(await c.get('/api/public/tasks/'+encodeURIComponent(route.id)),{detail:true});if(payload.item.id!==route.id)throw Error('Mismatched public task');}catch(error){throw taskReadError(error,{detail:true});}const t=payload.item,refs=await readPublicTaskReferences(t,c);c.task=t;c.taskReferences={taskId:t.id,items:refs};return `<section data-task-page><p class="rd-note" data-task-refresh-notice tabindex="-1" role="status">招募状态会自动核对；已有会话可在消息中心继续。</p><div data-task-detail>${renderTaskBody(t,c)}</div></section>`;}
