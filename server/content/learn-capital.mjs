import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {withContentJobLock} from '../storage/content-job-lock.mjs';

const HOUR=3600000,MAX_BODY=1024*1024;
const states=new Set(['filed','review','priced','listed','withdrawn']);
const forms=new Map([
 ['S-1',['filed','公开递交 S-1 注册声明；递表不代表已经上市。']],
 ['F-1',['filed','公开递交 F-1 注册声明；递表不代表已经上市。']],
 ['S-1/A',['review','公开递交 S-1 修订；修订不代表审核通过。']],
 ['F-1/A',['review','公开递交 F-1 修订；修订不代表审核通过。']],
 ['EFFECT',['review','SEC 公告注册声明生效；生效不代表已经上市。']],
 ['424B4',['priced','该发行的最终招股书已公开；以招股书中的发行条款为准。']],
 ['RW',['withdrawn','EDGAR 已披露该发行的注册撤回申请；以监管后续披露为准。']],
]);
const order={filed:0,review:1,priced:2,listed:3,withdrawn:4};
const formOrder=['S-1','F-1','S-1/A','F-1/A','EFFECT','424B4','RW'];
const configuredIdentifier=value=>typeof value==='string'&&/^[a-z0-9-]{1,64}$/.test(value);
const string=(v,n=140)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const instant=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v));
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const dateAt=ms=>new Date(ms).toISOString().slice(0,10);
const nextHour=(ms,hours=1)=>new Date((Math.floor(ms/HOUR)+hours)*HOUR).toISOString();
const nullableInstant=v=>v===null||instant(v);
const issuerCik=value=>typeof value==='string'&&/^\d{1,10}$/.test(value)&&Number(value)>0;
const fileNumber=value=>typeof value==='string'&&/^333-\d{1,9}(?:-\d{2})?$/.test(value);
function publicUrl(value){
 if(!string(value,800))return false;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password;}catch{return false;}
}
function symbolRow(row){return row&&configuredIdentifier(row.id)&&string(row.name)&&typeof row.symbol==='string'&&/^[A-Z0-9.\-]{1,14}$/.test(row.symbol)&&string(row.exchange)&&typeof row.currency==='string'&&/^[A-Z]{3}$/.test(row.currency)&&publicUrl(row.url)&&string(row.theme);}
function ipoRow(row){return row&&configuredIdentifier(row.id)&&string(row.company)&&string(row.market)&&states.has(row.stage)&&date(row.date)&&['actual','expected'].includes(row.dateKind)&&publicUrl(row.url)&&string(row.source)&&(row.note===undefined||string(row.note,400));}
function unique(rows,key){return new Set(rows.map(key)).size===rows.length;}

export function validateCapitalConfig(config){
 const {symbols,ipos}=config||{};
 if(!Array.isArray(symbols)||symbols.length>12||!symbols.every(symbolRow)||!unique(symbols,r=>r.id)||!unique(symbols,r=>r.exchange+':'+r.symbol)||
    !Array.isArray(ipos)||ipos.length>60||!ipos.every(ipoRow)||!unique(ipos,r=>r.id))throw Error('Invalid capital configuration');
 const watched=ipos.filter(row=>row.secCik!==undefined||row.secFileNumber!==undefined);
 if(watched.length>12||!watched.every(row=>issuerCik(row.secCik)&&fileNumber(row.secFileNumber))||!unique(watched,r=>Number(r.secCik)+':'+r.secFileNumber))throw Error('Invalid EDGAR watchlist');
 return config;
}
export function loadCapitalConfig(){return validateCapitalConfig(JSON.parse(readFileSync(new URL('../../config/learn-capital.json',import.meta.url),'utf8')));}
export const capitalPath=path=>path+'.capital.json';
const watchKey=row=>Number(row.secCik)+':'+row.secFileNumber;
const validators=x=>x&&['etag','lastModified'].every(k=>x[k]===undefined||string(x[k],300));
const stripIpo=({id,company,market,stage,date,dateKind,url,source,note})=>({id,company,market,stage,date,dateKind,url,source,...(note?{note}:{})});
const stripSymbol=({id,name,symbol,exchange,currency,url,theme})=>({id,name,symbol,exchange,currency,url,theme});
function cacheValid(data){
 if(data?.schemaVersion!==1||!instant(data.lastCheckedAt)||!Array.isArray(data.feeds)||data.feeds.length>12||!data.feeds.every(row=>
  row&&configuredIdentifier(row.id)&&string(row.watch,40)&&instant(row.lastAttemptAt)&&nullableInstant(row.lastSuccessAt)&&instant(row.nextCheckAt)&&
  Number.isSafeInteger(row.failures)&&row.failures>=0&&row.failures<=8&&validators(row.validators)&&(row.item===null||ipoRow(row.item)))||!unique(data.feeds,r=>r.id))throw Error('Invalid capital cache');
 return data;
}
function readCache(path){
 try{return cacheValid(JSON.parse(readFileSync(path,'utf8')));}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
}
function writeCache(path,data){
 cacheValid(data);
 mkdirSync(dirname(path),{recursive:true});
 const staged=path+'.'+randomUUID()+'.tmp';
 try{writeFileSync(staged,JSON.stringify(data)+'\n',{flag:'wx',mode:0o644});renameSync(staged,path);}
 finally{try{unlinkSync(staged);}catch(error){if(error.code!=='ENOENT')throw error;}}
}
function merge(seed,item,now){
 const today=dateAt(now);
 const official=seed.dateKind==='actual'&&seed.date>today?null:seed;
 if(!item||item.date>today)return official;
 if(!official)return item;
 // A confirmed trading date is more authoritative than registration data.
 if(official.dateKind==='actual'&&['listed','withdrawn'].includes(official.stage))return official;
 // Recorded filing stages cannot silently move backwards due to an unrelated older document.
 if(item.stage!=='withdrawn'&&order[item.stage]<order[official.stage])return official;
 if(official.dateKind==='actual'&&official.date>item.date)return official;
 if(official.dateKind==='actual'&&official.date===item.date&&order[official.stage]>=order[item.stage])return official;
 return item;
}

