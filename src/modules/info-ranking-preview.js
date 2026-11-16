import {h,date} from './shared-ui.js';
import {routeUrl} from './router.js';
import {infoRankingEntry} from './info-ranking-context.js';
import {canonicalMaker,makerColor,makerLogo,preparePlotPoints,leaderConnections} from './ranking-identity.js';
import {layoutPointLabels} from './ranking-label-layout.js';

const number=value=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1}).format(value);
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
function lineChart(snapshot,mode){
 const points=preparePlotPoints(snapshot.entries,mode).slice(0,18);
 if(!points.length)return empty('当前来源未提供可比的日期或成本，点击查看完整榜单。');
 const values=points.map(point=>point.xValue),scores=points.map(point=>point.score);
 const minX=mode==='release'?Math.min(...values):0,maxX=Math.max(...values),low=Math.min(...scores)-3,high=Math.max(...scores)+3;
 const x=value=>58+(value-minX)/(maxX-minX||1)*660,y=value=>290-(value-low)/(high-low||1)*250;
 let body='';
 for(let i=0;i<=4;i++){
  const xv=minX+(maxX-minX)*i/4,yv=low+(high-low)*i/4,px=x(xv),py=y(yv);
  const label=mode==='release'?new Date(xv).toISOString().slice(0,7):number(xv);
  body+=`<path d="M58 ${py}H718 M${px} 35V290" stroke="#e1e6df" stroke-dasharray="3 5"/><text x="48" y="${py+5}" text-anchor="end">${h(number(yv))}</text><text x="${px}" y="320" text-anchor="middle">${h(label)}</text>`;
 }
 const labels=layoutPointLabels(points.map(point=>({...point,px:x(point.xValue),py:y(point.score)})),{left:60,right:886,top:24,bottom:286});
 for(const group of leaderConnections(points))body+=`<polyline data-company-line data-line-maker="${h(group.maker)}" points="${group.points.map(point=>x(point.xValue)+','+y(point.score)).join(' ')}" stroke="${makerColor(group.maker)}" stroke-width="2.5" fill="none" stroke-opacity=".72"/>`;
 for(const point of [...points].reverse()){
  const label=labels.get(point.modelId),color=makerColor(company(point)),title=originalName(point)+' · '+number(point.score)+' '+(snapshot.scoreUnit||'分');
  body+=`<g><title>${h(title)}</title><circle cx="${x(point.xValue)}" cy="${y(point.score)}" r="${point.radius}" fill="${color}" fill-opacity="${point.opacity}" stroke="white" stroke-width="1.5"/><path d="M${x(point.xValue)} ${y(point.score)}L${label.guideX} ${label.guideY}" fill="none" stroke="${color}" stroke-opacity=".35"/><text class="info-preview-point-label" data-point-label="${h(point.modelId)}" x="${label.left}" y="${label.top+12}">${label.lines.map((line,i)=>`<tspan x="${label.left}" dy="${i?15:0}">${h(line)}</tspan>`).join('')}</text></g>`;
 }
 body+=`<text x="58" y="18">${h(snapshot.metricName)}（${h(snapshot.scoreUnit||'分')}）</text><text x="390" y="350" text-anchor="middle">${mode==='release'?'模型发布日期':h(snapshot.taskCostUnit||'USD/评测任务')+' · 越往左成本越低'}</text>`;
 return `<svg viewBox="0 0 900 365" role="img" aria-label="综合能力${mode==='release'?'发展':'与成本'}折线图"><title>当前来源成绩领先的 ${points.length} 个有效模型，前三家公司分别连接其模型</title>${body}</svg>`;
}
function barChart(snapshot){
 const rows=snapshot.entries.filter(entry=>Number.isFinite(entry.score)).sort((a,b)=>b.score-a.score).slice(0,8);
 if(!rows.length)return empty('当前来源暂无综合智能成绩。');
 const low=Math.min(0,...rows.map(entry=>entry.score)),high=Math.max(0,...rows.map(entry=>entry.score)),y=value=>240-(value-low)/(high-low||1)*190,step=350/rows.length;
 let body='';
 for(let i=0;i<=3;i++){const value=low+(high-low)*i/3,py=y(value);body+=`<path d="M40 ${py}H410" stroke="#e1e6df" stroke-dasharray="3 5"/><text x="33" y="${py+5}" text-anchor="end">${h(number(value))}</text>`;}
 rows.forEach((entry,i)=>{
  const cx=65+i*step,width=step*.62,base=y(0),top=Math.min(base,y(entry.score)),height=Math.max(1,Math.abs(base-y(entry.score))),logo=makerLogo(company(entry));
  const name=originalName(entry),label=name.replace(/\s*\([^)]*\)/g,'').replace(/^Claude\s+/,'').trim(),short=label.length>14?label.slice(0,13)+'…':label;
  body+=`<g><title>${h(name)} · ${h(company(entry))} · ${number(entry.score)} ${h(snapshot.scoreUnit||'分')}</title><rect x="${cx-width/2}" y="${top}" width="${width}" height="${height}" rx="3" fill="${makerColor(company(entry))}"/><text class="info-preview-bar-value" x="${cx}" y="${top-8}" text-anchor="middle">${number(entry.score)}</text>${logo?`<image data-company-logo="${h(company(entry))}" href="${h(logo)}" x="${cx-8}" y="251" width="16" height="16"/>`:''}<g transform="translate(${cx},280) rotate(-55)"><text text-anchor="end">${h(short)}</text></g></g>`;
 });
 return `<svg viewBox="0 0 440 390" role="img" aria-label="综合智能排名柱状图"><title>同一来源综合智能前八个模型</title>${body}</svg>`;
}
export function renderInfoRankingPreview(data,route={}){
 const board=selectedBoard(data),snapshot=board?.snapshot,source=board?.source;
 const mode=snapshot?.entries.some(entry=>Number.isFinite(entry.taskCost)&&entry.taskCost>=0)?'cost':'release';
 const target={...infoRankingEntry(route),...(source?{source:source.id,plot:mode,scope:'global',dimension:'overall'}:{})};
 const href=h(routeUrl(target)),updated=snapshot?.sourceUpdatedAt||snapshot?.publishedAt||snapshot?.fetchedAt;
 const status=source?.accessMode==='manual'?'公开快照':source?.status==='stale'?'上次有效数据':'来源公开数据';
 const panel=(kind,title,body)=>`<a data-route data-info-ranking-entry data-info-ranking-chart="${kind}" class="info-ranking-panel" href="${href}" aria-label="${title}，打开完整AI榜单"><h3>${title}<span aria-hidden="true">↗</span></h3><div class="info-ranking-graphic">${body}</div></a>`;
 return `<section class="info-ranking-preview" aria-label="AI榜单速览"><header class="info-ranking-heading"><div><h2>AI榜单</h2><p>${source?h(source.name)+' · '+h(status)+' · '+date(updated):'榜单暂未读取，资讯仍可正常浏览'}</p></div><a data-route href="${href}" class="info-ranking-full">查看完整榜单 ↗</a></header><div class="info-ranking-charts">${panel('landscape',mode==='release'?'AI能力的发展轨迹':'智能与成本',snapshot?lineChart(snapshot,mode):empty('暂无可用评测数据，可进入完整榜单选择来源。'))}${panel('bars','综合智能排名',snapshot?barChart(snapshot):empty('暂无可用排名。'))}</div><p class="info-ranking-footnote">两图使用同一来源、同一全球范围；折线图展示成绩领先的最多18个有效模型，柱状图展示前8名。完整模型、国模和来源切换请点击图表。</p></section>`;
}
