import {renderAgentModelGraph} from '../modules/agent-model-graph.js';
import {rankingVersion} from '../modules/ranking-version.js';
import {renderRankingComparison} from '../modules/ranking-comparison.js';
import {renderPurposeRankings} from '../modules/purpose-rankings.js';
import {getLeaderboardBoard,renderLeaderboardOverview} from '../modules/leaderboard-overview.js';
import {h,link,button,date,external,sourceFooter,empty} from '../modules/shared-ui.js';
import {rankingSortLink,rankingSorts,renderRankingTable} from '../modules/ranking-table.js';
import {renderRankingChart,visibleRankingSelection} from '../modules/ranking-charts.js';
const select=(name,values,current)=>`<select name="${h(name)}">${values.map(([id,text])=>`<option value="${h(id)}" ${id===current?'selected':''}>${h(text)}</option>`).join('')}</select>`;
const compactMetricName=({name,dimension})=>{
 const text=String(name||'');
 if(text.startsWith('Artificial Analysis · '))return text.slice('Artificial Analysis · '.length);
 if(text.startsWith('Artificial Analysis Intelligence Index'))return '综合智能指数';
 if(/^Epoch Capabilities Index/.test(text))return '能力指数（ECI）';
 return text||dimension;
};
const fmt=value=>Number.isFinite(value)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(value):'暂无数据';
const dimensions=[['all','全部可用评测'],['overall','综合能力'],['coding','编程'],['research','研究任务'],['agentic','Agent任务'],['reasoning','推理'],['data_analysis','数据分析'],['browser','浏览器操作'],['design','设计任务'],['frontend','网页前端'],['backend','后端'],['image','绘图']];
export async function renderRankings(route,c){
 const [data,purposeData,matrix]=await Promise.all([c.get('/api/public/rankings',{...route,dashboard:'1',dimension:route.dimension||'all'}),c.get('/api/public/rankings/purposes',{source:route.purposeSource,preferredSource:route.source,scope:route.scope||'global',q:route.q}),c.get('/api/public/rankings/agent-matrix',{scope:route.scope==='domestic'?'domestic':'global'}).catch(()=>null)]);
 c.purposeDashboard=purposeData;
 if(!route.source){const preferred=data.boards.find(b=>b.source.id==='aa-public-page'&&b.snapshot)||data.boards.find(b=>b.source.id==='aa-public-snapshot'&&b.snapshot);if(preferred)data.activeSourceId=preferred.source.id;}
 c.rankingDashboard=data;c.rankingVersion=rankingVersion(data);c.rankingPurposeVersion=rankingVersion(purposeData);c.rankingSelections??={};
 const sort=route.sort||'performance',chart=route.chart||'ranking',top=[5,10,20,50].includes(Number(route.top))?Number(route.top):10;
 const sourceCards=data.boards.map(board=>{
  const s=board.snapshot,source=board.source;
  if(!s)return `<section class="rd-detail ranking-source-empty"><h2>${h(source.name)}</h2>${empty(board.reason||'此来源在当前筛选下暂无数据。','')}${external(source.homepageUrl,'查看原站')}</section>`;
  const query=(route.q||'').trim().toLowerCase(),filtered={...s,entries:s.entries.filter(e=>!query||`${e.sourceModelName} ${e.creatorName||''}`.toLowerCase().includes(query))};board.visibleSnapshot=filtered;
  c.rankingSelections[source.id]=visibleRankingSelection(filtered.entries,c.rankingSelections[source.id]);
  const actualSort=s.effectiveSort||sort,selected=c.rankingSelections[source.id],head=s.entries[0],costs=s.entries.filter(e=>Number.isFinite(e.taskCost));
  const state=source.accessMode==='manual'?'人工公开快照':source.status==='stale'?'同步失败或缓存过期，显示上次数据':source.status==='unavailable'?'暂不可用':'自动同步';

  return `<details class="rd-detail ranking-source-card" data-source-card="${h(source.id)}" ${source.id===data.activeSourceId?'open':''}><summary><span><b>${h(source.name)}</b><small>${h(state)} · ${s.entries.length} 条有效记录</small></span><span class="ranking-expand-label">展开 / 收起</span></summary><div class="ranking-source-content"><div class="rd-section-title"><div><h2>${h(s.metricName)}</h2><p>评测批次：${date(s.publishedAt)} · 原站文件更新：${date(s.sourceUpdatedAt||source.sourceUpdatedAt)}</p><p>最近检查：${date(source.lastAttemptAt)} · 最近成功：${date(source.lastSuccessAt)}</p></div>${external(s.methodologyUrl,'查看原榜与方法')}</div>
  <div class="ranking-stats"><div><span>当前来源记录</span><strong>${s.entries.length}</strong></div><div><span>${actualSort==='price'?'最低评测成本':actualSort==='value'?'最高同源性价比':'当前最高指标'}</span><strong>${fmt(actualSort==='price'?head?.taskCost:actualSort==='value'?head?.valueRatio:head?.score)}</strong><small>${h(actualSort==='performance'?s.scoreUnit||'分':actualSort==='price'?'USD/评测任务':'指标 / USD')}</small></div><div><span>有同配置成本</span><strong>${costs.length}</strong></div></div>
  <label class="ranking-metric-label">此来源评测项${select('metric.'+source.id,board.availableMetrics.map(m=>[m.id,m.name]),s.id)}</label>
  <p class="rd-note">${h(s.methodology||'以来源公布的同一评测口径为准。')}${s.questionWindow?' 题目时间窗：'+date(s.questionWindow.from)+' 至 '+date(s.questionWindow.to):''}</p>
  ${board.reason?`<p class="portal-alert">${h(board.reason)} ${link('切换性能排序',{...route,sort:'performance'})}</p>`:''}<div class="ranking-chart-panel" data-chart-for="${h(source.id)}">${renderRankingChart(filtered,{chart,top,selected,sort:actualSort})}</div></div></details>`;
 }).join('');
 const board=getLeaderboardBoard(route,data),snapshot=board?.visibleSnapshot||board?.snapshot,active=board?.source.id;
 const sorted=snapshot?.effectiveSort||sort,tableActive=route.rankingView!=='chart';
 const controls=board?`<div class="ranking-primary-controls">${snapshot&&board.availableMetrics?.length?`<label><span>指标</span> ${select('metric.'+active,board.availableMetrics.map(m=>[m.id,compactMetricName(m)]),snapshot.id).replace('<select ',`<select data-ranking-primary-metric aria-label="评测指标" title="${h(snapshot.metricName)}" `)} </label>`:''}<nav class="ranking-primary-sort" aria-label="排名排序" data-ranking-primary-sort>${rankingSorts.map(([id,label])=>rankingSortLink(label,{...route,source:active,sources:undefined},id,sorted===id,{current:true,ascending:id==='price'||id==='performance'&&snapshot?.higherIsBetter===false})).join('')}</nav></div>`:'';
 const table=`<section id="ranking-primary-table" class="ranking-primary-table" aria-label="当前榜单表格" ${active?'data-source-card="'+h(active)+'"':''}>${board?.reason&&snapshot?`<p class="ranking-results-notice" role="status">${h(board.reason)}</p>`:''}
 ${snapshot?renderRankingTable(snapshot,{selectedIds:c.rankingSelections[active],comparisonIds:c.comparison,top,sort:sorted,route:{...route,source:active,sources:undefined}}):`<p class="ranking-results-empty" role="status">${h(board?.reason||'此来源在当前筛选下暂无数据。')}</p>`}
 ${snapshot?.entries.length?`<footer class="ranking-results-foot"><p>显示前 ${Math.min(snapshot.entries.length,top)} 条，共 ${snapshot.entries.length} 条。${snapshot.entries.length>top&&top<50?link('查看更多模型',{...route,view:'rankings',top:top<20?20:50},'text-button'):''}</p>${button('导出 CSV','ranking-export',`data-source-id="${h(active)}"`,'text-button')}</footer>`:''}</section>`;
 const comparison=await renderRankingComparison(route,c);
 return `<div id="ranking-revision-notice" class="portal-alert" hidden>榜单数据或来源状态已有变化。${button('应用新数据','ranking-reload')}</div>${renderLeaderboardOverview(route,data,{table,tableActive,controls})}${renderAgentModelGraph(matrix,{scope:route.scope==='domestic'?'domestic':'global'})}${renderPurposeRankings(route,purposeData)}${comparison}<details class="ranking-methodology-archive"><summary>评分口径与原始记录（可选）</summary>
 <p class="section-note" data-ranking-sync-status role="status" tabindex="-1">页面自动核对榜单变化；来源详情为本次读取时快照。</p><button type="button" class="text-button" data-action="ranking-check">重新核对榜单状态</button>
 <form id="ranking-filters" class="ranking-filters"><details class="ranking-options"><summary>数据来源与高级筛选（已选 ${data.selectedSourceIds.length} 个来源）</summary><fieldset class="ranking-sources"><legend>数据来源（可同时选择，最多4个）</legend>${data.availableSources.map(source=>`<label class="ranking-source-option"><input type="checkbox" name="sources" value="${h(source.id)}" ${data.selectedSourceIds.includes(source.id)?'checked':''}/><span><b>${h(source.name)}</b><small>${source.accessMode==='manual'?'人工快照，不自动更新':source.status==='stale'?'缓存过期 / 同步失败':'每小时检查原站'}</small></span></label>`).join('')||'<p>暂无已配置的数据来源。</p>'}</fieldset>
 <div class="rd-filter-row"><label>应用场景${select('scenario',[['','不限场景'],...(data.scenarios||[]).map(x=>[x.id,x.name])],route.scenario||'')}</label><label>范围${select('scope',[['global','全球（含国模）'],['domestic','国模']],route.scope||'global')}</label><label>能力维度${select('dimension',dimensions,route.dimension||'all')}</label><label>排序${select('sort',[['performance','性能排行'],['price','价格排行'],['value','性价比排行']],sort)}</label><label>图表${select('chart',[['ranking','排名条形图'],['capability','分项能力雷达图'],['cost','性能—成本散点图']],chart)}</label><label>展示数量${select('top',[[5,'前5名'],[10,'前10名'],[20,'前20名'],[50,'前50名']].map(([v,l])=>[String(v),l]),String(top))}</label><label>搜索模型<input name="q" type="search" value="${h(route.q||'')}" placeholder="名称或机构"/></label><button type="submit" class="secondary-button">应用筛选</button></div></details></form>
 <details class="ranking-sync-note"><summary>同步方式与评分口径</summary><p>自动来源北京时间每小时整点检查，当前页面每60秒检查新数据。更新时间受原站发布、网络与缓存影响；人工归档保留原快照日期。自动来源失败时保留上次成功数据和时间。</p><p>每个来源独立评分。原始分数、百分制、ECI及其置信区间分别保留，跨来源不计算混合总分。</p>${button('重新加载数据','ranking-reload','','secondary-button')}</details>
 <div class="ranking-boards" id="ranking-boards">${sourceCards||empty(data.availableSources.length?'请至少选择一个数据来源。':'当前模块暂无可用评测数据。','')}</div>
 <div class="rd-action-row">${link('按条件选 AI',{view:'models',scope:route.scope==='domestic'?'domestic':'all',capability:['coding','research','frontend','backend','image'].includes(route.dimension)?route.dimension:''},'primary-button')}${button('清除榜单条件','reset')}</div>${sourceFooter({...data.meta,sourceStates:data.meta.sourceStates.filter(s=>data.selectedSourceIds.includes(s.id))})}</details>`;
}
