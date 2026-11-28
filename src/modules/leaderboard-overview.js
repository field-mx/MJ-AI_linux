import {mobileMetricList} from './mobile-data.js';
import {h,link,date,external,button} from './shared-ui.js';
import {canonicalMaker,makerLogo,makerColor,preparePlotPoints,leaderConnections} from './ranking-identity.js';
import {layoutPointLabels} from './ranking-label-layout.js';
import {routeUrl} from './router.js';
const number=v=>Number.isFinite(v)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(v):'暂无数据';
const name=e=>e.sourceModelName||e.modelId||'未命名模型';
const maker=e=>canonicalMaker(e.creatorName);
const valid=e=>Number.isFinite(e.score);
const timestamp=e=>e.releasedAt&&Number.isFinite(Date.parse(e.releasedAt))?Date.parse(e.releasedAt):null;
export function overviewRows(entries,key,top=6){return entries.filter(e=>valid(e)&&Number.isFinite(e[key])&&(key==='score'||e[key]>=0)).sort((a,b)=>(a[key]-b[key])*(key==='taskCost'?1:-1)).slice(0,top);}
export function frontierPoints(entries,mode='cost'){
 const x=e=>mode==='release'?timestamp(e):e.taskCost;
 const sorted=entries.filter(e=>valid(e)&&Number.isFinite(x(e))&&(mode==='release'||x(e)>=0)).sort((a,b)=>x(a)-x(b)||b.score-a.score);
 let best=-Infinity;return sorted.filter(e=>{if(e.score<=best)return false;best=e.score;return true;});
}
function chart(title,body,width,height){return `<svg class="ranking-chart lb-svg" role="img" aria-label="${h(title)}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg"><title>${h(title)}</title>${body}</svg>`;}
function missing(text){return `<div class="lb-no-data"><span aria-hidden="true">—</span><p>${h(text)}</p><small>仅显示当前来源已公布的数据</small></div>`;}
function pointAttrs(e,text){return `tabindex="0" data-model-highlight="${h(e.modelId)}" data-maker="${h(maker(e))}" data-chart-tooltip="${h(text)}" aria-label="${h(text)}"`;}
export function vertical(snapshot,key,color=makerColor){
 const rows=overviewRows(snapshot.entries||[],key),unit=key==='score'?snapshot.scoreUnit||'分':key==='taskCost'?snapshot.taskCostUnit||'USD/评测任务':'token/s';
 if(!rows.length)return missing(key==='outputTokensPerSecond'?'此来源未提供可比的输出速度':key==='taskCost'?'此来源未提供同配置的任务成本':'当前筛选下暂无综合智能成绩');
 const values=rows.map(e=>e[key]),low=Math.min(0,...values),high=Math.max(0,...values),span=high-low||1,y=v=>157-(v-low)/span*125,step=252/rows.length,bar=Math.min(29,step*.62);let body='';
 for(let i=0;i<=3;i++){const v=low+span*i/3,py=y(v);body+=`<path d="M43 ${py}H305" stroke="#e4e8e2" stroke-dasharray="2 4"/><text x="35" y="${py+4}" text-anchor="end">${h(number(v))}</text>`;}
 rows.forEach((e,i)=>{const value=e[key],x=52+i*step,base=y(0),top=Math.min(y(value),base),height=Math.max(1,Math.abs(base-y(value))),text=`${name(e)}：${number(value)} ${unit}；${snapshot.metricName}`;let short=name(e).replace(/ with fallback/g,'').replace(/Claude /g,'').replace(/\s*\((.*?)\)/g,' $1');if(short.length>21)short=short.slice(0,20)+'…';body+=`<g ${pointAttrs(e,text)}><title>${h(text)}</title><rect x="${x}" y="${top}" width="${bar}" height="${height}" rx="3" fill="${color(maker(e))}"/><text class="lb-bar-value" x="${x+bar/2}" y="${value>=0?top-7:top+height+13}" text-anchor="middle">${h(number(value))}</text><g transform="translate(${x+bar/2},178) rotate(-35)">${makerLogo(maker(e))?`<image data-company-logo="${h(maker(e))}" href="${makerLogo(maker(e))}" x="-16" y="-9" width="13" height="13"><title>${h(maker(e))}</title></image>`:''}<text x="${makerLogo(maker(e))?-21:0}" text-anchor="end">${h(short)}</text></g></g>`;});
 return '<div class="desktop-data">'+chart(unit+'排行',body,330,257)+'</div>'+
  mobileMetricList(rows.map(e=>({label:name(e),value:number(e[key])+' '+unit,fraction:(e[key]-low)/span})));
}
const heroCompanies=new Set(['OpenAI','Anthropic','Google']);
const priority=e=>heroCompanies.has(maker(e))||/^(?:Gemini|GPT(?:[-\s]|\d)|Claude)\b/i.test(name(e));
const plotName=e=>{
 const config=e.configurationLabel?.trim();
 return config&&!name(e).toLowerCase().includes(config.toLowerCase())?name(e)+' · '+config:name(e);
};
const pointDetailAttrs=(snapshot,ids)=>`data-action="ranking-point-details" data-point-source="${h(snapshot.sourceId)}" data-point-snapshot="${h(snapshot.id)}" data-point-ids="${h(JSON.stringify(ids))}"`;

