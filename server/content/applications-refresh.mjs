import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {emptyContent,validateContent,publishContentSnapshot} from '../storage/content-store.mjs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';
import {applicationHash,validateApplications} from '../domain/applications.mjs';
import {contentHash,mergeSourceNews} from './source-sync.mjs';
import {fetchSource} from './fetch-source.mjs';
import {parseApplicationSource} from './application-extract.mjs';

const parserVersion=createHash('sha256').update(readFileSync(new URL('./application-extract.mjs',import.meta.url))).digest('hex');
const digest=value=>typeof value==='string'&&/^[a-f\d]{64}$/.test(value);
const validatorsFrom=response=>Object.fromEntries([['etag',response.etag],['lastModified',response.lastModified]].filter(([,v])=>typeof v==='string'&&v.length));
const identity=(row,source)=>Boolean(row&&row.id===source.applicationId&&row.sourceId===source.id&&row.canonicalUrl===source.endpoint);
function reliable(row,state,source,policyHash){
 const snapshot=row?.sourceSnapshot;
 if(state?.policyHash!==policyHash||state.parserVersion!==parserVersion||!identity(row,source)||!identity(snapshot,source)||!digest(snapshot.sourceTextHash)||typeof snapshot.sourceTitle!=='string'||typeof snapshot.sourceExcerpt!=='string'||!digest(state.validatedSourceHash))return false;
 try{validateApplications({applications:[snapshot]});return contentHash(snapshot)===state.validatedSourceHash;}catch{return false;}
}
function endpointOK(source){try{const url=new URL(source.endpoint);return url.protocol==='https:'&&!url.username&&!url.password&&!url.hash&&(!url.port||url.port==='443')&&source.allowedHosts?.includes(url.hostname)&&(!source.canonicalUrl||source.canonicalUrl===source.endpoint);}catch{return false;}}

