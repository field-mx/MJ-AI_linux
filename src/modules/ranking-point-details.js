import {formatRankingValue,formatRankingSpeed} from './ranking-format.js';
import {h,link,date,external} from './shared-ui.js';
import {canonicalMaker,makerColor} from './ranking-identity.js';
export function showRankingPointDetails(element,c){
 const source=element.dataset.pointSource,id=element.dataset.pointSnapshot;
 const preview=element.closest('[data-info-ranking-chart]');
 const infoSnapshots=(c.infoRankingDashboard?.boards||[]).map(board=>board.snapshot);
 const rankingSnapshots=(c.rankingDashboard?.boards||[]).map(board=>board.visibleSnapshot||board.snapshot);
 const snapshots=element.closest('[data-purpose-section]')?c.purposeDashboard?.rankings||[]:
  preview?[...infoSnapshots,...rankingSnapshots]:[...rankingSnapshots,...infoSnapshots];
 const snapshot=snapshots.find(s=>s?.sourceId===source&&s.id===id);if(!snapshot)return;
 let ids;try{ids=JSON.parse(element.dataset.pointIds);}catch{return;}if(!Array.isArray(ids))return;
 const entries=snapshot.entries.filter(e=>ids.includes(e.modelId));if(!entries.length)return;
 element.focus?.({preventScroll:true});
 const href=preview?.querySelector('[data-info-ranking-entry]')?.getAttribute('href');
 const full=href?`<a class="secondary-button lb-point-ranking" data-route href="${h(href)}">查看完整榜单</a>`:'';
 c.showDialog(entries.length>1?'同一位置的 '+entries.length+' 个模型':'模型评测详情',`${preview?'':`<p class="rd-note">${h(snapshot.metricName)} · 同一来源的原始数据。</p>`}<div class="lb-point-list">${entries.map(e=>`<article><h3><i style="background:${makerColor(e.creatorName)}"></i>${h(e.sourceModelName||e.modelId)}</h3><p>${h(canonicalMaker(e.creatorName))}${e.configurationLabel&&e.configurationLabel!==e.sourceModelName?' · '+h(e.configurationLabel):''}</p><dl><div><dt>能力成绩</dt><dd>${h(formatRankingValue(e.score))} ${h(snapshot.scoreUnit||'分')}</dd></div><div><dt>任务成本</dt><dd>${Number.isFinite(e.taskCost)?h(formatRankingValue(e.taskCost))+' '+h(snapshot.taskCostUnit||'USD/评测任务'):'暂无数据'}</dd></div><div><dt>输出速度</dt><dd>${Number.isFinite(e.outputTokensPerSecond)?h(formatRankingSpeed(e.outputTokensPerSecond))+' token/s':'暂无数据'}</dd></div><div><dt>模型发布日期</dt><dd>${date(e.releasedAt)}</dd></div></dl><div class="lb-point-actions">${e.modelId?link('查看模型详情',{view:'model',id:e.modelId},'text-button'):''}${snapshot.methodologyUrl?external(snapshot.methodologyUrl,'数据原站'):''}</div></article>`).join('')}</div>${full}`);
}
