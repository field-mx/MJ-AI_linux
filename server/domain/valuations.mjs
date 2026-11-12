import {createHash} from 'node:crypto';
export const valuationPolicyHash=source=>createHash('sha256').update(JSON.stringify(source)).digest('hex');
export const valuationDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
export function validValuationPoints(points){return Array.isArray(points)&&points.length>0&&points.length<=150&&new Set(points.map(p=>p?.date)).size===points.length&&points.every(p=>p&&valuationDate(p.date)&&Number.isSafeInteger(p.usd)&&p.usd>0&&p.usd<=1e15&&['year-end','as-of','funding-round'].includes(p.period));}
export function validateValuations(data){
 if(data.valuationSources!==undefined&&(!Array.isArray(data.valuationSources)||new Set(data.valuationSources.map(s=>s?.id)).size!==data.valuationSources.length||data.valuationSources.some(s=>!s||typeof s.id!=='string'||!s.id||!['ready','stale','unavailable'].includes(s.status)||s.published!==undefined&&typeof s.published!=='boolean'||s.points!==undefined&&!validValuationPoints(s.points)||['lastAttemptAt','lastSuccessAt'].some(k=>s[k]!=null&&(typeof s[k]!=='string'||!Number.isFinite(Date.parse(s[k])))))))throw Error('Invalid valuation snapshot');
}
export function publicValuations(snapshot,config={},at=new Date().toISOString()){
 const today=at.slice(0,10),sources=(config.sources||[]).map(source=>{
  const stored=(snapshot.valuationSources||[]).find(s=>s.id===source.id),samePolicy=stored?.dataPolicyHash===valuationPolicyHash(source),raw=samePolicy?stored.points:source.seed?.points??[],points=stored?.published===false||!validValuationPoints(raw)?[]:raw.filter(p=>p.date<=today&&(source.kind==='private'?p.period==='funding-round':p.period!=='funding-round')).map(p=>({date:p.date,usd:p.usd,period:p.period})).sort((a,b)=>a.date.localeCompare(b.date));
  return {id:source.id,companyId:source.companyId,name:source.name,kind:source.kind,sourceUrl:source.endpoint,points,status:stored?.status==='unavailable'||samePolicy?stored.status:'not-checked',lastSuccessAt:samePolicy?stored.lastSuccessAt||null:null,capturedAt:source.seed?.capturedAt||null,withdrawn:stored?.published===false};
 });
 const listed=sources.filter(s=>s.kind==='listed'),dates=[...new Set(listed.flatMap(s=>s.points.map(p=>p.date)))].sort(),listedPoints=dates.map(date=>{
  const rows=listed.map(s=>s.points.find(p=>p.date===date)),complete=listed.length>0&&rows.every(Boolean)&&new Set(rows.map(p=>p.period)).size===1;
  return {date,usd:complete?rows.reduce((sum,p)=>sum+p.usd,0):null,period:complete?rows[0].period:null,covered:rows.filter(Boolean).length,total:listed.length};
 });
 const privateCompanies=[...new Set(sources.filter(s=>s.kind==='private').map(s=>s.companyId))].map(companyId=>{const rows=sources.filter(s=>s.kind==='private'&&s.companyId===companyId);return {companyId,name:rows[0].name,points:rows.flatMap(s=>s.points.map(p=>({...p,sourceUrl:s.sourceUrl,sourceId:s.id,status:s.status}))).sort((a,b)=>a.date.localeCompare(b.date))};});
 return {scope:config.scope||'',listedScope:config.listedScope||'',privateScope:config.privateScope||'',credit:config.credit||'',listed:{companyCount:listed.length,points:listedPoints},privateCompanies,sources};
}
