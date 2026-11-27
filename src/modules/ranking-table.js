import {h,link,external,button} from './shared-ui.js';
import {canonicalMaker} from './ranking-identity.js';
import {routeUrl} from './router.js';

const fmt=v=>Number.isFinite(v)?String(v):'暂无数据';
const brief=v=>{
 if(!Number.isFinite(v))return '暂无数据';
 if(v!==0&&Math.abs(v)<.001)return v.toExponential(1);
 return new Intl.NumberFormat('zh-CN',{maximumFractionDigits:3,...(Math.abs(v)>=100000?{notation:'compact'}:{})}).format(v);
};
const model=e=>e.sourceModelName||e.modelId||'未命名模型';
const range=e=>Number.isFinite(e.scoreLow)&&Number.isFinite(e.scoreHigh)?fmt(e.scoreLow)+'—'+fmt(e.scoreHigh):'暂无数据';
export const rankingSorts=[['performance','性能'],['price','成本'],['value','性价比']];
function rankMetric(snapshot,sort){
 if(sort==='price')return {label:'任务成本',unit:snapshot.taskCostUnit||'USD/评测任务',value:e=>e.taskCost};
 if(sort==='value')return {label:'指标 / USD',unit:'',value:e=>e.valueRatio};
 return {label:'原始成绩',unit:snapshot.scoreUnit||'',value:e=>e.score};
}
const withUnit=(value,unit)=>fmt(value)+(Number.isFinite(value)&&unit?' '+unit:'');
export function rankingSortLink(label,route,sort,active,{current=false,ascending=sort==='price'}={}){
 if(!route)return h(label);
 return `<a data-route href="${h(routeUrl({...route,view:'rankings',sort:sort==='performance'?undefined:sort}))}"${active&&current?' aria-current="true"':''}>${h(label)}<span aria-hidden="true">${active?(ascending?' ↑':' ↓'):''}</span></a>`;
}
function rowControls(e,snapshot,selectedIds,comparisonIds){
 if(!e.modelId)return external(snapshot.methodologyUrl,'查看原榜');
 const compared=comparisonIds.includes(e.modelId);
 return `<label class="mobile-ranking-select"><input type="checkbox" data-ranking-model="${h(e.modelId)}" data-source-id="${h(snapshot.sourceId)}" ${selectedIds.includes(e.modelId)?'checked':''}> 同源能力对比</label><div class="ranking-row-actions">${link('模型详情',{view:'model',id:e.modelId},'text-button')}${button(compared?'移出对比':'加入对比','compare-toggle',`data-model-id="${h(e.modelId)}" aria-pressed="${compared}"`,'text-button')}</div>`;
}
export function renderRankingTable(snapshot,{selectedIds=[],comparisonIds=[],top=10,sort='performance',route=null}={}){
 const rows=snapshot.entries.slice(0,top),metric=rankMetric(snapshot,sort);
 const sourceLink=external(snapshot.methodologyUrl,'原榜与评分方法');
 const field=(label,key)=>{const ascending=key==='price'||key==='performance'&&snapshot.higherIsBetter===false;return `<th scope="col"${sort===key?` aria-sort="${ascending?'ascending':'descending'}"`:''}>${rankingSortLink(label,route,key,sort===key,{ascending})}</th>`;};
 if(!rows.length)return '<p class="ranking-results-empty" role="status">没有符合当前来源、范围或搜索条件的排名记录。</p>';
 return `<div class="ranking-table-scroll desktop-data" tabindex="0" aria-label="榜单，可横向滚动"><table class="rd-table ranking-table">
  <thead><tr><th scope="col">对比</th><th scope="col">名次</th><th scope="col">模型 / 配置</th>${field('原始成绩'+(snapshot.scoreUnit?'（'+snapshot.scoreUnit+'）':''),'performance')}<th scope="col">区间</th><th scope="col">样本量</th>${field('任务成本（'+(snapshot.taskCostUnit||'USD/评测任务')+'）','price')}<th scope="col">输出速度（token/s）</th>${sort==='value'?field('指标 / USD','value'):''}<th scope="col">详情</th></tr></thead>
  <tbody>${rows.map(e=>`<tr data-ranking-row data-model-highlight="${h(e.modelId)}"><td>${e.modelId?`<input type="checkbox" data-ranking-model="${h(e.modelId)}" data-source-id="${h(snapshot.sourceId)}" aria-label="选择 ${h(model(e))} 进行能力对比" ${selectedIds.includes(e.modelId)?'checked':''}>`:''}</td><td>${h(e.filteredRank??e.rank??'—')}</td><td>${h(model(e))}<small>${h(e.configurationLabel||canonicalMaker(e.creatorName))}</small></td><td>${h(fmt(e.score))}</td><td>${h(range(e))}</td><td>${h(fmt(e.sampleCount))}</td><td>${h(fmt(e.taskCost))}</td><td>${h(fmt(e.outputTokensPerSecond))}</td>${sort==='value'?'<td>'+h(fmt(e.valueRatio))+'</td>':''}<td>${e.modelId?link('模型详情',{view:'model',id:e.modelId})+button(comparisonIds.includes(e.modelId)?'移出对比':'加入对比','compare-toggle',`data-model-id="${h(e.modelId)}" aria-pressed="${comparisonIds.includes(e.modelId)}"`,'text-button'):sourceLink}</td></tr>`).join('')}</tbody></table></div>
  <div class="mobile-data ranking-mobile-results" aria-label="当前模型榜单">
   <div class="ranking-compact-heading" aria-hidden="true"><span>名次</span><span>模型</span><span>${h(metric.label)}${metric.unit?`<small>${h(metric.unit)}</small>`:''}</span></div>
   <ol class="mobile-ranking-table">${rows.map(e=>`<li data-ranking-row>
    <details class="ranking-mobile-row"><summary aria-label="${h('第 '+(e.filteredRank??e.rank??'—')+' 名，'+model(e)+'，'+metric.label+'：'+withUnit(metric.value(e),metric.unit))}"><span class="ranking-compact-rank">${h(e.filteredRank??e.rank??'—')}</span><span class="ranking-compact-name">${h(model(e))}</span><strong class="ranking-compact-value">${h(brief(metric.value(e)))}</strong></summary>
     <div class="ranking-row-detail"><dl>
      ${[['厂商',canonicalMaker(e.creatorName)],['评测配置',e.configurationLabel||'暂无数据'],['原始成绩',withUnit(e.score,snapshot.scoreUnit)],['区间',range(e)],['样本量',fmt(e.sampleCount)],['评测成本',withUnit(e.taskCost,snapshot.taskCostUnit||'USD/评测任务')],['输出速度',withUnit(e.outputTokensPerSecond,'token/s')]].map(([key,value])=>`<div><dt>${h(key)}</dt><dd>${h(value)}</dd></div>`).join('')}
      <div><dt>数据来源</dt><dd>${sourceLink}</dd></div>
     </dl>${rowControls(e,snapshot,selectedIds,comparisonIds)}</div>
    </details>
   </li>`).join('')}</ol>
  </div>`;
}
