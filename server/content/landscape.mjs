import {readFileSync,existsSync} from 'node:fs';import {createHash} from 'node:crypto';
import {emptyContent,validateContent,publishContentSnapshot} from '../storage/content-store.mjs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';import {fetchSource} from './fetch-source.mjs';import {landscapeMonth} from '../domain/landscape.mjs';
import {collectValuations} from './valuations.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function parseConferenceStats(html,source){
 if(typeof html!=='string'||/<!ENTITY/i.test(html))throw Error('Invalid conference page');
 const text=html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ');
 if(!source.requiredText?.every(s=>text.toLowerCase().includes(s.toLowerCase())))throw Error('Conference identity changed');
 const matches=[...text.matchAll(new RegExp(source.pattern,'gi'))].map(m=>Number(m[1].replaceAll(',',''))),values=[...new Set(matches)];
 if(values.length!==1||!Number.isSafeInteger(values[0])||values[0]<1||values[0]>10000000)throw Error('Conference submissions not unambiguous');
 return values[0];
}
export function createLandscapeRefresh({config,outputPath,fetchImpl,now=Date.now,setIntervalImpl=setInterval,clearIntervalImpl=clearInterval}){
 const read=()=>existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();let pending=null,timer=null,stopped=false,lastError=null;
 const status=()=>({scheduled:timer!==null&&!stopped,running:Boolean(pending),lastError});
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),at=new Date(now()).toISOString(),month=landscapeMonth(at),results=[];
  for(const source of config.conferences){
   const old=(before.landscapeSources||[]).find(s=>s.id===source.id),policyHash=hash(source);
   if(old?.policyHash===policyHash&&(old.status==='ready'&&old.lastSuccessMonth===month||old.lastAttemptAt&&now()-Date.parse(old.lastAttemptAt)<3600000))continue;
   const validators=old?.policyHash===policyHash?old.validators||{}:{},state={...old,id:source.id,month,policyHash,validators,lastAttemptAt:at};
   try{
    const url=new URL(source.endpoint);if(url.port&&url.port!=='443'||url.username||url.password)throw Error('Invalid conference endpoint');
    const response=await fetchSource({...source,format:'html',maxResponseBytes:2000000},{fetchImpl,metadata:true,validators});
    if(response.notModified&&(!old?.lastSuccessAt||!validators.etag&&!validators.lastModified))throw Error('Unsolicited304');
    const submissions=response.notModified?old.submissions:parseConferenceStats(response.body,source);
    results.push({...state,submissions,status:'ready',lastSuccessAt:at,lastSuccessMonth:month,validators:{etag:response.etag||validators.etag,lastModified:response.lastModified||validators.lastModified},...(old?.submissions!==submissions?{lastContentChangeAt:at}:{})});
   }catch{results.push({...state,status:old?.lastSuccessAt?'stale':'unavailable'});}
  }
  const valuationResults=await collectValuations(before,config.valuations||{},{at,now:now(),fetchImpl});
  if(!results.length&&!valuationResults.length)return status();
  const current=read(),next=structuredClone(current),map=new Map((current.landscapeSources||[]).map(s=>[s.id,s]));
  for(const row of results){const latest=map.get(row.id);map.set(row.id,{...row,...(latest?.published===false?{published:false}:{})});}
  next.landscapeSources=[...map.values()];if(valuationResults.length){const values=new Map((current.valuationSources||[]).map(s=>[s.id,s]));for(const row of valuationResults)values.set(row.id,{...row,...(values.get(row.id)?.published===false?{published:false}:{})});next.valuationSources=[...values.values()];}next.landscapeRefresh={lastCompletedAt:at};next.revision=current.revision+1;publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});lastError=null;
 });}
 const trigger=()=>{if(stopped||pending)return status();pending=collect().catch(()=>lastError='统计来源核对暂未完成，保留可靠值。').finally(()=>pending=null);return status();};
 return {status,trigger,settled:()=>pending||Promise.resolve(),start(){stopped=false;trigger();timer=setIntervalImpl(trigger,3600000);timer?.unref?.();},stop(){stopped=true;clearIntervalImpl(timer);timer=null;}};
}
