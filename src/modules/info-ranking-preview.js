import {h,date} from './shared-ui.js';
import {routeUrl} from './router.js';
import {infoRankingEntry} from './info-ranking-context.js';
import {canonicalMaker,makerColor,preparePlotPoints,leaderConnections} from './ranking-identity.js';
import {layoutPointLabels} from './ranking-label-layout.js';
import {modelBaseName,renderModelPerformance} from './info-model-performance.js';

import {formatRankingValue} from './ranking-format.js';
const originalName=entry=>entry.sourceModelName||entry.modelId;
const company=entry=>canonicalMaker(entry.creatorName);
const empty=text=>`<p class="info-ranking-empty">${h(text)}</p>`;
export async function loadInfoRankings(get){
 try{
  const data=await get('/api/public/rankings',{dashboard:'1',dimension:'overall',scope:'global'});
  return Array.isArray(data?.boards)?data:{boards:[],unavailable:true};
 }catch(error){if(error.name==='AbortError')throw error;return {boards:[],unavailable:true};}
}
function selectedBoard(data){
 const boards=(data?.boards||[]).filter(board=>board.snapshot?.entries?.some(entry=>Number.isFinite(entry.score)));
 return boards.find(board=>board.source.id==='aa-public-page')||boards.find(board=>board.source.id==='aa-public-snapshot')||boards.find(board=>board.source.id===data.activeSourceId)||boards[0];
}
const plotMode=snapshot=>snapshot?.entries.some(entry=>Number.isFinite(entry.score)&&Number.isFinite(entry.taskCost)&&entry.taskCost>=0)?'cost':'release';

function numericTicks(min,max,intervals){
 const target=(max-min)/intervals;
 const magnitude=10**Math.floor(Math.log10(target));
 const step=[1,2,2.5,5,10].find(factor=>factor>=target/magnitude)*magnitude;
 const start=Math.floor(min/step),end=Math.ceil(max/step);
 return Array.from({length:end-start+1},(_,i)=>(start+i)*step);
}

