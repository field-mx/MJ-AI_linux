import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {emptyContent,validateContent,publishContentSnapshot} from '../storage/content-store.mjs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';
import {fetchSource} from './fetch-source.mjs';
import {monthlyChart,reconcileTimelineMonths,reviewedNews,shanghaiDay,timelineUrl} from './timeline-months.mjs';
import {publicDailyTimeline} from './timeline-daily.mjs';
const hourMs=3600000;
const hourSlot=now=>Math.floor(now/hourMs)*hourMs;

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const publicFields=['id','kind','eventDate','dateLabel','title','meaning','sourceId','sourceName','canonicalUrl','sourceTitle','firstSeenAt','lastChangedAt','published'];
const fields=item=>Object.fromEntries(publicFields.map(k=>[k,item[k]??null]));
const plain=(s='')=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi,x=>{const key=x.slice(1,-1),n=key[0]==='#'?key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1)):0;return key[0]==='#'?n>0&&n<=0x10ffff?String.fromCodePoint(n):'':({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[key.toLowerCase()]||'');}).replace(/\s+/g,' ').trim();
const field=(xml,key)=>plain(xml.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+key+'>','i'))?.[1]||'');
function safeUrl(value,hosts,paths=['/']){try{const u=new URL(value);if(u.protocol!=='https:'||u.port&&u.port!=='443'||u.username||u.password||!hosts.includes(u.hostname)||!paths.some(p=>u.pathname.startsWith(p)))return null;u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_/i.test(key))u.searchParams.delete(key);return u.href;}catch{return null;}}