function scatterPlot(snapshot,mode,points,bounds,{mobile=false,color=makerColor}={}){
 const {minX,maxX,bottom,ceiling}=bounds;
 const named=points.filter(priority),priorityGroups=new Map();
 for(const p of named){const key=p.xValue+':'+p.score;if(!priorityGroups.has(key))priorityGroups.set(key,[]);priorityGroups.get(key).push(p);}
 const numbered=mobile&&named.length>3;
 const width=mobile?320:1040,height=Math.max(mobile?295:475,priorityGroups.size*19+75);
 const left=mobile?40:62,top=25,right=width-(mobile?52:68),floor=height-47;
 const x=v=>left+(v-minX)/(maxX-minX||1)*(right-left),y=v=>floor-(v-bottom)/(ceiling-bottom||1)*(floor-top);
 const anchored=points.map(p=>({...p,sourceModelName:plotName(p),radius:mobile?5:6,px:x(p.xValue),py:y(p.score)}));
 const grouped=new Map();
 for(const row of anchored){const key=row.xValue+':'+row.score;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row);}
 const labelPositions=numbered?new Map():layoutPointLabels(anchored.filter(priority),{left:left+3,right:width-12,top:12,bottom:floor-3},{
  maxLabels:named.length,maxWidth:mobile?116:215,obstacles:anchored
 });
 const rail=[];
 let i=0;
 for(const group of priorityGroups.values()){
  const skipped=group.filter(row=>!labelPositions.has(row.modelId));
  if(skipped.length){
   const index=++i,first=skipped[0];
   rail.push({index,px:x(first.xValue),py:y(first.score),items:skipped,pointIds:first.overlapIds});
  }
 }
 rail.sort((a,b)=>a.py-b.py||a.index-b.index);
 // Stable labels slide along the rail; the plotted coordinates never move.
 for(let i=0;i<rail.length;i++)rail[i].y=Math.max(rail[i].py,i?rail[i-1].y+18:17);
 if(rail.length)for(let i=rail.length-1;i>=0;i--)rail[i].y=Math.min(rail[i].y,i===rail.length-1?floor-5:rail[i+1].y-18);
 let body='';
 const ticks=mobile?3:5;
 for(let i=0;i<ticks;i++){
  const portion=i/(ticks-1),xv=minX+(maxX-minX)*portion,yv=bottom+(ceiling-bottom)*portion,px=x(xv),py=y(yv);
  const xLabel=mode==='release'?new Date(xv).toISOString().slice(0,7):number(xv);
  // Avoid identical labels for points that fall in the same month.
  const prev=i&&mode==='release'?new Date(minX+(maxX-minX)*(i-1)/(ticks-1)).toISOString().slice(0,7):null;
  body+=`<path class="lb-scatter-grid" d="M${px} ${top}V${floor} M${left} ${py}H${right}" /><text class="lb-scatter-axis" x="${left-7}" y="${py+4}" text-anchor="end">${h(number(yv))}</text>${(maxX!==minX&&prev!==xLabel)||i===0?`<text class="lb-scatter-axis" x="${px}" y="${floor+19}" text-anchor="middle">${h(xLabel)}</text>`:''}`;
 }
 let leaderDraw='';
 for(const company of leaderConnections(points))leaderDraw+=`<polyline data-company-line data-line-maker="${h(company.maker)}" data-connected-models="${h(company.points.map(e=>e.modelId).join(','))}" points="${company.points.map(e=>x(e.xValue)+','+y(e.score)).join(' ')}" fill="none" stroke="${color(company.maker)}" stroke-width="2" stroke-opacity=".55" vector-effect="non-scaling-stroke"><title>${h(company.maker)} · ${company.points.length} 个模型</title></polyline>`;
 body+=leaderDraw;
 const describe=e=>`${plotName(e)} · ${maker(e)}：${number(e.score)} ${snapshot.scoreUnit||'分'}；${mode==='release'?'发布于 '+new Date(e.xValue).toISOString().slice(0,10):'任务成本 '+number(e.taskCost)+' '+(snapshot.taskCostUnit||'USD/评测任务')}${e.overlapIds.length>1?'；重合 '+e.overlapIds.length+' 个模型':''}`;
 // Draw related rings once, then make a single focusable action per exact coordinate.
 for(const items of grouped.values()){
  const [e]=items;
  const px=e.px,py=e.py,col=color(maker(e));
  body+=`<g ${pointAttrs(e,describe(e))} role="button" ${pointDetailAttrs(snapshot,e.overlapIds)} data-scatter-dot data-point-rank="${e.position}" data-overlap-count="${items.length}" data-point-x="${px}" data-point-y="${py}"><title>${h(describe(e))}</title>
  <circle class="lb-scatter-hit" cx="${px}" cy="${py}" r="${mobile?14:11}" fill="transparent"/>${items.length>1?`<circle class="lb-scatter-ring" cx="${px}" cy="${py}" r="${mobile?7:9}" fill="none" stroke="${col}" stroke-width="1.5"/>`:''}
  <circle class="lb-scatter-mark" cx="${px}" cy="${py}" r="${mobile?4:5}" fill="${col}" stroke="white" stroke-width="1.2" />${items.map(p=>{
   const label=labelPositions.get(p.modelId);if(!label)return'';
   return `<path class="lb-label-guide" d="M${px} ${py}L${label.guideX} ${label.guideY}" fill="none" stroke="${color(maker(p))}" /><text class="lb-point-name" data-point-label="${h(p.modelId)}" x="${label.left}" y="${label.top+12}" aria-label="${h(plotName(p))}">${label.lines.map((line,i)=>`<tspan x="${label.left}" dy="${i?15:0}">${h(line)}</tspan>`).join('')}</text>`;
  }).join('')}</g>`;
 }
 const railX=right+(mobile?31:39);
 for(const a of rail){
  const c=color(maker(a.items[0]));
  body+=`<g role="button" tabindex="0" class="lb-scatter-index" ${pointDetailAttrs(snapshot,a.pointIds)} aria-label="${h(a.index+' · '+a.items.map(plotName).join('、'))}">
   <path class="lb-label-guide" d="M${a.px} ${a.py}L${railX-9} ${a.y}" fill="none" stroke="${c}"/><circle cx="${railX}" cy="${a.y}" r="10" fill="#fff" stroke="${c}"/><text x="${railX}" y="${a.y+4}" text-anchor="middle">${a.index}</text></g>`;
 }
 body+=`<text class="lb-scatter-axis" x="${(left+right)/2}" y="${height-7}" text-anchor="middle">${mode==='release'?'模型发布日期':h(snapshot.taskCostUnit||'USD/评测任务')}</text>`;
 const list=rail.length?`<ul class="lb-scatter-key" aria-label="御三家模型编号">${[...rail].sort((a,b)=>a.index-b.index).map(a=>`<li><button type="button" ${pointDetailAttrs(snapshot,a.pointIds)}><span class="lb-scatter-key-number">${a.index}</span><span>${a.items.map(p=>`<span data-point-label="${h(p.modelId)}">${h(plotName(p))}</span>`).join('')}</span></button></li>`).join('')}</ul>`:'';
 return `<div class="lb-scatter-variant ${mobile?'mobile-data':'desktop-data'}"><svg class="ranking-chart lb-scatter-svg" data-ranking-scatter role="group" aria-label="${h(snapshot.metricName)}与${mode==='release'?'发布时间':'任务成本'}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${body}</svg>${list}</div>`;
}

