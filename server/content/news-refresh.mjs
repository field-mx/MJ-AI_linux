import{existsSync,readFileSync}from'node:fs';
import{emptyContent,validateContent,publishContentSnapshot}from'../storage/content-store.mjs';
import{withContentJobLock}from'../storage/content-job-lock.mjs';
import{fetchSource}from'./fetch-source.mjs';import{normalizePublicFeed}from'./public-news.mjs';
import {contentHash,mergeSourceNews,sourceContentHash} from './source-sync.mjs';
import {syncDailyTimeline} from './timeline-daily.mjs';
import {isTemplateSummary} from './article-extract.mjs';
import {isDeepSeekEnabled,generateNewsBriefWithDeepSeek} from './news-deepseek.mjs';
export function createNewsRefresh({onPublished,sources,outputPath,fetchImpl,collectImages=async news=>news,now=Date.now,setIntervalImpl=setInterval,clearIntervalImpl=clearInterval}){
 const configured=sources.filter(s=>s.kind==='news'&&s.adapter==='public-rss'&&s.enabled!==false&&s.permissionStatus==='approved');
 const read=()=>existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();
 let saved={};try{saved=read().newsRefresh||{};}catch{saved.lastError='资讯缓存暂时无法读取，已保留原文件。';}
 let state={status:'idle',...saved},pending=null,timer=null,stopped=false;
 const schedule=()=>{if(timer!==null)clearIntervalImpl(timer);timer=setIntervalImpl(()=>trigger({manual:false}),60000);timer?.unref?.();};
 // HTTP readers already have a validated snapshot. Writers still read fresh data.
 const status=snapshot=>{
  if(snapshot===undefined){try{snapshot=read();}catch{}}
  const persisted=snapshot?.newsRefresh||{},latest=Date.parse(persisted.lastCompletedAt||'')>Date.parse(state.lastCompletedAt||'1970-01-01')?{...state,...persisted}:state;
  return {...latest,revision:snapshot?.revision||0,status:pending?'running':'idle',scheduled:timer!==null&&!stopped,intervalSeconds:60,sourceCount:configured.length};
 };
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),at=new Date(now()).toISOString();
  const batches=await Promise.all(configured.map(async source=>{
   const old=before.sources.find(s=>s.id===source.id),next={...old,...source,normalizerVersion:1,lastAttemptAt:at};delete next.endpoint;delete next.allowedHosts;delete next.articleHosts;delete next.articlePaths;
   try{const rejectedReasons={},response=await fetchSource(source,{fetchImpl,metadata:true,validators:old?.normalizerVersion===1?old.validators||{}:{}}),batch=response.notModified?{news:[]}:normalizePublicFeed(response.body,source,at,{onRejected:({reason})=>rejectedReasons[reason]=(rejectedReasons[reason]||0)+1});
    return {source:{...next,status:'ready',lastSuccessAt:at,lastError:null,...(!response.notModified?{rejectedReasons,rejectedCount:Object.values(rejectedReasons).reduce((a,b)=>a+b,0)}:{}),validators:{etag:response.etag||old?.validators?.etag,lastModified:response.lastModified||old?.validators?.lastModified}},news:batch.news,ok:true};
   }catch(error){return{source:{...next,status:old?.lastSuccessAt?'stale':'unavailable',lastError:String(error.message).slice(0,160)},news:[],ok:false};}
  }));
  // Read again so editorial changes made while fetching remain intact.
  let current=read(),next=structuredClone(current),byUrl=new Map(next.news.map(n=>[n.canonicalUrl,n]));
  for(const batch of batches){next.sources=next.sources.filter(s=>s.id!==batch.source.id).concat(batch.source);for(const item of batch.news){const existing=byUrl.get(item.canonicalUrl);if(!existing)byUrl.set(item.canonicalUrl,mergeSourceNews(null,item,at));else if(existing.sourceId===item.sourceId)byUrl.set(item.canonicalUrl,mergeSourceNews(existing,item,at));}}
  const imaged=await collectImages([...byUrl.values()]);
  // Image downloads can take seconds. Re-read again and merge only their exact article association.
  const latest=read();if(latest.revision!==current.revision){
   current=latest;next=structuredClone(latest);byUrl=new Map(next.news.map(n=>[n.canonicalUrl,n]));
   // Apply fetched fields again against the newest editorial baseline before
   // publishing their validators. Otherwise a later 304 could hide a lost edit.
   for(const batch of batches){
    next.sources=next.sources.filter(s=>s.id!==batch.source.id).concat(batch.source);
    for(const item of batch.news){const existing=byUrl.get(item.canonicalUrl);if(!existing)byUrl.set(item.canonicalUrl,mergeSourceNews(null,item,at));else if(existing.sourceId===item.sourceId)byUrl.set(item.canonicalUrl,mergeSourceNews(existing,item,at));}
   }
  }
  for(const n of imaged){const item=byUrl.get(n.canonicalUrl);if(item&&item.sourceId===n.sourceId&&(item.originalTitle||item.displayTitle)===(n.originalTitle||n.displayTitle)){const updated={...item};if(n.imageFetch)updated.imageFetch=n.imageFetch;delete updated.sourceImage;if(n.sourceImage)updated.sourceImage=n.sourceImage;if(n.extracted){updated.extracted=n.extracted;if(isTemplateSummary(item.summary)&&n.extracted.lead)updated.summary=n.extracted.lead;}byUrl.set(n.canonicalUrl,updated);}}
  if(isDeepSeekEnabled()){const candidates=[...byUrl.values()].filter(n=>n.published!==false&&!n.aiBrief&&n.extracted?.rawSnippet?.length>=80).slice(0,3);for(const n of candidates){const brief=await generateNewsBriefWithDeepSeek({title:n.originalTitle||n.displayTitle,rawSnippet:n.extracted.rawSnippet,headings:n.extracted.headings||[],originalLanguage:n.originalLanguage||'zh',sourceName:n.sourceId},{fetchImpl});if(brief)byUrl.set(n.canonicalUrl,{...n,aiBrief:brief});}}
  const completedAt=new Date(now()).toISOString(),succeeded=batches.filter(b=>b.ok).length;
  next.news=[...byUrl.values()];
  if(succeeded)next.timelineDaily=syncDailyTimeline(next,configured,Date.parse(completedAt));
  const previousNews=new Map(current.news.map(n=>[n.id,n]));
  const added=next.news.filter(n=>!previousNews.has(n.id)).length,updated=next.news.filter(n=>previousNews.has(n.id)&&contentHash(previousNews.get(n.id))!==contentHash(n)).length,conflicts=next.news.filter(n=>n.sourceConflict?.checkedAt===at).length;
  const changed=contentHash(current.news)!==contentHash(next.news);
  next.sources=next.sources.map(s=>batches.some(b=>b.source.id===s.id&&b.ok)&&sourceContentHash(current,s.id)!==sourceContentHash(next,s.id)?{...s,lastContentChangeAt:completedAt}:s);
  const result={added,updated,conflicts,contentChanged:changed,succeeded,failed:batches.length-succeeded,checked:batches.length};
  if(changed){state.lastContentChangeAt=completedAt;next.lastContentChangeAt=completedAt;}
  state={...state,status:'idle',lastCompletedAt:completedAt,...(succeeded?{lastSuccessAt:completedAt}:{}),lastResult:result,lastError:null};
  next.newsRefresh={...state};next.generatedAt=completedAt;next.revision=current.revision+1;
  publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});onPublished?.(next.news);return status();
 });}
 function trigger({manual=true}={}){
  if(pending)return status();if(stopped)return{...status(),status:'stopped'};
  const last=Date.parse(state.lastAttemptAt||''),age=Number.isFinite(last)?now()-last:Infinity,cooldown=manual?5000:60000;
  if(age<cooldown)return{...status(),status:'cooldown',retryAfterSeconds:Math.ceil((cooldown-age)/1000)};
  state={...state,lastAttemptAt:new Date(now()).toISOString(),lastError:null};if(manual&&timer!==null)schedule();
  pending=collect().catch(()=>{state={...state,lastCompletedAt:new Date(now()).toISOString(),lastError:'本次更新暂未完成，已保留原有资讯，请稍后重试。'};}).finally(()=>pending=null);return status();
 }
 return {status,trigger,settled:()=>pending||Promise.resolve(status()),start(){stopped=false;trigger({manual:false});schedule();},stop(){stopped=true;if(timer!==null)clearIntervalImpl(timer);timer=null;}};
}
