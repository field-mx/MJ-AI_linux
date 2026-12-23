import {formatRankingValue} from './ranking-format.js';
import {date,h,external} from './shared-ui.js';
import {canonicalMaker,makerColor,makerLogo} from './ranking-identity.js';

const cohorts={
 frontier:{label:'全球模型',makers:[['Google','谷歌'],['OpenAI','GPT'],['Anthropic','Claude'],['xAI','Grok'],['Meta','Llama']],sources:['epoch-eci','aa-public-page']},
 domestic:{label:'国模',makers:[['DeepSeek','DeepSeek'],['Z AI','智谱'],['Kimi','Kimi'],['Alibaba','千问'],['MiniMax','MiniMax']],sources:['epoch-eci','aa-public-page']}
};
const modelName=entry=>entry.sourceModelName||entry.modelId;
const releaseDate=entry=>Date.parse(entry.releasedAt);
export function modelBaseName(entry){
 const name=modelName(entry);
 const suffix=String(entry.configurationLabel||'').trim();
 if(suffix&&name.endsWith(' ('+suffix+')'))return name.slice(0,-suffix.length-3);
 return name.replace(/\s*\((?:(?:max|xhigh|high|medium|low|minimal|reasoning|non-reasoning|thinking)(?:\b[^)]*)?)\)\s*$/i,'').trim();
}

function distinctModels(entries){
 const seen=new Set();
 return entries.filter(entry=>{
  const key=modelBaseName(entry).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
  if(seen.has(key))return false;
  seen.add(key);
  return true;
 }).slice(0,3);
}

function latestModels(entries,now){
 const eligible=entries.filter(entry=>Number.isFinite(releaseDate(entry))&&releaseDate(entry)<=now);
 eligible.sort((a,b)=>releaseDate(b)-releaseDate(a)||b.score-a.score||
  String(a.modelId).localeCompare(String(b.modelId),'en'));
 return distinctModels(eligible);
}

function snapshotModels(entries,now){
 const dated=latestModels(entries,now);
 if(dated.length)return dated;
 const undated=entries.filter(entry=>entry.releasedAt==null||entry.releasedAt==='');
 undated.sort((a,b)=>(a.sourceRank??Infinity)-(b.sourceRank??Infinity)||b.score-a.score);
 return distinctModels(undated);
}

export function selectModelPerformance(data,which='frontier',now=Date.now()){
 const cohort=cohorts[which];
 function candidateFor(id,selectModels){
  const board=data?.boards?.find(row=>row.source.id===id&&Array.isArray(row.snapshot?.entries));
  if(!board)return null;
  const {source,snapshot}=board;
  const groups=cohort.makers.map(([maker,label])=>{
   const entries=snapshot.entries.filter(entry=>canonicalMaker(entry.creatorName)===maker&&Number.isFinite(entry.score));
   return {maker,label,models:selectModels(entries,now)};
  });
  const coverage=groups.reduce((total,group)=>total+group.models.length,0);
  return coverage?{source,snapshot,groups,coverage}:null;
 }
 const candidates=cohort.sources.map(id=>candidateFor(id,latestModels)).filter(Boolean);
 return candidates.find(candidate=>candidate.groups.every(group=>group.models.length===3))||
  candidates.sort((a,b)=>b.coverage-a.coverage)[0]||
  (which==='domestic'?candidateFor('aa-public-snapshot',snapshotModels):null)||
  {groups:cohort.makers.map(([maker,label])=>({maker,label,models:[]}))};
}

function performanceRow(entry,domain){
 const {low,high}=domain;
 const offset=value=>100*(value-low)/(high-low);
 const start=offset(Math.min(0,entry.score)),width=Math.abs(offset(entry.score)-offset(0));
 const released=Number.isFinite(releaseDate(entry))?'发布 '+new Date(releaseDate(entry)).toISOString().slice(0,10):'发布日期未提供';
 return `<li class="info-model-row" data-info-model-id="${h(entry.modelId)}" title="${h(modelName(entry)+' · '+released)}">
  <div class="info-model-value"><span>${h(modelBaseName(entry))}</span><strong>${h(formatRankingValue(entry.score))}</strong></div>
  <div class="info-model-track" aria-hidden="true"><span style="--bar-start:${start}%;--bar-size:${width}%"></span></div>
 </li>`;
}

export function renderModelPerformanceContent(data,which='frontier'){
 const {groups,snapshot,source}=selectModelPerformance(data,which);
 const values=(snapshot?.entries||[]).map(entry=>entry.score).filter(Number.isFinite);
 const low=Math.floor(Math.min(0,...values)/10)*10,high=Math.ceil(Math.max(10,...values)/10)*10;
 const metric=source?.id==='epoch-eci'?'Epoch AI · ECI 能力指数':'Artificial Analysis · 综合智能指数';
 const measuredAt=snapshot?.sourceUpdatedAt||snapshot?.publishedAt||snapshot?.fetchedAt;
 const isSnapshot=source?.id==='aa-public-snapshot';
 const method=isSnapshot?'各公司优先按发布日期选取，缺少发布日期时按原榜顺序展示':'各公司按发布日期取最新已评测模型';
 const sourceMeta=snapshot?`<p class="info-model-method">${external(snapshot.methodologyUrl||source.homepageUrl,metric)} <span>· ${method}</span></p>
  <p class="info-model-scale"><span>${isSnapshot?'公开快照':source.status==='stale'?'上次有效数据':'榜单数据'}${measuredAt?' · '+h(date(measuredAt)):''}</span><span>刻度 ${h(formatRankingValue(low))}–${h(formatRankingValue(high))}</span></p>`:'';
 return `${sourceMeta}<div class="info-model-groups">${groups.map(({maker,label,models})=>{
  const logo=makerLogo(maker);
  return `<section class="info-model-company" data-info-model-company="${h(maker)}" style="--company-color:${h(makerColor(maker))}">
   <h4>${logo?`<img data-company-logo="${h(maker)}" src="${h(logo)}" width="19" height="19" decoding="async" alt="">`:''}${h(label)}</h4>
   ${models.length?`<ul>${models.map(entry=>performanceRow(entry,{low,high})).join('')}</ul>`:''}
   ${models.length<3?`<p class="info-model-missing">${models.length?'当前来源有 '+models.length+' 款可比成绩':'暂无带发布日期的评测数据'}</p>`:''}
  </section>`;
 }).join('')}</div>`;
}

export function renderModelPerformance(data,which='frontier'){
 const activeGroup=Object.hasOwn(cohorts,which)?which:'frontier';
 return `<section class="info-ranking-panel info-model-performance" aria-labelledby="info-model-performance-title">
  <header class="info-model-heading">
   <h3 id="info-model-performance-title">最新模型性能</h3>
   <div class="info-model-switch" role="group" aria-label="选择模型公司分组">${Object.entries(cohorts).map(([key,cohort])=>
    `<button type="button" data-info-model-group="${key}" aria-pressed="${key===activeGroup}" aria-controls="info-model-panel-${key}">${cohort.label}</button>`).join('')}</div>
  </header>
  <div data-info-model-content id="info-model-performance-content" class="info-model-panels">${Object.keys(cohorts).map(key=>{
   const active=key===activeGroup;
   return `<div class="info-model-panel${active?' is-active':''}" id="info-model-panel-${key}" data-info-model-panel="${key}" aria-hidden="${String(!active)}"${active?'':' inert'}>${renderModelPerformanceContent(data,key)}</div>`;
  }).join('')}</div>
 </section>`;
}