function lineChart(snapshot,mode,width=540,height=350,measureText){
 const points=preparePlotPoints(snapshot.entries,mode).slice(0,18);
 if(!points.length)return empty('当前来源未提供可比的日期或成本，点击查看完整榜单。');
 const release=mode==='release',compact=width<360;
 const values=points.map(point=>point.xValue),scores=points.map(point=>point.score);
 const minX=Math.min(...values),maxX=Math.max(...values);
 const span=Math.max(maxX-minX,7*86400000),dateStart=(minX+maxX-span)/2;
 const intervals=compact&&release?2:width<520?3:4;
 const showDay=release&&span/intervals<32*86400000,dateGutter=showDay?44:37;
 const xTicks=release?Array.from({length:intervals+1},(_,i)=>dateStart+span*i/intervals):numericTicks(0,maxX||1,intervals);
 const yTicks=numericTicks(Math.min(...scores)-3,Math.max(...scores)+3,4);
 const scoreUnit=snapshot.scoreUnit||'分',costUnit=snapshot.taskCostUnit||'USD/评测任务';
 const axisCost=costUnit.replace('Intelligence Index任务','评测任务');
 const left=Math.max(release?dateGutter:36,...scores.map(score=>formatRankingValue(score).length*7+16),...yTicks.map(tick=>formatRankingValue(tick).length*8+10));
 const right=width-(release?dateGutter:25),top=36,bottom=height-53;
 const x=value=>left+(value-xTicks[0])/(xTicks.at(-1)-xTicks[0])*(right-left);
 const y=value=>bottom-(value-yTicks[0])/(yTicks.at(-1)-yTicks[0])*(bottom-top);
 const xText=value=>release?new Date(value).toISOString().slice(0,showDay?10:7):formatRankingValue(value);
 let body=`<text class="info-preview-axis-title" x="${left}" y="17">综合能力（${h(scoreUnit)}）</text>`;
 for(const tick of yTicks){
  const py=y(tick);
  body+=`<path class="info-preview-gridline" d="M${left} ${py}H${right}"/><text class="info-preview-tick" x="${left-8}" y="${py+4}" text-anchor="end">${h(formatRankingValue(tick))}</text>`;
 }
 for(const tick of xTicks){
  const px=x(tick);
  body+=`<path class="info-preview-gridline" d="M${px} ${top}V${bottom}"/><text class="info-preview-tick" x="${px}" y="${bottom+21}" text-anchor="middle">${h(xText(tick))}</text>`;
 }
 body+=`<path class="info-preview-axes" d="M${left} ${top}V${bottom}H${right}"/><text class="info-preview-axis-title" x="${(left+right)/2}" y="${height-8}" text-anchor="middle">${release?'模型发布日期':`评测成本（${h(axisCost)}）`}</text>`;
 const positioned=points.map(point=>({...point,px:x(point.xValue),py:y(point.score)}));
 const labelPoints=positioned.map(point=>({...point,sourceModelName:modelBaseName(point)}));
 const labels=layoutPointLabels(labelPoints,{left:left+4,right:width-9,top:top-6,bottom:bottom-5},
  {requireAll:true,leaderThreshold:14,maxWidth:compact?132:155,fontSize:10.5,lineHeight:13,measureText});
 for(const group of leaderConnections(points))body+=`<polyline data-company-line data-line-maker="${h(group.maker)}" points="${group.points.map(point=>x(point.xValue)+','+y(point.score)).join(' ')}" stroke="${makerColor(group.maker)}" stroke-width="2.5" fill="none" stroke-opacity=".8"/>`;
 const pointAttrs=point=>{
  const {modelId,px,py,score,xValue,overlapIds}=point;
  const yLabel=formatRankingValue(score);
  const xLabel=release?new Date(xValue).toISOString().slice(0,10):(/USD|\$/i.test(costUnit)?'$':'')+formatRankingValue(xValue);
  const detail=release?'发布日期 '+xLabel:'任务成本 '+formatRankingValue(xValue)+' '+axisCost;
  const description=originalName(point)+'\n'+company(point)+' · 综合能力 '+yLabel+' '+scoreUnit+'\n'+detail+(overlapIds.length>1?' · 重合 '+overlapIds.length+' 个模型':'');
  return `role="button" tabindex="0" aria-label="${h(description)}" data-model-highlight="${h(modelId)}" data-maker="${h(company(point))}"
   data-point-x="${px}" data-point-y="${py}" data-x-label="${h(xLabel)}" data-y-label="${h(yLabel)}" data-chart-tooltip="${h(description)}"
   data-action="ranking-point-details" data-point-source="${h(snapshot.sourceId)}" data-point-snapshot="${h(snapshot.id)}" data-point-ids="${h(JSON.stringify(overlapIds))}"`;
 };
 body+=`<g class="info-preview-crosshair" data-crosshair hidden aria-hidden="true">
  <line data-crosshair-y x1="${left}"/><line data-crosshair-x y1="${bottom}"/>
  <g><rect height="20" rx="7"/><text data-y-badge text-anchor="middle" dominant-baseline="central"></text></g>
  <g><rect height="20" rx="7"/><text data-x-badge text-anchor="middle" dominant-baseline="central"></text></g>
 </g>`;
 // preparePlotPoints groups identical coordinates before the preview limit.
 for(const point of positioned){
  if(point.overlapIndex)continue;
  const {px,py,overlapIds}=point,color=makerColor(company(point));
  body+=`<g data-scatter-dot ${pointAttrs(point)}>
   <circle class="lb-scatter-hit" cx="${px}" cy="${py}" r="14" fill="transparent"/>
   ${overlapIds.length>1?`<circle class="lb-scatter-ring" cx="${px}" cy="${py}" r="9" fill="none" stroke="${color}" stroke-width="1.5"/>`:''}
   <circle class="lb-scatter-mark" cx="${px}" cy="${py}" r="5" fill="${color}" stroke-width="1.5"/>
  </g>`;
 }
 for(const point of positioned){
  const label=labels.get(point.modelId);if(!label)continue;
  const id=h(point.modelId);
  if(label.needsLeader)body+=`<path class="lb-label-guide" data-model-highlight="${id}" d="M${point.px} ${point.py}L${label.guideX} ${label.guideY}" fill="none" stroke="${makerColor(company(point))}" stroke-opacity=".5"/>`;
  body+=`<g class="lb-point-label-group" data-point-label-wrap="${id}" ${pointAttrs(point)}><text class="info-preview-point-label" data-point-label="${id}" text-anchor="${label.align}" x="${label.textX}" y="${label.top+11}">${label.lines.map((line,i)=>`<tspan x="${label.textX}" dy="${i?13:0}">${h(line)}</tspan>`).join('')}</text></g>`;
 }
 return `<svg class="info-preview-scatter-svg" data-ranking-scatter data-plot-left="${left}" data-plot-right="${right}" data-plot-top="${top}" data-plot-bottom="${bottom}" viewBox="0 0 ${width} ${height}" role="group" aria-label="综合能力${release?'发展':'与成本'}折线图"><desc>${h(snapshot.metricName)} · 当前来源成绩领先的 ${points.length} 个有效模型，按公司连线</desc>${body}</svg>`;
}

