import {resolveRankingSnapshot} from './model-selection.mjs';
import {invalid} from './task-category.mjs';
export function resolveRankingDashboard(content,query={}){
 const available=(content.sources||[]).filter(s=>s.kind==='ranking'&&s.permissionStatus==='approved'&&s.status!=='disabled');
 const requested=query.sources??(query.source&&query.source!=='auto'?query.source:null);
 const selected=requested==='none'?[]:requested===undefined||requested===null?[...available].sort((a,b)=>(a.priority??999)-(b.priority??999)).slice(0,4).map(s=>s.id):[...new Set(String(requested).split(',').filter(Boolean))];
 if(selected.length>4||selected.some(id=>!available.some(s=>s.id===id)))throw invalid('最多选择4个有效数据来源');
 const boards=selected.map(id=>{
  const source=available.find(s=>s.id===id),dimension=query.dimension||'all',metricId=query['metric.'+id];
  const metrics=(content.rankings||[]).filter(s=>s.sourceId===id&&(dimension==='all'||s.dimension===dimension)&&(!query.scenario||(s.scenarioIds||[]).includes(query.scenario)));
  const selectedMetric=metrics.find(m=>m.id===metricId)||metrics[0];
  const relevant=selectedMetric&&(!query.scenario||(selectedMetric.scenarioIds||[]).includes(query.scenario))&&(dimension==='all'||selectedMetric.dimension===dimension)?selectedMetric:null;
  const result=resolveRankingSnapshot({...content,rankings:relevant?[relevant]:[]},{...query,source:id,dimension:relevant?.dimension||'overall'});
  return {source,availableMetrics:metrics.map(m=>({id:m.id,name:m.metricName,dimension:m.dimension})),...result};
 });
 const activeSourceId=(query.source&&boards.find(b=>b.source.id===query.source&&b.snapshot)?.source.id)||boards.filter(b=>b.snapshot&&b.source.accessMode!=='manual'&&b.source.status==='ready').sort((a,b)=>(a.source.priority??999)-(b.source.priority??999))[0]?.source.id||boards.find(b=>b.snapshot)?.source.id||null;
 return {activeSourceId,boards,selectedSourceIds:selected,availableSources:available,syncPolicy:{intervalSeconds:43200,browserPollSeconds:60,mode:'polling'}};
}
