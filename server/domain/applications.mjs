import {createHash} from 'node:crypto';
import {industries,scenarios} from './industries.mjs';
import {practiceCases,practiceInterval} from './ai-practices.mjs';
export const applicationTaskTypes=[...scenarios.map(({id,name})=>({id,name})),{id:'forecast',name:'时间序列预测'},{id:'research',name:'科研与模型评测'}];
const industryIds=new Set(industries.map(i=>i.id)),taskIds=new Set(applicationTaskTypes.map(t=>t.id));
export const applicationHash=value=>createHash('sha256').update(JSON.stringify(value??null)).digest('hex');
const object=v=>v&&typeof v==='object'&&!Array.isArray(v),text=v=>v==null||typeof v==='string',digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
const date=v=>{if(v==null)return true;if(typeof v!=='string')return false;const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2})))?$/.exec(v);return Boolean(m&&Number.isFinite(Date.parse(v))&&+m[2]>0&&+m[2]<=12&&+m[3]>0&&+m[3]<=new Date(Date.UTC(+m[1],+m[2],0)).getUTCDate()&&+(m[4]||0)<24&&+(m[5]||0)<60&&+(m[6]||0)<60&&+(m[7]||0)<24&&+(m[8]||0)<60);};
const strings=(v,max=30)=>Array.isArray(v)&&v.length<=max&&v.every(x=>typeof x==='string'&&x.length<=300);
export function validateApplications(snapshot){
 if(snapshot.industries!==undefined&&(!Array.isArray(snapshot.industries)||snapshot.industries.some(i=>!object(i)||typeof i.id!=='string'||typeof i.name!=='string')))throw Error('Invalid application industry directory');
 for(const key of ['applications','applicationSources'])if(snapshot[key]!==undefined&&!Array.isArray(snapshot[key]))throw Error('Invalid applications collection '+key);
 for(const key of ['applications','applicationSources']){const ids=(snapshot[key]||[]).map(x=>x?.id);if(new Set(ids).size!==ids.length)throw Error('Duplicate application record');}
 for(const a of snapshot.applications||[]){
  if(!object(a)||typeof a.id!=='string'||!a.id||a.kind!==undefined&&!['editorial_guide','source_case'].includes(a.kind))throw Error('Invalid application');
  for(const k of ['title','problem','task','inputExample','outputExample','humanReviewNotes','limitations','industryId','scenarioId','sourceId','canonicalUrl','sourceTitle','sourceExcerpt','sourceNature','classificationNote','resultScope','curatedAt','publishedAt','sourceUpdatedAt','updatedAt','firstSeenAt','lastCheckedAt','lastChangedAt','sourceTextHash','editorialSourceHash'])if(!text(a[k]))throw Error('Invalid application text '+k);
  for(const k of ['curatedAt','publishedAt','sourceUpdatedAt','updatedAt','firstSeenAt','lastCheckedAt','lastChangedAt'])if(!date(a[k]))throw Error('Invalid application date '+k);
  for(const k of ['industryIds','taskIds','aiAssistedSteps','relatedModelIds'])if(a[k]!=null&&!strings(a[k]))throw Error('Invalid application list '+k);
  for(const k of ['editorial','published'])if(a[k]!==undefined&&typeof a[k]!=='boolean')throw Error('Invalid application flag '+k);
  if(a.canonicalUrl&&!https(a.canonicalUrl)||a.evidenceUrls!=null&&(!Array.isArray(a.evidenceUrls)||a.evidenceUrls.some(u=>!https(u))))throw Error('Invalid application evidence');
  for(const k of ['sourceTextHash','editorialSourceHash'])if(a[k]!=null&&!digest(a[k]))throw Error('Invalid application hash');
  if(a.taskTemplate!=null&&(!object(a.taskTemplate)||['title','description','category'].some(k=>!text(a.taskTemplate[k]))||a.taskTemplate.tags!=null&&!strings(a.taskTemplate.tags)))throw Error('Invalid application task template');
  if(a.sourceSnapshot!=null&&!object(a.sourceSnapshot)||a.sourceConflict!=null&&(!object(a.sourceConflict)||!strings(a.sourceConflict.fields)||!date(a.sourceConflict.checkedAt)))throw Error('Invalid application source baseline or conflict');
 }
 for(const s of snapshot.applicationSources||[]){
  if(!object(s)||typeof s.id!=='string'||typeof s.name!=='string')throw Error('Invalid application source');
  for(const k of ['lastAttemptAt','lastSuccessAt','lastContentChangeAt'])if(!date(s[k]))throw Error('Invalid application source date');
  if(s.status!==undefined&&!['ready','stale','unavailable'].includes(s.status)||s.lastCheckOutcome!==undefined&&!['ready','content_issue','fetch_error'].includes(s.lastCheckOutcome)||s.needsCheck!==undefined&&typeof s.needsCheck!=='boolean')throw Error('Invalid application source state');
  if(s.validators!=null&&(!object(s.validators)||Object.values(s.validators).some(v=>!text(v)))||s.policyHash!=null&&!digest(s.policyHash))throw Error('Invalid application source policy');
  if(s.applicationId!==undefined&&(typeof s.applicationId!=='string'||!s.applicationId))throw Error('Invalid source application identity');
  for(const k of ['parserVersion','validatedSourceHash'])if(s[k]!==undefined&&!digest(s[k]))throw Error('Invalid application source version');
 }
 if(snapshot.applicationsRefresh!=null&&(!object(snapshot.applicationsRefresh)||!date(snapshot.applicationsRefresh.lastCompletedAt)||!date(snapshot.applicationsRefresh.lastContentChangeAt)||!text(snapshot.applicationsRefresh.lastError)))throw Error('Invalid application refresh state');
}
export function resolveApplications(snapshot,config={cases:[]}){
 const stored=new Map((snapshot.applications||[]).map(a=>[a.id,a])),result=[],registered=config.cases||[];
 for(const [id,row]of stored)if(!registered.some(a=>a.id===id)&&row.kind!=='source_case')result.push({...row,kind:'editorial_guide'});
 for(const seed of registered){const row=stored.get(seed.id);if(row&&(row.sourceId!==seed.sourceId||row.canonicalUrl!==seed.canonicalUrl))continue;result.push({...seed,...row,kind:'source_case',published:seed.published!==false&&row?.published!==false});}
 const existing=new Set(result.map(a=>a.id));
 for(const row of practiceCases(snapshot))if(!existing.has(row.id))result.push(row);
 return result;
}
const tokens=s=>[...String(s||'').matchAll(/\p{Script=Han}|[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)];
function excerpt(s,budget){if(typeof s!=='string'||budget<1)return null;const t=tokens(s);return t.length>budget?s.slice(0,t[budget-1].index+t[budget-1][0].length)+'…':s;}
const invalid=message=>Object.assign(Error(message),{status:400});
export function publicApplications(snapshot,config,status,query={}){
 const industry=query.industry||'',task=query.task||'';
 if(industry&&industry!=='all'&&!industryIds.has(industry))throw invalid('应用行业筛选无效');
 if(task&&task!=='all'&&!taskIds.has(task))throw invalid('应用任务筛选无效');
 const candidates=resolveApplications(snapshot,config),selected=query.id||null,budgets=new Map();
 const selectedMissing=Boolean(selected&&!candidates.some(a=>a.id===selected&&a.published!==false));
 const items=candidates.filter(a=>a.published!==false&&(!selected||a.id===selected)&&(!industry||industry==='all'||(a.industryIds||[a.industryId]).includes(industry))&&(!task||task==='all'||(a.taskIds||[a.scenarioId]).includes(task))).map(a=>{
  const practice=a.practice||null,isSource=a.kind==='source_case',state=(practice?snapshot.practiceIndex?.sources||[]:snapshot.applicationSources||[]).find(s=>s.id===a.sourceId),sourceUrl=a.canonicalUrl||null;
  const budget=sourceUrl?(budgets.get(sourceUrl)??25):0,sourceTitle=excerpt(a.sourceTitle,budget),remaining=budget-tokens(sourceTitle).length,sourceExcerpt=excerpt(a.sourceExcerpt,remaining);if(sourceUrl)budgets.set(sourceUrl,remaining-tokens(sourceExcerpt).length);
  const related=(a.relatedModelIds||[]).filter(id=>(snapshot.models||[]).some(m=>m.id===id&&m.active!==false));
  return {id:a.id,kind:isSource?'source_case':'editorial_guide',title:a.title,industryId:a.industryId||a.industryIds?.[0]||null,industryIds:(a.industryIds||[a.industryId]).filter(id=>industryIds.has(id)),taskIds:(a.taskIds||[a.scenarioId]).filter(id=>taskIds.has(id)),task:a.task||a.problem||null,problem:a.task||a.problem||null,scenarioId:a.scenarioId||a.taskIds?.[0]||null,editorial:practice?.origin!=='feed',...(practice?{practice}:{}),updatedAt:a.curatedAt||a.updatedAt||null,humanReviewNotes:a.limitations||a.humanReviewNotes||null,inputExample:a.inputExample||null,aiAssistedSteps:a.aiAssistedSteps||[],outputExample:a.outputExample||null,limitations:a.limitations||a.humanReviewNotes||null,resultScope:a.resultScope||null,classificationNote:a.classificationNote||null,sourceNature:isSource?a.sourceNature||'来源作者提供的材料，非本站复现':'本站编辑的起步指南，非实际效果证明',evidenceUrls:a.evidenceUrls||[],curatedAt:a.curatedAt||a.updatedAt||null,publishedAt:isSource?a.publishedAt||null:null,sourceUpdatedAt:a.sourceUpdatedAt||null,relatedModelIds:related,annotationMayBeOutdated:Boolean(isSource&&a.sourceTextHash&&a.editorialSourceHash&&a.sourceTextHash!==a.editorialSourceHash),needsCheck:Boolean(a.sourceConflict?.fields?.length),source:isSource?{id:a.sourceId,url:sourceUrl,title:sourceTitle,excerpt:sourceExcerpt,check:state?{status:state.status,lastCheckOutcome:state.lastCheckOutcome||null,needsCheck:Boolean(state.needsCheck||state.status==='stale'||state.status==='unavailable'),lastAttemptAt:state.lastAttemptAt||null,lastSuccessAt:state.lastSuccessAt||null,lastContentChangeAt:state.lastContentChangeAt||null}:null}:null,taskTemplate:a.taskTemplate?{title:a.taskTemplate.title,description:a.taskTemplate.description,category:a.taskTemplate.category||'project',tags:a.taskTemplate.tags||[]}:null};
 });
 const index=snapshot.practiceIndex,legacyCompleted=snapshot.applicationsRefresh?.lastCompletedAt||null,legacyChanged=snapshot.applicationsRefresh?.lastContentChangeAt||null;
 const newer=(a,b)=>!a?b:!b?a:Date.parse(a)>Date.parse(b)?a:b;
 const meta={revision:snapshot.revision||0,selectedMissing,industry,task,scheduled:Boolean(index?.sources?.length)||Boolean(status?.scheduled&&(status.sourceCount??(config.sources||[]).filter(s=>s.enabled!==false&&s.permissionStatus==='approved').length)>0),intervalSeconds:Math.min(index?.sources?.length?practiceInterval/1000:86400,...(config.sources||[]).filter(s=>s.enabled!==false).map(s=>s.intervalSeconds||86400)),lastCompletedAt:newer(legacyCompleted,index?.lastCheckedAt||null),lastContentChangeAt:newer(legacyChanged,index?.lastContentChangeAt||null),hasError:Boolean(snapshot.readError||snapshot.practiceReadError||snapshot.applicationsRefresh?.lastError||status?.lastError)};
 meta.applicationRevision=applicationHash({items:items.map(item=>{
  if(!item.practice||!item.source?.check)return item;
  const {status,lastCheckOutcome,needsCheck}=item.source.check;
  return {...item,source:{...item.source,check:{status,lastCheckOutcome,needsCheck}}};
 }),meta:{...meta,revision:undefined,lastCompletedAt:index?legacyCompleted:meta.lastCompletedAt}});
 return {items,total:items.length,industries:(snapshot.industries||industries).filter(i=>industryIds.has(i.id)).map(({id,name})=>({id,name})),taskTypes:applicationTaskTypes,meta};
}