export function observeInfoRankingChart(preview,data,reset){
 const graphic=preview?.querySelector('.info-ranking-graphic');
 const doc=preview?.ownerDocument,view=doc?.defaultView;
 if(!graphic?.querySelector('svg')||!view?.ResizeObserver)return;
 const snapshot=selectedBoard(data).snapshot,mode=plotMode(snapshot);
 const context=doc.createElement('canvas').getContext('2d');
 const observer=new view.ResizeObserver(([{contentRect}])=>{
  const width=Math.round(contentRect.width),height=Math.round(contentRect.height);
  if(width<=0||height<=0)return;
  const textStyle=view.getComputedStyle(graphic.querySelector('.info-preview-point-label')||graphic.querySelector('svg'));
  if(context)context.font=`${textStyle.fontWeight} ${textStyle.fontSize} ${textStyle.fontFamily}`;
  const measureText=context?text=>Math.ceil(context.measureText(text).width)+2:undefined;
  reset?.();
  graphic.innerHTML=lineChart(snapshot,mode,width,height,measureText);
 });
 observer.observe(graphic);
 return observer;
}
export function renderInfoRankingPreview(data,route={},performanceGroup){
 const board=selectedBoard(data),snapshot=board?.snapshot,source=board?.source;
 const mode=plotMode(snapshot);
 const target={...infoRankingEntry(route),...(source?{source:source.id,plot:mode,scope:'global',dimension:'overall'}:{})};
 const href=h(routeUrl(target)),updated=snapshot?.sourceUpdatedAt||snapshot?.publishedAt||snapshot?.fetchedAt;
 const sourceNote=source
  ? `<p class="mobile-secondary-copy">${h(source.name)}${updated?' · '+date(updated):''}</p>`
  : '<p>榜单暂未读取，资讯仍可正常浏览</p>';
 const plotTitle=mode==='release'?'AI能力的发展轨迹':'智能与成本';
 const plot=snapshot?lineChart(snapshot,mode):empty('暂无可用评测数据，可进入完整榜单选择来源。');
 return `<section class="info-ranking-preview" aria-label="AI榜单速览">
  <header class="info-ranking-heading"><div><h2>AI榜单</h2>${sourceNote}</div><a data-route href="${href}" class="info-ranking-full">查看完整榜单 ↗</a></header>
  <div class="info-ranking-charts">
   <article class="info-ranking-panel" data-info-ranking-chart="landscape">
    <a data-route data-info-ranking-entry class="info-ranking-panel-head" href="${href}" aria-label="${h(plotTitle)}，打开完整AI榜单"><h3>${h(plotTitle)}<span aria-hidden="true">↗</span></h3></a>
    <div class="info-ranking-graphic">${plot}</div>
   </article>
   ${renderModelPerformance(data,performanceGroup)}
  </div>
 </section>`;
}