export function createApplicationsRefresh({config,outputPath,fetchImpl,now=Date.now,setIntervalImpl=setInterval,clearIntervalImpl=clearInterval}){
 const sources=(config.sources||[]).filter(s=>s.enabled!==false&&s.permissionStatus==='approved');
 const read=()=>{const value=existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();validateApplications(value);return value;};
 let pending=null,timer=null,stopped=false,lastError=null;
 const status=()=>({scheduled:timer!==null&&!stopped,running:Boolean(pending),lastError,sourceCount:sources.length,intervalSeconds:Math.min(86400,...sources.map(s=>s.intervalSeconds||86400))});
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),at=new Date(now()).toISOString();
  const batches=await Promise.all(sources.map(async source=>{
   const seeds=(config.cases||[]).filter(c=>c.id===source.applicationId),seed=seeds[0],old=(before.applicationSources||[]).find(s=>s.id===source.id),stored=before.applications.find(a=>a.id===source.applicationId),policyHash=applicationHash({source,seed,parserVersion});
   if(old?.policyHash===policyHash&&old.lastAttemptAt&&now()-Date.parse(old.lastAttemptAt)<(source.intervalSeconds||86400)*1000)return null;
   const state={...old,id:source.id,applicationId:source.applicationId,name:source.name||source.id,policyHash,parserVersion,lastAttemptAt:at},fail=outcome=>{
    state.status=old?.lastSuccessAt?'stale':'unavailable';state.lastCheckOutcome=outcome;state.needsCheck=true;
    if(outcome==='content_issue'){state.validators={};delete state.validatedSourceHash;}
    return{source,seed,state,failed:true};
   };
   if(seeds.length!==1||!identity(seed,source)||stored&&!identity(stored,source)||!endpointOK(source))return fail('content_issue');
   const known=reliable(stored,old,source,policyHash),validators=known?old.validators||{}:{};let response;
   // A failed first read under a new policy must not rebind the previous policy's proof/validators.
   if(!known){state.validators={};delete state.validatedSourceHash;}
   try{response=await fetchSource({...source,format:'html'},{fetchImpl,metadata:true,validators});}
   catch{return fail('fetch_error');}
   try{
    if(response.notModified){
     if(!known||!validators.etag&&!validators.lastModified)return fail('content_issue');
     return{source,seed,state,incoming:structuredClone(stored.sourceSnapshot),notModified:true,expectedSnapshotHash:old.validatedSourceHash,nextValidators:{...validators,...validatorsFrom(response)}};
    }
    const parsed=parseApplicationSource(response.body,source,at),incoming={...seed,...parsed,id:source.applicationId,kind:'source_case',sourceId:source.id,canonicalUrl:source.endpoint};validateApplications({applications:[incoming]});
    return{source,seed,state,incoming,nextValidators:validatorsFrom(response)};
   }catch{return fail('content_issue');}
  }));
  if(!batches.some(Boolean))return status();
  // Other content collectors and editorial actions can change unrelated rows while fetching.
  const current=read(),next=structuredClone(current),byId=new Map(next.applications.map(a=>[a.id,a]));next.applicationSources??=[];let changed=false;
  const completedAt=new Date(now()).toISOString();
  for(const batch of batches.filter(Boolean)){
   const {source,seed,state}=batch,existing=byId.get(source.applicationId);let rowChanged=false;
   if(!batch.failed){
    const identityChanged=existing&&!identity(existing,source),snapshotChanged=batch.notModified&&(!existing?.sourceSnapshot||contentHash(existing.sourceSnapshot)!==batch.expectedSnapshotHash);
    if(identityChanged||snapshotChanged){state.lastCheckOutcome='content_issue';state.status=state.lastSuccessAt?'stale':'unavailable';state.needsCheck=true;state.validators={};delete state.validatedSourceHash;}
    else{
     const baseline=existing?{...existing,...(!existing.sourceSnapshot?{sourceSnapshot:structuredClone(seed)}:{})}:{...seed,firstSeenAt:completedAt,sourceSnapshot:structuredClone(seed)};
     const merged=mergeSourceNews(baseline,batch.incoming,completedAt);merged.kind='source_case';
     rowChanged=contentHash(existing||seed)!==contentHash(merged);
     if(rowChanged)merged.lastChangedAt=completedAt;else merged.lastChangedAt=existing?.lastChangedAt||null;
     byId.set(source.applicationId,merged);
     const issue=Boolean(merged.sourceConflict?.fields?.length);state.status=issue?(state.lastSuccessAt?'stale':'unavailable'):'ready';state.lastCheckOutcome=issue?'content_issue':'ready';state.needsCheck=issue;
     if(!issue)state.lastSuccessAt=completedAt;
     state.validators=batch.nextValidators;state.validatedSourceHash=contentHash(batch.incoming);
    }
   }
   if(rowChanged){state.lastContentChangeAt=completedAt;changed=true;}
   next.applicationSources=next.applicationSources.filter(s=>s.id!==source.id).concat(state);
  }
  next.applications=[...byId.values()];next.applicationsRefresh={...next.applicationsRefresh,lastCompletedAt:completedAt,...(changed?{lastContentChangeAt:completedAt}:{})};
  if(changed&&(!next.lastContentChangeAt||Date.parse(next.lastContentChangeAt)<Date.parse(completedAt)))next.lastContentChangeAt=completedAt;
  next.generatedAt=completedAt;next.revision=current.revision+1;validateApplications(next);publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});lastError=null;return status();
 });}
 const trigger=()=>{if(stopped||pending)return status();pending=collect().catch(()=>{lastError='应用资料核对暂未完成，已保留可靠内容。';}).finally(()=>{pending=null;});return status();};
 return{status,trigger,settled:()=>pending||Promise.resolve(status()),start(){if(timer!==null&&!stopped)return;stopped=false;trigger();timer=setIntervalImpl(trigger,60000);timer?.unref?.();},stop(){stopped=true;if(timer!==null)clearIntervalImpl(timer);timer=null;}};
}
