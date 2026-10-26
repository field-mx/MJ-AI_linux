import {csvCell} from './comparison-table.js';
import {h,empty} from './shared-ui.js';
const colors=['#536c61','#8c8070','#737e89','#91818e'];
const label=e=>e.sourceModelName||e.modelId||'未命名记录';
const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(v):'暂无数据';
export function visibleRankingSelection(entries,previous){const visible=new Set(entries.map(e=>e.modelId));return [...new Set(previous??entries.slice(0,3).map(e=>e.modelId))].filter(id=>visible.has(id)).slice(0,4);}
function svg(title,body,width,height){return `<svg class="ranking-chart" role="img" aria-label="${h(title)}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg"><title>${h(title)}</title>${body}</svg>`;}
export function renderRankingChart(snapshot,{chart='ranking',top=10,selected,sort='performance'}={}){
 const entries=snapshot.entries||[],rows=entries.slice(0,Math.max(1,Math.min(50,Number(top)||10)));
 if(!rows.length)return empty('当前条件下暂无可视化记录。','');
 if(chart==='cost')return costChart(snapshot,rows);
 if(chart==='capability')return radarChart(snapshot,entries,selected??rows.slice(0,3).map(e=>e.modelId));
 const value=e=>sort==='price'?e.taskCost:sort==='value'?e.valueRatio:e.score;
 const unit=sort==='price'?(snapshot.taskCostUnit||'USD/评测任务'):sort==='value'?'原始指标 / USD':snapshot.scoreUnit||'分';
 const values=rows.flatMap(e=>sort==='performance'?[value(e),e.scoreLow,e.scoreHigh]:[value(e)]).filter(Number.isFinite);if(!values.length)return empty('当前排序没有可比较的数据。','');
 const low=Math.min(0,...values),high=Math.max(0,...values)||1,span=high-low||1,left=225,plot=400,height=rows.length*43+58,x=v=>left+(v-low)/span*plot;
 let body=`<line x1="${x(0)}" y1="16" x2="${x(0)}" y2="${height-38}" stroke="var(--line-strong)"/>`;
 for(let tick=0;tick<=4;tick++){const v=low+span*tick/4,pos=x(v);body+=`<line x1="${pos}" y1="16" x2="${pos}" y2="${height-38}" stroke="var(--line)"/><text x="${pos}" y="${height-15}" text-anchor="middle">${h(fmt(v))}</text>`;}
 rows.forEach((e,i)=>{const v=value(e);if(!Number.isFinite(v))return;const y=22+i*43,start=Math.min(x(0),x(v)),width=Math.max(Math.abs(x(v)-x(0)),1);body+=`<g tabindex="0" data-model-highlight="${h(e.modelId)}"><title>${h(label(e)+'：'+fmt(v)+' '+unit)}</title><text x="212" y="${y+17}" text-anchor="end">${h(label(e).length>30?label(e).slice(0,28)+'…':label(e))}</text><rect x="${start}" y="${y}" width="${width}" height="26" rx="4" fill="${colors[i%colors.length]}"/><text x="${Math.min(x(v)+7,640)}" y="${y+18}">${h(fmt(v))}</text>${sort==='performance'&&Number.isFinite(e.scoreLow)&&Number.isFinite(e.scoreHigh)?`<path data-confidence-interval d="M${x(e.scoreLow)} ${y+13}H${x(e.scoreHigh)} M${x(e.scoreLow)} ${y+7}V${y+19} M${x(e.scoreHigh)} ${y+7}V${y+19}" stroke="#111827" stroke-width="2" fill="none"><title>来源区间 ${h(e.scoreLow)}—${h(e.scoreHigh)} ${h(unit)}</title></path>`:''}</g>`;});
 return svg('排名条形图 · '+unit,body,710,height)+`<p class="rd-note">横轴：${h(unit)}。图形长度按当前来源原始尺度绘制；不会把不同来源的原始分数放进同一总榜。</p>`;
}
export function collectComparablePoints(snapshot){const entries=snapshot.entries||[];const points=entries.filter(e=>e.modelId&&Number.isFinite(e.taskCost)&&e.taskCost>=0&&Number.isFinite(e.score));return {points,excludedCount:entries.length-points.length,group:snapshot.id||snapshot.sourceId||snapshot.scoreUnit};}
function costChart(snapshot,rows){
 const {points,excludedCount}=collectComparablePoints({...snapshot,entries:rows});if(!points.length)return empty('暂无同配置成本数据，暂不能绘制性能—成本图。','');
 const maxX=Math.max(...points.map(e=>e.taskCost),0.001)*1.12,minY=Math.min(0,...points.map(e=>e.score)),maxY=Math.max(...points.map(e=>e.score),1)*1.08,span=maxY-minY||1;
 const x=v=>75+v/maxX*525,y=v=>340-(v-minY)/span*285;let body='';
 for(let i=0;i<=4;i++){const px=75+525*i/4,py=340-285*i/4;body+=`<path d="M${px} 55V340 M75 ${py}H600" stroke="var(--line)" fill="none"/><text x="${px}" y="365" text-anchor="middle">${h(fmt(maxX*i/4))}</text><text x="65" y="${py+4}" text-anchor="end">${h(fmt(minY+span*i/4))}</text>`;}
 const frontier=points.filter(p=>!points.some(q=>q!==p&&q.taskCost<=p.taskCost&&(snapshot.higherIsBetter===false?q.score<=p.score:q.score>=p.score)&&(q.taskCost<p.taskCost||q.score!==p.score))).sort((a,b)=>a.taskCost-b.taskCost);if(frontier.length>1)body+=`<polyline points="${frontier.map(e=>x(e.taskCost)+','+y(e.score)).join(' ')}" fill="none" stroke="#64748b" stroke-dasharray="5 4"/>`;points.forEach((e,i)=>{const cx=x(e.taskCost),cy=y(e.score);body+=`<g tabindex="0" data-model-highlight="${h(e.modelId)}"><title>${h(label(e)+'：'+fmt(e.score)+' '+(snapshot.scoreUnit||'分')+'；'+fmt(e.taskCost)+' USD/评测任务')}</title><circle cx="${cx}" cy="${cy}" r="7" fill="${colors[i%4]}" opacity=".85"/><text x="${cx+10}" y="${cy-8}">${i+1}</text></g>`;});
 body+='<text x="340" y="403" text-anchor="middle">评测成本（USD/任务，越往左越便宜）</text>';
 return svg('性能—成本散点图',body,690,420)+`<p class="rd-note">纵轴：${h(snapshot.metricName)}（${h(snapshot.scoreUnit||'分')}）。已排除 ${excludedCount} 条成本或性能未知记录；不跨来源计算前沿。悬停或键盘聚焦圆点查看详情。</p><div class="ranking-legend">${points.map((e,i)=>`<span><b>${i+1}</b> ${h(label(e))}</span>`).join('')}</div>`;
}
function radarChart(snapshot,entries,ids){
 const chosen=ids.slice(0,4).map(id=>entries.find(e=>e.modelId===id)).filter(Boolean);
 const axes=Object.keys(chosen[0]?.metrics||{}).filter(k=>chosen.every(e=>Number.isFinite(e.metrics?.[k])&&e.metrics[k]>=0&&e.metrics[k]<=100)).slice(0,8);
 if(axes.length<3)return empty('暂无至少三项共同分项数据，暂不能绘制能力雷达图。','');
 const cx=320,cy=212,r=150,coord=(i,value)=>{const a=-Math.PI/2+i*2*Math.PI/axes.length;return [cx+Math.cos(a)*r*value/100,cy+Math.sin(a)*r*value/100];};
 let body='';for(const n of [25,50,75,100])body+=`<polygon points="${axes.map((_,i)=>coord(i,n).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`;
 axes.forEach((axis,i)=>{const [x,y]=coord(i,100),[tx,ty]=coord(i,118);body+=`<path d="M${cx} ${cy}L${x} ${y}" stroke="var(--line)"/><text x="${tx}" y="${ty+4}" text-anchor="middle">${h(snapshot.categoryLabels?.[axis]||axis)}</text>`;});
 chosen.forEach((e,index)=>{body+=`<g tabindex="0" data-model-highlight="${h(e.modelId)}"><title>${h(label(e)+'：'+axes.map(k=>(snapshot.categoryLabels?.[k]||k)+' '+fmt(e.metrics[k])).join('；'))}</title><polygon points="${axes.map((k,i)=>coord(i,e.metrics[k]).join(',')).join(' ')}" fill="${colors[index]}" fill-opacity=".1" stroke="${colors[index]}" stroke-width="2" stroke-dasharray="${['none','6 3','2 3','8 3 2 3'][index]}"/></g>`;});
 return svg('同一来源分项能力雷达图（0—100）',body,640,440)+`<div class="ranking-legend">${chosen.map((e,i)=>`<span><i style="background:${colors[i]}"></i>${h(label(e))}</span>`).join('')}</div><p class="rd-note">同源共同分项，刻度0—100；缺失指标不按零分处理。可在下方表格勾选最多4个模型。</p>`;
}
export function rankingsCsv(snapshot){
 const cell=csvCell;
 return '\uFEFF'+[['模型','当前序位','原始分数','指标单位','评测成本USD','输出速度token/s','来源','原始更新','同步时间'],...snapshot.entries.map(e=>[label(e),e.filteredRank,e.score,snapshot.scoreUnit,e.taskCost,e.outputTokensPerSecond,snapshot.methodologyUrl,snapshot.sourceUpdatedAt||snapshot.publishedAt,snapshot.fetchedAt])].map(row=>row.map(cell).join(',')).join('\r\n');
}
