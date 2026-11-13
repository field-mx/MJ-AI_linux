import {validValuationPoints,valuationPolicyHash} from '../domain/valuations.mjs';
import {fetchSource} from './fetch-source.mjs';
export function parseValuationSource(body,source,at){
 if(typeof body!=='string'||/<!ENTITY/i.test(body))throw Error('Invalid valuation page');
 const text=body.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/[‐‑–]/g,'-').replace(/\s+/g,' ');
 if(!source.requiredText?.length||!source.requiredText.every(s=>text.toLowerCase().includes(s.toLowerCase())))throw Error('Valuation source identity changed');
 let points;
 if(source.kind==='listed'){
  const table=body.split('End of year Market Cap')[1]?.split('</table>')[0];if(!table)throw Error('Missing annual market cap table');
  const current=Number(at.slice(0,4));points=[...table.matchAll(/<tr>\s*<td>(\d{4})<\/td>\s*<td>\$([\d.,]+)\s*([TBM])<\/td>/g)].map(m=>({year:Number(m[1]),usd:Math.round(Number(m[2].replaceAll(',',''))*({T:1e12,B:1e9,M:1e6}[m[3]]))})).filter(p=>p.year>=source.firstYear&&p.year<=current).map(p=>({date:p.year===current?at.slice(0,10):p.year+'-12-31',usd:p.usd,period:p.year===current?'as-of':'year-end'}));
  if(points.length<2)throw Error('Incomplete market cap history');
 }else if(source.kind==='private'){
  const fullDate=new Date(source.eventDate).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}),shortDate=new Date(source.eventDate).toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
  if(!body.includes(source.eventDate)&&!text.includes(fullDate)&&!text.includes(shortDate))throw Error('Funding announcement date changed');
  const values=[...new Set([...text.matchAll(new RegExp(source.pattern,'gi'))].map(m=>Math.round(Number(m[1].replaceAll(',',''))*1e9)))];
  if(values.length!==1)throw Error('Funding valuation not unambiguous');points=[{date:source.eventDate,usd:values[0],period:'funding-round'}];
 }else throw Error('Unknown valuation kind');
 if(!validValuationPoints(points))throw Error('Invalid valuation points');return points.sort((a,b)=>a.date.localeCompare(b.date));
}
export async function collectValuations(snapshot,config,{at,now,fetchImpl}){
 const results=[];
 for(let i=0;i<(config.sources||[]).length;i+=3){
  const batch=await Promise.all(config.sources.slice(i,i+3).map(async source=>{
   const old=(snapshot.valuationSources||[]).find(s=>s.id===source.id),policyHash=valuationPolicyHash(source),same=old?.policyHash===policyHash;
   if(same&&(old.status==='ready'&&now-Date.parse(old.lastSuccessAt)<86400000||old.lastAttemptAt&&now-Date.parse(old.lastAttemptAt)<3600000))return null;
   const validators=same?old.validators||{}:{},state={...old,id:source.id,policyHash,validators,lastAttemptAt:at};
   try{
    const url=new URL(source.endpoint);if(url.port&&url.port!=='443'||url.username||url.password)throw Error('Invalid valuation endpoint');
    const response=await fetchSource({...source,format:'html',maxResponseBytes:2000000},{fetchImpl,metadata:true,validators});
    if(response.notModified&&(!same||old?.dataPolicyHash!==policyHash||!validValuationPoints(old.points)||!validators.etag&&!validators.lastModified))throw Error('Unsolicited valuation304');
    let points=response.notModified?old.points:parseValuationSource(response.body,source,at);
    if(!response.notModified&&source.kind==='listed'){
     const known=old?.dataPolicyHash===policyHash?old.points:source.seed?.points||[];
     if(known.filter(p=>p.period==='year-end').some(p=>!points.some(next=>next.date===p.date)))throw Error('Market history lost known years');
     const merged=new Map(known.map(p=>[p.date,p]));for(const p of points)merged.set(p.date,p);const all=[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date));
     points=[...all.filter(p=>p.period==='year-end'),...all.filter(p=>p.period==='as-of').slice(-30)].sort((a,b)=>a.date.localeCompare(b.date));
    }
    if(!validValuationPoints(points))throw Error('Invalid merged valuation points');
    return {...state,points,dataPolicyHash:policyHash,status:'ready',lastSuccessAt:at,validators:{etag:response.etag||validators.etag,lastModified:response.lastModified||validators.lastModified}};
   }catch{return {...state,status:old?.dataPolicyHash===policyHash?'stale':'unavailable'};}
  }));results.push(...batch.filter(Boolean));
 }
 return results;
}
