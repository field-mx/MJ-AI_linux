import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {withContentJobLock} from '../storage/content-job-lock.mjs';
import {publicValuations} from '../domain/valuations.mjs';
import {fetchMarketQuote,validYahooSymbol} from './market-quotes.mjs';
import {setTimeout as wait} from 'node:timers/promises';

const HOUR=3600000,MAX_BODY=1024*1024;
const QUOTE_INTERVAL=15*60_000;
const QUOTE_MAX_AGE=2*HOUR;
const QUOTE_CACHE_BYTES=256*1024;
const markets=new Set(['us','hk','cn']);
const newsPresentation=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url),'utf8'));
const entityNames=new Map((newsPresentation.productEntities||[]).map(({id,name})=>[id,name]));
const states=new Set(['filed','review','priced','listed','withdrawn']);
const forms=new Map([
 ['S-1',['filed','公开递交 S-1 注册声明']],
 ['F-1',['filed','公开递交 F-1 注册声明']],
 ['S-1/A',['review','公开递交 S-1 修订']],
 ['F-1/A',['review','公开递交 F-1 修订']],
 ['EFFECT',['review','SEC 公告注册声明生效']],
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
const validAlias=value=>string(value,80)&&/^[\p{L}\p{N}][\p{L}\p{N} .&'-]*$/u.test(value);
function symbolRow(row){
 return row&&configuredIdentifier(row.id)&&string(row.name)&&validYahooSymbol(row.symbol)&&string(row.exchange)&&
  typeof row.currency==='string'&&/^[A-Z]{3}$/.test(row.currency)&&publicUrl(row.url)&&string(row.theme)&&
  (row.market===undefined&&row.yahooSymbol===undefined||markets.has(row.market)&&validYahooSymbol(row.yahooSymbol))&&
  (row.aliases===undefined||Array.isArray(row.aliases)&&row.aliases.length>0&&row.aliases.length<=16&&row.aliases.every(validAlias))&&
  (row.companyId===undefined||configuredIdentifier(row.companyId));
}
function ipoRow(row){return row&&configuredIdentifier(row.id)&&string(row.company)&&string(row.market)&&states.has(row.stage)&&date(row.date)&&['actual','expected'].includes(row.dateKind)&&publicUrl(row.url)&&string(row.source)&&(row.note===undefined||string(row.note,400));}
function unique(rows,key){return new Set(rows.map(key)).size===rows.length;}

export function validateCapitalConfig(config){
 const {symbols,ipos}=config||{};
 if(!Array.isArray(symbols)||symbols.length>30||!symbols.every(symbolRow)||!unique(symbols,r=>r.id)||!unique(symbols,r=>r.exchange+':'+r.symbol)||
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
const stripSymbol=({id,name,symbol,exchange,currency,url,theme,market,companyId})=>({id,name,symbol,exchange,currency,url,theme,
 ...(market?{market}:{}),...(companyId?{companyId}:{})});
const positive=value=>Number.isFinite(value)&&value>0;
function validQuote(value){
 return value&&positive(value.price)&&(value.previousClose===null||positive(value.previousClose))&&
  (value.changePercent===null||Number.isFinite(value.changePercent))&&instant(value.asOf)&&
  ['open','closed','unknown'].includes(value.marketStatus)&&
  (value.mode==='delayed'&&value.delayMinutes===15||value.mode==='eod'&&value.delayMinutes===null)&&
  Array.isArray(value.history)&&value.history.length>0&&value.history.length<=60&&
  value.history.every(point=>point&&date(point.date)&&positive(point.price)&&
   (point.open===undefined||positive(point.open))&&(point.high===undefined||positive(point.high))&&
   (point.low===undefined||positive(point.low))&&(point.close===undefined||positive(point.close)))&&unique(value.history,p=>p.date);
}
function validQuoteCache(value){
 return value&&instant(value.lastAttemptAt)&&Array.isArray(value.rows)&&value.rows.length<=30&&
  value.rows.every(row=>row&&configuredIdentifier(row.id)&&validYahooSymbol(row.yahooSymbol)&&
   instant(row.lastSuccessAt)&&typeof row.stale==='boolean'&&validQuote(row.quote))&&unique(value.rows,r=>r.id);
}
function cacheValid(data){
 if(data?.schemaVersion!==1||!instant(data.lastCheckedAt)||!Array.isArray(data.feeds)||data.feeds.length>12||!data.feeds.every(row=>
  row&&configuredIdentifier(row.id)&&string(row.watch,40)&&instant(row.lastAttemptAt)&&nullableInstant(row.lastSuccessAt)&&instant(row.nextCheckAt)&&
  Number.isSafeInteger(row.failures)&&row.failures>=0&&row.failures<=8&&validators(row.validators)&&(row.item===null||ipoRow(row.item)))||!unique(data.feeds,r=>r.id))throw Error('Invalid capital cache');
 if(data.quotes!==undefined&&!validQuoteCache(data.quotes))throw Error('Invalid quote cache');
 return data;
}
function readCache(path){
 try{
  if(statSync(path).size>QUOTE_CACHE_BYTES)throw Error('Capital cache exceeds size limit');
  return cacheValid(JSON.parse(readFileSync(path,'utf8')));
 }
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

function aliasMatch(alias){
 const escaped=RegExp.escape(alias);
 return new RegExp(/^[\x00-\x7f]+$/.test(alias)?'(?<![a-z0-9])'+escaped+'(?![a-z0-9])':escaped,'iu');
}

function newsIndex(snapshot,now,sourceNames){
 const approved=new Map((snapshot?.newsLocalizations||[]).filter(row=>row.status==='approved'&&row.publishedAt).map(row=>[row.id,row]));
 return (snapshot?.news||[]).filter(row=>row?.published!==false&&string(row?.id,160)&&
  string(row.displayTitle||row.title,2000)&&Number.isFinite(Date.parse(row.publishedAt))&&Date.parse(row.publishedAt)<=now)
  .map(row=>{
   const localization=approved.get(row.id);
   const title=localization?.displayTitle||row.displayTitle||row.title;
   const ids=localization?.entityIds||row.entityIds;
   return {item:{id:row.id,title,publishedAt:row.publishedAt,
    sourceName:sourceNames.get(row.sourceId)||(string(row.sourceName,160)?row.sourceName:'公开来源')},
   tokens:[title,row.displayTitle,row.originalTitle,...(Array.isArray(ids)?ids.flatMap(id=>[id,entityNames.get(id)]):[]),
    ...(Array.isArray(row.entities)?row.entities.flatMap(entity=>typeof entity==='string'?[entity]:[entity?.id,entity?.name]):[])].filter(value=>typeof value==='string')};
  }).sort((a,b)=>Date.parse(b.item.publishedAt)-Date.parse(a.item.publishedAt));
}

function publicUnicorns(config,snapshot,valuations,ipos,now){
 const listed=new Set([
  ...config.symbols.map(row=>row.companyId).filter(Boolean),
  ...(valuations?.sources||[]).filter(row=>row.kind==='listed').map(row=>row.companyId),
 ]);
 const listedNames=new Set(ipos.filter(row=>row.stage==='listed'&&row.dateKind==='actual').map(row=>row.company.trim().toLowerCase()));
 return publicValuations(snapshot||{},valuations,new Date(now).toISOString()).privateCompanies.flatMap(company=>{
  if(listed.has(company.companyId)||listedNames.has(company.name.trim().toLowerCase()))return [];
  const latest=company.points.findLast(point=>publicUrl(point.sourceUrl));
  return latest?[{companyId:company.companyId,name:company.name,valuationUsd:latest.usd,date:latest.date,sourceUrl:latest.sourceUrl}]:[];
 }).sort((a,b)=>b.valuationUsd-a.valuationUsd||a.companyId.localeCompare(b.companyId));
}

function publicQuote(value,status){
 const {price,previousClose,changePercent,asOf,marketStatus,mode,delayMinutes,history}=value;
 return {status,price,previousClose,changePercent,asOf,marketStatus,mode,delayMinutes,
  history:history.map(point=>positive(point.open)&&positive(point.high)&&positive(point.low)&&positive(point.close)
   ?{date:point.date,price:point.price,open:point.open,high:point.high,low:point.low,close:point.close}
   :{date:point.date,price:point.price})};
}

export function publicCapital(config,cache,{now=Date.now(),readError=false,snapshot,valuations={},sourceNames=new Map()}={}){
 const feeds=new Map((cache?.feeds||[]).map(row=>[row.id,row]));
 const get=seed=>{const row=feeds.get(seed.id);return row&&seed.secCik&&row.watch===watchKey(seed)?row:null;};
 const checked=config.ipos.filter(seed=>seed.secCik).map(get);
 const items=config.ipos.map(seed=>merge(seed,get(seed)?.item,now)).filter(Boolean).map(stripIpo)
  .sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 const lastSuccessAt=checked.map(row=>row?.lastSuccessAt).filter(Boolean).sort().at(-1)||null;
 const lastCheckedAt=checked.map(row=>row?.lastAttemptAt).filter(Boolean).sort().at(-1)||null;
 const incomplete=readError||checked.some(row=>!row||row.failures>0||!row.lastSuccessAt||now-Date.parse(row.lastSuccessAt)>2*HOUR);
 const status=readError||lastCheckedAt&&incomplete?items.length?'stale':'unavailable':lastCheckedAt?'ready':'pending';
 const quoteRows=new Map((cache?.quotes?.rows||[]).map(row=>[row.id,row]));
 const news=newsIndex(snapshot,now,sourceNames);
 let latestQuote=null,hasStaleQuote=false;
 const symbols=config.symbols.map(seed=>{
  const matchers=(seed.aliases||[]).map(aliasMatch);
  const relatedNews=news.filter(({tokens})=>matchers.some(pattern=>tokens.some(token=>pattern.test(token)))).slice(0,2).map(row=>row.item);
  const item={...stripSymbol(seed),relatedNews};
  const cached=quoteRows.get(seed.id);
  if(cached?.yahooSymbol!==seed.yahooSymbol||!cached)return item;
  const stale=readError||cached.stale||now-Date.parse(cached.lastSuccessAt)>QUOTE_MAX_AGE;
  hasStaleQuote||=stale;
  if(!latestQuote||cached.lastSuccessAt>latestQuote)latestQuote=cached.lastSuccessAt;
  return {...item,quote:publicQuote(cached.quote,stale?'stale':'ready')};
 });
 const quoteStatus=latestQuote?hasStaleQuote?'stale':'ready':cache?.quotes?'unavailable':'not_connected';
 return {quotes:{status:quoteStatus,lastSuccessAt:latestQuote,symbols},ipos:{status,lastCheckedAt,lastSuccessAt,items},
  unicorns:publicUnicorns(config,snapshot,valuations,items,now)};
}
export function createCapitalReader(contentPath,{config=loadCapitalConfig(),now=Date.now,valuations,sourceNames}={}){
 const path=capitalPath(contentPath);let signature=null,previous=null;
 return snapshot=>{
  let readError=false;
  try{
   const st=statSync(path,{bigint:true}),current=st.ino+':'+st.mtimeNs+':'+st.size;
   if(signature!==current){
    const next=readCache(path);if(!next)throw Error('Capital cache changed during read');
    previous=next;signature=current;
   }
  }catch(error){
   readError=error.code!=='ENOENT'||previous!==null;
   if(!previous&&readError)try{previous=readCache(path+'.previous');}catch{/* Last-good in memory if available; otherwise retain the curated records. */}
  }
  return publicCapital(config,previous,{now:now(),readError,snapshot,valuations,sourceNames});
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

async function refreshQuotes(symbols,old,{time,at,fetchImpl,force}){
 const tracked=symbols.filter(row=>row.yahooSymbol);
 if(!tracked.length||!force&&old&&time-Date.parse(old.lastAttemptAt)<QUOTE_INTERVAL)return old;
 const previous=new Map((old?.rows||[]).map(row=>[row.id,row]));
 const rows=[];
 const rateLimitedHosts=new Set();
 const signal=AbortSignal.timeout(85_000);
 for(let first=0;first<tracked.length;first+=3){
  const batch=await Promise.all(tracked.slice(first,first+3).map(async ({id,yahooSymbol,market})=>{
   const candidate=previous.get(id);
   const previousRow=candidate?.yahooSymbol===yahooSymbol?candidate:null;
   try{
    const quote=await fetchMarketQuote({yahooSymbol,market},{fetchImpl,now:time,rateLimitedHosts,signal});
    const age=time-Date.parse(quote.asOf);
    const maximumAge=quote.marketStatus==='open'?QUOTE_MAX_AGE:7*24*HOUR;
    if(age>maximumAge||previousRow&&quote.asOf<previousRow.quote.asOf)throw Error('Market observation is outdated');
    return {id,yahooSymbol,quote,lastSuccessAt:at,stale:false};
   }catch{
    return previousRow?{...previousRow,stale:true}:null;
   }
  }));
  rows.push(...batch.filter(Boolean));
  if(first+3<tracked.length&&!signal.aborted)await wait(250);
 }
 return {lastAttemptAt:at,rows};
}

export async function refreshCapital({outputPath,config=loadCapitalConfig(),fetchImpl=fetch,now=Date.now,dryRun=false,force=false,agent='Mijie AI public filings watcher https://mijie.work/'}){
 if(!outputPath)throw Error('Explicit content output path is required');
 validateCapitalConfig(config);
 const path=capitalPath(outputPath);
 const run=async()=>{
  let cached=null;try{cached=readCache(path);}catch{try{cached=readCache(path+'.previous');}catch{/* Curated facts remain available. */}}
  const time=now(),at=new Date(time).toISOString(),oldById=new Map((cached?.feeds||[]).map(row=>[row.id,row]));
  const pendingQuotes=refreshQuotes(config.symbols,cached?.quotes,{time,at,fetchImpl,force});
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
  const quotes=await pendingQuotes;
  const next={schemaVersion:1,lastCheckedAt:checked||!cached?at:cached.lastCheckedAt,feeds,...(quotes?{quotes}:{})};
  if(!dryRun&&(checked||feeds.length!==(cached?.feeds.length||0)||quotes!==cached?.quotes)){
   if(cached)writeCache(path+'.previous',cached);
   writeCache(path,next);
  }
  const view=publicCapital(config,next,{now:time});
  return {checked,failed:feeds.filter(row=>row.failures>0).length,ipoStatus:view.ipos.status,items:view.ipos.items.length,lastSuccessAt:view.ipos.lastSuccessAt,
   quoteStatus:view.quotes.status,quoted:view.quotes.symbols.filter(row=>row.quote).length,quoteLastSuccessAt:view.quotes.lastSuccessAt,...(dryRun?{view}:{})};
 };
 return dryRun?run():withContentJobLock(path,run,{timeoutMs:8000});
}
