import {createHash} from 'node:crypto';
import {publicCompanies} from './companies.mjs';
export const directionLabels={foundingIdea:'创办理念',principles:'理念与特点',statedGoal:'公开目标与研究方向'};
export const directionKeys=Object.keys(directionLabels);
export const directionHash=value=>createHash('sha256').update(JSON.stringify(value??null)).digest('hex');
const textOrNull=value=>value==null||typeof value==='string';
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const https=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
const identifier=value=>typeof value==='string'&&value.trim().length>0&&value.length<=300;
const digest=value=>typeof value==='string'&&/^[a-f\d]{64}$/.test(value);
function dateOrNull(value){if(value==null)return true;if(typeof value!=='string')return false;const match=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(value);return Boolean(match&&Number.isFinite(Date.parse(value))&&+match[2]>=1&&+match[2]<=12&&+match[3]>=1&&+match[3]<=new Date(Date.UTC(+match[1],+match[2],0)).getUTCDate()&&+(match[4]||0)<24&&+(match[5]||0)<60&&+(match[6]||0)<60);}
function uniqueIds(rows,key){const ids=rows.map(row=>row?.[key]);if(new Set(ids).size!==ids.length)throw Error('Duplicate directions '+key);}
export function validateDirections(snapshot){
 if(!object(snapshot))throw Error('Invalid directions snapshot');
 for(const key of ['companyDirections','directionSources','directionCandidates'])if(snapshot[key]!==undefined&&!Array.isArray(snapshot[key]))throw Error('Invalid directions collection '+key);
 if(snapshot.directionsRefresh!==undefined){if(!object(snapshot.directionsRefresh))throw Error('Invalid directions refresh state');for(const key of ['lastCompletedAt','lastContentChangeAt'])if(!dateOrNull(snapshot.directionsRefresh[key]))throw Error('Invalid directions refresh date');}
 uniqueIds(snapshot.companyDirections||[],'companyId');uniqueIds(snapshot.directionSources||[],'id');uniqueIds(snapshot.directionCandidates||[],'id');
 for(const row of snapshot.companyDirections||[]){
  if(!object(row)||!identifier(row.companyId)||!object(row.fields)||row.published!==undefined&&typeof row.published!=='boolean')throw Error('Invalid company directions');
  for(const [key,field] of Object.entries(row.fields)){
   if(!directionKeys.includes(key)||!object(field))throw Error('Invalid direction field');
   for(const name of ['officialText','sourceQuote','editorialSummary','curatedAt','sourceId','sourceUrl','sourcePublishedAt','sourceUpdatedAt','firstSeenAt','lastChangedAt','summarySourceHash','editorialSourceHash','scope'])if(!textOrNull(field[name]))throw Error('Invalid direction text '+name);
   for(const name of ['officialText','sourceQuote'])if(field[name]?.length>1500)throw Error('Direction text too long');
   for(const name of ['curatedAt','sourcePublishedAt','sourceUpdatedAt','firstSeenAt','lastChangedAt'])if(!dateOrNull(field[name]))throw Error('Invalid direction date '+name);
   if(field.status!==undefined&&!['supported','unknown'].includes(field.status)||field.published!==undefined&&typeof field.published!=='boolean')throw Error('Invalid direction status');
   if(field.sourceConflict!==undefined&&typeof field.sourceConflict!=='boolean')throw Error('Invalid direction conflict');
   if(field.sourceBaseline!=null&&(!object(field.sourceBaseline)||!textOrNull(field.sourceBaseline.officialText)))throw Error('Invalid direction baseline');
   if(field.sourceSnapshot!=null&&(!object(field.sourceSnapshot)||typeof field.sourceSnapshot.text!=='string'||field.sourceSnapshot.text.length>1500||!digest(field.sourceSnapshot.hash)||!dateOrNull(field.sourceSnapshot.checkedAt)||!https(field.sourceSnapshot.url)))throw Error('Invalid direction snapshot');
   if(field.sourceApproval!=null){const approval=field.sourceApproval;if(!object(approval)||!identifier(approval.sourceId)||!identifier(approval.reviewedBy)||!dateOrNull(approval.reviewedAt)||!approval.reviewedAt||['sourcePolicyHash','sourceVersionHash','fieldHash'].some(key=>!digest(approval[key])))throw Error('Invalid direction source approval');}
   if(field.sourceUrl&&!https(field.sourceUrl))throw Error('Invalid direction source URL');
   if(field.references!=null&&(!Array.isArray(field.references)||field.references.some(ref=>!object(ref)||!https(ref.url)||!textOrNull(ref.quote)||!dateOrNull(ref.publishedAt))))throw Error('Invalid direction references');
  }
 }
 for(const state of snapshot.directionSources||[]){if(!object(state)||!identifier(state.id)||!identifier(state.companyId)||!identifier(state.name))throw Error('Invalid direction source state');for(const key of ['lastAttemptAt','lastSuccessAt','lastContentChangeAt'])if(!dateOrNull(state[key]))throw Error('Invalid direction source state date');if(state.status!==undefined&&!['ready','stale','unavailable'].includes(state.status))throw Error('Invalid direction source status');if(state.lastCheckOutcome!==undefined&&!['ready','content_issue','fetch_error'].includes(state.lastCheckOutcome))throw Error('Invalid direction check outcome');for(const key of ['needsCheck','hasContentIssue'])if(state[key]!==undefined&&typeof state[key]!=='boolean')throw Error('Invalid direction source flag');if(state.issueFields!==undefined&&(!Array.isArray(state.issueFields)||state.issueFields.some(key=>!directionKeys.includes(key))))throw Error('Invalid direction issue fields');if(state.fieldVersions!=null&&(!object(state.fieldVersions)||Object.entries(state.fieldVersions).some(([key,value])=>!directionKeys.includes(key)||!digest(value))))throw Error('Invalid direction semantic versions');if(state.validators!=null&&(!object(state.validators)||Object.values(state.validators).some(v=>!textOrNull(v))))throw Error('Invalid direction source validators');}
 for(const candidate of snapshot.directionCandidates||[]){
  if(!object(candidate)||!identifier(candidate.id)||!identifier(candidate.companyId)||!directionKeys.includes(candidate.fieldKey)||!identifier(candidate.sourceId)||!digest(candidate.fingerprint)||!digest(candidate.baseFieldHash)||!['pending','ignored','accepted','superseded'].includes(candidate.status))throw Error('Invalid direction candidate');
  for(const key of ['reason','proposalText','sourceUrl','detectedAt','reviewedAt','reviewedBy','reviewNote'])if(!textOrNull(candidate[key]))throw Error('Invalid direction candidate field');
  if(candidate.sourceUrl&&!https(candidate.sourceUrl))throw Error('Invalid candidate source URL');
  if(candidate.proposalText?.length>1500||typeof candidate.identityVerified!=='boolean'||typeof candidate.canApprove!=='boolean'||candidate.canApprove&&(!candidate.identityVerified||!candidate.proposalText?.trim()))throw Error('Invalid candidate proposal');
  for(const key of ['sourcePublishedAt','sourceUpdatedAt','detectedAt','reviewedAt'])if(!dateOrNull(candidate[key]))throw Error('Invalid candidate date');
  if(candidate.sourcePolicyHash!==undefined&&!digest(candidate.sourcePolicyHash))throw Error('Invalid candidate source policy');
  if(candidate.sourceVersionHash!==undefined&&!digest(candidate.sourceVersionHash))throw Error('Invalid candidate source version');
  if(candidate.baseSemanticHash!==undefined&&!digest(candidate.baseSemanticHash))throw Error('Invalid candidate semantic baseline');
 }
}
const quoteTokens=text=>[...String(text||'').matchAll(/\p{Script=Han}|[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)];
function quoteUnits(text){return quoteTokens(text).length;}
export function shortDirectionQuote(text,budget=25){
 if(typeof text!=='string'||!Number.isFinite(budget)||budget<1)return null;const value=text.trim(),tokens=quoteTokens(value),limit=Math.floor(budget);if(!tokens.length)return null;
 return tokens.length>limit?value.slice(0,tokens[limit-1].index+tokens[limit-1][0].length)+'…':value;
}
export function directionSeed(company,key){return company.directions?.[key]||{status:'unknown',editorialSummary:null,sourceUrl:null,references:[]};}
export function publicCompanyDirections(snapshot,config,status,query={}){
 const base=publicCompanies(snapshot,config,null,query),cache=new Map((snapshot.companyDirections||[]).map(row=>[row.companyId,row])),quoteBudgets=new Map();
 const items=base.items.map(company=>{
  const seed=config.companies.find(c=>c.id===company.id),row=cache.get(company.id);
  const fields=directionKeys.map(key=>{
   const initial=directionSeed(seed,key),field={...initial,...row?.fields?.[key]},withdrawn=row?.published===false||field.published===false;
   if(withdrawn)return {key,label:directionLabels[key],status:'withdrawn',editorialSummary:null,sourceExcerpt:null,references:[]};
   const state=(snapshot.directionSources||[]).find(s=>s.id===field.sourceId);
   const text=field.officialText||field.sourceQuote||null,summaryHash=field.summarySourceHash||field.editorialSourceHash;
   const budgetKey=field.sourceUrl||null,budget=budgetKey?(quoteBudgets.get(budgetKey)??25):0,sourceExcerpt=shortDirectionQuote(text,budget);if(budgetKey)quoteBudgets.set(budgetKey,budget-quoteUnits(sourceExcerpt));
   return {key,label:directionLabels[key],status:field.status||'unknown',editorialSummary:field.editorialSummary||null,curatedAt:field.curatedAt||null,scope:field.scope||null,sourceExcerpt,sourceUrl:field.sourceUrl||null,sourcePublishedAt:field.sourcePublishedAt||null,sourceUpdatedAt:field.sourceUpdatedAt||null,summaryMayBeOutdated:Boolean(field.officialText&&summaryHash&&summaryHash!==directionHash(field.officialText)),needsCheck:Boolean(field.sourceConflict),references:(field.references||[]).map(ref=>({url:ref.url,publishedAt:ref.publishedAt||null})),check:state?{status:state.status,lastCheckOutcome:['ready','content_issue','fetch_error'].includes(state.lastCheckOutcome)?state.lastCheckOutcome:null,needsCheck:Boolean(state.needsCheck),lastAttemptAt:state.lastAttemptAt||null,lastSuccessAt:state.lastSuccessAt||null,lastContentChangeAt:state.lastContentChangeAt||null}:null};
  });
  return {id:company.id,name:company.name,region:company.region,regionNote:company.regionNote,fields};
 });
 return {items,total:items.length,meta:{...base.meta,scheduled:status?.scheduled||false,intervalSeconds:Math.min(86400,...(config.directionSources||[]).filter(s=>s.enabled!==false).map(s=>s.intervalSeconds||86400)),lastCompletedAt:snapshot.directionsRefresh?.lastCompletedAt||null,lastContentChangeAt:snapshot.directionsRefresh?.lastContentChangeAt||null,hasError:Boolean(snapshot.readError||status?.lastError)}};
}
