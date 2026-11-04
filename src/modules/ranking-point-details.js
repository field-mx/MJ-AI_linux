import {h,link,date} from './shared-ui.js';
import {canonicalMaker,makerColor} from './ranking-identity.js';
export function showRankingPointDetails(element,c){
 const source=element.dataset.pointSource,id=element.dataset.pointSnapshot;
 const snapshots=element.closest('[data-purpose-section]')?c.purposeDashboard?.rankings||[]:(c.rankingDashboard?.boards||[]).map(b=>b.visibleSnapshot||b.snapshot).filter(Boolean);
 const snapshot=snapshots.find(s=>s.sourceId===source&&s.id===id);if(!snapshot)return;
 let ids;try{ids=JSON.parse(element.dataset.pointIds);}catch{return;}if(!Array.isArray(ids))return;
 const entries=snapshot.entries.filter(e=>ids.includes(e.modelId));if(!entries.length)return;
 c.showDialog(entries.length>1?'同一位置的 '+entries.length+' 个模型':'模型评测详情',`<p class="rd-note">${h(snapshot.metricName)} · 同一来源的原始数据。重叠点保持真实坐标，较低排名以较淡外环显示。</p><div class="lb-point-list">${entries.map(e=>`<article><h3><i style="background:${makerColor(e.creatorName)}"></i>${h(e.sourceModelName)}</h3><p>${h(canonicalMaker(e.creatorName))}</p><dl><div><dt>能力成绩</dt><dd>${h(e.score)} ${h(snapshot.scoreUnit||'分')}</dd></div><div><dt>任务成本</dt><dd>${Number.isFinite(e.taskCost)?h(e.taskCost)+' '+h(snapshot.taskCostUnit||'USD/评测任务'):'来源未提供'}</dd></div><div><dt>输出速度</dt><dd>${Number.isFinite(e.outputTokensPerSecond)?h(e.outputTokensPerSecond)+' token/s':'来源未提供'}</dd></div><div><dt>模型发布日期</dt><dd>${date(e.releasedAt)}</dd></div></dl>${link('查看模型详情',{view:'model',id:e.modelId},'text-button')}</article>`).join('')}</div>`);
}