// The RSS timestamp verifies when the original announcement was published.
// A recap or a description of a future release needs independent date evidence.
const releaseTimingIssue=(summary='')=>{
 const retrospective=/\b(?:previously (?:released|launched|introduced|made available)|(?:was|were)\s+(?:(?:first|originally|initially)\s+)?(?:released|launched|made available)(?:\s+(?:on|in|last|yesterday|earlier)|\s+(?:first|originally|initially)\b)|(?:released|launched|introduced|became available)\s+(?:yesterday|last\s+\w+|on\s+(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b|\d)))/i;
 const future=/\b(?:will (?:be (?:generally |publicly )?(?:available|released|launched)|launch|ship|release)|(?:plans?|scheduled|expected|set) to (?:be (?:released|available)|release|launch)|coming soon)\b/i;
 const present=/\b(?:now (?:generally |publicly )?available|available (?:today|now)|(?:release|launch|roll out|rolling out) (?:today|now))\b/i;
 return retrospective.test(summary)||future.test(summary)&&!present.test(summary);
};
// The source must announce a named model. Other company news is outside this rule.
export function parseTimelineFeed(xml,source,at){
 if(typeof xml!=='string'||/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<rss[\s>]/i.test(xml)||!/<\/rss>\s*$/i.test(xml.trim()))throw Error('Invalid timeline RSS');
 const items=[],rejected={},seen=new Set(),reject=reason=>rejected[reason]=(rejected[reason]||0)+1;
 for(const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const block=match[1],title=field(block,'title');
  const openai=/^(?:Introducing|Announcing|Meet)\s+(?:(?:OpenAI|our)\s+)?(?:GPT-\d[\w.-]*|o[134](?:-mini)?|Sora\s+\d[\w.-]*)(?:$|:|,| and | — )/i.test(title);
  const deepmind=/^Introducing\s+(?:Gemini|Veo|Imagen|Gemma)\s+\d/i.test(title)||/^(?:Gemini|Veo|Imagen|Gemma)\s+\d[\w. -]{0,40}:\s*(?:Introducing|Our\s+(?:next|most)|A\s+new)/i.test(title)&&/\bmodel\b/i.test(title);
  if(!(source.releaseRule==='deepmind'?deepmind:openai)||/\b(?:in|on|for)\s+(?:ChatGPT|Azure|API)\b|system card|safety|pricing|deprecated|connectors?|\bapp\b|macOS|plugins?/i.test(title))continue;
  const canonicalUrl=safeUrl(field(block,'link'),source.articleHosts||[],source.articlePaths||['/']);
  if(!canonicalUrl){reject('invalid_url');continue;}
  const rawDate=field(block,'pubDate'),ms=Date.parse(rawDate),summary=field(block,'description');
  if(!rawDate||!/(?:GMT|UTC|[+-]\d{4}|Z)$/i.test(rawDate)||!Number.isFinite(ms)||ms<Date.parse(source.since||'2020-01-01')){reject('invalid_date');continue;}
  if(ms>Date.parse(at)){reject('future_date');continue;}
  if(title.length>240||summary.length<20){reject('insufficient_evidence');continue;}
  if(releaseTimingIssue(summary)){reject('date_review_required');continue;}
  if(seen.has(canonicalUrl))continue;seen.add(canonicalUrl);
  const eventDate=shanghaiDay(ms);
  const model=title.match(/(?:GPT-\d[\w.-]*|o[134](?:-mini)?|(?:Sora|Gemini|Veo|Imagen|Gemma)\s+\d[\w.-]*)/i)?.[0];
  const eventKey=model?'release:'+String(source.releaseRule||source.id)+':'+model.toLowerCase().replace(/\.$/,'')+':'+eventDate:undefined;
  const availability=/\b(?:available to (?:all|everyone)|generally available|open weights)\b/i.test(summary)?3:
   /\b(?:limited preview|selected testers|invite.only)\b/i.test(summary)?1:2;
  const milestone=model&&/^(?:gpt-|(?:gemini|veo|sora|imagen|gemma) )\d+$/i.test(model)?3:2;
  items.push({id:'release_'+digest(canonicalUrl).slice(0,20),kind:'official-release',eventDate,eventKey,impact:availability,milestone,dateLabel:eventDate.replace(/-/g,' / '),title,meaning:'官方首次发布具名模型公告，日期为原始公告在北京时间的发表日。公告提供了版本定位与使用条件，能力宣传仍需结合独立评测和具体任务判断。',sourceId:source.id,sourceName:source.name,canonicalUrl,sourceTitle:title,published:true,sourceSnapshot:{url:canonicalUrl,title,publishedAt:new Date(ms).toISOString(),excerpt:summary.slice(0,800),hash:digest({title,rawDate,summary}),checkedAt:at}});
 }
 return {items,rejected};
}
function mergeItem(old,item,at){
 if(!old)return {...item,firstSeenAt:at,lastChangedAt:at,sourceBaseline:fields(item)};
 if(old.sourceId!==item.sourceId||old.canonicalUrl!==item.canonicalUrl)return old;
 const result={...old,eventKey:item.eventKey||old.eventKey,impact:item.impact??old.impact,milestone:item.milestone??old.milestone,sourceSnapshot:item.sourceSnapshot,sourceBaseline:fields(item)},conflicts=new Set(old.sourceConflict?.fields||[]);
 const announcementDay=old.kind==='official-release'&&old.sourceSnapshot?.publishedAt&&
  old.sourceSnapshot.publishedAt===item.sourceSnapshot?.publishedAt&&old.eventDate===old.sourceBaseline?.eventDate;
 for(const key of ['eventDate','dateLabel']){
  if(announcementDay){result[key]=item[key];conflicts.delete(key);}
  else if(old[key]!==item[key])conflicts.add(key);else conflicts.delete(key);
 }
 for(const key of publicFields){
  if(['id','kind','eventDate','dateLabel','firstSeenAt','lastChangedAt','published'].includes(key))continue;
  // Preserve local edits; an old item without a baseline is never silently rewritten.
  if(old[key]===item[key])conflicts.delete(key);
  else if(old.sourceBaseline&&old[key]===old.sourceBaseline[key]){result[key]=item[key];conflicts.delete(key);}
  else if(old.sourceBaseline&&item[key]!==old.sourceBaseline[key])conflicts.add(key);
 }
 if(conflicts.size)result.sourceConflict={fields:[...conflicts],checkedAt:at};else delete result.sourceConflict;
 if(digest(fields(old))!==digest(fields(result)))result.lastChangedAt=at;
 return result;
}
export function timelineItems(snapshot,config,now=Date.now()){
 const seeds=config.events.map(e=>({...e,kind:'history',published:true}));
 const map=new Map(seeds.map(e=>[e.id,e]));for(const e of snapshot.timeline||[])map.set(e.id,e);
 const seedIds=new Set(seeds.map(e=>e.id)),historyByUrl=new Map(),aliases=new Set(),withdrawn=new Set();
 const canonical=event=>timelineUrl(event.canonicalUrl)||event.id;
 for(const event of map.values())if(seedIds.has(event.id)){const key=canonical(event),rows=historyByUrl.get(key)||[];rows.push(event);historyByUrl.set(key,rows);}
 // Only a unique curated milestone and its RSS announcement are aliases.
 // A history page may support several distinct events; never merge those by URL.
 for(const event of map.values())if(!seedIds.has(event.id)&&event.kind==='official-release'){
  const histories=historyByUrl.get(canonical(event));if(histories?.length!==1)continue;
  aliases.add(event.id);if(event.published===false)withdrawn.add(histories[0].id);
 }
 const published=[...map.values()].filter(e=>e.published!==false&&!aliases.has(e.id)&&!withdrawn.has(e.id));
 const officialIds=new Set((config.sources||[]).filter(source=>source.type==='rss'&&source.enabled!==false).map(source=>source.id));
 return published.map(e=>({...fields(e),eventKey:e.eventKey,impact:e.impact,milestone:e.milestone,needsCheck:Boolean(e.sourceConflict?.fields?.length),
  eligible:e.kind!=='official-release'||officialIds.has(e.sourceId)&&Date.parse(e.sourceSnapshot?.publishedAt)<=now&&!releaseTimingIssue(e.sourceSnapshot?.excerpt)
 })).concat(reviewedNews(snapshot,now)).sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id));
}
export function publicTimeline(snapshot,config,status,now=Date.now(),newsSources){
 const items=timelineItems(snapshot,config,now);
 const chart=monthlyChart(snapshot.timelineMonthly,items,now);
 const sources=(snapshot.timelineSources||[]).map(s=>({id:s.id,name:s.name,status:s.status,lastAttemptAt:s.lastAttemptAt||null,lastSuccessAt:s.lastSuccessAt||null,lastContentChangeAt:s.lastContentChangeAt||null,rejected:s.rejected||{},needsCheck:Boolean(s.needsCheck)}));
 return {items,...chart,...publicDailyTimeline(snapshot,config.dailyHighlights||[],newsSources,items,now),meta:{lastHourlyCheckAt:snapshot.timelineRefresh?.lastCompletedAt||null,lastSuccessfulCheckAt:snapshot.timelineRefresh?.lastSuccessAt||null,revision:snapshot.revision||0,scheduled:status?.scheduled||false,historyIntervalSeconds:Math.min(86400,...(config.sources||[]).filter(s=>s.type==='history').map(s=>s.intervalSeconds||86400)),lastCompletedAt:snapshot.timelineRefresh?.lastCompletedAt||null,lastContentChangeAt:snapshot.timelineRefresh?.lastContentChangeAt||null,hasError:Boolean(snapshot.readError||status?.lastError||snapshot.timelineRefresh?.lastError),sources}};
}
export function createTimelineRefresh({config,outputPath,fetchImpl,now=Date.now,setTimeoutImpl=setTimeout,clearTimeoutImpl=clearTimeout}){
 const sources=config.sources.filter(s=>s.enabled!==false),hourly=new Set(sources.filter(s=>s.type==='rss').map(s=>s.id)),read=()=>existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();
 let timer=null,pending=null,lastError=null,stopped=false;
 const status=()=>({scheduled:timer!==null&&!stopped,running:Boolean(pending),lastError});
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),time=now(),slot=hourSlot(time),at=new Date(time).toISOString();
  if(before.timelineRefresh?.lastHourlySlot===slot)return status();
  const results=await Promise.all(sources.map(async source=>{
   const old=(before.timelineSources||[]).find(s=>s.id===source.id);
   const policyHash=digest({source,events:config.events.filter(e=>e.sourceId===source.id)});
   if(source.type==='history'&&old?.policyHash===policyHash&&old?.lastAttemptAt&&time-Date.parse(old.lastAttemptAt)<(source.intervalSeconds||86400)*1000)return null;
   const priorValidators=old?.policyHash===policyHash?old?.validators||{}:{};
   const state={...old,id:source.id,name:source.name,lastAttemptAt:at,policyHash,validators:priorValidators};
   try{
    if(!safeUrl(source.endpoint,source.allowedHosts||[]))throw Error('Invalid timeline endpoint');
    const response=await fetchSource(source,{fetchImpl,metadata:true,validators:priorValidators});
    if(response.notModified&&!priorValidators.etag&&!priorValidators.lastModified)throw Error('Unsolicited not-modified response');
    let items=[],rejected={};
    if(!response.notModified){
     if(source.type==='history'){
      const body=plain(typeof response.body==='string'?response.body:JSON.stringify(response.body)).toLowerCase();
      if(!(source.requiredText||[]).length||!source.requiredText.every(text=>body.includes(text.toLowerCase())))throw Error('History evidence changed');
      if(source.format==='json'){
       const m=response.body?.message,date=m?.published?.['date-parts']?.[0];
       if(source.expectedDOI&&m?.DOI?.toLowerCase()!==source.expectedDOI.toLowerCase()||source.expectedDatePrefix&&!source.expectedDatePrefix.every((v,i)=>date?.[i]===v))throw Error('Bibliographic evidence changed');
      }
      const configuredTitle=typeof source.titleText==='string'&&plain(source.titleText).length>0&&source.titleText.length<=240&&body.includes(plain(source.titleText).toLowerCase())?source.titleText:null;
      const title=source.format==='json'?response.body?.message?.title?.[0]:field(response.body,'title')||configuredTitle;if(!title)throw Error('Source title missing');
      items=config.events.filter(e=>e.sourceId===source.id).map(e=>({...e,kind:'history',published:true,sourceTitle:title.slice(0,240),sourceSnapshot:{url:source.endpoint,title:title.slice(0,240),matchedText:source.requiredText,hash:digest(response.body),checkedAt:at}}));
     }else ({items,rejected}=parseTimelineFeed(response.body,source,at));
    }
    return {state:{...state,status:'ready',needsCheck:false,lastSuccessAt:at,rejected:response.notModified?old?.rejected||{}:rejected,
    validators:rejected.future_date?{}:{etag:response.etag||priorValidators.etag,lastModified:response.lastModified||priorValidators.lastModified}},items};
   }catch{return {state:{...state,status:old?.lastSuccessAt?'stale':'unavailable',needsCheck:true},items:[]};}
  }));
  // Fetches run before reading the latest revision so concurrent edits remain authoritative.
  const current=read(),next=structuredClone(current),map=new Map((next.timeline||[]).map(e=>[e.id,e]));
  next.timelineSources=next.timelineSources||[];let changed=false;
  for(const batch of results.filter(Boolean)){
   let sourceChanged=false;
   for(const item of batch.items){const old=map.get(item.id),merged=mergeItem(old,item,at);if(!old||digest(fields(old))!==digest(fields(merged)))sourceChanged=true;map.set(item.id,merged);}
   changed ||=sourceChanged;
   next.timelineSources=next.timelineSources.filter(s=>s.id!==batch.state.id).concat({...batch.state,...(sourceChanged?{lastContentChangeAt:at}:{})});
  }
  next.timeline=[...map.values()];
  const failed=results.some(batch=>batch&&hourly.has(batch.state.id)&&batch.state.status!=='ready');
  const previous=current.timelineMonthly||reconcileTimelineMonths(null,timelineItems(current,config,time),time,{archive:false});
  next.timelineMonthly=failed?previous:reconcileTimelineMonths(current.timelineMonthly,timelineItems(next,config,time),time);
  const published=changed||digest(current.timelineMonthly)!==digest(next.timelineMonthly);
  const error=failed?'部分来源未完成检查，沿用上次有效精选。':null;
  next.timelineRefresh={...next.timelineRefresh,lastHourlySlot:slot,lastCompletedAt:at,lastError:error,
   ...(failed?{}:{lastSuccessAt:at}),...(published?{lastContentChangeAt:at}:{})};
  next.generatedAt=at;next.revision=current.revision+1;
  publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});
  lastError=error;
  return status();
 });}
 const trigger=()=>{if(stopped||pending)return status();pending=collect().catch(()=>lastError='时间线检查暂未完成，已保留可靠版本。').finally(()=>pending=null);return status();};
 function schedule(){
  const time=now();
  timer=setTimeoutImpl(()=>{schedule();trigger();},hourSlot(time)+hourMs-time);
  timer?.unref?.();
 }
 return {status,trigger,settled:()=>pending||Promise.resolve(),
  start(){if(timer!==null)return;stopped=false;schedule();trigger();},
  stop(){stopped=true;if(timer!==null)clearTimeoutImpl(timer);timer=null;}
 };
}
