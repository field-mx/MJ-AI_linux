import {createHash} from 'node:crypto';
import {fetchSource} from './fetch-source.mjs';
const key=(source,value)=>source+'_'+createHash('sha256').update(String(value)).digest('hex').slice(0,20);
const numeric=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))?Number(v):null;
const iso=v=>v&&!Number.isNaN(Date.parse(v))?new Date(v).toISOString():null;
const mean=values=>{const known=values.filter(Number.isFinite);return known.length?known.reduce((a,b)=>a+b,0)/known.length:null;};
const categoryInfo={Coding:['coding','编程',['programming']],Research:['research','研究任务',[]],Reasoning:['reasoning','推理',[]],Browser:['browser','浏览器操作',[]],'Data Analysis':['data_analysis','数据分析',[]],'Long Agentic':['agentic','长程 Agent 任务',['agents']],Design:['design','设计任务',[]]};
export function parseCsv(text){
 const rows=[];let row=[],field='',quoted=false,closed=false;
 const emit=()=>{row.push(field);if(row.some(v=>v!==''))rows.push(row);row=[];field='';closed=false;};
 for(let i=0;i<text.length;i++){
  const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(c==='"'){if(field||closed)throw Error('Invalid CSV quote');quoted=true;}
  else if(c===','){row.push(field);field='';closed=false;}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;emit();}
  else{if(closed&&!/\s/.test(c))throw Error('Invalid CSV after quote');if(!closed)field+=c;}
 }
 if(quoted)throw Error('Invalid CSV: unterminated quote');if(field||row.length)emit();
 const headers=rows.shift()?.map((h,i)=>i===0?h.replace(/^\uFEFF/,''):h);if(!headers?.length||new Set(headers).size!==headers.length)throw Error('Invalid CSV header');
 return rows.map(r=>{if(r.length!==headers.length)throw Error('Invalid CSV column count');return Object.fromEntries(headers.map((h,i)=>[h,r[i]]));});
}
function creator(name){
 for(const [prefix,org,region] of [[/^qwen/i,'Alibaba / Qwen','CN'],[/^deepseek/i,'DeepSeek','CN'],[/^glm/i,'Z.AI','CN'],[/^kimi/i,'Moonshot AI','CN'],[/^minimax/i,'MiniMax','CN'],[/^mimo/i,'Xiaomi','CN'],[/^step(?:-|fun)/i,'StepFun','CN'],[/^(?:gpt|o[134](?:-|\s|\(|$)|chatgpt)/i,'OpenAI','US'],[/^claude/i,'Anthropic','US'],[/^(?:gemini|gemma)/i,'Google','US'],[/^grok/i,'xAI','US'],[/^mistral/i,'Mistral','FR']])if(prefix.test(name))return {creatorName:org,creatorRegion:region};
 return {creatorName:'来源未提供机构',creatorRegion:null};
}
function model(source,name,now,extras={}){return {id:key(source.id,name),displayName:name,versionLabel:name,configurationLabel:source.name||source.id,officialUrl:source.homepageUrl,sourceRefs:[source.id],verifiedAt:now,active:true,accessModes:[],openness:'unknown',capabilityEvidence:[],...creator(name),...extras};}
function snapshot(source,id,dimension,name,entries,now,extras={}){
 const sorted=entries.filter(e=>Number.isFinite(e.score)).sort((a,b)=>b.score-a.score);
 return {id:key(source.id,id),sourceId:source.id,dimension,metricId:source.id+'-'+id,metricName:name,scoreUnit:'分',higherIsBetter:true,scenarioIds:[],fetchedAt:now,publishedAt:null,dataMode:'live_cache',methodologyUrl:source.homepageUrl,entries:sorted.map((e,i)=>({...e,sourceRank:i+1})),...extras};
}
export function normalizeEpoch(csv,source,now,{lastModified}={}){
 const models=[],entries=[];
 for(const row of parseCsv(csv)){
  const score=numeric(row.eci);if(score===null||!row.Model)continue;
  const name=row['Display name']||row.Model,region=/^(?:China|中国|People's Republic of China)$/i.test(row['Country (of organization)']||'')?'CN':null;
  const m=model(source,name,now,{id:key(source.id,row.Model),creatorName:row.Organization||'来源未提供机构',creatorRegion:region,description:'Epoch AI ECI 综合指数；原始尺度不等同于百分制。'});models.push(m);
  entries.push({modelId:m.id,sourceModelName:name,configurationLabel:row.Model,creatorName:m.creatorName,creatorRegion:m.creatorRegion,score,scoreLow:numeric(row.eci_ci_low),scoreHigh:numeric(row.eci_ci_high),releasedAt:iso(row.date),taskCost:null});
 }
 if(!entries.length)throw Error('Epoch CSV contains no valid scores');
 return {models,rankings:[snapshot(source,'eci','overall','Epoch Capabilities Index（ECI）',entries,now,{scoreUnit:'ECI',publishedAt:iso(lastModified),methodology:'原站 ECI 原始指数，保留置信区间；模型发布日期不是榜单更新日期。'})]};
}
export function normalizeLiveBench(raw,source,now){
 const rows=parseCsv(raw.table),categories=raw.categories,costs=new Map((raw.cost?parseCsv(raw.cost):[]).map(r=>[r.model,r]));
 if(!categories||typeof categories!=='object'||Array.isArray(categories))throw Error('Invalid LiveBench category definitions');
 const cats=Object.entries(categories).filter(([,cols])=>Array.isArray(cols)&&cols.length&&cols.every(c=>typeof c==='string'));
 if(!cats.length)throw Error('LiveBench categories empty');
 const models=[],rowsByModel=[];
 for(const row of rows){if(!row.model)continue;const m=model(source,row.model,now,{configurationLabel:'LiveBench 2.0 '+raw.release});models.push(m);
  const metrics=Object.fromEntries(cats.map(([name,cols])=>[name,mean(cols.map(c=>{const n=numeric(row[c]);return n!==null&&n>=0&&n<=100?n:null;}))]));
  const cost=costs.get(row.model);
  const costFor=columns=>{if(!cost)return null;let total=0,count=0;for(const column of columns){const amount=numeric(cost[column]),n=numeric(cost['nq_'+column]);if(amount===null||amount<0||n===null||n<=0)return null;total+=amount;count+=n;}return count?total/count:null;};
  rowsByModel.push({m,metrics,costFor});
 }
 const entry=(r,score,columns)=>({modelId:r.m.id,sourceModelName:r.m.displayName,configurationLabel:r.m.configurationLabel,creatorName:r.m.creatorName,creatorRegion:r.m.creatorRegion,score,taskCost:r.costFor(columns),metrics:Object.fromEntries(Object.entries(r.metrics).filter(([,v])=>v!==null)),coverage:Object.values(r.metrics).filter(v=>v!==null).length+'/'+cats.length});
 const release=/^(\d{4})(\d{2})(\d{2})$/.exec(raw.release||''),publishedAt=release?iso(`${release[1]}-${release[2]}-${release[3]}`):null;
 const shared={scoreUnit:'%',scoreRange:[0,100],publishedAt,sourceUpdatedAt:iso(raw.updatedAt),taskCostUnit:'USD/评测任务',methodology:'各类别内先取均值，再对有数据的类别等权平均；成本=同一批次各任务总成本÷任务数。分项缺失保留缺失，成本不完整不补零。',categoryLabels:Object.fromEntries(cats.map(([name])=>[name,categoryInfo[name]?.[1]||name]))};
 const rankings=[snapshot(source,raw.release+'-overall','overall','LiveBench 2.0 · 综合（'+raw.release+'）',rowsByModel.map(r=>entry(r,Number(mean(Object.values(r.metrics))?.toFixed(2)),cats.flatMap(([,c])=>c))).filter(e=>e.coverage!=='0/'+cats.length),now,shared)];
 for(const [name,cols] of cats){const info=categoryInfo[name]||['overall',name,[]];rankings.push(snapshot(source,raw.release+'-'+name,info[0],'LiveBench 2.0 · '+info[1],rowsByModel.filter(r=>r.metrics[name]!==null).map(r=>entry(r,r.metrics[name],cols)),now,{...shared,scenarioIds:info[2]}));}
 if(!rankings[0].entries.length)throw Error('LiveBench returned no model scores');return {models,rankings};
}
export function normalizeLiveCodeBench(raw,source,now,{lastModified}={}){
 if(!Array.isArray(raw.performances)||!raw.performances.length)throw Error('Invalid LiveCodeBench data');
 const grouped=new Map(),questions=new Set(),dates=[];
 for(const row of raw.performances){const score=numeric(row['pass@1']);if(!row.model||!row.question_id||score===null||score<0||score>100)continue;
  const q=String(row.question_id);questions.add(q);if(Number.isFinite(row.date))dates.push(row.date);
  if(!grouped.has(row.model))grouped.set(row.model,new Map());const bucket=grouped.get(row.model),old=bucket.get(q);if(old&&old.score!==score)throw Error('LiveCodeBench conflicting duplicate result');bucket.set(q,{score,difficulty:row.difficulty});
 }
 const models=[],entries=[];
 for(const [name,results] of grouped){if(results.size!==questions.size)continue;const m=model(source,name,now);models.push(m);const values=[...results.values()];
  entries.push({modelId:m.id,sourceModelName:name,creatorRegion:m.creatorRegion,creatorName:m.creatorName,score:mean(values.map(r=>r.score)),sampleCount:values.length,taskCost:null,metrics:Object.fromEntries(['easy','medium','hard'].map(d=>[d,mean(values.filter(r=>r.difficulty===d).map(r=>r.score))]).filter(([,v])=>v!==null))});
 }
 if(!entries.length)throw Error('LiveCodeBench has no fully covered model rows');
 const window=dates.length?{from:iso(new Date(Math.min(...dates)).toISOString()),to:iso(new Date(Math.max(...dates)).toISOString())}:null;
 return {models,rankings:[snapshot(source,'code-generation','coding','LiveCodeBench · 公开全集 pass@1',entries,now,{scoreUnit:'%',scoreRange:[0,100],scenarioIds:['programming'],publishedAt:iso(lastModified),questionWindow:window,categoryLabels:{easy:'简单',medium:'中等',hard:'困难'},methodology:'公开题目全集的 pass@1 均值，只比较覆盖同一完整题集的记录；不等同于原站任意日期筛选后的榜单。题目时间窗与文件更新时间分别显示。'})]};
}
export async function collectRankingSource(source,{now,fetchImpl,validators={}}){
 if(source.adapter==='livebench'){
  const fetchText=async endpoint=>(await fetchSource({...source,endpoint,format:'text'},{fetchImpl,metadata:true}));
  const home=await fetchText(source.endpoint),asset=String(home.body).match(/src="([^\"]*\/static\/js\/main\.[\w]+\.js)"/);
  if(!asset)throw Error('LiveBench public app asset not found');
  const js=await fetchText(new URL(asset[1],source.endpoint).href);
  const releases=[...String(js.body).matchAll(/\[\s*((?:"20\d{6}"\s*,?\s*)+)\]/g)].flatMap(m=>JSON.parse('['+m[1]+']'));
  const release=releases.filter(v=>/^20\d{6}$/.test(v)).sort().at(-1);if(!release)throw Error('LiveBench current public release not found');
  const base=new URL('/data/'+release+'/',source.endpoint).href;
  const [table,categories,cost]=await Promise.all([fetchText(base+'table.csv'),fetchSource({...source,endpoint:base+'categories.json',format:'json'},{fetchImpl}),fetchText(base+'cost.csv').catch(()=>null)]);
  return {batch:normalizeLiveBench({table:table.body,categories,cost:cost?.body,release,updatedAt:table.lastModified},source,now),validators:{},updatedAt:iso(table.lastModified)};
 }
 const raw=await fetchSource(source,{fetchImpl,metadata:true,validators});if(raw.notModified)return {notModified:true,validators};
 const batch=source.adapter==='epoch'?normalizeEpoch(raw.body,source,now,raw):normalizeLiveCodeBench(raw.body,source,now,raw);
 return {batch,validators:{etag:raw.etag,lastModified:raw.lastModified},updatedAt:iso(raw.lastModified)};
}