export function publicCapital(config,cache,{now=Date.now(),readError=false}={}){
 const feeds=new Map((cache?.feeds||[]).map(row=>[row.id,row]));
 const get=seed=>{const row=feeds.get(seed.id);return row&&seed.secCik&&row.watch===watchKey(seed)?row:null;};
 const checked=config.ipos.filter(seed=>seed.secCik).map(get);
 const items=config.ipos.map(seed=>merge(seed,get(seed)?.item,now)).filter(Boolean).map(stripIpo)
  .sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 const lastSuccessAt=checked.map(row=>row?.lastSuccessAt).filter(Boolean).sort().at(-1)||null;
 const lastCheckedAt=checked.map(row=>row?.lastAttemptAt).filter(Boolean).sort().at(-1)||null;
 const incomplete=readError||checked.some(row=>!row||row.failures>0||!row.lastSuccessAt||now-Date.parse(row.lastSuccessAt)>2*HOUR);
 const status=readError||lastCheckedAt&&incomplete?items.length?'stale':'unavailable':lastCheckedAt?'ready':'pending';
 return {quotes:{status:'not_connected',symbols:config.symbols.map(stripSymbol)},ipos:{status,lastCheckedAt,lastSuccessAt,items}};
}
export function createCapitalReader(contentPath,{config=loadCapitalConfig(),now=Date.now}={}){
 const path=capitalPath(contentPath);let signature=null,previous=null;
 return ()=>{
  let readError=false;
  try{
   const st=statSync(path,{bigint:true}),current=st.ino+':'+st.mtimeNs+':'+st.size;
   if(signature!==current){
    if(st.size>256n*1024n)throw Error('Capital cache exceeds size limit');
    const next=readCache(path);if(!next)throw Error('Capital cache changed during read');
    previous=next;signature=current;
   }
  }catch(error){
   readError=error.code!=='ENOENT'||previous!==null;
   if(!previous&&readError)try{previous=readCache(path+'.previous');}catch{/* Last-good in memory if available; otherwise retain the curated records. */}
  }
  return publicCapital(config,previous,{now:now(),readError});
 };
}

