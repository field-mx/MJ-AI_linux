import {existsSync,readFileSync,writeFileSync,renameSync,openSync,closeSync,unlinkSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {industries,scenarios} from '../domain/industries.mjs';
import {validateDirections} from '../domain/company-directions.mjs';
import {validateApplications} from '../domain/applications.mjs';
import {validateLandscape} from '../domain/landscape.mjs';
import {createPracticeReader} from './practices-store.mjs';
export function emptyContent(){return {contentSchemaVersion:1,revision:0,generatedAt:null,sources:[],news:[],models:[],modelAliases:[],priceOffers:[],rankings:[],industries:industries.map(({application,...x})=>x),applications:industries.map(x=>x.application),scenarios};}
export function validateContent(data){
  validateDirections(data);
  validateApplications(data);
  validateLandscape(data);
  if(data.contentSchemaVersion!==1)throw Error('Unsupported content schema');
  for(const key of ['sources','news','models','priceOffers','rankings'])if(!Array.isArray(data[key]))throw Error('Missing content collection '+key);
  for(const key of ['timeline','timelineSources','companies','companySources','newsLocalizations'])if(data[key]!==undefined&&!Array.isArray(data[key]))throw Error('Invalid optional content collection '+key);
  for(const loc of data.newsLocalizations||[]){
   if(!loc||typeof loc!=='object'||Array.isArray(loc)||typeof loc.id!=='string'||!loc.id||typeof loc.status!=='string'||!Number.isSafeInteger(loc.revision)||loc.revision<0||typeof loc.displayTitle!=='string')throw Error('Invalid news localization');
  }
  const textOrNull=value=>value===undefined||value===null||typeof value==='string';
  const https=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
  for(const company of data.companies||[]){
   if(!company||typeof company!=='object'||Array.isArray(company)||typeof company.id!=='string'||!company.id||typeof company.name!=='string'||!company.name)throw Error('Invalid company');
   for(const key of ['region','regionNote','summary','officialUrl','curatedAt','officialTitle','officialDescription','officialSourceUrl','originalUpdatedAt','firstSeenAt','lastChangedAt','sourceId'])if(!textOrNull(company[key]))throw Error('Invalid company field '+key);
   if(company.published!==undefined&&typeof company.published!=='boolean')throw Error('Invalid company publication status');
   if(company.features!=null&&(!Array.isArray(company.features)||company.features.some(x=>typeof x!=='string')))throw Error('Invalid company features');
   if(company.evidenceUrls!=null&&(!Array.isArray(company.evidenceUrls)||company.evidenceUrls.some(x=>typeof x!=='string'||!https(x))))throw Error('Invalid company evidence');
   if(company.products!=null&&(!Array.isArray(company.products)||company.products.some(p=>!p||!['product','model-family'].includes(p.kind)||typeof p.name!=='string'||!p.name||typeof p.url!=='string'||!https(p.url))))throw Error('Invalid company products');
  }
  for(const source of data.companySources||[]){if(!source||typeof source!=='object'||Array.isArray(source)||typeof source.id!=='string'||typeof source.name!=='string')throw Error('Invalid company source');for(const key of ['status','lastAttemptAt','lastSuccessAt','lastContentChangeAt'])if(!textOrNull(source[key]))throw Error('Invalid company source field');}
  for(const item of data.timeline||[])if(!item.id||!item.sourceId||!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(item.eventDate||'')||!/^https:\/\//.test(item.canonicalUrl||''))throw Error('Invalid timeline event');
  if(data.timelineMonthly!==undefined){
   const months=data.timelineMonthly?.months;
   if(!months||typeof months!=='object'||Array.isArray(months))throw Error('Invalid timeline months');
   for(const [month,entry] of Object.entries(months)){
    if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)||!entry||!Array.isArray(entry.picks)||entry.picks.length>3||
     !(entry.archivedAt===null||typeof entry.archivedAt==='string'&&Number.isFinite(Date.parse(entry.archivedAt))))
     throw Error('Invalid timeline month');
    if(entry.picks.some(pick=>typeof pick?.id!=='string'||typeof pick.reason!=='string'||!Array.isArray(pick.evidence)||
     pick.evidence.some(report=>!https(report?.url))||pick.event&&(!pick.event.eventDate?.startsWith(month+'-')||pick.event.id!==pick.id||!https(pick.event.canonicalUrl))))
     throw Error('Invalid timeline pick');
   }
  }
  if(data.timelineDaily!==undefined){
   const daily=data.timelineDaily;
   if(!daily||!/^\d{4}-(?:0[1-9]|1[0-2])-\d{2}$/.test(daily.day)||!Number.isFinite(Date.parse(daily.syncedAt))||
    !Array.isArray(daily.ids)||daily.ids.some(id=>typeof id!=='string'))throw Error('Invalid daily timeline');
  }
  for(const item of data.news)if(!item.id||!item.sourceId||!/^https:\/\//.test(item.canonicalUrl||''))throw Error('Invalid news item');
  return {...emptyContent(),...data};
}
export function createContentStore(path){let previous=emptyContent();const readPractices=createPracticeReader(path);return ()=>{
  try{if(existsSync(path))previous=validateContent(JSON.parse(readFileSync(path,'utf8')));}
  catch{ return {...previous,...readPractices(),readError:'内容缓存暂时无法读取，显示上次有效版本'}; }
  const sources=previous.sources.map(source=>({...source,status:source.status==='disabled'?'disabled':source.lastSuccessAt&&Date.now()-new Date(source.lastSuccessAt).getTime()>(source.staleAfterSeconds||86400)*1000?'stale':source.status}));
  return {...previous,sources,scenarios,...readPractices()};
};}
export function publishContentSnapshot(snapshot,{targetPath,expectedRevision}={}){
  if(!targetPath)throw Error('Explicit output path is required');validateContent(snapshot);mkdirSync(dirname(targetPath),{recursive:true});
  const lock=targetPath+'.lock';let fd;
  try{fd=openSync(lock,'wx');writeFileSync(fd,JSON.stringify({pid:process.pid,createdAt:new Date().toISOString()}));
    if(expectedRevision!==undefined&&existsSync(targetPath)&&JSON.parse(readFileSync(targetPath,'utf8')).revision!==expectedRevision)throw Error('Content revision changed');
    if(existsSync(targetPath))writeFileSync(targetPath+'.previous',readFileSync(targetPath));
    writeFileSync(targetPath+'.tmp',JSON.stringify(snapshot,null,2)+'\n');renameSync(targetPath+'.tmp',targetPath);
    return {revision:snapshot.revision};
  }finally{if(fd!==undefined){closeSync(fd);unlinkSync(lock);}}
}
