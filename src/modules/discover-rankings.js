import {h,link,external,date} from './shared-ui.js';
import {routeUrl} from './router.js';
import {canonicalMaker,makerColor,makerLogo} from './ranking-identity.js';
const value=n=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(n);
function representatives(snapshot,scope){
 const rows=(snapshot?.entries||[]).filter(e=>Number.isFinite(e.score)&&e.creatorName&&(scope!=='domestic'||e.creatorRegion==='CN')).sort((a,b)=>(a.score-b.score)*(snapshot.higherIsBetter===false?1:-1));
 const seen=new Set();return rows.filter(e=>{const maker=canonicalMaker(e.creatorName);if(seen.has(maker))return false;seen.add(maker);return true;}).slice(0,8);
}
function nameLines(text,limit=19){
 const lines=[];let line='';for(const word of String(text).split(/\s+/)){if(line&&(line+' '+word).length>limit){lines.push(line);line='';}line+=(line?' ':'')+word;}if(line)lines.push(line);return lines;
}
function graphic(rows,scope,snapshot,low,high){
 const width=640,height=380,baseline=242,left=55,right=620,top=54,y=n=>baseline-(n-low)/(high-low)*(baseline-top),zero=y(0),step=(right-left)/rows.length;
 let body='';
 for(let i=0;i<=4;i++){const v=low+(high-low)*i/4,py=y(v);body+=`<path d="M${left} ${py}H${right}" fill="none" stroke="#e0e6dd" stroke-dasharray="3 5"/><text x="${left-10}" y="${py+4}" text-anchor="end" class="discover-axis-tick">${h(value(v))}</text>`;}
 body+=`<text x="${left}" y="25" class="discover-axis-title">模型能力（${h(snapshot.scoreUnit||'分')}）</text><text x="${(left+right)/2}" y="370" text-anchor="middle" class="discover-axis-title">厂商</text>`;
 for(const [i,e]of rows.entries()){
  const maker=canonicalMaker(e.creatorName),cx=left+step*(i+.5),bar=Math.min(36,step*.52),py=y(e.score),name=e.sourceModelName||e.modelId,label=`${maker} · ${name}：${value(e.score)} ${snapshot.scoreUnit||'分'}，点击查看完整榜单`,shortMaker=maker==='Institute of Foundation Models'?'IFM':maker;
  body+=`<a data-route data-company-bar="${h(maker)}" data-model-id="${h(e.modelId)}" data-score="${e.score}" href="${h(routeUrl({view:'rankings',scope,source:snapshot.sourceId,q:e.creatorName}))}" aria-label="${h(label)}"><title>${h(label)}</title><rect x="${cx-bar/2}" y="${Math.min(py,zero)}" width="${bar}" height="${Math.max(1,Math.abs(py-zero))}" rx="4" fill="${makerColor(maker)}"/><text x="${cx}" y="${e.score>=0?py-9:py+17}" text-anchor="middle" class="discover-bar-value">${h(value(e.score))}</text>${makerLogo(maker)?`<image href="${makerLogo(maker)}" x="${cx-7}" y="255" width="14" height="14"/>`:''}<text x="${cx}" y="286" text-anchor="middle" class="discover-maker-name">${nameLines(shortMaker,14).map((line,j)=>`<tspan x="${cx}" dy="${j?12:0}">${h(line)}</tspan>`).join('')}</text><text x="${cx}" y="${shortMaker.length>14?319:308}" text-anchor="middle" class="discover-model-name">${nameLines(name,15).slice(0,3).map((line,j)=>`<tspan x="${cx}" dy="${j?11:0}">${h(line.length>19?line.slice(0,18)+'…':line)}</tspan>`).join('')}</text></a>`;
 }
 return `<div class="discover-chart-scroll" tabindex="0" aria-label="${scope==='global'?'全球模型':'国模'}能力柱状图，窄屏可左右滑动"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="横轴为厂商，纵轴为模型能力；每家取榜内成绩最佳的代表模型" xmlns="http://www.w3.org/2000/svg"><title>${h(snapshot.metricName)} · ${scope==='global'?'全球模型':'国模'}</title>${body}</svg></div><p class="discover-chart-hint">左右滑动查看全部厂商 · 点击柱子查看榜单</p>`;
}
export function renderDiscoverRankings(payload){
 const snapshot=payload.snapshot,global=representatives(snapshot,'global'),domestic=representatives(snapshot,'domestic'),scores=[...global,...domestic].map(e=>e.score),low=Math.min(0,...scores),peak=Math.max(0,...scores),high=peak===0?1:Math.ceil(peak*1.1/10)*10,source=payload.meta?.sourceStates?.find(s=>s.id===snapshot?.sourceId),updated=snapshot?.sourceUpdatedAt||snapshot?.publishedAt||snapshot?.fetchedAt;
 const card=(scope,title,rows)=>`<article class="discover-rank-card" data-discover-ranking="${scope}" data-source-id="${h(snapshot?.sourceId||'')}" data-score-min="${low}" data-score-max="${high}"><header><div><p class="portal-kicker">${scope==='global'?'GLOBAL MODELS':'CHINESE MODELS'}</p><h3>${title}</h3><p>${rows.length?`当前来源前 ${rows.length} 家厂商 · 每家一个代表模型`:'当前来源暂无可用模型'}</p></div>${link('完整榜单 ↗',{view:'rankings',scope,...(snapshot?{source:snapshot.sourceId}:{})},'discover-rank-link')}</header>${rows.length?graphic(rows,scope,snapshot,low,high):`<p class="discover-rank-empty">${h(payload.reason||'暂缺此范围可用评测数据，可前往完整榜单选择来源。')}</p>`}</article>`;
 return `<section class="rd-section discover-rankings"><div class="rd-section-title"><div><span class="portal-kicker">选工具，也看依据</span><h2>AI 榜单速览</h2><p>全球模型与国模，一眼看清各家代表模型的能力。</p></div>${link('查看完整榜单',{view:'rankings'},'secondary-button')}</div><div class="discover-rank-grid">${card('global','全球模型',global)}${card('domestic','国模',domestic)}</div><p class="discover-rank-note">${snapshot?`${h(snapshot.metricName)} · ${h(source?.name||snapshot.sourceId)} · ${date(updated)}${source?.homepageUrl?' · '+external(source.homepageUrl,'数据来源'):''}<br>每家厂商取当前来源公开模型中成绩最佳的一款，不代表厂商所有模型的平均能力；仅展示前 8 家，同分沿用来源顺序。两图使用同一来源与刻度，${snapshot.higherIsBetter===false?'越低越好':'越高越好'}。${source?.status==='stale'?' 同步暂不可用，显示上次有效数据。':''}${source?.accessMode==='manual'?' 当前为公开快照。':''}`:'当前没有可用榜单，恢复同步后自动显示。'}</p></section>`;
}
