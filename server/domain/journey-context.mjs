import {invalid} from './task-category.mjs';
import {publicCommunityPost} from './community.mjs';
import {toPublicProvider} from './provider-public.mjs';
import {referenceArticleAvailable} from './public-references.mjs';

// Keep the established property order/defaults: stored request fingerprints use JSON bytes.
export function normalizeJourneyContext(input){
 if(input===null||input===undefined)return null;
 if(typeof input!=='object'||Array.isArray(input))throw invalid('需求背景格式无效');
 const text=(v,max)=>{if(v===undefined||v===null)return '';if(typeof v!=='string'||v.length>max)throw invalid('需求背景文字过长');return v.trim();};
 const list=(v,max,len)=>{if(v===undefined||v===null)return [];if(!Array.isArray(v)||v.length>max)throw invalid('需求背景条目过多');return [...new Set(v.map(x=>text(x,len)))];};
 return {version:2,articleIds:list(input.articleIds,5,100),modelIds:list(input.modelIds,4,100),industryId:text(input.industryId,100)||null,applicationId:text(input.applicationId,100)||null,preferredExpertId:text(input.preferredExpertId,100)||null,goal:text(input.goal,500),deliverables:list(input.deliverables,8,200),constraints:{access:list(typeof input.constraints?.access==='string'?[input.constraints.access]:input.constraints?.access,5,30),capability:list(input.constraints?.capability,5,30),budgetNote:text(input.constraints?.budgetNote,200)},...(Object.hasOwn(input,'postIds')?{postIds:list(input.postIds,5,80)}:{})};
}

export function normalizeTaskSourceContext(input){
 if(input===null||input===undefined)return null;
 if(typeof input!=='object'||Array.isArray(input)||!['article','model','industry','compare'].includes(input.kind))throw invalid('任务来源格式无效');
 const id=value=>{
  if(value===undefined||value===null||value==='')return null;
  if(typeof value!=='string'||value.length>100||!value.trim()||/[\u0000-\u001f\u007f]/.test(value))throw invalid('任务来源标识无效');
  return value;
 };
 const modelIds=input.modelIds??[];
 if(!Array.isArray(modelIds)||modelIds.length>4)throw invalid('任务来源格式无效');
 // Do not deduplicate/reorder legacy model IDs: their previous safeContext kept both.
 const models=modelIds.map(value=>{const result=id(value);if(result===null)throw invalid('任务来源标识无效');return result;});
 return {kind:input.kind,articleId:id(input.articleId),industryId:id(input.industryId),applicationId:id(input.applicationId),modelIds:models};
}

function hasRef(content,key,id,publishedOnly=false){
 return !id||(Array.isArray(content?.[key])&&content[key].some(row=>row?.id===id&&(!publishedOnly||row.published!==false)&& (key!=='news'||referenceArticleAvailable(row))));
}

export function validateTaskSourceContextRefs(context,content){
 if(context===null||context===undefined)return null;
 if(!hasRef(content,'news',context.articleId,true)||!hasRef(content,'industries',context.industryId)||!hasRef(content,'applications',context.applicationId,true)||context.modelIds.some(id=>!hasRef(content,'models',id)))throw invalid('来源已下架，请重新选择；填写的需求仍保留在草稿中',409);
 return context;
}

export function validateJourneyContextRefs(j,content,store){
 if(j===null||j===undefined)return null;
 if(j.articleIds.some(id=>!hasRef(content,'news',id,true))||j.modelIds.some(id=>!hasRef(content,'models',id))||!hasRef(content,'industries',j.industryId)||!hasRef(content,'applications',j.applicationId,true))throw invalid('来源已下架，请重新选择；填写的需求仍保留在草稿中',409);
 if(j.preferredExpertId&&!(store?.providerPublicProfiles||[]).some(p=>p.id===j.preferredExpertId&&toPublicProvider(p,store)))throw invalid('意向服务者已撤回公开，请重新选择',409);
 for(const id of j.postIds||[])try{publicCommunityPost(store,id);}catch(error){if(error.status===404)throw invalid('引用帖子已不可公开，请重新选择；需求草稿仍保留',409);throw error;}
 return j;
}

export function validateJourneyContext(input,content,store){return validateJourneyContextRefs(normalizeJourneyContext(input),content,store);}
export function publicJourneyRefs(j){return j?{version:2,articleIds:j.articleIds,modelIds:j.modelIds,industryId:j.industryId,applicationId:j.applicationId,...(Object.hasOwn(j,'postIds')?{postIds:j.postIds}:{})}:null;}
