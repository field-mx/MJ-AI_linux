import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {emptyContent,validateContent,publishContentSnapshot} from '../storage/content-store.mjs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';
import {fetchSource} from './fetch-source.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const publicFields=['id','kind','eventDate','dateLabel','title','meaning','sourceId','sourceName','canonicalUrl','sourceTitle','firstSeenAt','lastChangedAt','published'];
const fields=item=>Object.fromEntries(publicFields.map(k=>[k,item[k]??null]));
const plain=(s='')=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi,x=>{const key=x.slice(1,-1),n=key[0]==='#'?key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1)):0;return key[0]==='#'?n>0&&n<=0x10ffff?String.fromCodePoint(n):'':({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[key.toLowerCase()]||'');}).replace(/\s+/g,' ').trim();
const field=(xml,key)=>plain(xml.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+key+'>','i'))?.[1]||'');
function safeUrl(value,hosts,paths=['/']){try{const u=new URL(value);if(u.protocol!=='https:'||u.port&&u.port!=='443'||u.username||u.password||!hosts.includes(u.hostname)||!paths.some(p=>u.pathname.startsWith(p)))return null;u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_/i.test(key))u.searchParams.delete(key);return u.href;}catch{return null;}}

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
  if(ms>Date.parse(at)+300000){reject('future_date');continue;}
  if(title.length>240||summary.length<20){reject('insufficient_evidence');continue;}
  if(seen.has(canonicalUrl))continue;seen.add(canonicalUrl);
  const eventDate=new Date(ms).toISOString().slice(0,10);
  items.push({id:'release_'+digest(canonicalUrl).slice(0,20),kind:'official-release',eventDate,dateLabel:eventDate.replace(/-/g,' / '),title,meaning:'官方发布了具名模型，提供了解该版本定位与使用条件的一手入口。这是发布记录，能力宣传仍需结合独立评测和具体任务判断。',sourceId:source.id,sourceName:source.name,canonicalUrl,sourceTitle:title,published:true,sourceSnapshot:{url:canonicalUrl,title,publishedAt:new Date(ms).toISOString(),excerpt:summary.slice(0,800),hash:digest({title,rawDate,summary}),checkedAt:at}});
 }
 return {items,rejected};
}
function mergeItem(old,item,at){
 if(!old)return {...item,firstSeenAt:at,lastChangedAt:at,sourceBaseline:fields(item)};
 if(old.sourceId!==item.sourceId||old.canonicalUrl!==item.canonicalUrl)return old;
 const result={...old,sourceSnapshot:item.sourceSnapshot,sourceBaseline:fields(item)},conflicts=new Set(old.sourceConflict?.fields||[]);
 for(const key of ['eventDate','dateLabel']){if(old[key]!==item[key])conflicts.add(key);else conflicts.delete(key);}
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
export function publicTimeline(snapshot,config,status){
 const seeds=config.events.map(e=>({...e,kind:'history',published:true}));
 const map=new Map(seeds.map(e=>[e.id,e]));for(const e of snapshot.timeline||[])map.set(e.id,e);
 const seedIds=new Set(seeds.map(e=>e.id)),historyByUrl=new Map(),aliases=new Set(),withdrawn=new Set();
 const canonical=event=>{try{const url=new URL(event.canonicalUrl);url.hash='';for(const name of [...url.searchParams.keys()])if(/^utm_/i.test(name))url.searchParams.delete(name);return url.href;}catch{return event.id;}};
 for(const event of map.values())if(seedIds.has(event.id)){const key=canonical(event),rows=historyByUrl.get(key)||[];rows.push(event);historyByUrl.set(key,rows);}
 // Only a unique curated milestone and its RSS announcement are aliases.
 // A history page may support several distinct events; never merge those by URL.
 for(const event of map.values())if(!seedIds.has(event.id)&&event.kind==='official-release'){
  const histories=historyByUrl.get(canonical(event));if(histories?.length!==1)continue;
  aliases.add(event.id);if(event.published===false)withdrawn.add(histories[0].id);
 }
 const items=[...map.values()].filter(e=>e.published!==false&&!aliases.has(e.id)&&!withdrawn.has(e.id)).map(e=>({...fields(e),needsCheck:Boolean(e.sourceConflict?.fields?.length)})).sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id));
 const sources=(snapshot.timelineSources||[]).map(s=>({id:s.id,name:s.name,status:s.status,lastAttemptAt:s.lastAttemptAt||null,lastSuccessAt:s.lastSuccessAt||null,lastContentChangeAt:s.lastContentChangeAt||null,rejected:s.rejected||{},needsCheck:Boolean(s.needsCheck)}));
 return {items,meta:{revision:snapshot.revision||0,scheduled:status?.scheduled||false,historyIntervalSeconds:Math.min(86400,...(config.sources||[]).filter(s=>s.type==='history').map(s=>s.intervalSeconds||86400)),lastCompletedAt:snapshot.timelineRefresh?.lastCompletedAt||null,lastContentChangeAt:snapshot.timelineRefresh?.lastContentChangeAt||null,hasError:Boolean(snapshot.readError||status?.lastError),sources}};
}
export function createTimelineRefresh({config,outputPath,fetchImpl,now=Date.now,setIntervalImpl=setInterval,clearIntervalImpl=clearInterval}){
 const sources=config.sources.filter(s=>s.enabled!==false),read=()=>existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();
 let timer=null,pending=null,lastError=null,stopped=false;
 const status=()=>({scheduled:timer!==null&&!stopped,running:Boolean(pending),lastError});
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),at=new Date(now()).toISOString();
  const results=await Promise.all(sources.map(async source=>{
   const old=(before.timelineSources||[]).find(s=>s.id===source.id);
   const policyHash=digest({source,events:config.events.filter(e=>e.sourceId===source.id)});
   if(old?.policyHash===policyHash&&old?.lastAttemptAt&&now()-Date.parse(old.lastAttemptAt)<(source.intervalSeconds||60)*1000)return null;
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
    return {state:{...state,status:'ready',needsCheck:false,lastSuccessAt:at,rejected:response.notModified?old?.rejected||{}:rejected,validators:{etag:response.etag||priorValidators.etag,lastModified:response.lastModified||priorValidators.lastModified}},items};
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
  if(!results.some(Boolean))return status();
  next.timeline=[...map.values()];next.timelineRefresh={...next.timelineRefresh,lastCompletedAt:at,...(changed?{lastContentChangeAt:at}:{})};next.generatedAt=at;next.revision=current.revision+1;
  publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});lastError=null;return status();
 });}
 const trigger=()=>{if(stopped||pending)return status();pending=collect().catch(()=>lastError='时间线检查暂未完成，已保留可靠版本。').finally(()=>pending=null);return status();};
 return {status,trigger,settled:()=>pending||Promise.resolve(),start(){stopped=false;trigger();timer=setIntervalImpl(trigger,60000);timer?.unref?.();},stop(){stopped=true;if(timer!==null)clearIntervalImpl(timer);timer=null;}};
}
