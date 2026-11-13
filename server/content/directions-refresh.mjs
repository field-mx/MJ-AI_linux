import {existsSync,readFileSync} from 'node:fs';
import {emptyContent,validateContent,publishContentSnapshot} from '../storage/content-store.mjs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';
import {fetchSource} from './fetch-source.mjs';
import {extractDirectionStatement,plainSourceText,directionQuoteTexts} from './direction-extract.mjs';
import {directionSeed,directionHash,validateDirections} from '../domain/company-directions.mjs';
import {requireRealOperator} from '../security/production-policy.mjs';
const comparable=f=>({text:f?.officialText||f?.sourceQuote||null,publishedAt:f?.sourcePublishedAt||null,published:f?.published!==false});
const approvalFieldHash=(field,rowPublished=true)=>directionHash({...comparable(field),rowPublished,updatedAt:field.sourceUpdatedAt||null,editorialSummary:field.editorialSummary||null,curatedAt:field.curatedAt||null,scope:field.scope||null,status:field.status||null,sourceId:field.sourceId||null,sourceUrl:field.sourceUrl||null,references:field.references||[],summarySourceHash:field.summarySourceHash||null,baseline:field.sourceBaseline?.officialText??null});
const semanticVersion=(source,sourcePolicyHash,key,reason,text,parsed)=>directionHash({sourceId:source.id,sourcePolicyHash,key,reason:reason||null,text:plainSourceText(text||''),sourcePublishedAt:parsed?.sourcePublishedAt||null,sourceUpdatedAt:parsed?.sourceUpdatedAt||null});
const approvedVersion=(field,rowPublished,source,policyHash,version)=>Boolean(version&&field.sourceApproval?.sourceId===source.id&&field.sourceApproval.sourcePolicyHash===policyHash&&field.sourceApproval.sourceVersionHash===version&&field.sourceApproval.fieldHash===approvalFieldHash(field,rowPublished));
const error=(message,status=409)=>Object.assign(Error(message),{status});
export function createDirectionsRefresh({config,outputPath,fetchImpl,now=Date.now,setIntervalImpl=setInterval,clearIntervalImpl=clearInterval}){
 const sources=(config.directionSources||[]).filter(s=>s.enabled!==false),read=()=>{const snapshot=existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();validateDirections(snapshot);return snapshot;};let pending=null,timer=null,stopped=false,lastError=null;
 const status=()=>({scheduled:timer!==null&&!stopped,running:Boolean(pending),lastError});
 const company=id=>config.companies.find(c=>c.id===id);
 function rowFor(snapshot,id){let row=(snapshot.companyDirections||[]).find(r=>r.companyId===id);if(!row){row={companyId:id,fields:{}};(snapshot.companyDirections??=[]).push(row);}return row;}
 function candidate(snapshot,{source,key,current,reason,proposalText=null,parsed=null,identityVerified=false,sourceVersionHash}){
  const sourcePolicyHash=directionHash({source,directions:company(source.companyId)?.directions});sourceVersionHash??=semanticVersion(source,sourcePolicyHash,key,reason,proposalText,parsed);
  const baseSemanticHash=approvalFieldHash(current),fingerprint=directionHash({sourceId:source.id,sourcePolicyHash,sourceVersionHash,key,reason,proposalText,base:comparable(current),baseSemanticHash}),id='direction_'+fingerprint.slice(0,24),list=snapshot.directionCandidates??=[],existing=list.find(c=>c.id===id);
  if(existing&&existing.status!=='superseded')return;
  for(const c of list)if(c.companyId===source.companyId&&c.fieldKey===key&&c.status==='pending')c.status='superseded';
  const value={id,companyId:source.companyId,fieldKey:key,sourceId:source.id,sourcePolicyHash,sourceVersionHash,fingerprint,status:'pending',reason,proposalText:typeof proposalText==='string'?plainSourceText(proposalText).slice(0,1500):null,sourceUrl:source.endpoint,sourcePublishedAt:parsed?.sourcePublishedAt||null,sourceUpdatedAt:parsed?.sourceUpdatedAt||null,identityVerified,canApprove:Boolean(identityVerified&&parsed&&proposalText?.trim()&&['unrecognized_statement','publication_date_conflict','editorial_conflict'].includes(reason)),baseFieldHash:directionHash(comparable(current)),baseSemanticHash,detectedAt:new Date(now()).toISOString()};
  if(existing){Object.assign(existing,value);for(const key of ['reviewedAt','reviewedBy','reviewNote'])delete existing[key];}else list.push(value);
  const resolved=list.filter(c=>c.status!=='pending').sort((a,b)=>String(b.detectedAt).localeCompare(a.detectedAt)).slice(0,200);snapshot.directionCandidates=list.filter(c=>c.status==='pending').concat(resolved);
 }
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),at=new Date(now()).toISOString();
  const batches=await Promise.all(sources.map(async source=>{
   const old=(before.directionSources||[]).find(s=>s.id===source.id),seed=company(source.companyId);if(!seed)return null;
   const policyHash=directionHash({source,directions:seed.directions}),validators=old?.policyHash===policyHash?old.validators||{}:{};
   if(old?.policyHash===policyHash&&old.lastAttemptAt&&now()-Date.parse(old.lastAttemptAt)<(source.intervalSeconds||86400)*1000)return null;
   const state={...old,id:source.id,companyId:source.companyId,name:source.name,lastAttemptAt:at,policyHash,validators};
   try{
    const u=new URL(source.endpoint);if(u.protocol!=='https:'||u.port&&u.port!=='443'||u.username||u.password||!source.allowedHosts?.includes(u.hostname))throw Error('Invalid direction endpoint');
    const response=await fetchSource({...source,format:'html'},{fetchImpl,metadata:true,validators});if(response.notModified&&!validators.etag&&!validators.lastModified)throw Error('Unsolicited 304');
    if(response.notModified){
     const stored=(before.companyDirections||[]).find(row=>row.companyId===source.companyId),invalidApprovals=Object.entries(stored?.fields||{}).filter(([key,field])=>field.sourceApproval?.sourceId===source.id&&!approvedVersion(field,stored.published!==false,source,policyHash,old?.fieldVersions?.[key])).map(([key])=>key),issue=Boolean(old?.hasContentIssue)||invalidApprovals.length>0||(before.directionCandidates||[]).some(c=>c.sourceId===source.id&&c.status==='pending'),cachedVerified=Object.values(stored?.fields||{}).some(field=>field.sourceId===source.id&&field.sourceSnapshot&&field.sourceBaseline&&!field.sourceConflict),verified=Boolean(old?.lastSuccessAt||cachedVerified)&&!issue;
     return {source,seed,state:{...state,status:verified?'ready':old?.lastSuccessAt?'stale':'unavailable',needsCheck:!verified,...(verified?{lastSuccessAt:at}:{}),...(invalidApprovals.length?{hasContentIssue:true,issueFields:[...new Set([...(old?.issueFields||[]),...invalidApprovals])],validators:{}}:{})},unchanged:true,fields:[]};
    }
    const body=plainSourceText(response.body),identity=(source.requiredText||[]).length>0&&source.requiredText.every(t=>body.toLowerCase().includes(t.toLowerCase())),fields=[];
    for(const key of source.fields||['statedGoal']){
     const initial=directionSeed(seed,key);if(initial.status!=='supported')continue;
     try{
      if(!identity)throw Object.assign(Error('机构证据变化'),{code:'identity_mismatch'});
      if(key==='statedGoal'&&source.extractor?.kind!=='quote-check'){
       const parsed=extractDirectionStatement(response.body,source,at);fields.push({key,parsed,text:parsed.text});
      }else{
       if(!initial.sourceQuote||!directionQuoteTexts(response.body,source).some(text=>text.includes(initial.sourceQuote)))throw Object.assign(Error('原有短引文已无法核对'),{code:'quote_missing'});
       fields.push({key,text:initial.sourceQuote,parsed:{sourcePublishedAt:initial.sourcePublishedAt||null,sourceUpdatedAt:null}});
      }
     }catch(e){fields.push({key,reason:e.code||'unrecognized_statement',proposalText:e.proposalText||null,parsed:e.sourceMetadata||null,identityVerified:identity&&e.code!=='identity_mismatch'});}
    }
    const issueFields=fields.filter(f=>f.reason).map(f=>f.key);
    return {source,seed,fields,state:{...state,status:fields.some(f=>!f.reason)?'ready':old?.lastSuccessAt?'stale':'unavailable',needsCheck:issueFields.length>0,hasContentIssue:issueFields.length>0,issueFields,...(fields.some(f=>!f.reason)?{lastSuccessAt:at}:{}),validators:{etag:response.etag||validators.etag,lastModified:response.lastModified||validators.lastModified}}};
   }catch{return {source,seed,fields:[],state:{...state,status:old?.lastSuccessAt?'stale':'unavailable',needsCheck:true},transportFailed:true};}
  }));
  if(!batches.some(Boolean))return status();
  const current=read(),next=structuredClone(current);let changed=false;
  next.directionSources??=[];
  for(const batch of batches.filter(Boolean)){
   const {source,seed}=batch,row=rowFor(next,source.companyId);let sourceChanged=false;
   for(const result of batch.fields){
    const initial=directionSeed(seed,result.key),old={...initial,...row.fields[result.key]};
    const oldText=old.officialText||old.sourceQuote||null,baseline=old.sourceBaseline?.officialText??initial.sourceQuote??null;
    const dateChanged=old.sourcePublishedAt&&result.parsed?.sourcePublishedAt&&String(old.sourcePublishedAt).slice(0,10)!==String(result.parsed.sourcePublishedAt).slice(0,10),reason=result.reason||(dateChanged?'publication_date_conflict':old.officialText&&oldText!==baseline&&oldText!==result.text?'editorial_conflict':null),sourceVersionHash=semanticVersion(source,batch.state.policyHash,result.key,reason,result.proposalText||result.text,result.parsed);
    batch.state.fieldVersions={...(batch.state.fieldVersions||{}),[result.key]:sourceVersionHash};
    if(row.published===false||old.published===false)continue;
    if(result.identityVerified!==false&&approvedVersion(old,true,source,batch.state.policyHash,sourceVersionHash)){
     for(const c of next.directionCandidates||[])if(c.companyId===source.companyId&&c.fieldKey===result.key&&c.status==='pending')c.status='superseded';
     row.fields[result.key]={...old,sourceSnapshot:{...old.sourceSnapshot,checkedAt:at}};batch.state.issueFields=(batch.state.issueFields||[]).filter(key=>key!==result.key);batch.state.hasContentIssue=batch.state.issueFields.length>0;batch.state.needsCheck=batch.state.hasContentIssue;batch.state.status=batch.state.hasContentIssue?'stale':'ready';batch.state.lastSuccessAt=at;continue;
    }
    if(result.reason){candidate(next,{source,key:result.key,current:old,...result,sourceVersionHash});continue;}
    if(reason){
     candidate(next,{source,key:result.key,current:old,reason,proposalText:result.text,parsed:result.parsed,identityVerified:true,sourceVersionHash});
     row.fields[result.key]={...old,sourceConflict:true};batch.state.needsCheck=true;batch.state.hasContentIssue=true;batch.state.issueFields=[...new Set([...(batch.state.issueFields||[]),result.key])];continue;
    }
    const updated={...old,officialText:result.text,sourceId:source.id,sourceUrl:source.endpoint,sourcePublishedAt:old.sourcePublishedAt||result.parsed.sourcePublishedAt||null,sourceUpdatedAt:result.parsed.sourceUpdatedAt||null,firstSeenAt:old.firstSeenAt||at,sourceBaseline:{officialText:result.text},summarySourceHash:old.summarySourceHash||initial.editorialSourceHash||directionHash(initial.sourceQuote),sourceSnapshot:{text:result.text,hash:directionHash(result.text),checkedAt:at,url:source.endpoint},sourceConflict:false};
    delete updated.sourceApproval;
    const semanticChanged=directionHash(comparable(old))!==directionHash(comparable(updated))||(old.sourceUpdatedAt||null)!==(updated.sourceUpdatedAt||null);
    if(semanticChanged){updated.lastChangedAt=at;sourceChanged=true;}
    row.fields[result.key]=updated;
    for(const c of next.directionCandidates||[])if(c.companyId===source.companyId&&c.fieldKey===result.key&&c.status==='pending')c.status='superseded';
   }
   batch.state.lastCheckOutcome=batch.transportFailed?'fetch_error':batch.state.needsCheck||batch.state.hasContentIssue?'content_issue':'ready';
   changed ||=sourceChanged;next.directionSources=next.directionSources.filter(s=>s.id!==source.id).concat({...batch.state,...(sourceChanged?{lastContentChangeAt:at}:{})});
  }
  next.directionsRefresh={...next.directionsRefresh,lastCompletedAt:at,...(changed?{lastContentChangeAt:at}:{})};next.generatedAt=at;next.revision=current.revision+1;publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});lastError=null;
 });}
 const trigger=()=>{if(stopped||pending)return status();pending=collect().catch(()=>lastError='方向核对暂未完成，保留可靠资料。').finally(()=>pending=null);return status();};
 function listCandidates({state='pending'}={}){const snapshot=read();return {revision:snapshot.revision,items:(snapshot.directionCandidates||[]).filter(c=>state==='all'||c.status===state).map(c=>({...c,companyName:company(c.companyId)?.name||c.companyId,currentText:((snapshot.companyDirections||[]).find(r=>r.companyId===c.companyId)?.fields[c.fieldKey]||directionSeed(company(c.companyId)||{},c.fieldKey)).officialText||directionSeed(company(c.companyId)||{},c.fieldKey).sourceQuote||null}))};}
 async function reviewCandidate(input,actor){
  requireRealOperator(actor);
  if(!input||!['accept','ignore'].includes(input.action)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||typeof input.fingerprint!=='string'||typeof input.id!=='string'||input.note!=null&&(typeof input.note!=='string'||input.note.length>500))throw error('处理参数无效',400);
  return withContentJobLock(outputPath,async()=>{
   const current=read(),next=structuredClone(current);if(input.expectedRevision>current.revision)throw error('候选修订号尚不存在，请重新读取');const c=next.directionCandidates?.find(x=>x.id===input.id);if(!c)throw error('候选不存在',404);if(c.fingerprint!==input.fingerprint)throw error('候选已变化，请重新读取');
   const wanted=input.action==='accept'?'accepted':'ignored';if(c.status===wanted)return {status:c.status,revision:current.revision,alreadyProcessed:true};if(c.status!=='pending')throw error('候选已被其他版本取代或处理');
   const seed=company(c.companyId),source=sources.find(s=>s.id===c.sourceId&&s.companyId===c.companyId&&s.enabled!==false);if(!seed||!source||!(source.fields||['statedGoal']).includes(c.fieldKey)||source.endpoint!==c.sourceUrl||c.sourcePolicyHash&&c.sourcePolicyHash!==directionHash({source,directions:seed.directions}))throw error('来源配置已变化，请重新核对');
   if(input.action==='accept'){
    const latest=(next.directionSources||[]).find(state=>state.id===c.sourceId)?.fieldVersions?.[c.fieldKey];
    // Legacy records may have no semantic version only while no newer version has ever been observed.
    // Every newly generated candidate has baseSemanticHash, so dropping its version cannot use this path.
    if(c.sourceVersionHash||latest||c.baseSemanticHash)if(!c.sourceVersionHash||!latest||c.sourceVersionHash!==latest)throw error('来源已有更新的核对版本，请重新读取候选');
   }
   const row=rowFor(next,c.companyId),field={...directionSeed(seed,c.fieldKey),...row.fields[c.fieldKey]},at=new Date(now()).toISOString();
   if(directionHash(comparable(field))!==c.baseFieldHash)throw error('公开字段已变化，请重新核对');
   if(c.baseSemanticHash&&c.baseSemanticHash!==approvalFieldHash(field,row.published!==false))throw error('字段整理已变化，请重新核对');
   if(input.action==='accept'){
    if(!c.canApprove||!c.identityVerified||typeof c.proposalText!=='string'||!c.proposalText.trim()||input.confirmMeaning!==true||row.published===false||field.published===false)throw error('请核对原文含义；缺少可靠提议或已撤回内容不能采用',400);
    row.fields[c.fieldKey]={...field,officialText:c.proposalText,sourceId:c.sourceId,sourceUrl:source.endpoint,sourcePublishedAt:field.sourcePublishedAt||c.sourcePublishedAt||null,sourceUpdatedAt:c.sourceUpdatedAt||null,sourceBaseline:{officialText:c.proposalText},summarySourceHash:field.summarySourceHash||field.editorialSourceHash||directionHash(field.sourceQuote),sourceSnapshot:{text:c.proposalText,hash:directionHash(c.proposalText),checkedAt:at,url:source.endpoint},sourceConflict:false,lastChangedAt:at};
    const adopted=row.fields[c.fieldKey];delete adopted.sourceApproval;if(c.sourceVersionHash)adopted.sourceApproval={sourceId:c.sourceId,sourcePolicyHash:c.sourcePolicyHash||directionHash({source,directions:seed.directions}),sourceVersionHash:c.sourceVersionHash,fieldHash:approvalFieldHash(adopted,true),reviewedAt:at,reviewedBy:actor.id};
    next.directionsRefresh={...next.directionsRefresh,lastContentChangeAt:at};
    const state=(next.directionSources||[]).find(s=>s.id===c.sourceId);if(state){const fetchFailed=state.lastCheckOutcome==='fetch_error';state.issueFields=(state.issueFields||[]).filter(key=>key!==c.fieldKey);state.hasContentIssue=state.issueFields.length>0||(next.directionCandidates||[]).some(other=>other.id!==c.id&&other.sourceId===c.sourceId&&other.status==='pending');state.needsCheck=state.hasContentIssue||fetchFailed;state.lastCheckOutcome=fetchFailed?'fetch_error':state.hasContentIssue?'content_issue':'ready';if(!state.hasContentIssue&&!fetchFailed)state.status='ready';state.lastContentChangeAt=at;}
   }
   Object.assign(c,{status:wanted,reviewedAt:at,reviewedBy:actor.id,reviewNote:input.note||null});next.revision=current.revision+1;next.generatedAt=at;publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});return {status:c.status,revision:next.revision};
  });
 }
 return {status,trigger,settled:()=>pending||Promise.resolve(),listCandidates,reviewCandidate,start(){if(timer!==null&&!stopped)return;stopped=false;trigger();timer=setIntervalImpl(trigger,60000);timer?.unref?.();},stop(){stopped=true;if(timer!==null)clearIntervalImpl(timer);timer=null;}};
}
