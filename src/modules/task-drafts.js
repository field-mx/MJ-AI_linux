import {validTaskDeadline} from './task-deadline.js';
import {mergeJourneyContext} from './journey-context.js';
import {clientId} from './client-id.js';
export function createDraftFromContext({kind,ids=[],title,description,industryId,applicationId,journeyContext,existingDraft={}}={}){
 const journey=mergeJourneyContext(existingDraft.journeyContext||{},mergeJourneyContext({articleIds:kind==='article'?ids:[],modelIds:['model','compare'].includes(kind)?ids:[],industryId,applicationId},journeyContext||{}));
 if(existingDraft.journeyContext?.goal)journey.goal=existingDraft.journeyContext.goal;if(existingDraft.journeyContext?.deliverables?.length)journey.deliverables=existingDraft.journeyContext.deliverables;if(existingDraft.journeyContext?.constraints?.budgetNote)journey.constraints.budgetNote=existingDraft.journeyContext.constraints.budgetNote;
 const now=new Date().toISOString();return {ownerId:null,createdAt:now,updatedAt:now,expiresAt:new Date(Date.now()+7*864e5).toISOString(),category:'project',title:'',description:'',budget:'',deadline:'一周内',tags:[],...existingDraft,industryId:existingDraft.industryId||journey.industryId||null,journeyContext:journey,id:existingDraft.id||clientId(),requestId:existingDraft.requestId||clientId(),context:['article','model','industry','compare'].includes(kind)?{kind,articleId:kind==='article'?ids[0]:null,industryId:industryId||null,applicationId:applicationId||null,modelIds:['model','compare'].includes(kind)?ids:[]}:existingDraft.context||null,...(!existingDraft.title&&title?{title}:{}),...(!existingDraft.description&&description?{description}:{})};
}
export function validateTaskDraft(d){
 const errors={},budget=Number(d.budget);
 if(!d.title?.trim()||d.title.trim().length>80)errors.title='请填写 1–80 字的任务标题';
 if(!d.description?.trim()||d.description.trim().length>2000)errors.description='请填写 1–2000 字的具体要求';
 if(!['quick','project','qa'].includes(d.category))errors.category='请选择任务类型';
 if(!Number.isFinite(budget)||budget<1||budget>1e6||Math.abs(budget*100-Math.round(budget*100))>1e-6)
  errors.budget='预算为 1–1,000,000 元，最多两位小数';
 if(!validTaskDeadline(d.deadline))errors.deadline='请选择有效日期，不能早于北京时间今天';
 if(d.tags?.length>8||d.tags?.some(tag=>tag.length>30))errors.tags='最多 8 个标签，每个不超过 30 字';
 return {valid:!Object.keys(errors).length,fieldErrors:errors};
}
export function restoreTaskDraft(value,{ownerId=null,now=Date.now()}={}){
 if(!value||typeof value!=='object'||Array.isArray(value)||value.ownerId&&value.ownerId!==ownerId||!Number.isFinite(Date.parse(value.expiresAt))||Date.parse(value.expiresAt)<=now)return null;
 return createDraftFromContext({existingDraft:{...value,ownerId,title:typeof value.title==='string'?value.title:'',description:typeof value.description==='string'?value.description:'',tags:Array.isArray(value.tags)?value.tags.filter(x=>typeof x==='string'):[]}});
}
export function mergeLoginTaskDraft(saved,guest,ownerId,now=Date.now(),currentDraft=null){
 const current=currentDraft?.ownerId===ownerId?restoreTaskDraft(currentDraft,{ownerId,now}):null,own=current||restoreTaskDraft(saved,{ownerId,now}),incoming=restoreTaskDraft(guest,{now});
 if(current)return current;
 if(!own)return incoming?{...incoming,ownerId}:{...createDraftFromContext(),ownerId};if(!incoming)return own;
 const source=incoming.context||{},ids=source.kind==='article'?[source.articleId].filter(Boolean):source.modelIds||[];
 return {...createDraftFromContext({kind:source.kind,ids,industryId:source.industryId,applicationId:source.applicationId,journeyContext:incoming.journeyContext,existingDraft:own}),ownerId};
}
export function draftSourceReferences(draft={}){
 const result=[],seen=new Set(),add=(kind,id)=>{if(typeof id!=='string'||!id||id.length>100||seen.has(kind+':'+id))return;seen.add(kind+':'+id);result.push({kind,id});},context=draft.context||{},journey=draft.journeyContext||{};
 add('article',context.articleId);for(const id of Array.isArray(context.modelIds)?context.modelIds:[])add('model',id);add('industry',context.industryId);add('application',context.applicationId);
 for(const id of Array.isArray(journey.articleIds)?journey.articleIds:[])add('article',id);for(const id of Array.isArray(journey.modelIds)?journey.modelIds:[])add('model',id);for(const id of Array.isArray(journey.postIds)?journey.postIds:[])add('post',id);add('industry',journey.industryId);add('application',journey.applicationId);add('expert',journey.preferredExpertId);return result;
}
export function removeDraftSource(draft,kind,id){
 const next={...draft,context:draft.context?{...draft.context}:null,journeyContext:draft.journeyContext?{...draft.journeyContext}:null};
 const remove=(value,target)=>!kind||target===kind&&value===id;
 if(next.context){for(const [field,type]of[['articleId','article'],['industryId','industry'],['applicationId','application']])if(remove(next.context[field],type))next.context[field]=null;next.context.modelIds=(Array.isArray(next.context.modelIds)?next.context.modelIds:[]).filter(value=>!remove(value,'model'));if(!next.context.articleId&&!next.context.industryId&&!next.context.applicationId&&!next.context.modelIds.length)next.context=null;}
 if(next.journeyContext){for(const [field,type]of[['industryId','industry'],['applicationId','application'],['preferredExpertId','expert']])if(remove(next.journeyContext[field],type))next.journeyContext[field]=null;for(const[field,type]of[['articleIds','article'],['modelIds','model'],...(Object.hasOwn(next.journeyContext,'postIds')?[['postIds','post']]:[])])next.journeyContext[field]=(Array.isArray(next.journeyContext[field])?next.journeyContext[field]:[]).filter(value=>!remove(value,type));}
 return next;
}
