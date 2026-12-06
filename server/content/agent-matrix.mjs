import {existsSync,readFileSync,mkdirSync,openSync,writeFileSync,fsyncSync,closeSync,renameSync,unlinkSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonicalMaker,makerColor} from '../../src/modules/ranking-identity.js';
import {invalid} from '../domain/task-category.mjs';

const defaultConfigPath=new URL('../../config/agent-model-matrix.json',import.meta.url);
const identifier=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
const text=(value,max=160)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
const regions=new Set(['global','cn']);
const categories=new Set(['coding','general','workflow']);
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const unique=rows=>new Set(rows).size===rows.length;
const keywords=values=>Array.isArray(values)&&values.length>0&&values.length<=12&&values.every(value=>text(value,80));
function https(value){
 if(!text(value,1000))return false;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&(!url.port||url.port==='443');}catch{return false;}
}
function evidence(row){
 if(row.sourceUrl!==undefined&&!https(row.sourceUrl))throw invalid('原生支持出处需为 HTTPS');
 if(row.evidenceUrls!==undefined&&(!Array.isArray(row.evidenceUrls)||row.evidenceUrls.length>12||!row.evidenceUrls.every(https)))throw invalid('原生支持出处无效');
 if(row.verifiedAt!==undefined&&!validDay(row.verifiedAt))throw invalid('核验日期无效');
}
export function validateAgentMatrix(data){
 if(!plain(data)||!validDay(data.updatedAt)||!Array.isArray(data.agents)||!Array.isArray(data.models)||!Array.isArray(data.links)||
  !data.agents.length||data.agents.length>80||!data.models.length||data.models.length>120||data.links.length>2000)throw invalid('Agent 与模型配置无效');
 for(const row of data.agents){
  if(!plain(row)||!identifier(row.id)||!text(row.name)||!regions.has(row.region)||!categories.has(row.category)||!https(row.url)||
   row.tagline!==undefined&&!text(row.tagline,300)||row.maker!==undefined&&!text(row.maker))throw invalid('Agent 平台配置无效');
  evidence(row);
 }
 for(const row of data.models){
  if(!plain(row)||!identifier(row.id)||!text(row.name)||!text(row.maker)||!regions.has(row.region)||
   !keywords(row.matchKeywords)||row.excludeKeywords!==undefined&&!keywords(row.excludeKeywords))throw invalid('模型配置无效');
  evidence(row);
 }
 if(!unique(data.agents.map(row=>row.id))||!unique(data.models.map(row=>row.id)))throw invalid('Agent 或模型编号重复');
 const agents=new Set(data.agents.map(row=>row.id)),models=new Set(data.models.map(row=>row.id));
 for(const row of data.links){
  if(!plain(row)||!agents.has(row.agentId)||!models.has(row.modelId)||row.native!==undefined&&row.native!==true)throw invalid('原生支持关系无效');
  evidence(row);
 }
 if(!unique(data.links.map(row=>row.agentId+':'+row.modelId)))throw invalid('原生支持关系重复');
 return data;
}
export function loadAgentMatrix({configPath=defaultConfigPath,overridePath}={}){
 const path=overridePath&&existsSync(overridePath)?overridePath:configPath;
 const data=readFileSync(path,'utf8');
 if(Buffer.byteLength(data)>512*1024)throw invalid('Agent 配置超过大小上限');
 return validateAgentMatrix(JSON.parse(data));
}
function publicEvidence(row){
 return {...(row.sourceUrl?{sourceUrl:row.sourceUrl}:{}),...(row.evidenceUrls?{evidenceUrls:[...row.evidenceUrls]}:{}),...(row.verifiedAt?{verifiedAt:row.verifiedAt}:{})};
}
function publicConfig(data){
 return {updatedAt:data.updatedAt,
  agents:data.agents.map(({id,name,region,category,url,tagline,maker,...row})=>({id,name,region,category,url,...(tagline?{tagline}:{}),...(maker?{maker}:{}),...publicEvidence(row)})),
  models:data.models.map(({id,name,maker,region,matchKeywords,excludeKeywords,...row})=>({id,name,maker,region,matchKeywords:[...matchKeywords],...(excludeKeywords?{excludeKeywords:[...excludeKeywords]}:{}),...publicEvidence(row)})),
  links:data.links.map(({agentId,modelId,...row})=>({agentId,modelId,...publicEvidence(row)}))};
}
export function saveAgentMatrix(path,data){
 const next=publicConfig(validateAgentMatrix(data));
 mkdirSync(dirname(path),{recursive:true});
 const staged=path+'.'+randomUUID()+'.tmp';
 let fd;
 try{
  fd=openSync(staged,'wx',0o600);
  writeFileSync(fd,JSON.stringify(next,null,2)+'\n');
  fsyncSync(fd);closeSync(fd);fd=undefined;
  renameSync(staged,path);
 }finally{
  if(fd!==undefined)closeSync(fd);
  try{unlinkSync(staged);}catch(error){if(error.code!=='ENOENT')throw error;}
 }
 return next;
}
const normalized=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();
function matchesKeywords(name,keywords){
 return keywords.every((keyword,index)=>{
  if(/^\d+(?:\.\d+)*$/.test(keyword)){
   const prefix=keywords[index-1];
   if(!prefix)return false;
   return new RegExp('(?:^|[^a-z0-9])'+RegExp.escape(prefix)+'\\s+'+RegExp.escape(keyword)+'(?=$|[.\\s])','u').test(name);
  }
  if(/\d/.test(keyword))return new RegExp('(?:^|[^a-z0-9])'+RegExp.escape(keyword)+'(?=$|[^a-z0-9])','u').test(name);
  return name.includes(keyword);
 });
}
function representativeScore(model,contentSnapshot){
 const keywords=model.matchKeywords.map(normalized);
 const exclusions=(model.excludeKeywords||[]).map(normalized);
 const candidates=[];
 for(const ranking of contentSnapshot?.rankings||[]){
  if(ranking.published===false)continue;
  const observedAt=ranking.sourceUpdatedAt||ranking.publishedAt||ranking.fetchedAt||'';
  for(const entry of ranking.entries||[]){
   if(!Number.isFinite(entry.score))continue;
   const name=normalized(entry.sourceModelName||entry.name||entry.modelId);
   const maker=entry.creatorName||entry.maker;
   if(maker&&canonicalMaker(maker)!==canonicalMaker(model.maker))continue;
   if(!matchesKeywords(name,keywords)||exclusions.some(keyword=>matchesKeywords(name,[keyword])))continue;
   candidates.push({score:entry.score,metricName:ranking.metricName||ranking.dimension||null,
    scoreUnit:ranking.scoreUnit||null,scoreSourceId:ranking.sourceId||null,
    scoreAsOf:Number.isFinite(Date.parse(observedAt))?new Date(observedAt).toISOString():null,
    scoreModelName:entry.sourceModelName||entry.name||entry.modelId,
    preferred:ranking.dimension==='overall'?1:0});
  }
 }
 candidates.sort((a,b)=>String(b.scoreAsOf||'').localeCompare(a.scoreAsOf||'')||b.preferred-a.preferred||a.scoreModelName.localeCompare(b.scoreModelName));
 const selected=candidates[0];
 if(!selected)return {score:null,metricName:null,scoreUnit:null,scoreSourceId:null,scoreAsOf:null,scoreModelName:null};
 const {preferred,...score}=selected;
 return score;
}
export function buildAgentMatrixPayload({scope='global',contentSnapshot,matrix=loadAgentMatrix()}={}){
 if(!['global','domestic'].includes(scope))throw invalid('模型范围无效');
 validateAgentMatrix(matrix);
 const selectedModels=matrix.models.filter(row=>scope==='global'||row.region==='cn');
 const modelIds=new Set(selectedModels.map(row=>row.id));
 const visibleMakers=new Set(selectedModels.map(row=>canonicalMaker(row.maker)));
 const links=matrix.links.filter(row=>modelIds.has(row.modelId));
 const agentIds=new Set(links.map(row=>row.agentId));
 const count=(field,id)=>links.filter(row=>row[field]===id).length;
 return {updatedAt:matrix.updatedAt,scope,
  agents:matrix.agents.filter(row=>scope==='global'||agentIds.has(row.id)).map(({id,name,region,category,url,tagline,maker,...row})=>({
   id,name,region,category,url,...(tagline?{tagline}:{}),
   ...(maker&&visibleMakers.has(canonicalMaker(maker))?{makerColor:makerColor(maker)}:{}),
   connectedCount:count('agentId',id),...publicEvidence(row)
  })),
  models:selectedModels.map(({id,name,maker,region,...row})=>({id,name,maker,region,makerColor:makerColor(maker),connectedCount:count('modelId',id),...representativeScore({...row,maker},contentSnapshot),...publicEvidence(row)})),
  links:links.map(({agentId,modelId,...row})=>({agentId,modelId,...publicEvidence(row)}))};
}
