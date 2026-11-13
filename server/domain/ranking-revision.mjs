import {createHash} from 'node:crypto';
const transient=new Set(['revision','generatedAt','fetchedAt','verifiedAt','updatedAt','createdAt','firstSeenAt','lastAttemptAt','lastSuccessAt','lastCheckedAt','lastChangedAt','lastContentChangeAt','checkedAt','sourceUpdatedAt','validators','sourceSnapshot','sourceConflict','lastError']);
function semantic(value){if(Array.isArray(value))return value.map(semantic);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(k=>!transient.has(k)).map(k=>[k,semantic(value[k])]));return value;}
function selectedSnapshots(content){
 // A check timestamp is not content. If recency actually selects a different
 // existing report, retain that selected identity rather than hashing the clock.
 const sources=content.sources||[],groups=new Map(),rankings=content.rankings||[];
 for(const row of rankings){const source=sources.find(s=>s.id===row.sourceId);if(!source||source.permissionStatus!=='approved'||source.status==='disabled')continue;
  for(const scenario of ['',...(row.scenarioIds||[])])for(const sourceKey of ['',row.sourceId]){const key=JSON.stringify([row.dimension,sourceKey,scenario]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
 }
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,rows])=>{rows.sort((a,b)=>{const sa=sources.find(s=>s.id===a.sourceId),sb=sources.find(s=>s.id===b.sourceId);return Number(sa.status==='stale')-Number(sb.status==='stale')||(sa.priority??99)-(sb.priority??99)||String(b.fetchedAt||'').localeCompare(a.fetchedAt||'');});return [key,rows[0].id];});
}
export function rankingRevision(content){
 const related=new Set((content.rankings||[]).map(r=>r.sourceId));for(const m of content.models||[])for(const id of m.sourceRefs||[])related.add(id);for(const p of content.priceOffers||[])if(p.sourceId)related.add(p.sourceId);
 const sources=(content.sources||[]).filter(s=>s.kind==='ranking'||related.has(s.id)).map(s=>Object.fromEntries(['id','name','kind','adapter','permissionStatus','accessMode','status','needsCheck','lastCheckOutcome','priority','homepageUrl','manual'].filter(k=>s[k]!==undefined).map(k=>[k,s[k]]))).map(s=>({...s,hasError:Boolean((content.sources||[]).find(x=>x.id===s.id)?.lastError)}));
 return createHash('sha256').update(JSON.stringify(semantic({rankings:content.rankings||[],models:content.models||[],priceOffers:content.priceOffers||[],sources,selectedSnapshots:selectedSnapshots(content),readError:Boolean(content.readError)}))).digest('hex');
}
