import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {industries,scenarios} from './industries.mjs';

export const practiceInterval = 300_000;
export const practiceConfig = JSON.parse(readFileSync(new URL('../../config/ai-practices.json',import.meta.url),'utf8'));
export const practiceIndustryNames = Object.fromEntries(industries.map(({id,name})=>[id,name]));
const tasks = new Set([...scenarios.map(t=>t.id),'forecast','research']);
const topics = new Set(['public-practice','solo-business']);
export const practiceTypes = Object.freeze({case:'应用案例',tutorial:'实践教程',research:'研究资料'});
const sourceRoles = Object.freeze({
 'organization-author':'机构公开材料，案例与数据由发布方披露。',
 'author-community':'公开平台作者材料，作者背景和应用边界以原文为准。',
 'individual-author':'个人作者的经验或译介，实际效果需分别核对。'
});
const object = value => Boolean(value && typeof value==='object' && !Array.isArray(value));
const text = (value,max) => typeof value==='string' && value.trim() && value.length<=max;
const date = value => typeof value==='string' && Number.isFinite(Date.parse(value));
const allowed = (values,valid,max) => Array.isArray(values) && values.length<=max && new Set(values).size===values.length && values.every(x=>valid(x));

export function canonicalPracticeUrl(value){
 if(!text(value,2048)||/[\u0000-\u0020\u007f]/.test(value))return null;
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  url.hash='';
  for(const key of [...url.searchParams.keys()])if(/^(?:utm_.+|spm|from|ref|ref_src|ocid|gclid|fbclid|mkt_tok)$/i.test(key))url.searchParams.delete(key);
  url.searchParams.sort();
  return url.href;
 }catch{return null;}
}

export const practiceUrlKey = value => canonicalPracticeUrl(value)?.replace(/\/(?=\?|$)/,'');
export const practiceId = value => 'app-practice-'+createHash('sha256').update(practiceUrlKey(value)).digest('hex').slice(0,20);
export function practiceSourceNature({type,role}){
 return (type==='case'?'来源介绍的应用过程，非本站实测。':type==='research'?'作者公开的研究方法或评测，结论以原研究条件为准。':'原文提供的操作方法或参考范例，不代表已投入商用。')+' '+sourceRoles[role];
}

export function editorialPractice(seed,at){
 const canonicalUrl=canonicalPracticeUrl(seed.url), id=practiceId(canonicalUrl), topicIds=[...new Set([...(seed.type==='case'?['public-practice']:[]),...(seed.topics||[])])];
 const practice={origin:'seed',type:seed.type,role:'organization-author',sourceName:seed.source,author:null,summary:seed.summary};
 return {id,kind:'source_case',published:true,canonicalUrl,sourceId:'practice-editorial',title:seed.title,task:seed.summary,classificationNote:seed.reason,limitations:seed.limitation,sourceNature:practiceSourceNature(practice),industryId:seed.industries[0],industryIds:seed.industries,taskIds:seed.tasks,topicIds,evidenceUrls:[canonicalUrl],publishedAt:seed.publishedAt||null,curatedAt:at,practice};
}

export function validPracticeRecord(row){
 if(!object(row)||!object(row.practice)||!canonicalPracticeUrl(row.canonicalUrl)||row.id!==practiceId(row.canonicalUrl)||row.kind!=='source_case'||row.published!==true)return false;
 const p=row.practice;
 return text(row.sourceId,100)&&text(row.title,300)&&text(row.task,500)&&text(row.classificationNote,700)&&text(row.sourceNature,350)&&text(row.limitations,350)&&
  Object.hasOwn(practiceTypes,p.type)&&Object.hasOwn(sourceRoles,p.role)&&['feed','seed'].includes(p.origin)&&text(p.sourceName,140)&&(p.author===null||text(p.author,140))&&text(p.summary,500)&&
  allowed(row.industryIds,id=>Object.hasOwn(practiceIndustryNames,id),2)&&row.industryIds.length>0&&row.industryIds[0]===row.industryId&&
  allowed(row.taskIds,id=>tasks.has(id),4)&&allowed(row.topicIds,id=>topics.has(id),2)&&
  (p.type==='case')===row.topicIds.includes('public-practice')&&
  Array.isArray(row.evidenceUrls)&&row.evidenceUrls[0]===row.canonicalUrl&&row.evidenceUrls.length===1&&
  (row.sourceExcerpt===undefined||text(row.sourceExcerpt,280))&&(row.publishedAt===null||date(row.publishedAt))&&date(row.curatedAt);
}

export function validatePracticeIndex(index){
 if(!object(index)||index.schemaVersion!==1||!date(index.lastCheckedAt)||!date(index.lastContentChangeAt)&&index.lastContentChangeAt!==null||!Array.isArray(index.records)||index.records.length>1500||!Array.isArray(index.sources)||index.sources.length>16||
    new Set(index.records.map(row=>row?.id)).size!==index.records.length||!index.records.every(validPracticeRecord))throw Error('Invalid public practice index');
 const ids=new Set();
 for(const state of index.sources){
  if(!object(state)||!text(state.id,100)||ids.has(state.id)||!['ready','stale','unavailable'].includes(state.status)||
     !date(state.lastAttemptAt)||state.lastSuccessAt!==null&&!date(state.lastSuccessAt)||
     !['ready','content_issue','fetch_error'].includes(state.lastCheckOutcome)||!/^[\da-f]{64}$/.test(state.policyHash||'')||
     !object(state.validators)||Object.entries(state.validators).some(([key,value])=>!['etag','lastModified'].includes(key)||!text(value,350))||
     ![state.scanned,state.qualified].every(n=>Number.isInteger(n)&&n>=0&&n<=200))throw Error('Invalid public practice source state');
  ids.add(state.id);
 }
 return index;
}

export function validatePracticeConfig(config){
 if(!object(config)||!Array.isArray(config.feeds)||config.feeds.length>12||!Array.isArray(config.seeds)||config.seeds.length>100||!Array.isArray(config.excludeUrls)||config.excludeUrls.some(x=>!canonicalPracticeUrl(x)))throw Error('Invalid practice configuration');
 const feedIds=new Set(),seedIds=new Set(),time='2026-11-01T00:00:00Z';
 for(const feed of config.feeds){
  const endpoint=canonicalPracticeUrl(feed?.endpoint);
  if(!endpoint||!text(feed.id,100)||feedIds.has(feed.id)||!text(feed.name,140)||!Object.hasOwn(sourceRoles,feed.role)||
     !Array.isArray(feed.allowedHosts)||!feed.allowedHosts.includes(new URL(endpoint).hostname)||
     !allowed(feed.articleHosts,v=>text(v,255)&&/^[\da-z.-]+$/i.test(v),10)||!feed.articleHosts.length||
     !allowed(feed.articlePaths,v=>text(v,120)&&v.startsWith('/'),12)||!feed.articlePaths.length||feed.casePaths!==undefined&&!allowed(feed.casePaths,v=>feed.articlePaths.includes(v),12))throw Error('Invalid practice feed configuration');
  feedIds.add(feed.id);
 }
 for(const seed of config.seeds){
  if(!canonicalPracticeUrl(seed?.url)||!Array.isArray(seed.industries)||!Array.isArray(seed.tasks)||!validPracticeRecord(editorialPractice(seed,time))||seedIds.has(practiceUrlKey(seed.url)))throw Error('Invalid practice seed configuration');
  seedIds.add(practiceUrlKey(seed.url));
 }
 return config;
}

export function practiceCases(snapshot){
 return snapshot.practiceIndex?.records||[];
}
