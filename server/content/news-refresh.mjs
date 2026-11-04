import{existsSync,readFileSync}from'node:fs';
import{emptyContent,validateContent,publishContentSnapshot}from'../storage/content-store.mjs';
import{withContentJobLock}from'../storage/content-job-lock.mjs';
import{fetchSource}from'./fetch-source.mjs';import{normalizePublicFeed}from'./public-news.mjs';
export function createNewsRefresh({sources,outputPath,fetchImpl,collectImages=async news=>news,now=Date.now,setIntervalImpl=setInterval,clearIntervalImpl=clearInterval}){
 const configured=sources.filter(s=>s.kind==='news'&&s.adapter==='public-rss'&&s.enabled!==false&&s.permissionStatus==='approved');
 const read=()=>existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();
 let saved={};try{saved=read().newsRefresh||{};}catch{saved.lastError='资讯缓存暂时无法读取，已保留原文件。';}
 let state={status:'idle',...saved},pending=null,timer=null,stopped=false;
 const schedule=()=>{if(timer!==null)clearIntervalImpl(timer);timer=setIntervalImpl(()=>trigger({manual:false}),60000);timer?.unref?.();};
 const status=()=>({...state,status:pending?'running':'idle',intervalSeconds:60,sourceCount:configured.length});
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),at=new Date(now()).toISOString();
  const batches=await Promise.all(configured.map(async source=>{
   const old=before.sources.find(s=>s.id===source.id),next={...old,...source,normalizerVersion:1,lastAttemptAt:at};delete next.endpoint;delete next.allowedHosts;delete next.articleHosts;delete next.articlePaths;
   try{const response=await fetchSource(source,{fetchImpl,metadata:true,validators:old?.normalizerVersion===1?old.validators||{}:{}}),batch=response.notModified?{news:[]}:normalizePublicFeed(response.body,source,at);
    return {source:{...next,status:'ready',lastSuccessAt:at,lastError:null,validators:{etag:response.etag||old?.validators?.etag,lastModified:response.lastModified||old?.validators?.lastModified}},news:batch.news,ok:true};
   }catch(error){return{source:{...next,status:old?.lastSuccessAt?'stale':'unavailable',lastError:String(error.message).slice(0,160)},news:[],ok:false};}
  }));
  // Read again so editorial changes made while fetching remain intact.
  let current=read(),next=structuredClone(current),byUrl=new Map(next.news.map(n=>[n.canonicalUrl,n]));let added=0;
  for(const batch of batches){next.sources=next.sources.filter(s=>s.id!==batch.source.id).concat(batch.source);for(const item of batch.news){const existing=byUrl.get(item.canonicalUrl);if(!existing){byUrl.set(item.canonicalUrl,item);added++;}else if(existing.sourceId===item.sourceId)byUrl.set(item.canonicalUrl,{...existing,...item,id:existing.id});}}
  const imaged=await collectImages([...byUrl.values()]);
  // Image downloads can take seconds. Re-read again and merge only their exact article association.
  const latest=read();if(latest.revision!==current.revision){current=latest;next=structuredClone(latest);const latestNews=new Map(next.news.map(n=>[n.canonicalUrl,n]));for(const n of byUrl.values())if(!latestNews.has(n.canonicalUrl))latestNews.set(n.canonicalUrl,n);byUrl.clear();for(const [url,n]of latestNews)byUrl.set(url,n);for(const b of batches)next.sources=next.sources.filter(s=>s.id!==b.source.id).concat(b.source);}
  for(const n of imaged){const item=byUrl.get(n.canonicalUrl);if(item&&item.sourceId===n.sourceId&&(item.originalTitle||item.displayTitle)===(n.originalTitle||n.displayTitle)&&n.imageFetch){const updated={...item,imageFetch:n.imageFetch};delete updated.sourceImage;byUrl.set(n.canonicalUrl,{...updated,...(n.sourceImage?{sourceImage:n.sourceImage}:{})});}}
  const completedAt=new Date(now()).toISOString(),succeeded=batches.filter(b=>b.ok).length;
  const result={added,succeeded,failed:batches.length-succeeded,checked:batches.length};
  state={...state,status:'idle',lastCompletedAt:completedAt,...(succeeded?{lastSuccessAt:completedAt}:{}),lastResult:result,lastError:null};
  next.news=[...byUrl.values()];next.newsRefresh={...state};next.generatedAt=completedAt;next.revision=current.revision+1;
  publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});return status();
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
