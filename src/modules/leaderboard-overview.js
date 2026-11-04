import {h,link,date,external,button} from './shared-ui.js';
import {canonicalMaker,makerLogo,makerColor,preparePlotPoints,leaderConnections} from './ranking-identity.js';
import {layoutPointLabels} from './ranking-label-layout.js';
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
 return chart(unit+'排行',body,330,257);
}
export function landscape(snapshot,mode,color=makerColor){
 const entries=snapshot.entries||[],xValue=e=>mode==='release'?timestamp(e):e.taskCost;
 const points=preparePlotPoints(entries,mode);
 if(!points.length)return missing(mode==='release'?'此来源未提供可比的模型发布日期':'暂无同配置成本数据，当前来源未提供此指标，可切换“发布时间”查看');
 const xs=points.map(xValue),ys=points.map(e=>e.score),minX=mode==='release'?Math.min(...xs):0,maxX=Math.max(...xs),xSpan=maxX-minX||1;
 const minY=Math.min(...ys),maxY=Math.max(...ys),pad=Math.max((maxY-minY)*.16,1),range=snapshot.scoreRange||(snapshot.scoreUnit==='%'?[0,100]:null),bottom=range?Math.max(range[0],minY-pad):minY-pad,ceiling=range?Math.min(range[1],maxY+pad):maxY+pad,span=ceiling-bottom||1;
 const height=Math.max(530,points.length*23+140),plotBottom=height-65,plotRight=1140;
 const x=v=>80+(v-minX)/xSpan*(plotRight-80),y=v=>plotBottom-(v-bottom)/span*(plotBottom-42);let body='';
 for(let i=0;i<=4;i++){const xv=minX+xSpan*i/4,yv=bottom+span*i/4,px=x(xv),py=y(yv),xlabel=mode==='release'?new Date(xv).toISOString().slice(0,7):number(xv);body+=`<path d="M${px} 35V${plotBottom} M80 ${py}H${plotRight}" stroke="#e3e8e0" stroke-dasharray="3 5" fill="none"/><text x="${px}" y="${plotBottom+25}" text-anchor="middle">${h(xlabel)}</text><text x="65" y="${py+4}" text-anchor="end">${h(number(yv))}</text>`;}
 const labelPositions=layoutPointLabels(points.map(e=>({...e,px:x(e.xValue),py:y(e.score)})),{left:78,right:1370,top:28,bottom:plotBottom-8});
 const groups=[...new Set(points.map(maker))];
 const leaders=leaderConnections(points);
 for(const company of leaders)body+=`<polyline data-company-line data-line-maker="${h(company.maker)}" data-connected-models="${h(company.points.map(e=>e.modelId).join(','))}" points="${company.points.map(e=>x(e.xValue)+','+y(e.score)).join(' ')}" fill="none" stroke="${color(company.maker)}" stroke-width="2" stroke-opacity=".65"><title>${h(company.maker)} · ${company.points.length} 个模型</title></polyline>`;

 [...points].reverse().forEach(e=>{const px=x(e.xValue),py=y(e.score),label=labelPositions.get(e.modelId),overlap=e.overlapIds.length>1,text=`当前第${e.position}名 · ${name(e)} · ${maker(e)}：${number(e.score)} ${snapshot.scoreUnit||'分'}；${mode==='release'?'发布于 '+new Date(e.xValue).toISOString().slice(0,10):'任务成本 '+number(e.taskCost)+' '+(snapshot.taskCostUnit||'USD/评测任务')}${overlap?'；此位置共'+e.overlapIds.length+'个模型，点击查看全部':''}`;body+=`<g ${pointAttrs(e,text)} role="button" data-action="ranking-point-details" data-point-source="${h(snapshot.sourceId)}" data-point-snapshot="${h(snapshot.id)}" data-point-ids="${h(JSON.stringify(e.overlapIds))}" data-point-rank="${e.position}" data-overlap-count="${e.overlapIds.length}"><title>${h(text)}</title><circle cx="${px}" cy="${py}" r="${e.position<=3?e.radius+1:e.radius}" fill="${color(maker(e))}" fill-opacity="${e.opacity}" stroke="white" stroke-opacity="${e.opacity}" stroke-width="1.5"/><path class="lb-label-guide" d="M${px} ${py}L${label.guideX} ${label.guideY}" fill="none" stroke="${color(maker(e))}" stroke-opacity=".4"/><text class="lb-point-name" data-point-label="${h(e.modelId)}" x="${label.left}" y="${label.top+12}" aria-label="${h(name(e))}">${label.lines.map((line,i)=>`<tspan x="${label.left}" dy="${i?15:0}">${h(line)}</tspan>`).join('')}</text></g>`;});
 body+=`<text x="80" y="17">${h(snapshot.metricName)}（${h(snapshot.scoreUnit||'分')}）</text><text x="610" y="${height-10}" text-anchor="middle">${mode==='release'?'模型发布日期':h(snapshot.taskCostUnit||'USD/评测任务')+' · 越往左成本越低'}</text>`;
 return '<div class="lb-landscape-scroll" tabindex="0" aria-label="能力关系图，手机可左右滑动">'+chart('综合能力与'+(mode==='release'?'模型发布时间':'任务成本'),body,1400,height)+`</div><p class="lb-scroll-tip">左右滑动查看完整图表 · 轻点圆点查看模型</p><div class="lb-legend">${groups.map(g=>`<span><i style="background:${color(g)}"></i>${h(g)}</span>`).join('')}</div><p class="lb-chart-note">${leaders.length} 条公司连线${leaders.length?"（"+h(leaders.map(c=>c.maker).join("、"))+"）":""} · ${points.length} 条有效记录 · ${entries.length-points.length} 条缺少${mode==='release'?'日期':'成本'}未绘制。按各公司最高成绩选取有至少2个有效点的前三家公司，各自模型按横轴连成一条线，其余公司仅显示散点；同分沿用来源顺序。重叠模型排名越低越淡，点击可查看全部。</p>`;
}
export function renderLeaderboardOverview(route,data){
 const board=data.boards.find(b=>b.source.id===route.source)||data.boards.find(b=>b.source.id==='aa-public-page'&&b.snapshot)||data.boards.find(b=>b.source.id==='aa-public-snapshot'&&b.snapshot)||data.boards.find(b=>b.source.id===data.activeSourceId)||data.boards.find(b=>b.snapshot);
 const source=board?.source,snapshot=board?.visibleSnapshot||board?.snapshot,entries=snapshot?.entries||[];
 const color=makerColor;
 const mode=['cost','release'].includes(route.plot)?route.plot:entries.some(e=>Number.isFinite(e.taskCost)&&e.taskCost>=0)?'cost':'release';
 const dimension=snapshot?.dimension||route.dimension||'overall',dimensionName=({overall:'综合智能',coding:'编程能力',research:'科研能力',reasoning:'推理能力',data_analysis:'数据分析',agentic:'智能体能力',browser:'浏览器操作',design:'设计能力',image:'绘图能力'})[dimension]||'综合智能';
 const manual=source?.accessMode==='manual',recordDate=snapshot?.sourceUpdatedAt||snapshot?.publishedAt||snapshot?.fetchedAt;
 const sourceName=source?.name||'暂无可用来源',unit=snapshot?.scoreUnit||'分';
 const panel=(id,title,subtitle,body)=>`<section class="lb-panel" data-overview-panel="${id}"><header><span class="lb-panel-dot" aria-hidden="true"></span><div><h3>${title}</h3><p>${h(subtitle)}</p></div></header>${body}<footer>${h(sourceName)} · ${date(recordDate)}</footer></section>`;
 return `<header class="leaderboard-hero"><div><p class="portal-kicker">觅解 AI · 看排名，也看适不适合你</p><h1>哪些AI好用？</h1><p>看懂智能、速度与成本，为你的想法找到合适的 AI。</p></div><div class="lb-hero-actions">${link('按需求筛选模型',{view:'models'},'secondary-button')}${button('快捷操作','quick-toggle','aria-expanded="false" aria-controls="floating-actions"','secondary-button lb-mobile-quick')}</div></header>
 <section class="leaderboard-overview" data-overview-source="${h(source?.id||'')}"><form id="leaderboard-filters" class="lb-toolbar"><div class="lb-scope" role="group" aria-label="排名范围">${[['global','全球所有模型'],['domestic','国模']].map(([value,label])=>`<button type="button" data-action="leaderboard-scope" data-scope="${value}" aria-pressed="${(route.scope||'global')===value}">${label}</button>`).join('')}</div><label>数据来源<select name="source">${data.availableSources.map(s=>`<option value="${h(s.id)}" ${s.id===source?.id?'selected':''}>${h(s.name)}</option>`).join('')}</select></label><label class="lb-search"><span class="sr-only">搜索榜单模型</span><input type="search" name="q" value="${h(route.q||'')}" placeholder="搜索模型或厂商"/></label><button class="secondary-button" type="submit">搜索</button></form>
 <p class="lb-update-status">每天北京时间 00:00、12:00 更新 · 最近检查：${date(source?.lastAttemptAt)} · 最近成功：${date(source?.lastSuccessAt)}</p><div class="lb-section-title"><div><h2>${h(dimensionName)}排名</h2><p>${entries.length} 条当前范围记录 · ${h(manual?'公开快照 · 节选，非完整榜单':source?.status==='stale'?'同步暂不可用，显示上次有效数据':source?.accessMode==='public_page'?'原站公开展示模型 · 非完整全集':'公开评测数据')} · ${date(recordDate)}</p></div>${source?external(source.homepageUrl,'查看数据原站'):''}</div>
 <section class="lb-panel leaderboard-feature" data-overview-panel="landscape"><header><div><h3>${mode==='release'?'AI 能力的发展轨迹':'智能与成本，怎样取得平衡？'}</h3><p>每个点是一条实际评测记录 · 悬停或键盘聚焦查看配置和数值</p></div><nav class="lb-view-tabs" aria-label="综合图横轴">${[['cost','成本与能力'],['release','发布时间']].map(([plot,label])=>link(label,{...route,view:'rankings',plot},plot===mode?'is-active':'')).join('')}</nav></header>${snapshot?landscape(snapshot,mode,color):missing(board?.reason||'当前来源暂无此能力的可比评测数据')}<footer>${h(sourceName)} · ${date(recordDate)} · 不同来源各自计分，不混合排名</footer></section>
 <div class="lb-small-charts">${panel('intelligence',dimension==='overall'?'智能':'能力得分',unit+' · 越高越好',snapshot?vertical(snapshot,'score',color):missing('当前来源暂无可比智能数据'))}${panel('speed','输出速度','token/s · 越高越快',snapshot?vertical(snapshot,'outputTokensPerSecond',color):missing('当前来源未提供输出速度'))}${panel('cost','每任务成本',(snapshot?.taskCostUnit||'USD/评测任务')+' · 越低越省',snapshot?vertical(snapshot,'taskCost',color):missing('当前来源未提供任务成本'))}</div></section>`;
}
