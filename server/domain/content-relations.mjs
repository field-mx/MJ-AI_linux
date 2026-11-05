import {autoClassification,directions} from './content-taxonomy.mjs';import {toPublicCase} from './provider-public.mjs';import {taskIndustry} from './task-industry.mjs';
export function realTasks(store){return store.demands.filter(t=>t.status==='matching'&&!t.isDemo&&!String(t.dataMode||'').includes('demo')&&store.users.some(u=>u.id===t.buyerId&&u.email&&!u.isDemo&&!u.disabledAt));}
export function relationOptions(content,store){return {tasks:realTasks(store).map(t=>({id:t.id,title:t.title})),cases:(store.publicCases||[]).map(c=>toPublicCase(c,store)).filter(Boolean).map(c=>({id:c.id,title:c.title})),articles:content.news.map(n=>({id:n.contentId,title:n.displayTitle}))};}
export function validateRelations(body,options){for(const [field,kind] of [['relatedTaskIds','tasks'],['relatedCaseIds','cases'],['relatedArticleIds','articles']])for(const id of body[field]||[])if(!options[kind].some(x=>x.id===id))throw Object.assign(Error('关联对象已撤回或不可公开，请重新核对'),{status:409});}
const overlaps=(a=[],b=[])=>a.some(v=>b.includes(v));
export function relatedContent({content,store,publications,contentId,taskId,direction}){
 if([contentId,taskId,direction].filter(Boolean).length!==1)throw Object.assign(Error('请选择一种关联查询目标'),{status:400});
 const cases=(store.publicCases||[]).map(c=>toPublicCase(c,store)).filter(Boolean),tasks=realTasks(store);
 let target=content.news.find(n=>n.contentId===contentId),kind='news';
 if(!target&&contentId){const ident=publications.resolve(contentId);if(ident?.entityKind==='case'){target=cases.find(x=>x.id===ident.legacyId);kind='case';}}
 if(taskId){target=tasks.find(t=>t.id===taskId);kind='task';}
 if(direction){if(!directions.some(d=>d.id===direction))throw Object.assign(Error('应用方向无效'),{status:400});target={applicationDirections:[direction],industryIds:[]};kind='direction';}
 if(!target)throw Object.assign(Error('关联内容不可公开'),{status:404});
 const identity=contentId||taskId||'direction:'+direction,explicit=contentId?publications.get('relations',contentId)||{}:{},dirs=target.applicationDirections||autoClassification({displayTitle:target.title,summary:target.description||target.problem,tags:target.tags}).applicationDirections;
 const industries=x=>[...(x.industryIds||[]),taskIndustry(x)].filter(Boolean);
 const matching=x=>overlaps(dirs,x.applicationDirections||autoClassification({displayTitle:x.title||x.displayTitle,summary:x.description||x.problem,tags:x.tags}).applicationDirections)||overlaps(industries(target),industries(x));
 const matchesTask=t=>explicit.taskIds?.includes(t.id)||(kind==='news'&&target.id&&t.context?.articleId===target.id)||matching(t);
 const taskDto=t=>({id:t.id,title:t.title,budget:t.budget,deadline:t.deadline,reason:explicit.taskIds?.includes(t.id)?'编辑关联的公开需求':'同方向或同行业的公开需求'});
 return {target:identity,tasks:kind==='task'?[]:tasks.filter(matchesTask).slice(0,6).map(taskDto),cases:cases.filter(x=>x.id!==target.id&&(explicit.caseIds?.includes(x.id)||matching(x))).slice(0,6).map(x=>({id:x.id,title:x.title,reason:'经授权公开的相关案例'})),articles:content.news.filter(x=>x.contentId!==contentId&&(explicit.articleIds?.includes(x.contentId)||matching(x)||(kind==='task'&&(target.context?.articleId===x.id||publications.get('relations',x.contentId)?.taskIds?.includes(target.id)))||(kind==='case'&&publications.get('relations',x.contentId)?.caseIds?.includes(target.id)))).slice(0,6).map(x=>({id:x.id,title:x.displayTitle,reason:'相关公开内容'}))};
}
