import {existsSync,readFileSync} from 'node:fs';
import {emptyContent,validateContent,publishContentSnapshot} from '../storage/content-store.mjs';
import {fetchSource} from './fetch-source.mjs';
import {normalizeOpenRouter,normalizeHuggingFace,normalizeFeed} from './normalize.mjs';
import {normalizeAAPublicPage} from './aa-public-page.mjs';
import {collectRankingSource} from './ranking-sources.mjs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';
import {normalizePublicFeed} from './public-news.mjs';
import {contentHash,mergeSourceNews,sourceContentHash} from './source-sync.mjs';
const rankingNormalizerVersion=2;
export async function runIngestion(options){if(!options.outputPath)throw Error('Explicit --output path required');return withContentJobLock(options.outputPath,()=>ingest(options));}
async function ingest({sources,outputPath,dryRun=false,fetchImpl,manualSnapshot,clock=()=>new Date().toISOString()}){
 if(!outputPath)throw Error('Explicit --output path required');
 const previous=existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();
 const next=structuredClone(previous),now=clock(),reports=[];
 for(const source of sources){
  const old=next.sources.find(s=>s.id===source.id);let state={...source,...old,...source};delete state.endpoint;delete state.allowedHosts;
  if(source.enabled===false||source.permissionStatus!=='approved'){state.status='disabled';reports.push({sourceId:source.id,ok:true,skipped:true,reason:'Source disabled or not approved'});}else try{
   let batch;
   if(source.adapter==='manual'){
    if(!manualSnapshot||manualSnapshot.sourceId!==source.id)throw Error('Manual snapshot missing');
    batch={models:manualSnapshot.models,rankings:manualSnapshot.rankings};
    state.lastSuccessAt=manualSnapshot.fetchedAt;state.status='ready';
   }else if(source.adapter==='aa-public-page'){
    const raw=await fetchSource(source,{fetchImpl});batch=normalizeAAPublicPage(raw,source,now);state.lastSuccessAt=now;state.status='ready';
   }else if(['epoch','livebench','livecodebench'].includes(source.adapter)){
    const collected=await collectRankingSource(source,{now,fetchImpl,validators:old?.normalizerVersion===rankingNormalizerVersion?old.validators:{}});
    state.normalizerVersion=rankingNormalizerVersion;
    state.lastSuccessAt=now;state.status='ready';state.validators=collected.validators;
    if(collected.notModified){state.lastAttemptAt=now;delete state.lastError;next.sources=next.sources.filter(s=>s.id!==source.id).concat(state);reports.push({sourceId:source.id,ok:true,notModified:true});continue;}
    batch=collected.batch;state.sourceUpdatedAt=collected.updatedAt;
   }else{
    const raw=await fetchSource(source,{fetchImpl});
    const rejectedReasons={};batch=source.adapter==='openrouter'?normalizeOpenRouter(raw,source,now):source.adapter==='huggingface'?normalizeHuggingFace(raw,source,now):source.adapter==='rss'?normalizeFeed(raw,source,now):source.adapter==='public-rss'?normalizePublicFeed(raw,source,now,{onRejected:({reason})=>rejectedReasons[reason]=(rejectedReasons[reason]||0)+1}):null;
    if(source.adapter==='public-rss'){state.rejectedReasons=rejectedReasons;state.rejectedCount=Object.values(rejectedReasons).reduce((a,b)=>a+b,0);}
    if(!batch)throw Error('Unsupported adapter');state.lastSuccessAt=now;state.status='ready';
   }
   if(source.adapter==='openrouter'){const currentIds=new Set(batch.models.map(m=>m.id));for(const m of next.models)if(m.sourceRefs?.includes(source.id)&&!currentIds.has(m.id))m.active=false;next.priceOffers=next.priceOffers.filter(o=>o.sourceId!==source.id||!currentIds.has(o.modelId));}
   if(source.kind==='ranking'&&batch.rankings){next.rankings=next.rankings.filter(r=>r.sourceId!==source.id);if(batch.models){const ids=new Set(batch.models.map(m=>m.id));for(const m of next.models)if(m.sourceRefs?.includes(source.id)&&!ids.has(m.id))m.active=false;}}
   for(const [collection,items] of Object.entries(batch)){
    if(!Array.isArray(items))throw Error('Invalid collection '+collection);
    // Catalog revisions replace only this source; old version IDs stay available for links.
    const byId=new Map(next[collection].map(x=>[x.id,x]));for(const item of items)byId.set(item.id,collection==='news'?mergeSourceNews(byId.get(item.id),item,now):item);next[collection]=[...byId.values()];
   }
   if(sourceContentHash(previous,source.id)!==sourceContentHash(next,source.id))state.lastContentChangeAt=now;
   delete state.lastError;reports.push({sourceId:source.id,ok:true,contentChanged:state.lastContentChangeAt===now,counts:Object.fromEntries(Object.entries(batch).map(([k,v])=>[k,v.length]))});
  }catch(error){state.status=old?.lastSuccessAt?'stale':'unavailable';state.lastError=String(error.message).slice(0,180);reports.push({sourceId:source.id,ok:false,error:state.lastError});}
  state.lastAttemptAt=now;next.sources=next.sources.filter(s=>s.id!==source.id).concat(state);
 }
 if(contentHash(Object.fromEntries(['news','models','rankings','priceOffers'].map(k=>[k,previous[k]])))!==contentHash(Object.fromEntries(['news','models','rankings','priceOffers'].map(k=>[k,next[k]]))))next.lastContentChangeAt=now;
 next.generatedAt=now;next.revision=previous.revision+1;validateContent(next);
 if(!dryRun)publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:previous.revision});
 return {dryRun,revision:next.revision,sources:reports,counts:Object.fromEntries(['news','models','rankings','priceOffers'].map(k=>[k,next[k].length]))};
}
