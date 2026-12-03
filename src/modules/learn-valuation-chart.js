import {h,external} from './shared-ui.js';
import {timelineX} from './learn-timeline-layout.js';
export const valuationMoney=usd=>usd>=1e12?(usd/1e12).toLocaleString('zh-CN',{maximumFractionDigits:2})+'万亿美元':(usd/1e8).toLocaleString('zh-CN',{maximumFractionDigits:1})+'亿美元';
export function renderMarketMetric(data){const market=data.landscape?.valuations?.listed?.points?.filter(p=>p.usd!=null).at(-1);return `<strong class="${market?'learn-metric-sample':'learn-metric-unknown'}">${market?h(valuationMoney(market.usd)):'暂无可靠数据'}</strong><span>六家上市公司样本市值</span><p>${market?h(market.date)+' · 非全球总量':'未取得相同日期的完整样本'}</p>`;}
export function valuationDetails(data){
 const v=data.landscape?.valuations;if(!v)return [];
 return [...(v.listed?.points||[]).filter(p=>Number.isFinite(p.usd)&&p.usd>0).map(p=>({...p,id:'listed-'+p.date,title:'六家上市公司市值样本合计',sourceRows:(v.sources||[]).filter(s=>s.kind==='listed').map(s=>({name:s.name,sourceUrl:s.sourceUrl,status:s.status,point:s.points.find(row=>row.date===p.date)}))})),...(v.privateCompanies||[]).flatMap(c=>c.points.map(p=>({...p,id:'private-'+p.sourceId,title:c.name+' 投后估值',companyId:c.companyId,sourceRows:[{name:c.name,sourceUrl:p.sourceUrl,status:p.status,point:p}]})))];
}
export function valuationDates(data){return valuationDetails(data).map(p=>p.date);}
export function renderValuationDetail(point){return `<p class="learn-detail-date">${h(point.date)} · ${point.period==='year-end'?'年末':point.period==='as-of'?'截至该日':'融资公告'}</p><h2 id="learn-dialog-title">${h(point.title)}</h2><p>${h(valuationMoney(point.usd))}</p><p>${point.period==='funding-round'?'投后估值是该融资公告的定价，不是融资额或每日价格。':'固定六家公司整体股权市值样本，包含非AI业务'}</p>${point.sourceRows.map(s=>`<p>${external(s.sourceUrl,s.name+(String(s.sourceUrl||'').startsWith('https://companiesmarketcap.com/')?' / CompaniesMarketCap':' 原始来源'))} ${s.point?h(valuationMoney(s.point.usd)):''}<br><small>${s.status==='ready'?'来源最近核对成功':s.status==='stale'?'最近核对失败，保留已知资料':'有出处的初始化资料，尚未自动核对成功'}</small></p>`).join('')}`;}
export const valuationChartOffset=560;
const knownPoints=points=>(points||[]).filter(p=>Number.isFinite(p.usd)&&p.usd>0).sort((a,b)=>a.date.localeCompare(b.date));
const displayMoney=usd=>{const factor=usd>=1e12?1e12:1e8;return `<strong>${h((usd/factor).toLocaleString('zh-CN',{maximumFractionDigits:2}))}</strong><span>${factor===1e12?'万亿美元':'亿美元'}</span>`;};
function overviewTrend(points){
 const known=knownPoints(points),first=known[0],last=known.at(-1);if(known.length<2||first.date===last.date)return '';
 const start=Date.parse(first.date),span=Date.parse(last.date)-start,max=Math.max(...known.map(p=>p.usd))*1.12;
 let path='',area='',segment='',firstX=null,lastX=null;
 const close=()=>{if(firstX!=null)area+=`M${firstX} 62${segment}L${lastX} 62Z`;segment='';firstX=null;};
 for(const p of [...points].sort((a,b)=>a.date.localeCompare(b.date))){if(!Number.isFinite(p.usd)||p.usd<=0){close();continue;}const x=10+(Date.parse(p.date)-start)/span*260,y=62-p.usd/max*52;path+=(firstX==null?'M':'L')+x+' '+y;segment+='L'+x+' '+y;if(firstX==null)firstX=x;lastX=x;}close();
 return `<div class="learn-capital-trend"><p>全期样本走势</p><svg viewBox="0 0 290 86" role="img" aria-label="六家上市公司样本市值，${h(first.date)}至${h(last.date)}"><path class="learn-capital-trend-area" d="${area}"/><path class="learn-capital-trend-line" d="${path}"/><circle cx="270" cy="${62-last.usd/max*52}" r="3.5"/><text x="10" y="82">${h(first.date.slice(0,4))}</text><text x="270" y="82" text-anchor="end">${h(last.date.slice(0,4))}</text></svg></div>`;
}
export function renderValuationOverview(data,{interactive=false}={}){
 const v=data.landscape?.valuations,points=knownPoints(v?.listed?.points),latest=points.at(-1),first=points[0];
 const amount=(point,id,label)=>{const text=displayMoney(point.usd);return interactive?`<button type="button" class="learn-capital-source-button" data-learn-value="${h(id)}" aria-haspopup="dialog" aria-label="${h(label+'，'+valuationMoney(point.usd)+'，查看日期与来源')}">${text}</button>`:text;};
 return `<header class="learn-capital-heading"><h2>资本如何押注 AI 公司</h2><p>上市公司市值与未上市融资估值，分开观察。</p></header><div class="learn-capital-figures"><div class="learn-capital-listed"><p>六家上市公司样本市值</p><div class="learn-capital-mainline"><div class="learn-capital-number">${latest?amount(latest,'listed-'+latest.date,'六家上市公司样本市值'):'<strong class="is-unknown">暂无可靠数据</strong>'}</div>${overviewTrend(v?.listed?.points)}</div><p>${latest?'截至 '+h(latest.date)+' · 含非AI业务':'完整样本暂未读取'} · 非全球总量</p>${first&&first.date!==latest.date?`<small>首个完整样本 ${h(first.date)}：${h(valuationMoney(first.usd))}</small>`:''}</div><div class="learn-capital-private"><h3>未上市 · 最近已披露投后估值</h3>${(v?.privateCompanies?.length?v.privateCompanies:[{name:'OpenAI'},{name:'Anthropic'}]).map(c=>{const p=knownPoints(c.points).at(-1);return `<div><span>${h(c.name)}</span><div class="learn-capital-private-value">${p?amount(p,'private-'+p.sourceId,c.name+'投后估值'):'<strong class="is-unknown">暂无可靠数据</strong>'}</div><small>${p?'融资公告 '+h(p.date):'尚无可用公告'}</small></div>`;}).join('')}</div></div>${interactive&&points.length?`<details class="mobile-data learn-capital-history"><summary>查看市值历年数据</summary>
 <dl>${points.map(point=>`<div><dt>${h(point.date)}</dt><dd>${amount(point,'listed-'+point.date,'六家上市公司样本市值')}</dd></div>`).join('')}</dl></details>`:''}`;
}
export function renderValuationChart(data,layout,window={left:0,width:layout.width}){
 const v=data.landscape?.valuations,details=valuationDetails(data),top=26,rowHeight=260,left=Math.max(0,window.left),right=Math.min(layout.width,left+window.width),axisX=Math.min(layout.width-150,left+12);
 if(!v||!details.length)return `<p class="learn-curve-empty" style="top:${top}px;left:${axisX}px">样本估值暂未读取，稍后会自动重试。</p>`;
 const listed=(v.listed?.points||[]).map(p=>({...p,id:'listed-'+p.date})),privateRows=(v.privateCompanies||[]).map(c=>({name:c.name,points:c.points.map(p=>({...p,id:'private-'+p.sourceId}))}));
 const panels=[{title:'上市公司市值 · 六家固定样本',unit:'万亿美元',factor:1e12,rows:[{points:listed}]},{title:'未上市融资估值 · OpenAI / Anthropic',unit:'十亿美元',factor:1e9,rows:privateRows}];
 let buttons='';
 const panelsSvg=panels.map((panel,index)=>{
  const yTop=top+index*rowHeight,yBottom=yTop+185,visible=[];
  for(const row of panel.rows)for(let i=0;i<row.points.length;i++){const p=row.points[i],previous=row.points[i-1];if(p.usd==null)continue;const x=timelineX(p.date,layout);if(x>=left&&x<=right)visible.push(p);if(previous?.usd!=null&&timelineX(previous.date,layout)<right&&x>left)visible.push(previous,p);}
  const max=Math.max(1,...visible.map(p=>p.usd))*1.12,y=usd=>yBottom-(usd/max)*165;
  const grid=visible.length?[0,.5,1].map(r=>`<path d="M${left} ${yBottom-r*165}H${right}" class="learn-curve-grid"/><text x="${axisX}" y="${yBottom-r*165-6}">${h((max*r/panel.factor).toLocaleString('zh-CN',{maximumFractionDigits:1}))}</text>`).join(''):'';
  const paths=panel.rows.map((row,color)=>{
   let path='',area='',previous=null,start=null;
   const closeArea=()=>{if(previous&&start)area+=`M${start.x} ${yBottom}L${start.x} ${start.cy}${start.rest}L${previous.x} ${yBottom}Z`;start=null;previous=null;};
   const latest=knownPoints(row.points).at(-1)?.id;
   for(const point of row.points){if(point.usd==null){closeArea();continue;}const x=timelineX(point.date,layout),cy=y(point.usd),segment=previous?(index?`H${x}V${cy}`:`L${x} ${cy}`):'';path+=previous?segment:`M${x} ${cy}`;
    if(!start)start={x,cy,rest:''};else start.rest+=segment;previous={x,cy};
    if(x>=left&&x<=right){const p=details.find(p=>p.id===point.id);if(p)buttons+=`<button type="button" class="learn-value-point learn-value-color-${color}${point.id===latest?' is-latest':''}${x-left<100?' is-edge-left':right-x<100?' is-edge-right':''}${cy<76?' is-tooltip-below':''}" data-learn-value="${h(p.id)}" style="left:${x}px;top:${cy}px" aria-label="${h(p.date+' '+p.title+' '+valuationMoney(p.usd))}" title="${h(p.date+' · '+valuationMoney(p.usd))}" aria-haspopup="dialog"><span class="learn-point-dot"></span><span class="learn-point-tooltip">${h(p.date)}<b>${h(valuationMoney(p.usd))}</b></span></button>`;}
   }
   closeArea();const fill='learn-curve-fill-'+index+'-'+color;
   return `<defs><linearGradient id="${fill}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color?'#8a7351':'#386c49'}" stop-opacity=".2"/><stop offset="100%" stop-color="${color?'#8a7351':'#386c49'}" stop-opacity=".015"/></linearGradient></defs><path class="learn-value-area" d="${area}" fill="url(#${fill})"/><path class="learn-value-line learn-value-color-${color}" d="${path}"/>`;
  }).join('');
  const milestones=!index&&visible.length?(data.timeline?.items||[]).filter(e=>['openai-founded-2015','chatgpt-2022','deepseek-r1-2025'].includes(e.id)&&e.published!==false).map(e=>({event:e,x:timelineX(e.eventDate,layout)})).filter(p=>p.x>=left+8&&p.x<=right-8).map(({event:e,x})=>{const label=e.eventDate.slice(0,4)+' '+({'openai-founded-2015':'OpenAI成立','chatgpt-2022':'ChatGPT发布','deepseek-r1-2025':'DeepSeek-R1'})[e.id],labelWidth=label.length*6.8+16,align=Math.max(left+6,Math.min(x-labelWidth/2,right-labelWidth-6));return `<g class="learn-curve-milestone"><title>${h(e.dateLabel+' '+e.title)}</title><path d="M${x} ${yTop+37}V${yBottom}"/><rect x="${align}" y="${yTop+9}" width="${labelWidth}" height="23" rx="6"/><text x="${align+8}" y="${yTop+25}">${h(label)}</text></g>`;}).join(''):'';
  return `<g><text class="learn-curve-title" x="${axisX}" y="${yTop-12}">${h(panel.title)}（${panel.unit}）</text><clipPath id="learn-curve-clip-${index}"><rect x="${left}" y="${yTop+3}" width="${right-left}" height="192"/></clipPath><g clip-path="url(#learn-curve-clip-${index})">${grid}${paths}${milestones}</g>${!visible.length?`<text x="${axisX+20}" y="${yTop+88}">当前时间范围暂无估值记录</text>`:''}${index?`<text x="${axisX}" y="${yBottom+24}" class="learn-private-legend">● OpenAI　○ Anthropic · 沿用最近已披露估值</text>`:''}${layout.ticks.map(t=>`<text x="${t.x}" y="${yBottom+43}" text-anchor="middle">${t.year}</text>`).join('')}</g>`;
 }).join('');
 return `<svg width="${layout.width}" height="${layout.height+valuationChartOffset}" viewBox="0 0 ${layout.width} ${layout.height+valuationChartOffset}" aria-hidden="true">${panelsSvg}</svg>${buttons}`;
}
export function renderValuationSources(data){const v=data.landscape?.valuations;if(!v)return '';return `<details class="learn-more-data" data-learn-details="valuations"><summary>曲线范围、更新与原始来源</summary><p>${h(v.listedScope)}</p><p>${h(v.privateScope)}。融资点之间的阶梯仅表示上一已披露估值，未声称其间每日有交易定价；暂无记录的年份留空。</p><p class="desktop-data">横向浏览时，两图纵轴按可见记录分别调整；可点击数据点查看日期、数值与出处。</p><p class="mobile-data">点按数值查看对应日期和出处。</p><p>${h(v.credit)}</p><p>${data.landscape?.meta?.scheduled?'已纳入来源每日核对，失败保留带日期的可靠资料。':'当前未开启来源自动核对，显示已收录资料及其日期。'}固定公告池不保证自动发现新的融资轮次。</p>${(v.sources||[]).map(s=>`<p>${external(s.sourceUrl,s.name)} · ${s.withdrawn?'已撤回':s.status==='ready'?'已自动核对':s.status==='stale'?'核对失败，保留旧值':'初始化资料，尚未自动核对成功'}${s.lastSuccessAt?' · '+h(s.lastSuccessAt.slice(0,10)):''}</p>`).join('')}</details>`;}
