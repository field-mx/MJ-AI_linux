import {resolveRankingSnapshot} from './model-selection.mjs';
import {invalid} from './task-category.mjs';
const dimensions=new Set(['coding','research','reasoning','data_analysis','agentic','browser','design','finance','strategy','legal','medical','engineering','economics','frontend','backend','image']);
export function resolvePurposeRankings(content,query={}){
 const scope=query.scope||'global';if(!['global','domestic'].includes(scope))throw invalid('用途排名范围无效');
 const available=(content.sources||[]).filter(s=>s.kind==='ranking'&&s.permissionStatus==='approved'&&s.status!=='disabled').map(s=>({...s,dimensions:[...new Set((content.rankings||[]).filter(r=>r.sourceId===s.id&&dimensions.has(r.dimension)).map(r=>r.dimension))]}));
 if(query.source&&!available.some(s=>s.id===query.source))throw invalid('用途排名来源无效');
 const selected=(query.source&&available.find(s=>s.id===query.source))||available.find(s=>s.id==='aa-public-page'&&s.dimensions.length)||(query.preferredSource&&available.find(s=>s.id===query.preferredSource&&s.dimensions.length))||[...available].sort((a,b)=>b.dimensions.length-a.dimensions.length||(a.priority??99)-(b.priority??99))[0];
 if(!selected)return {selectedSourceId:null,availableSources:[],rankings:[],scope};
 const q=String(query.q||'').trim().toLowerCase(),models=new Map((content.models||[]).map(m=>[m.id,m])),rankings=[];
 for(const dimension of selected.dimensions){
  const candidates=(content.rankings||[]).filter(s=>s.sourceId===selected.id&&s.dimension===dimension).sort((a,b)=>String(b.fetchedAt||'').localeCompare(a.fetchedAt||''));
  const result=resolveRankingSnapshot({...content,rankings:candidates.slice(0,1)},{source:selected.id,scope,dimension,sort:'performance'});
  if(result.snapshot){const snapshot=result.snapshot;snapshot.entries=snapshot.entries.map(e=>({...e,creatorName:e.creatorName||models.get(e.modelId)?.creatorName||'来源未提供机构'})).filter(e=>!q||`${e.sourceModelName||''} ${e.creatorName}`.toLowerCase().includes(q));rankings.push(snapshot);}
 }
 return {selectedSourceId:selected.id,availableSources:available,rankings,scope};
}
