import {createHash} from 'node:crypto';

const metadata=new Set(['fetchedAt','verifiedAt','checkedAt','lastCheckedAt','lastAttemptAt','lastSuccessAt','lastCompletedAt','firstSeenAt','lastChangedAt','lastContentChangeAt','generatedAt','revision','sourceSnapshot','sourceConflict','sourceCandidate','needsReview','imageFetch']);
function stable(value){
 if(Array.isArray(value))return value.map(stable);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(k=>!metadata.has(k)&&value[k]!==undefined).map(k=>[k,stable(value[k])]));
 return value;
}
export const contentHash=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// A source may update its own unedited fields, never an author's withdrawal.
// Legacy rows without a source baseline are deliberately merged conservatively.
export function mergeSourceNews(existing,incoming,checkedAt){
 if(!existing)return {...incoming,firstSeenAt:checkedAt,lastCheckedAt:checkedAt,lastChangedAt:checkedAt,sourceSnapshot:structuredClone(incoming)};
 if(existing.sourceId!==incoming.sourceId||existing.canonicalUrl!==incoming.canonicalUrl)return structuredClone(existing);
 const next={...existing},baseline=existing.sourceSnapshot,conflicts=[];
 for(const [key,value]of Object.entries(incoming)){
  if(['id','canonicalUrl','sourceId','published'].includes(key)||metadata.has(key))continue;
  if(key==='publishedAt'&&existing.publishedAt&&!equal(existing.publishedAt,value)){if(!baseline||!equal(value,baseline[key]))conflicts.push(key);continue;}
  if(!(key in existing)||equal(existing[key],value)||baseline&&equal(existing[key],baseline[key]))next[key]=value;
  else if(baseline&&equal(value,baseline[key]))continue;
  else conflicts.push(key);
 }
 next.id=existing.id;next.canonicalUrl=existing.canonicalUrl;next.sourceId=existing.sourceId;
 next.published=existing.published===false?false:incoming.published??existing.published;
 next.firstSeenAt=existing.firstSeenAt||null;
 next.lastCheckedAt=checkedAt;next.fetchedAt=incoming.fetchedAt||existing.fetchedAt;
 next.sourceSnapshot=structuredClone(incoming);
 const previousFields=Array.isArray(existing.sourceConflict?.fields)?existing.sourceConflict.fields:[];
 const unresolved=previousFields.filter(key=>typeof key==='string'&&(!(key in incoming)||!equal(next[key],incoming[key])));
 const fields=[...new Set([...unresolved,...conflicts])];
 if(fields.length)next.sourceConflict={checkedAt:conflicts.length?checkedAt:existing.sourceConflict?.checkedAt||checkedAt,fields};
 else delete next.sourceConflict;
 // needsReview may have independent editorial reasons. Never mutate that flag;
 // public presentation combines it with the separately tracked source conflict.
 next.lastChangedAt=contentHash(existing)!==contentHash(next)?checkedAt:existing.lastChangedAt||null;
 return next;
}

export function sourceContentHash(snapshot,sourceId){
 const collections={};
 for(const key of ['news','models','priceOffers','rankings'])collections[key]=(snapshot[key]||[]).filter(x=>x.sourceId===sourceId||x.sourceRefs?.includes(sourceId)).slice().sort((a,b)=>String(a.id||'').localeCompare(String(b.id||'')));
 return contentHash(collections);
}

const latest=values=>values.filter(v=>v&&Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||null;
export function publicContentStatus(snapshot){
 const sources=(snapshot.sources||[]).map(s=>({id:s.id,name:s.name,kind:s.kind,homepageUrl:s.homepageUrl,accessMode:s.adapter==='manual'?'manual':s.accessMode,manual:s.adapter==='manual'||s.accessMode==='manual',status:s.status,lastAttemptAt:s.lastAttemptAt||null,lastSuccessAt:s.lastSuccessAt||null,lastContentChangeAt:s.lastContentChangeAt||null,sourceUpdatedAt:s.sourceUpdatedAt||null,rejectedCount:Number.isSafeInteger(s.rejectedCount)&&s.rejectedCount>0?s.rejectedCount:0,rejectedReasons:Object.fromEntries(Object.entries(s.rejectedReasons||{}).filter(([reason,count])=>reason==='future_date'&&Number.isSafeInteger(count)&&count>=0)),hasError:Boolean(s.lastError)}));
 return {revision:snapshot.revision||0,snapshotAt:snapshot.generatedAt||null,lastContentChangeAt:snapshot.lastContentChangeAt||null,lastCheckedAt:latest(sources.filter(s=>!s.manual).map(s=>s.lastAttemptAt)),readError:snapshot.readError||null,sources};
}
