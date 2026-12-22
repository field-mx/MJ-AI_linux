import {comparisonValue} from './ranking-format.js';
import {h,external,date,button,link} from './shared-ui.js';

export function mobileMetricList(rows,{label='查看完整数据',limit=4}={}){
 const shown=row=>`<li><div class="mobile-metric-line"><span>${h(row.label)}</span><strong>${h(row.value)}</strong></div>
  ${Number.isFinite(row.fraction)?`<span class="mobile-metric-bar" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,row.fraction*100))}%"></i></span>`:''}
  ${row.note?`<small>${h(row.note)}</small>`:''}${row.action||''}</li>`;
 const list=items=>`<ol class="mobile-metric-list">${items.map(shown).join('')}</ol>`;
 return `<div class="mobile-data">${list(rows.slice(0,limit))}${rows.length>limit?`<details><summary>${h(label)}</summary>${list(rows.slice(limit))}</details>`:''}</div>`;
}

export function mobileComparisonRows(matrix){
 const models=new Map(matrix.models.map(model=>[model.id,model.displayName]));
 return `<div class="mobile-data mobile-comparison">
  <ul class="mobile-compare-models">${matrix.models.map(model=>`<li>${link(model.displayName,{view:'model',id:model.id})}
   ${button('移除','compare-remove',`data-model-id="${h(model.id)}" aria-label="移除 ${h(model.displayName)}"`,'text-button')}</li>`).join('')}</ul>
  ${matrix.groups.map((group,index)=>`<details ${index===0?'open':''}><summary>${h(group.label)}</summary>
  ${group.rows.map(row=>`<section><h4>${h(row.label)}${row.unit?' · '+h(row.unit):''}</h4>
   <dl>${row.cells.map(cell=>`<div><dt>${h(models.get(cell.modelId)||cell.modelId)}</dt><dd>${h(comparisonValue(group,row,cell.value)??'暂无数据')}${cell.value==null&&cell.missingReason?`<small>${h(cell.missingReason)}</small>`:''}
    ${cell.sourceUrl?`<small>${external(cell.sourceUrl,'来源')} · ${date(cell.fetchedAt||cell.evaluatedAt)}</small>`:''}</dd></div>`).join('')}</dl>
  </section>`).join('')}</details>`).join('')}</div>`;
}
