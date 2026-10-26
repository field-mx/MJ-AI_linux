import {h,link,date,external} from './shared-ui.js';
const palette=['#536c61','#8c8070','#737e89','#91818e'];
const number=v=>Number.isFinite(v)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(v):'暂无数据';
const name=e=>e.sourceModelName||e.modelId||'未命名模型';
const maker=e=>e.creatorName||'来源未提供机构';
const valid=e=>Number.isFinite(e.score);
const timestamp=e=>e.releasedAt&&Number.isFinite(Date.parse(e.releasedAt))?Date.parse(e.releasedAt):null;
export function overviewRows(entries,key,top=6){return entries.filter(e=>valid(e)&&Number.isFinite(e[key])&&(key==='score'||e[key]>=0)).sort((a,b)=>(a[key]-b[key])*(key==='taskCost'?1:-1)||name(a).localeCompare(name(b))).slice(0,top);}
export function frontierPoints(entries,mode='cost'){
 const x=e=>mode==='release'?timestamp(e):e.taskCost;
 const sorted=entries.filter(e=>valid(e)&&Number.isFinite(x(e))&&(mode==='release'||x(e)>=0)).sort((a,b)=>x(a)-x(b)||b.score-a.score);
 let best=-Infinity;return sorted.filter(e=>{if(e.score<=best)return false;best=e.score;return true;});
}
function chart(title,body,width,height){return `<svg class="ranking-chart lb-svg" role="img" aria-label="${h(title)}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg"><title>${h(title)}</title>${body}</svg>`;}
function missing(text){return `<div class="lb-no-data"><span aria-hidden="true">—</span><p>${h(text)}</p><small>仅显示当前来源已公布的数据</small></div>`;}
function pointAttrs(e,text){return `tabindex="0" data-model-highlight="${h(e.modelId)}" data-chart-tooltip="${h(text)}" aria-label="${h(text)}"`;}
function vertical(snapshot,key,color){
 const rows=overviewRows(snapshot.entries||[],key),unit=key==='score'?snapshot.scoreUnit||'分':key==='taskCost'?snapshot.taskCostUnit||'USD/评测任务':'token/s';
 if(!rows.length)return missing(key==='outputTokensPerSecond'?'此来源未提供可比的输出速度':key==='taskCost'?'此来源未提供同配置的任务成本':'当前筛选下暂无综合智能成绩');
 const values=rows.map(e=>e[key]),low=Math.min(0,...values),high=Math.max(0,...values),span=high-low||1,y=v=>157-(v-low)/span*125,step=252/rows.length,bar=Math.min(29,step*.62);let body='';
 for(let i=0;i<=3;i++){const v=low+span*i/3,py=y(v);body+=`<path d="M43 ${py}H305" stroke="#e4e8e2" stroke-dasharray="2 4"/><text x="35" y="${py+4}" text-anchor="end">${h(number(v))}</text>`;}
 rows.forEach((e,i)=>{const value=e[key],x=52+i*step,base=y(0),top=Math.min(y(value),base),height=Math.max(1,Math.abs(base-y(value))),text=`${name(e)}：${number(value)} ${unit}；${snapshot.metricName}`;let short=name(e).replace(/ with fallback/g,'').replace(/Claude /g,'').replace(/\s*\((.*?)\)/g,' $1');if(short.length>21)short=short.slice(0,20)+'…';body+=`<g ${pointAttrs(e,text)}><title>${h(text)}</title><rect x="${x}" y="${top}" width="${bar}" height="${height}" rx="3" fill="${color(maker(e))}"/><text class="lb-bar-value" x="${x+bar/2}" y="${value>=0?top-7:top+height+13}" text-anchor="middle">${h(number(value))}</text><text transform="translate(${x+bar/2},178) rotate(-35)" text-anchor="end">${h(short)}</text></g>`;});
 return chart(unit+'排行',body,330,257);
}
function landscape(snapshot,mode,color){
 const entries=snapshot.entries||[],xValue=e=>mode==='release'?timestamp(e):e.taskCost;
 const points=entries.filter(e=>valid(e)&&Number.isFinite(xValue(e))&&(mode==='release'||xValue(e)>=0));
 if(!points.length)return missing(mode==='release'?'此来源未提供可比的模型发布日期':'此来源未提供同配置的任务成本，可切换“发布时间”查看');
 const xs=points.map(xValue),ys=points.map(e=>e.score),minX=mode==='release'?Math.min(...xs):0,maxX=Math.max(...xs),xSpan=maxX-minX||1;
 const minY=Math.min(...ys),maxY=Math.max(...ys),pad=Math.max((maxY-minY)*.16,1),bottom=minY-pad,span=maxY-minY+pad*2;
 const x=v=>80+(v-minX)/xSpan*1115,y=v=>180-(v-bottom)/span*145;let body='';
 for(let i=0;i<=4;i++){const xv=minX+xSpan*i/4,yv=bottom+span*i/4,px=x(xv),py=y(yv),xlabel=mode==='release'?new Date(xv).toISOString().slice(0,7):number(xv);body+=`<path d="M${px} 35V180 M80 ${py}H1195" stroke="#e3e8e0" stroke-dasharray="3 5" fill="none"/><text x="${px}" y="205" text-anchor="middle">${h(xlabel)}</text><text x="65" y="${py+4}" text-anchor="end">${h(number(yv))}</text>`;}
 const groups=[...new Set(points.map(maker))];
 for(const group of groups){const frontier=frontierPoints(points.filter(e=>maker(e)===group),mode);if(frontier.length>1)body+=`<polyline points="${frontier.map(e=>x(xValue(e))+','+y(e.score)).join(' ')}" fill="none" stroke="${color(group)}" stroke-width="2" stroke-opacity=".65"/>`;}
 const best=[...points].sort((a,b)=>b.score-a.score)[0];
 points.forEach(e=>{const px=x(xValue(e)),py=y(e.score),text=`${name(e)}：${number(e.score)} ${snapshot.scoreUnit||'分'}；${mode==='release'?'发布于 '+new Date(xValue(e)).toISOString().slice(0,10):'任务成本 '+number(e.taskCost)+' '+(snapshot.taskCostUnit||'USD/评测任务')}`;body+=`<g ${pointAttrs(e,text)}><title>${h(text)}</title><circle cx="${px}" cy="${py}" r="${e===best?6:4.5}" fill="${color(maker(e))}" stroke="white" stroke-width="1.5"/>${e===best?`<text class="lb-leader-label" x="${px>980?px-10:px+10}" y="${py-12}" text-anchor="${px>980?'end':'start'}">${h(name(e).slice(0,40))}</text>`:''}</g>`;});
 body+=`<text x="80" y="17">${h(snapshot.metricName)}（${h(snapshot.scoreUnit||'分')}）</text><text x="638" y="237" text-anchor="middle">${mode==='release'?'模型发布日期':h(snapshot.taskCostUnit||'USD/评测任务')+' · 越往左成本越低'}</text>`;
 return '<div class="lb-landscape-scroll" tabindex="0" aria-label="能力关系图，手机可左右滑动">'+chart('综合能力与'+(mode==='release'?'模型发布时间':'任务成本'),body,1280,250)+`</div><div class="lb-legend">${groups.map(g=>`<span><i style="background:${color(g)}"></i>${h(g)}</span>`).join('')}</div><p class="lb-chart-note">${points.length} 条有效记录 · ${entries.length-points.length} 条缺少${mode==='release'?'日期':'成本'}未绘制。折线仅连接各厂商已公布记录形成的能力前沿，不代表预测。</p>`;
}
export function renderLeaderboardOverview(route,data){
 const board=data.boards.find(b=>b.source.id===route.source)||data.boards.find(b=>b.source.id==='aa-public-snapshot'&&b.snapshot)||data.boards.find(b=>b.source.id===data.activeSourceId)||data.boards.find(b=>b.snapshot);
 const source=board?.source,snapshot=board?.visibleSnapshot||board?.snapshot,entries=snapshot?.entries||[];
 const groups=[...new Set(entries.map(maker))].sort(),color=g=>palette[Math.max(0,groups.indexOf(g))%palette.length];
 const mode=['cost','release'].includes(route.plot)?route.plot:entries.some(e=>Number.isFinite(e.taskCost)&&e.taskCost>=0)?'cost':'release';
 const dimension=snapshot?.dimension||route.dimension||'overall',dimensionName=({overall:'综合智能',coding:'编程能力',research:'科研能力',reasoning:'推理能力',data_analysis:'数据分析',agentic:'智能体能力',browser:'浏览器操作',design:'设计能力',image:'绘图能力'})[dimension]||'综合智能';
 const manual=source?.accessMode==='manual',recordDate=snapshot?.sourceUpdatedAt||snapshot?.publishedAt||snapshot?.fetchedAt;
 const sourceName=source?.name||'暂无可用来源',unit=snapshot?.scoreUnit||'分';
 const panel=(id,title,subtitle,body)=>`<section class="lb-panel" data-overview-panel="${id}"><header><span class="lb-panel-dot" aria-hidden="true"></span><div><h3>${title}</h3><p>${h(subtitle)}</p></div></header>${body}<footer>${h(sourceName)} · ${date(recordDate)}</footer></section>`;
 return `<header class="leaderboard-hero"><div><p class="portal-kicker">觅解 AI · 看排名，也看适不适合你</p><h1>哪些AI好用？</h1><p>看懂智能、速度与成本，为你的想法找到合适的 AI。</p></div>${link('按需求筛选模型',{view:'models'},'secondary-button')}</header>
 <section class="leaderboard-overview" data-overview-source="${h(source?.id||'')}"><form id="leaderboard-filters" class="lb-toolbar"><div class="lb-scope" role="group" aria-label="排名范围">${[['global','全球所有模型'],['domestic','国模']].map(([value,label])=>`<button type="button" data-action="leaderboard-scope" data-scope="${value}" aria-pressed="${(route.scope||'global')===value}">${label}</button>`).join('')}</div><label>数据来源<select name="source">${data.availableSources.map(s=>`<option value="${h(s.id)}" ${s.id===source?.id?'selected':''}>${h(s.name)}</option>`).join('')}</select></label><label class="lb-search"><span class="sr-only">搜索榜单模型</span><input type="search" name="q" value="${h(route.q||'')}" placeholder="搜索模型或厂商"/></label><button class="secondary-button" type="submit">搜索</button></form>
 <div class="lb-section-title"><div><h2>${h(dimensionName)}排名</h2><p>${entries.length} 条当前范围记录 · ${h(manual?'公开快照 · 节选，非完整榜单':source?.status==='stale'?'同步暂不可用，显示上次有效数据':'公开评测数据')} · ${date(recordDate)}</p></div>${source?external(source.homepageUrl,'查看数据原站'):''}</div>
 <section class="lb-panel leaderboard-feature" data-overview-panel="landscape"><header><div><h3>${mode==='release'?'AI 能力的发展轨迹':'智能与成本，怎样取得平衡？'}</h3><p>每个点是一条实际评测记录 · 悬停或键盘聚焦查看配置和数值</p></div><nav class="lb-view-tabs" aria-label="综合图横轴">${[['cost','成本与能力'],['release','发布时间']].map(([plot,label])=>link(label,{...route,view:'rankings',plot},plot===mode?'is-active':'')).join('')}</nav></header>${snapshot?landscape(snapshot,mode,color):missing(board?.reason||'当前来源暂无此能力的可比评测数据')}<footer>${h(sourceName)} · ${date(recordDate)} · 不同来源各自计分，不混合排名</footer></section>
 <div class="lb-small-charts">${panel('intelligence',dimension==='overall'?'智能':'能力得分',unit+' · 越高越好',snapshot?vertical(snapshot,'score',color):missing('当前来源暂无可比智能数据'))}${panel('speed','输出速度','token/s · 越高越快',snapshot?vertical(snapshot,'outputTokensPerSecond',color):missing('当前来源未提供输出速度'))}${panel('cost','每任务成本',(snapshot?.taskCostUnit||'USD/评测任务')+' · 越低越省',snapshot?vertical(snapshot,'taskCost',color):missing('当前来源未提供任务成本'))}</div></section>`;
}
