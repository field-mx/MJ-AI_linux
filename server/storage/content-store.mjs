import {existsSync,readFileSync,writeFileSync,renameSync,openSync,closeSync,unlinkSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {industries,scenarios} from '../domain/industries.mjs';
export function emptyContent(){return {contentSchemaVersion:1,revision:0,generatedAt:null,sources:[],news:[],models:[],modelAliases:[],priceOffers:[],rankings:[],industries:industries.map(({application,...x})=>x),applications:industries.map(x=>x.application),scenarios};}
export function validateContent(data){
  if(data.contentSchemaVersion!==1)throw Error('Unsupported content schema');
  for(const key of ['sources','news','models','priceOffers','rankings'])if(!Array.isArray(data[key]))throw Error('Missing content collection '+key);
  for(const key of ['timeline','timelineSources'])if(data[key]!==undefined&&!Array.isArray(data[key]))throw Error('Invalid optional content collection '+key);
  for(const item of data.timeline||[])if(!item.id||!item.sourceId||!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(item.eventDate||'')||!/^https:\/\//.test(item.canonicalUrl||''))throw Error('Invalid timeline event');
  for(const item of data.news)if(!item.id||!item.sourceId||!/^https:\/\//.test(item.canonicalUrl||''))throw Error('Invalid news item');
  return {...emptyContent(),...data};
}
export function createContentStore(path){let previous=emptyContent();return ()=>{
  try{if(existsSync(path))previous=validateContent(JSON.parse(readFileSync(path,'utf8')));}
  catch{ return {...previous,readError:'内容缓存暂时无法读取，显示上次有效版本'}; }
  const sources=previous.sources.map(source=>({...source,status:source.status==='disabled'?'disabled':source.lastSuccessAt&&Date.now()-new Date(source.lastSuccessAt).getTime()>(source.staleAfterSeconds||86400)*1000?'stale':source.status}));
  return {...previous,sources,scenarios};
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
