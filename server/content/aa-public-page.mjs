import {createHash} from 'node:crypto';
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const nonnegative=v=>finite(v)!==null&&v>=0?v:null;
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const capabilities={financeAndAccounting:['finance','财务与会计'],strategyAndOps:['strategy','战略与运营'],legal:['legal','法律事务'],healthcareAndMedical:['medical','医疗健康'],engineering:['engineering','工程技术'],economics:['economics','经济分析']};
// Public server-rendered JSON only. Never evaluate scripts or depend on React record IDs.
export function normalizeAAPublicPage(html,source,now){
 const chunks=[];
 for(const match of String(html).matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g)){
  try{const chunk=JSON.parse(match[1]);if(chunk[0]===1&&typeof chunk[1]==='string')chunks.push(chunk[1]);}catch{/* An unrelated non-JSON record is not a data source. */}
 }
 const arrays=[];
 const walk=value=>{if(Array.isArray(value)){if(value.some(m=>m&&typeof m==='object'&&typeof m.id==='string'&&('capabilities'in m||'intelligenceIndexCostPerTask'in m)))arrays.push(value);else value.forEach(walk);}else if(value&&typeof value==='object')Object.values(value).forEach(walk);};
 for(const line of chunks.join('').split('\n')){try{walk(JSON.parse(line.slice(line.indexOf(':')+1)));}catch{/* RSC module references and text records are not JSON. */}}
 const main=arrays.filter(a=>a.some(m=>m&&'intelligenceIndexCostPerTask'in m)).sort((a,b)=>b.length-a.length)[0];
 const specialized=arrays.filter(a=>a.some(m=>m?.capabilities)).sort((a,b)=>b.length-a.length)[0];
 if(!main?.length||!specialized?.length)throw Error('AA public page schema changed: model or capability dataset missing');
 const rows=main.filter(m=>typeof m?.id==='string'&&typeof m.name==='string'&&typeof m.slug==='string'&&m.creator?.name&&finite(m.intelligenceIndex)!==null);
 if(rows.length<2||new Set(rows.map(m=>m.id)).size!==rows.length)throw Error('AA public page has insufficient or duplicate model records');
 const id=m=>source.id+'_'+createHash('sha256').update(m.id).digest('hex').slice(0,20),caps=new Map(specialized.map(m=>[m.id,m.capabilities]));
 const models=rows.map(m=>({id:id(m),displayName:m.name,versionLabel:m.name,configurationLabel:m.suffix||m.name,creatorName:m.creator.name,creatorRegion:m.creator.country==='cn'?'CN':m.creator.country?.toUpperCase()||null,officialUrl:'https://artificialanalysis.ai/models/'+encodeURIComponent(m.slug),sourceRefs:[source.id],verifiedAt:now,active:true,accessModes:[],openness:m.isOpenWeights?'open_weights':m.isOpenWeights===false?'proprietary':'unknown',capabilityEvidence:[]}));
 const entry=(m,score,overall=false)=>({modelId:id(m),sourceModelName:m.name,creatorName:m.creator.name,creatorRegion:m.creator.country==='cn'?'CN':m.creator.country?.toUpperCase()||null,configurationLabel:m.suffix||m.name,score,releasedAt:date(m.releaseDate),taskCost:overall?nonnegative(m.intelligenceIndexCostPerTask?.total):null,outputTokensPerSecond:overall?nonnegative(m.medianOutputSpeed):null});
 const rankings=[];
 const add=(dimension,label,entries,unit='原始指数')=>{if(!entries.length)return;entries.sort((a,b)=>b.score-a.score);rankings.push({id:source.id+'_'+dimension,sourceId:source.id,dimension,metricId:source.id+'_'+dimension,metricName:'Artificial Analysis · '+label,scoreUnit:unit,higherIsBetter:true,entries:entries.map((e,i)=>({...e,sourceRank:i+1})),fetchedAt:now,publishedAt:null,sourceUpdatedAt:null,dataMode:'public_page',methodologyUrl:source.homepageUrl,taskCostUnit:dimension==='overall'?'USD/Intelligence Index任务':null,methodology:'从原站公开页面服务端数据采集的当前展示模型，非完整模型全集。精确按模型 ID 关联；各专项按原站原始尺度分别排名，不由综合分推算。采集时间不等同于原站发布日。'});};
 add('overall','综合智能指数',rows.map(m=>entry(m,m.intelligenceIndex,true)));
 for(const [field,[dimension,label]]of Object.entries(capabilities))add(dimension,label,rows.filter(m=>finite(caps.get(m.id)?.[field])!==null&&caps.get(m.id)[field]>=0&&caps.get(m.id)[field]<=100).map(m=>entry(m,caps.get(m.id)[field])));
 for(const [field,dimension,label,unit,multiplier]of [['scicode','coding','SciCode 编程','%',100],['critpt','research','CritPt 科研','%',100],['hle','reasoning','Humanity’s Last Exam 推理','%',100],['gdpval','agentic','GDPval-AA 知识工作','Elo',1]])add(dimension,label,rows.filter(m=>nonnegative(m[field])!==null&&(multiplier===1||m[field]<=1)).map(m=>entry(m,m[field]*multiplier)),unit);
 if(!rankings.some(r=>Object.values(capabilities).some(([dim])=>dim===r.dimension)))throw Error('AA public page has no valid capability scores');
 return {models,rankings};
}