export function landscape(snapshot,mode,color=makerColor){
 const entries=snapshot.entries||[],eligible=entries.filter(e=>Number.isFinite(e.score)&&(mode==='release'?Number.isFinite(timestamp(e)):Number.isFinite(e.taskCost)&&e.taskCost>=0));
 const points=preparePlotPoints(eligible.slice(0,60),mode);
 if(!points.length)return missing(mode==='release'?'此来源未提供可比的模型发布日期':'暂无同配置成本数据，可以切换「发布时间」查看。');
 const xs=points.map(p=>p.xValue),ys=points.map(e=>e.score),minX=mode==='release'?Math.min(...xs):0,maxX=Math.max(...xs);
 const minY=Math.min(...ys),maxY=Math.max(...ys),pad=Math.max((maxY-minY)*.16,1),range=snapshot.scoreRange||(snapshot.scoreUnit==='%'?[0,100]:null);
 const bottom=range?Math.max(range[0],minY-pad):minY-pad,ceiling=range?Math.min(range[1],maxY+pad):maxY+pad,bounds={minX,maxX,bottom,ceiling};
 return `<div class="lb-responsive-scatter"><p class="lb-scatter-metric">${h(snapshot.metricName)}（${h(snapshot.scoreUnit||'分')}）</p>
  ${scatterPlot(snapshot,mode,points,bounds,{color})}${scatterPlot(snapshot,mode,points,bounds,{mobile:true,color})}
  <p class="lb-chart-note">${eligible.length>points.length?`按当前排序显示前 ${points.length} 个可绘制模型，共 ${eligible.length} 个；可用搜索缩小范围`:`${points.length} 个有效模型`}${entries.length>eligible.length?`；另有 ${entries.length-eligible.length} 个缺少成绩、${mode==='release'?'发布日期':'任务成本'}或可比数据，未绘制`:''}。点击圆点看详情，重合点一次列出全部模型。</p>
  <details class="lb-scatter-model-index"><summary>按名称查看图中模型</summary><ul>${points.map(p=>`<li><button type="button" ${pointDetailAttrs(snapshot,p.overlapIds)}>${h(plotName(p))}<span>${h(number(p.score)+' '+(snapshot.scoreUnit||'分'))}</span></button></li>`).join('')}</ul></details></div>`;
}
export function getLeaderboardBoard(route,data){
 return data.boards.find(b=>b.source.id===route.source)||data.boards.find(b=>b.source.id==='aa-public-page'&&b.snapshot)||data.boards.find(b=>b.source.id==='aa-public-snapshot'&&b.snapshot)||data.boards.find(b=>b.source.id===data.activeSourceId)||data.boards.find(b=>b.snapshot);
}
export function renderLeaderboardOverview(route,data,{table='',tableActive=true,controls=''}={}){
 const board=getLeaderboardBoard(route,data);
 const source=board?.source,snapshot=board?.visibleSnapshot||board?.snapshot,entries=snapshot?.entries||[];
 const color=makerColor;
 const mode=['cost','release'].includes(route.plot)?route.plot:entries.some(e=>Number.isFinite(e.taskCost)&&e.taskCost>=0)?'cost':'release';
 const dimension=snapshot?.dimension||route.dimension||'overall',dimensionName=({overall:'综合智能',coding:'编程能力',research:'科研能力',reasoning:'推理能力',data_analysis:'数据分析',agentic:'智能体能力',browser:'浏览器操作',design:'设计能力',image:'绘图能力'})[dimension]||'综合智能';
 const manual=source?.accessMode==='manual',recordDate=snapshot?.sourceUpdatedAt||snapshot?.publishedAt||snapshot?.fetchedAt;
 const sourceName=source?.name||'暂无可用来源',unit=snapshot?.scoreUnit||'分';
 const stale=!manual&&source?.status==='stale';
 const coverage=manual?'公开快照 · 节选，非完整榜单':stale?'同步暂不可用，显示上次有效数据':source?.accessMode==='public_page'?'原站公开展示模型 · 非完整全集':'公开评测数据';
 const recordNote=`<p${stale?' class="lb-source-status"':''}><span class="mobile-secondary-copy">${entries.length} 条当前范围记录 · </span>${h(coverage)}<span class="mobile-secondary-copy"> · ${date(recordDate)}</span></p>`;
 const panel=(id,title,subtitle,body)=>`<section class="lb-panel" data-overview-panel="${id}"><header><span class="lb-panel-dot" aria-hidden="true"></span><div><h3>${title}</h3><p>${h(subtitle)}</p></div></header>${body}<footer>${h(sourceName)} · ${date(recordDate)}</footer></section>`;
 const plot=`<div id="ranking-primary-chart" data-ranking-primary-chart>
 <section class="lb-panel leaderboard-feature" data-overview-panel="landscape"><header><div><h3>${mode==='release'?'AI 能力的发展轨迹':'智能与成本，怎样取得平衡？'}</h3><p>每个点是一条评测记录，悬停、聚焦或点击可查看模型</p></div><nav class="lb-view-tabs" aria-label="综合图横轴">${[['cost','成本与能力'],['release','发布时间']].map(([plot,label])=>`<a data-route data-ranking-axis="${plot}" href="${h(routeUrl({...route,view:'rankings',rankingView:'chart',plot}))}"${plot===mode?' class="is-active" aria-current="page"':''}>${label}</a>`).join('')}</nav></header>${snapshot?landscape(snapshot,mode,color):missing(board?.reason||'当前来源暂无此能力的可比评测数据')}<footer>${h(sourceName)} · ${date(recordDate)} · 不同来源各自计分，不混合排名</footer></section>
 <div class="lb-small-charts">${panel('intelligence',dimension==='overall'?'智能':'能力得分',unit+' · 越高越好',snapshot?vertical(snapshot,'score',color):missing('当前来源暂无可比智能数据'))}${panel('speed','输出速度','token/s · 越高越快',snapshot?vertical(snapshot,'outputTokensPerSecond',color):missing('当前来源未提供输出速度'))}${panel('cost','每任务成本',(snapshot?.taskCostUnit||'USD/评测任务')+' · 越低越省',snapshot?vertical(snapshot,'taskCost',color):missing('当前来源未提供任务成本'))}</div></div>`;
 return `<header class="leaderboard-hero"><div><p class="portal-kicker">觅解 AI · 看排名，也看适不适合你</p><h1>哪些AI好用？</h1><p>看懂智能、速度与成本，为你的想法找到合适的 AI。</p></div><div class="lb-hero-actions">${link('按需求筛选模型',{view:'models'},'secondary-button')}${button('快捷操作','quick-toggle','aria-expanded="false" aria-controls="floating-actions"','secondary-button lb-mobile-quick')}</div></header>
 <section class="leaderboard-overview" data-overview-source="${h(source?.id||'')}"><form id="leaderboard-filters" class="lb-toolbar"><div class="lb-scope" role="group" aria-label="排名范围">${[['global','全球所有模型'],['domestic','国模']].map(([value,label])=>`<button type="button" data-action="leaderboard-scope" data-scope="${value}" aria-pressed="${(route.scope||'global')===value}">${label}</button>`).join('')}</div><label>数据来源<select name="source">${data.availableSources.map(s=>`<option value="${h(s.id)}" ${s.id===source?.id?'selected':''}>${h(s.name)}</option>`).join('')}</select></label><label class="lb-search"><span class="sr-only">搜索榜单模型</span><input type="search" name="q" value="${h(route.q||'')}" placeholder="搜索模型或厂商"/></label><button class="secondary-button" type="submit">搜索</button></form>
 <p class="lb-update-status">${manual?'人工快照 · 归档日期：'+date(recordDate):'北京时间每小时整点检查原站 · 最近检查：'+date(source?.lastAttemptAt)+' · 最近成功：'+date(source?.lastSuccessAt)}</p><div class="lb-section-title"><div><h2>${h(dimensionName)}排名</h2>${recordNote}</div>${source?external(source.homepageUrl,'查看数据原站'):''}</div>
 ${controls}<nav class="ranking-display-tabs" aria-label="榜单查看方式">${[['table','表格'],['chart','图表']].map(([id,label])=>`<a data-route data-ranking-view="${id}" href="${h(routeUrl({...route,view:'rankings',rankingView:id==='table'?undefined:'chart'}))}"${(tableActive?'table':'chart')===id?' aria-current="page"':''}>${label}</a>`).join('')}</nav>
 <div data-ranking-results-view="table"${tableActive?'':' hidden'}>${table}</div>
 <div data-ranking-results-view="chart"${tableActive?' hidden':''}>${tableActive?`<template data-ranking-chart-template>${plot}</template>`:plot}</div></section>`;
}
