import {invalid} from './task-category.mjs';
const csv=value=>Array.isArray(value)?value:String(value||'').split(',').filter(Boolean);
export function numeric(value,name){if(value===undefined||value===null||value==='')return null;const n=Number(value);if(!Number.isFinite(n)||n<0||n>1e6)throw invalid(`${name} 数值无效`);return n;}
export function selectModels(models,offers,rankings,query={}){
  const mode=query.pricingMode||'any',sort=query.sort||'best_match';
  if(!['any','api','subscription','image','self_hosted'].includes(mode))throw invalid('计价方式无效');
  if(!['best_match','price_asc','price_desc','benchmark_best','updated_desc'].includes(sort))throw invalid('排序无效');
  const limits={maxInput:numeric(query.maxInput,'输入预算'),maxOutput:numeric(query.maxOutput,'输出预算'),maxMonthly:numeric(query.maxMonthly,'月费'),maxPerImage:numeric(query.maxPerImage,'绘图预算')};
  const constrained=Object.values(limits).some(x=>x!==null);
  if(['any','self_hosted'].includes(mode)&&(constrained||sort.startsWith('price')))throw invalid('请先选择可比较的计价方式');
  if(query.scope&&!['all','domestic'].includes(query.scope))throw invalid('范围无效');
  const capabilities=csv(query.capability),access=csv(query.access);
  if(capabilities.some(x=>!['coding','frontend','backend','research','image'].includes(x)))throw invalid('能力条件无效');
  if(access.some(x=>!['web','api','self_hosted'].includes(x)))throw invalid('使用方式无效');
  const currency=mode==='api'?'USD':query.currency;
  if((mode==='subscription'||mode==='image')&&constrained&&!currency)throw invalid('请选择报价币种');
  const metric=sort==='benchmark_best'?rankings.find(r=>r.metricId===query.metricId):null;
  if(sort==='benchmark_best'&&!metric)throw invalid('请选择具体评测指标');
  const q=String(query.q||'').trim().toLowerCase();
  const items=models.filter(m=>m.active!==false&&(!query.companyId||m.companyId===query.companyId)&&(!query.entityId||m.entityId===query.entityId)&&(!q||`${m.displayName} ${m.creatorName}`.toLowerCase().includes(q))&&(query.scope!=='domestic'||m.creatorRegion==='CN'||!m.creatorRegion&&m.companyRegion==='CN')&&(!query.openness||query.openness==='all'||m.openness===query.openness)&&(!query.industry||(m.industryIds||[]).includes(query.industry))&&(!capabilities.length||(m.capabilityEvidence||[]).some(e=>capabilities.includes(e.capability)))&&(!access.length||(m.accessModes||[]).some(a=>access.includes(a)))).map(m=>{
    const candidate=offers.filter(o=>o.modelId===m.id&&!o.isTrial&&(mode==='any'||o.pricingMode===mode)&&(!currency||o.currency===currency)).filter(o=>[
      [limits.maxInput,o.inputPerMillion],[limits.maxOutput,o.outputPerMillion],[limits.maxMonthly,o.monthlyAmount],[limits.maxPerImage,o.perImageAmount]
    ].every(([limit,value])=>limit===null||(value!==null&&value!==undefined&&Number.isFinite(value)&&value<=limit)));
    const priceValue=o=>mode==='api'?(o.inputPerMillion!==null&&o.outputPerMillion!==null?(o.inputPerMillion*3+o.outputPerMillion)/4:null):mode==='subscription'?o.monthlyAmount:mode==='image'?o.perImageAmount:null;
    candidate.sort((a,b)=>(priceValue(a)??Infinity)-(priceValue(b)??Infinity));
    const value=metric?.entries?.find(e=>e.modelId===m.id)?.score;
    return {...m,offers:candidate,price:candidate.length?priceValue(candidate[0]):null,benchmarkScore:value??null};
  }).filter(m=>!constrained||m.offers.length);
  const coverage=m=>(m.capabilityEvidence||[]).filter(e=>!capabilities.length||capabilities.includes(e.capability)).length;
  items.sort((a,b)=>{
    if(sort.startsWith('price')){if(a.price===null||b.price===null)return a.price===b.price?0:a.price===null?1:-1;return (a.price-b.price)*(sort==='price_desc'?-1:1);}
    if(sort==='benchmark_best'){if(a.benchmarkScore===null||b.benchmarkScore===null)return a.benchmarkScore===b.benchmarkScore?0:a.benchmarkScore===null?1:-1;return (a.benchmarkScore-b.benchmarkScore)*(metric.higherIsBetter?-1:1);}
    return (sort==='best_match'?coverage(b)-coverage(a):0)||String(b.verifiedAt||'').localeCompare(a.verifiedAt||'')||a.id.localeCompare(b.id);
  });
  return {items,total:items.length};
}
export function resolveRankingSnapshot(content,query={}){
  const dimension=query.dimension||'overall',scope=query.scope||'global',sort=query.sort||'performance';
  if(!['overall','coding','frontend','backend','research','image','reasoning','data_analysis','agentic','browser','design','finance','strategy','legal','medical','engineering','economics'].includes(dimension)||!['global','domestic'].includes(scope)||!['performance','price','value'].includes(sort))throw invalid('榜单条件无效');
  const sources=content.sources||[];
  const candidates=(content.rankings||[]).filter(r=>r.dimension===dimension&&(!query.scenario||(r.scenarioIds||[]).includes(query.scenario))&&(!query.source||query.source==='auto'||r.sourceId===query.source)).filter(r=>sources.some(s=>s.id===r.sourceId&&s.permissionStatus==='approved'&&s.status!=='disabled'));
  candidates.sort((a,b)=>{
    const sa=sources.find(s=>s.id===a.sourceId),sb=sources.find(s=>s.id===b.sourceId);
    return Number(sa.status==='stale')-Number(sb.status==='stale')||(sa.priority??99)-(sb.priority??99)||String(b.fetchedAt||'').localeCompare(a.fetchedAt||'');
  });
  if(!candidates.length)return {snapshot:null,resolvedSourceId:null,reason:'当前场景/维度暂无可比评测数据；不会以通用分数冒充场景能力。'};
  const snapshot=structuredClone(candidates[0]);
  snapshot.entries=(snapshot.entries||[]).filter(e=>Number.isFinite(e.score)&&(scope!=='domestic'||e.creatorRegion==='CN'));
  const valueUnsupported=sort==='value'&&(snapshot.scoreUnit==='ECI'||snapshot.valueRatioSupported===false);
  const effectiveSort=valueUnsupported?'performance':sort;
  if(effectiveSort!=='performance')snapshot.entries=snapshot.entries.filter(e=>Number.isFinite(e.taskCost)&&e.taskCost>0);
  snapshot.entries.sort((a,b)=>effectiveSort==='price'?a.taskCost-b.taskCost:effectiveSort==='value'?(b.score/b.taskCost-a.score/a.taskCost):(a.score-b.score)*(snapshot.higherIsBetter?-1:1));
  let rank=0,previous; snapshot.entries=snapshot.entries.map((e,i)=>{const v=effectiveSort==='price'?e.taskCost:effectiveSort==='value'?e.score/e.taskCost:e.score;if(i===0||v!==previous)rank=i+1;previous=v;return {...e,filteredRank:rank,valueRatio:effectiveSort==='value'?e.score/e.taskCost:null};});
  snapshot.effectiveSort=effectiveSort;
  return {snapshot,resolvedSourceId:snapshot.sourceId,reason:valueUnsupported?'此指标不支持分数除以成本；已按原始性能展示。':sort==='value'?'同一评测配置的原始性能指标÷该评测每任务成本；仅供本榜内部比较。':null};
}
