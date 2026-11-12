import {h,external} from './shared-ui.js';
import {timelineX} from './learn-timeline-layout.js';
export const valuationMoney=usd=>usd>=1e12?(usd/1e12).toLocaleString('zh-CN',{maximumFractionDigits:2})+'万亿美元':(usd/1e8).toLocaleString('zh-CN',{maximumFractionDigits:1})+'亿美元';
export function renderMarketMetric(data){const market=data.landscape?.valuations?.listed?.points?.filter(p=>p.usd!=null).at(-1);return `<strong class="${market?'learn-metric-sample':'learn-metric-unknown'}">${market?h(valuationMoney(market.usd)):'暂无可靠数据'}</strong><span>六家上市公司样本市值</span><p>${market?h(market.date)+' · 非全球总量':'未取得相同日期的完整样本'}</p>`;}
export function valuationDetails(data){
 const v=data.landscape?.valuations;if(!v)return [];
 return [...(v.listed?.points||[]).filter(p=>Number.isFinite(p.usd)&&p.usd>0).map(p=>({...p,id:'listed-'+p.date,title:'六家上市公司市值样本合计',sourceRows:(v.sources||[]).filter(s=>s.kind==='listed').map(s=>({name:s.name,sourceUrl:s.sourceUrl,status:s.status,point:s.points.find(row=>row.date===p.date)}))})),...(v.privateCompanies||[]).flatMap(c=>c.points.map(p=>({...p,id:'private-'+p.sourceId,title:c.name+' 投后估值',companyId:c.companyId,sourceRows:[{name:c.name,sourceUrl:p.sourceUrl,status:p.status,point:p}]})))];
}
export function valuationDates(data){return valuationDetails(data).map(p=>p.date);}
export function renderValuationDetail(point){return `<p class="learn-detail-date">${h(point.date)} · ${point.period==='year-end'?'年末':point.period==='as-of'?'截至该日':'融资公告'}</p><h2 id="learn-dialog-title">${h(point.title)}</h2><p>${h(valuationMoney(point.usd))}</p><p>${point.period==='funding-round'?'投后估值是该融资公告的定价，不是融资额或每日价格。':'固定六家公司整体股权市值样本，包含非AI业务；不代表全球AI产业。'}</p>${point.sourceRows.map(s=>`<p>${external(s.sourceUrl,s.name+(String(s.sourceUrl||'').startsWith('https://companiesmarketcap.com/')?' / CompaniesMarketCap':' 原始来源'))} ${s.point?h(valuationMoney(s.point.usd)):''}<br><small>${s.status==='ready'?'来源最近核对成功':s.status==='stale'?'最近核对失败，保留已知资料':'有出处的初始化资料，尚未自动核对成功'}</small></p>`).join('')}`;}
export function renderValuationChart(data,layout,window={left:0,width:layout.width}){
 const v=data.landscape?.valuations,details=valuationDetails(data),top=20,rowHeight=215,left=Math.max(0,window.left),right=Math.min(layout.width,left+window.width),axisX=Math.min(layout.width-150,left+12);
 if(!v||!details.length)return `<p class="learn-curve-empty" style="top:${top}px;left:${axisX}px">样本估值暂未读取，稍后会自动重试。</p>`;
 const listed=(v.listed?.points||[]).map(p=>({...p,id:'listed-'+p.date})),privateRows=(v.privateCompanies||[]).map(c=>({name:c.name,points:c.points.map(p=>({...p,id:'private-'+p.sourceId}))}));
 const panels=[{title:'上市公司市值 · 六家固定样本',unit:'万亿美元',factor:1e12,rows:[{points:listed}]},{title:'未上市融资估值 · OpenAI / Anthropic',unit:'十亿美元',factor:1e9,rows:privateRows}];
 let buttons='';
 const panelsSvg=panels.map((panel,index)=>{
  const yTop=top+index*rowHeight,yBottom=yTop+145,visible=[];
  for(const row of panel.rows)for(let i=0;i<row.points.length;i++){const p=row.points[i],previous=row.points[i-1];if(p.usd==null)continue;const x=timelineX(p.date,layout);if(x>=left&&x<=right)visible.push(p);if(previous?.usd!=null&&timelineX(previous.date,layout)<right&&x>left)visible.push(previous,p);}
  const max=Math.max(1,...visible.map(p=>p.usd))*1.12,y=usd=>yBottom-(usd/max)*110;
  const grid=visible.length?[0,.5,1].map(r=>`<path d="M${left} ${yBottom-r*110}H${right}" class="learn-curve-grid"/><text x="${axisX}" y="${yBottom-r*110-5}">${h((max*r/panel.factor).toLocaleString('zh-CN',{maximumFractionDigits:1}))}</text>`).join(''):'';
  const paths=panel.rows.map((row,color)=>{
   let path='',previous=null;
   for(const point of row.points){if(point.usd==null){previous=null;continue;}const x=timelineX(point.date,layout),cy=y(point.usd);path+=previous?(index?`H${x}V${cy}`:`L${x} ${cy}`):`M${x} ${cy}`;previous=point;
    if(x>=left&&x<=right){const p=details.find(p=>p.id===point.id);if(p)buttons+=`<button type="button" class="learn-value-point learn-value-color-${color}" data-learn-value="${h(p.id)}" style="left:${x}px;top:${cy}px" aria-label="${h(p.date+' '+p.title+' '+valuationMoney(p.usd))}" title="${h(p.date+' · '+valuationMoney(p.usd))}" aria-haspopup="dialog"><span></span></button>`;}
   }
   return `<path class="learn-value-line learn-value-color-${color}" d="${path}"/>`;
  }).join('');
  return `<g><text class="learn-curve-title" x="${axisX}" y="${yTop-7}">${h(panel.title)}（${panel.unit}）</text><clipPath id="learn-curve-clip-${index}"><rect x="${left}" y="${yTop+3}" width="${right-left}" height="145"/></clipPath><g clip-path="url(#learn-curve-clip-${index})">${grid}${paths}</g>${!visible.length?`<text x="${axisX+35}" y="${yTop+70}">当前时间范围暂无估值记录</text>`:''}${index?`<text x="${axisX+35}" y="${yBottom+24}" class="learn-private-legend">● OpenAI　○ Anthropic · 沿用最近已披露估值</text>`:''}${layout.ticks.map(t=>`<text x="${t.x}" y="${yBottom+43}" text-anchor="middle">${t.year}</text>`).join('')}</g>`;
 }).join('');
 return `<svg width="${layout.width}" height="${layout.height+435}" viewBox="0 0 ${layout.width} ${layout.height+435}" aria-hidden="true">${panelsSvg}</svg>${buttons}`;
}
export function renderValuationSources(data){const v=data.landscape?.valuations;if(!v)return '';return `<details class="learn-more-data" data-learn-details="valuations"><summary>曲线范围、更新与原始来源</summary><p>${h(v.listedScope)}</p><p>${h(v.privateScope)}。融资点之间的阶梯仅表示上一已披露估值，未声称其间每日有交易定价；暂无记录的年份留空。</p><p>横向浏览时，两图纵轴按可见记录分别调整；可点击数据点查看日期、数值与出处。</p><p>${h(v.credit)}</p><p>${data.landscape?.meta?.scheduled?'已纳入来源每日核对，失败保留带日期的可靠资料。':'当前未开启来源自动核对，显示已收录资料及其日期。'}固定公告池不保证自动发现新的融资轮次。</p>${(v.sources||[]).map(s=>`<p>${external(s.sourceUrl,s.name)} · ${s.withdrawn?'已撤回':s.status==='ready'?'已自动核对':s.status==='stale'?'核对失败，保留旧值':'初始化资料，尚未自动核对成功'}${s.lastSuccessAt?' · '+h(s.lastSuccessAt.slice(0,10)):''}</p>`).join('')}</details>`;}