export function selectEdgarIpo(data,seed,now=Date.now()){
 const entries=data?.filings?.recent,cik=String(Number(seed.secCik));
 const columns=['form','fileNumber','filingDate','accessionNumber'];
 if(String(Number(data?.cik))!==cik||!entries||!columns.every(key=>Array.isArray(entries[key])&&entries[key].length===entries.form.length)||entries.form.length>2000)throw Error('Unexpected EDGAR company filings');
 const today=dateAt(now),matches=[];
 for(const [index,form] of entries.form.entries()){
  if(!forms.has(form)||entries.fileNumber[index]!==seed.secFileNumber)continue;
  const day=entries.filingDate[index],accession=entries.accessionNumber[index],accepted=entries.acceptanceDateTime?.[index];
  if(!date(day)||!/^\d{10}-\d{2}-\d{6}$/.test(accession||''))throw Error('Invalid tracked EDGAR filing');
  if(day>today||instant(accepted)&&Date.parse(accepted)>now)continue;
  const [stage,note]=forms.get(form);
  // Document index, not a guessed ticker, is the auditable evidence.
  const url='https://www.sec.gov/Archives/edgar/data/'+cik+'/'+accession.replaceAll('-','')+'/'+accession+'-index.htm';
  matches.push({...stripIpo(seed),stage,note,date:day,dateKind:'actual',url,source:'SEC EDGAR',priority:formOrder.indexOf(form)});
 }
 matches.sort((a,b)=>order[b.stage]-order[a.stage]||b.date.localeCompare(a.date)||b.priority-a.priority||a.url.localeCompare(b.url));
 if(!matches.length)return null;
 const {priority,...item}=matches[0];return item;
}
async function edgar(seed,old,{fetchImpl,agent,now}){
 const endpoint=new URL('https://data.sec.gov/submissions/CIK'+String(seed.secCik).padStart(10,'0')+'.json');
 const response=await fetchImpl(endpoint,{redirect:'error',signal:AbortSignal.timeout(8000),headers:{accept:'application/json','user-agent':agent,...(old?.validators.etag?{'if-none-match':old.validators.etag}:{}),...(old?.validators.lastModified?{'if-modified-since':old.validators.lastModified}:{})}});
 if(response.status===304){
  if(!old?.lastSuccessAt||!Object.keys(old.validators).length)throw Error('Unsolicited EDGAR response');
  return {item:old.item,validators:old.validators};
 }
 if(!response.ok)throw Error('EDGAR HTTP '+response.status);
 if(Number(response.headers.get('content-length'))>MAX_BODY)throw Error('EDGAR response exceeded size limit');
 const chunks=[];let size=0;
 for await(const chunk of response.body){
  size+=chunk.byteLength;if(size>MAX_BODY)throw Error('EDGAR response exceeded size limit');
  chunks.push(chunk);
 }
 const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 const item=selectEdgarIpo(data,seed,now);
 if(!item)throw Error('Verified IPO registration absent from EDGAR reply');
 return {item,validators:Object.fromEntries([['etag',response.headers.get('etag')],['lastModified',response.headers.get('last-modified')]].filter(([,v])=>string(v,300)))};
}

export async function refreshCapital({outputPath,config=loadCapitalConfig(),fetchImpl=fetch,now=Date.now,dryRun=false,agent='Mijie AI public filings watcher https://mijie.work/'}){
 if(!outputPath)throw Error('Explicit content output path is required');
 validateCapitalConfig(config);
 const path=capitalPath(outputPath);
 const run=async()=>{
  let cached=null;try{cached=readCache(path);}catch{try{cached=readCache(path+'.previous');}catch{/* Curated facts remain available. */}}
  const time=now(),at=new Date(time).toISOString(),oldById=new Map((cached?.feeds||[]).map(row=>[row.id,row]));
  const feeds=[];
  let checked=0;
  for(const seed of config.ipos.filter(row=>row.secCik)){
   const watch=watchKey(seed),prior=oldById.get(seed.id),old=prior?.watch===watch?prior:null;
   if(old&&Date.parse(old.nextCheckAt)>time){feeds.push(old);continue;}
   checked++;
   const next={id:seed.id,watch,lastAttemptAt:at,lastSuccessAt:old?.lastSuccessAt||null,nextCheckAt:nextHour(time),failures:0,validators:old?.validators||{},item:old?.item||null};
   try{
    Object.assign(next,await edgar(seed,old,{fetchImpl,agent,now:time}),{lastSuccessAt:at});
   }catch(error){
    next.failures=Math.min(8,(old?.failures||0)+1);
    next.nextCheckAt=nextHour(time,Math.min(6,2**(next.failures-1)));
    // A document with partial upstream metadata is never published.
    console.error('SEC EDGAR '+seed.id+': '+error.message);
   }
   feeds.push(next);
  }
  const next={schemaVersion:1,lastCheckedAt:checked||!cached?at:cached.lastCheckedAt,feeds};
  if(!dryRun&&(checked||feeds.length!==(cached?.feeds.length||0))){if(cached)writeCache(path+'.previous',cached);writeCache(path,next);}
  const view=publicCapital(config,next,{now:time});
  return {checked,failed:feeds.filter(row=>row.failures>0).length,ipoStatus:view.ipos.status,items:view.ipos.items.length,lastSuccessAt:view.ipos.lastSuccessAt,...(dryRun?{view}:{})};
 };
 return dryRun?run():withContentJobLock(path,run,{timeoutMs:8000});
}
