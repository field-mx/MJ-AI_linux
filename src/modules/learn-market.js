import {date,external,h,link} from './shared-ui.js';
import {request} from './api-client.js';

const path='/api/public/learn-capital';
const stages={filed:'已递表',review:'审核阶段',effective:'登记生效',priced:'已定价',listed:'已上市',withdrawn:'已撤回'};
const tabNames={quotes:'核心行情',ipos:'IPO 动态'};
const markets={all:'全部精选',us:'美股 AI',hk:'港股 AI',cn:'A 股 AI'};
const indicators=['NVDA','MSFT','00700.HK','688256.SH'];
const defaultRowCount=8;
const favoritesKey='mijie.learn-capital.favorites';
const ranges={day:'单日',month:'月',year:'年度',all:'全部'};
const modeNames={real_time:'实时',delayed:'延迟',eod:'日终'};
const validText=(v,max=100)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,100}$/.test(v);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}.*)?$/.test(v)&&Number.isFinite(Date.parse(v.replace(' ','T')));
const safeLink=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url.href:null;}catch{return null;}};
const formatPrice=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:4}):'—';
const changeLabel=v=>Number.isFinite(v)?(v>0?'+':'')+v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'—';
const changeDirection=value=>Number.isFinite(value)?Math.sign(value):0;
const dateOnly=v=>v.slice(0,10);
const closeToMap=root=>root.parentElement?.querySelector('[data-atlas-stage]');
function normalizedQuote(row){
 const item=row.quote;
 if(!item||!Number.isFinite(item.price)||item.price<=0||!validDate(item.asOf)||!Object.hasOwn(modeNames,item.mode))return null;
 const positive=v=>Number.isFinite(v)&&v>0;
 const history=(Array.isArray(item.history)?item.history:[]).filter(p=>p&&validDate(p.date)&&dateOnly(p.date)<=dateOnly(item.asOf)&&positive(p.price)).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(-400).map(p=>{
  const close=positive(p.close)?p.close:p.price;
  return positive(p.open)&&positive(p.high)&&positive(p.low)?{date:p.date,price:p.price,open:p.open,high:Math.max(p.high,p.open,close),low:Math.min(p.low,p.open,close),close}:{date:p.date,price:p.price};
 });
 const percent=Number.isFinite(item.previousClose)&&item.previousClose>0?((item.price-item.previousClose)/item.previousClose)*100:item.changePercent;
 return {...item,history,changePercent:Number.isFinite(percent)?percent:null};
}

export function readLearnCapital(payload){
 const {quotes,ipos}=payload||{};
 if(!Array.isArray(quotes?.symbols)||!Array.isArray(ipos?.items)||!['not_connected','ready','stale','unavailable'].includes(quotes.status)||!['ready','stale','unavailable','pending'].includes(ipos.status))throw Error('无效的资本动态数据');
 const quoteIds=new Set(),ipoIds=new Set();
 const symbols=quotes.symbols.filter(row=>row&&validId(row.id)&&validText(row.name)&&validText(row.symbol,24)&&validText(row.exchange,40)&&safeLink(row.url)&&!quoteIds.has(row.id)&&quoteIds.add(row.id)).slice(0,30).map(row=>{
  const market=['us','hk','cn'].includes(row.market)?row.market:({USD:'us',HKD:'hk',CNY:'cn'})[row.currency];
  const relatedNews=(Array.isArray(row.relatedNews)?row.relatedNews:[]).filter(item=>item&&validId(item.id)&&validText(item.title,400)&&validDate(item.publishedAt)&&validText(item.sourceName,160)).slice(0,2).map(({id,title,publishedAt,sourceName})=>({id,title,publishedAt,sourceName}));
  return {...row,market,companyId:validId(row.companyId)?row.companyId:null,relatedNews,quote:['ready','stale'].includes(quotes.status)&&validText(row.currency,12)?normalizedQuote(row):null};
 });
 const items=ipos.items.filter(row=>row&&validId(row.id)&&validText(row.company,160)&&validText(row.market,80)&&validText(row.source,120)&&Object.hasOwn(stages,row.stage)&&['actual','expected'].includes(row.dateKind)&&validDate(row.date)&&safeLink(row.url)&&!ipoIds.has(row.id)&&ipoIds.add(row.id)).slice(0,30);
 const unicorns=(Array.isArray(payload.unicorns)?payload.unicorns:[]).filter(row=>row&&validText(row.name,160)&&Number.isFinite(row.valuationUsd)&&row.valuationUsd>0&&validDate(row.date)&&safeLink(row.sourceUrl)).sort((a,b)=>b.valuationUsd-a.valuationUsd);
 return {quotes:{status:quotes.status,lastSuccessAt:quotes.lastSuccessAt,symbols},ipos:{status:ipos.status,lastCheckedAt:ipos.lastCheckedAt,lastSuccessAt:ipos.lastSuccessAt,items},unicorns};
}

export function learnCapitalPoints(history,range){
 if(range==='day')return (Array.isArray(history)?history:[]).filter(p=>p&&validDate(p.date)).slice(-400);
 const byDay=new Map((Array.isArray(history)?history:[]).map(point=>[dateOnly(point.date),{...point,date:dateOnly(point.date)}]));
 const days=[...byDay.values()];
 if(!days.length||range==='year'||range==='all')return days.slice(-400);
 if(range==='week')return days.slice(-5);
 const end=new Date(days.at(-1).date+'T00:00:00Z'),offset=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth(),0)).getUTCDate();
 const cutoff=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-1,Math.min(end.getUTCDate(),offset))).toISOString().slice(0,10);
 return days.filter(point=>point.date>=cutoff);
}

export function renderLearnCapital(){
 return `<section class="learn-market" data-learn-capital aria-labelledby="learn-market-title">
  <header class="learn-market-head"><h2 id="learn-market-title">AI 资本风向标</h2></header>
  <div class="learn-market-indicators" data-capital-indicators hidden></div>
  <div class="learn-market-tabs" role="tablist" aria-label="AI 资本风向标分类" data-capital-tabs>
    ${Object.entries(tabNames).map(([id,label])=>`<button type="button" role="tab" id="learn-market-tab-${id}" data-capital-tab="${id}" aria-controls="learn-market-panel" aria-selected="${id==='quotes'}" tabindex="${id==='quotes'?0:-1}">${label}</button>`).join('')}
  </div>
  <div class="learn-market-panel" id="learn-market-panel" role="tabpanel" tabindex="0" aria-labelledby="learn-market-tab-quotes" data-capital-panel aria-busy="true"><p class="learn-market-empty">正在读取市场资料…</p></div>
  <p class="learn-market-disclosure">行情数据延迟约 15 分钟，公开资料整理</p>
 </section>`;
}

function chartTicks(data,range){
 if(!data.length)return [];
 const count=Math.min(data.length,5);
 const labels=[];
 const seen=new Set();
 for(let i=0;i<count;i++){
  const idx=count===1?0:Math.round((i*(data.length-1))/(count-1));
  const raw=data[idx].date;
  const label=range==='day'&&raw.length>10?raw.slice(11,16):raw.slice(0,10);
  if(!seen.has(label)){seen.add(label);labels.push({raw,label});}
 }
 return labels;
}

function renderChart(row,range,chartOverride=null){
 const sourceHistory=chartOverride?.history?.length?chartOverride.history:row.quote?.history||[];
 const data=learnCapitalPoints(sourceHistory,range);
 if(data.length<2)return '<p class="learn-market-empty">这个周期暂没有足够的历史报价。</p>';
 const positive=v=>Number.isFinite(v)&&v>0;
 const candles=data.map(p=>{
  const close=positive(p.close)?p.close:p.price,open=positive(p.open)?p.open:close;
  const high=positive(p.high)?Math.max(p.high,open,close):Math.max(open,close);
  const low=positive(p.low)?Math.min(p.low,open,close):Math.min(open,close);
  return {date:p.date,price:p.price,open,high,low,close};
 });
 const min=Math.min(...candles.map(d=>d.low)),max=Math.max(...candles.map(d=>d.high)),mid=(min+max)/2;
 const svgW=640,svgH=220,left=12,width=svgW-24;
 const yAt=v=>svgH-14-(min===max?.5:(v-min)/(max-min))*(svgH-28);
 const step=width/candles.length,bodyW=Math.max(2,Math.min(14,step*.62));
 const coords=candles.map((c,i)=>{
  const cx=left+(i+.5)*step,yHigh=yAt(c.high),yLow=yAt(c.low),yOpen=yAt(c.open),yClose=yAt(c.close);
  const rectY=Math.min(yOpen,yClose),rectH=Math.max(1.5,Math.abs(yClose-yOpen));
  const pct=c.open>0?((c.close-c.open)/c.open)*100:null;
  return {...c,cx,yHigh,yLow,rectY,rectH,pct,dir:c.close>=c.open?'rise':'fall'};
 });
 const last=coords.at(-1);
 const formatOhlc=c=>`${c.date} · 开 ${formatPrice(c.open)} · 高 ${formatPrice(c.high)} · 低 ${formatPrice(c.low)} · 收 ${formatPrice(c.close)}${Number.isFinite(c.pct)?` (${changeLabel(c.pct)})`:''} ${row.currency}`;
 const ticks=chartTicks(data,range);
 return `<div class="learn-market-chart" data-capital-chart data-currency="${h(row.currency)}">
  <output class="learn-market-ohlc" data-capital-value data-default-ohlc="${h(formatOhlc(last))}" data-default-x="${last.cx.toFixed(2)}" data-default-index="${coords.length-1}">${h(formatOhlc(last))}</output>
  <div class="learn-market-chart-body">
   <div class="learn-market-chart-scale"><span>${h(formatPrice(max))}</span><span>${h(formatPrice(mid))}</span><span>${h(formatPrice(min))}</span></div>
   <svg viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="${h(row.name+' '+ranges[range]+'K线走势，单位 '+row.currency)}">
    <path class="learn-market-guide" d="M${left} 14H${svgW-left} M${left} ${svgH/2}H${svgW-left} M${left} ${svgH-14}H${svgW-left}" />
    <line class="learn-market-cursor" data-capital-cursor x1="${last.cx.toFixed(2)}" x2="${last.cx.toFixed(2)}" y1="10" y2="${svgH-10}" />
    ${coords.map((c,i)=>`<g class="learn-market-candle" data-candle="${c.dir}" data-candle-index="${i}" data-x="${c.cx.toFixed(2)}" data-ohlc="${h(formatOhlc(c))}"${i===coords.length-1?' data-selected="true"':''}><line class="learn-market-candle-wick" x1="${c.cx.toFixed(2)}" x2="${c.cx.toFixed(2)}" y1="${c.yHigh.toFixed(2)}" y2="${c.yLow.toFixed(2)}" /><rect class="learn-market-candle-body" x="${(c.cx-bodyW/2).toFixed(2)}" y="${c.rectY.toFixed(2)}" width="${bodyW.toFixed(2)}" height="${c.rectH.toFixed(2)}" rx="0.8" /></g>`).join('')}
   </svg>
  </div>
  <div class="learn-market-chart-dates">${ticks.map(t=>`<time datetime="${h(t.raw)}">${h(t.label)}</time>`).join('')}</div>
 </div>`;
}

function renderIndicators(symbols){
 const items=indicators.map(code=>symbols.find(row=>row.symbol===code)).filter(Boolean);
 if(!items.length)return '';
 return `<span class="learn-market-indicators-label">AI 资本温度计</span>${items.map(row=>`<button type="button" data-capital-indicator="${h(row.id)}"><span>${h(row.name)} <small>${h(row.symbol)}</small></span><strong data-change="${changeDirection(row.quote?.changePercent)}"${Number.isFinite(row.quote?.changePercent)?'':' aria-label="暂无涨跌幅"'}>${h(changeLabel(row.quote?.changePercent))}</strong></button>`).join('')}`;
}

function renderSparkline(quote){
 const points=learnCapitalPoints(quote?.history||[],'week');
 if(points.length<2)return '';
 const prices=points.map(point=>point.price),low=Math.min(...prices),high=Math.max(...prices);
 const line=prices.map((price,index)=>{
  const x=2+index*44/(prices.length-1),y=16-(low===high?.5:(price-low)/(high-low))*14;
  return `${index?'L':'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
 }).join(' ');
 return `<svg class="learn-market-sparkline" viewBox="0 0 48 18" aria-hidden="true" focusable="false" data-change="${changeDirection(prices.at(-1)-prices[0])}"><path d="${line}"/></svg>`;
}

function renderQuoteRow(row,selected,favorite){
 const {quote}=row;
 return `<li><button type="button" class="learn-market-symbol" data-capital-symbol="${h(row.id)}" aria-pressed="${selected}">
  <span class="learn-market-identity"><strong>${h(row.name)}</strong><small>${h(row.symbol)}</small></span>
  ${validText(row.theme)?`<small class="learn-market-theme">${h(row.theme)}</small>`:''}
  <span class="learn-market-numeric">${quote?`<strong>${h(formatPrice(quote.price)+' '+row.currency)}</strong><small data-change="${changeDirection(quote.changePercent)}"${Number.isFinite(quote.changePercent)?'':' aria-label="暂无涨跌幅"'}>${h(changeLabel(quote.changePercent))}</small>`:'<small>暂无报价</small>'}</span>
  <span class="learn-market-spark">${renderSparkline(quote)}</span>
 </button><button type="button" class="learn-market-favorite" data-capital-favorite="${h(row.id)}" aria-pressed="${favorite}" aria-label="${h(row.name+' '+row.symbol+' 自选')}">${favorite?'★':'☆'}</button></li>`;
}

function renderQuoteDetail(row,range,status,chartOverride=null){
 const {quote}=row,marketStatus=quote?.marketStatus||row.marketStatus;
 const quoteMode=quote?.mode==='delayed'&&Number.isFinite(quote.delayMinutes)&&quote.delayMinutes>0?`延迟 ${quote.delayMinutes} 分钟`:modeNames[quote?.mode];
 const session=marketStatus==='closed'?'休市':marketStatus==='open'?'交易中':'';
 const stale=quote?.status==='stale'||!quote?.status&&status==='stale';
 return `<div class="learn-market-chart-pane" data-capital-detail>
  <div class="learn-market-chart-title"><h3 data-capital-heading tabindex="-1">${h(row.name)} · ${h(row.symbol)}</h3>${quoteMode?`<span class="learn-market-badge">${h(quoteMode+(session?' · '+session:''))}</span>`:''}</div>
  ${quote?`<p class="learn-market-timestamp">${stale?'暂未同步，显示上次有效行情 · ':''}报价时间：<time datetime="${h(quote.asOf)}">${h(date(quote.asOf))}</time>（北京时间）</p>
  <div class="learn-market-range" role="group" aria-label="股价图区间">${Object.entries(ranges).map(([id,label])=>`<button type="button" data-capital-range="${id}" aria-pressed="${range===id}">${label}</button>`).join('')}</div>
  ${renderChart(row,range,chartOverride)}`:'<p class="learn-market-empty">暂无站内报价，可查看交易所行情。</p>'}
  <div class="learn-market-news"><h4>相关 AI 资讯</h4>${row.relatedNews.length?`<ul>${row.relatedNews.map(item=>`<li>${link(item.title,{view:'article',id:item.id})}<small>${h(item.sourceName)} · <time datetime="${h(item.publishedAt)}">${h(dateOnly(item.publishedAt))}</time></small></li>`).join('')}</ul>`:'<p class="learn-market-empty">暂无关联资讯。</p>'}</div>
  <div class="learn-market-detail-links">${row.companyId?link('公司档案',{view:'learn',section:'present',scope:'global',company:row.companyId}):''}${external(safeLink(row.url),'交易所行情')}</div>
 </div>`;
}

function sortedSymbols(symbols,state){
 return symbols.filter(row=>state.market==='all'||row.market===state.market).sort((a,b)=>Number(state.favorites.has(b.id))-Number(state.favorites.has(a.id)));
}

function renderQuotes(quotes,state,chartCache){
 const symbols=sortedSymbols(quotes.symbols,state),shown=state.quotesExpanded?symbols:symbols.slice(0,defaultRowCount);
 const selected=symbols.find(row=>row.id===state.selected)||shown.find(row=>row.quote)||shown[0];
 const chartOverride=selected?chartCache?.get(`${selected.id}:${state.range}`):null;
 return `<div class="learn-market-filters" role="group" aria-label="按市场筛选">${Object.entries(markets).map(([id,label])=>`<button type="button" data-capital-market="${id}" aria-pressed="${id===state.market}">${label}</button>`).join('')}</div>
 ${selected?`<div class="learn-market-quotes"><div>
  <ul class="learn-market-quotes-rows">${shown.map(row=>renderQuoteRow(row,row===selected,state.favorites.has(row.id))).join('')}</ul>
  ${symbols.length>defaultRowCount?`<button class="learn-market-more" type="button" data-capital-quotes-more aria-expanded="${state.quotesExpanded}">${state.quotesExpanded?'收起行情':'展开全部 '+h(symbols.length)+' 只'}</button>`:''}
 </div>${renderQuoteDetail(selected,state.range,quotes.status,chartOverride)}</div>`:'<p class="learn-market-empty">该市场暂无收录标的。</p>'}`;
}

function renderIpos(ipos,expanded,loaded){
 const title={ready:'按发行人公告和正式文件核验。',pending:'正在等待首次 IPO 检查。',stale:'本轮部分来源未更新，显示最近核验的记录。',unavailable:'IPO 资料暂时不可用。'};
 const checked=validDate(ipos.lastCheckedAt)?`<span>检查于 <time datetime="${h(ipos.lastCheckedAt)}">${h(date(ipos.lastCheckedAt))}</time>（北京时间）</span>`:'';
 const backup=ipos.status==='stale'&&validDate(ipos.lastSuccessAt)?`<span>上次成功：<time datetime="${h(ipos.lastSuccessAt)}">${h(date(ipos.lastSuccessAt))}</time>（北京时间）</span>`:'';
 const items=expanded?ipos.items:ipos.items.slice(0,4);
 return `<div class="learn-market-meta"><span>${title[ipos.status]}</span>${checked}${backup}</div>
 ${items.length?`<ul class="learn-market-ipo-list">${items.map(row=>`<li>
  <div class="learn-market-ipo-identity"><strong>${h(row.company)}</strong><small>${h(row.market)}</small></div>
  <div class="learn-market-ipo-stage"><span class="learn-market-badge" data-stage="${row.stage}">${stages[row.stage]}</span><span>${row.dateKind==='expected'?'预计 ':''}<time datetime="${h(row.date)}">${h(dateOnly(row.date))}</time></span></div>
  <div class="learn-market-ipo-source">${external(safeLink(row.url),row.source)}${validText(row.note,320)?`<details data-capital-note="${h(row.id)}"><summary>说明</summary><p>${h(row.note)}</p></details>`:''}</div>
 </li>`).join('')}</ul>`:`<p class="learn-market-empty">${loaded&&ipos.status==='ready'?'暂无新核验的 IPO 进展。':''}</p>`}
 ${ipos.items.length>4?`<button class="learn-market-more" type="button" data-capital-more aria-expanded="${expanded}">${expanded?'收起':'查看更多动态'}</button>`:''}`;
}

function capitalizeSelection(root,state,payload,{interaction=false,chartCache}={}){
 const panel=root.querySelector('[data-capital-panel]');
 const doc=root.ownerDocument,focused=doc.activeElement,tracks=['capitalSymbol','capitalRange','capitalMore','capitalRetry','capitalFavorite','capitalMarket','capitalQuotesMore','capitalHeading'];
 const canKeepFocus=!interaction&&panel.contains(focused)&&focused!==panel;
 const focusKey=canKeepFocus?tracks.find(key=>key in focused.dataset):null;
 const focusValue=focusKey?focused.dataset[focusKey]:null;
 const focusHref=canKeepFocus&&focused.matches('a[href]')?focused.getAttribute('href'):null;
 const focusNote=canKeepFocus&&focused.matches('summary')?focused.closest('[data-capital-note]')?.dataset.capitalNote:null;
 const scrollTarget=!interaction?closeToMap(root):null,oldPosition=scrollTarget?.getBoundingClientRect().top;
 const wasAbove=oldPosition!=null&&root.getBoundingClientRect().bottom<=0;
 const opened=new Set([...panel.querySelectorAll('[data-capital-note][open]')].map(node=>node.dataset.capitalNote));
 const temperature=root.querySelector('[data-capital-indicators]'),indicators=renderIndicators(payload?.quotes.symbols||[]);
 if(indicators!==state.indicatorMarkup){
  const activeIndicator=focused?.dataset.capitalIndicator,offset=temperature.scrollLeft;
  temperature.innerHTML=indicators;temperature.hidden=!indicators;state.indicatorMarkup=indicators;
  temperature.scrollLeft=offset;
  if(activeIndicator)[...temperature.querySelectorAll('button')].find(button=>button.dataset.capitalIndicator===activeIndicator)?.focus({preventScroll:true});
 }
 for(const button of root.querySelectorAll('[data-capital-tab]')){
  const selected=button.dataset.capitalTab===state.tab;
  button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
 }
 panel.setAttribute('aria-labelledby','learn-market-tab-'+state.tab);
 panel.setAttribute('aria-busy',String(!payload&&!state.failed));
 if(!payload)panel.innerHTML=state.failed?`<p class="learn-market-empty">暂时无法读取市场资料。<button type="button" class="learn-market-more" data-capital-retry>重试</button></p>`:'<p class="learn-market-empty">正在读取市场资料…</p>';
 else {
  const content=state.tab==='ipos'?renderIpos(payload.ipos,state.expanded,true):renderQuotes(payload.quotes,state,chartCache);
  panel.innerHTML=content+(state.failed?'<p class="learn-market-timestamp">暂时未能刷新，保留已读资料。 <button class="learn-market-more" type="button" data-capital-retry>重试</button></p>':'');
 }
 for(const node of panel.querySelectorAll('[data-capital-note]'))if(opened.has(node.dataset.capitalNote))node.open=true;
 if(canKeepFocus){
  const node=focusKey?[...panel.querySelectorAll('button,[data-capital-heading]')].find(node=>node.dataset[focusKey]===focusValue):focusHref?[...panel.querySelectorAll('a[href]')].find(link=>link.getAttribute('href')===focusHref):focusNote?[...panel.querySelectorAll('[data-capital-note]')].find(note=>note.dataset.capitalNote===focusNote)?.querySelector('summary'):null;
  (node||panel).focus({preventScroll:true});
 }
 if(wasAbove&&scrollTarget.isConnected){
  const delta=scrollTarget.getBoundingClientRect().top-oldPosition;
  if(Math.abs(delta)>1)doc.defaultView.scrollBy({top:delta,behavior:'instant'});
 }
}

function selectCandle(chart,candle){
 if(!chart||!candle)return;
 const cursor=chart.querySelector('[data-capital-cursor]');
 if(cursor&&candle.dataset.x){
  cursor.setAttribute('x1',candle.dataset.x);
  cursor.setAttribute('x2',candle.dataset.x);
 }
 for(const node of chart.querySelectorAll('[data-candle-index]')){
  if(node===candle)node.setAttribute('data-selected','true');
  else node.removeAttribute('data-selected');
 }
 const output=chart.querySelector('[data-capital-value]');
 if(output&&candle.dataset.ohlc)output.textContent=candle.dataset.ohlc;
}

function resetCandle(chart){
 const output=chart?.querySelector('[data-capital-value]');
 if(!output)return;
 const defIdx=output.dataset.defaultIndex;
 const defCandle=chart.querySelector(`[data-candle-index="${defIdx}"]`);
 if(defCandle)selectCandle(chart,defCandle);
}

function readFavorites(win){
 try{
  const saved=JSON.parse(win.localStorage.getItem(favoritesKey));
  if(Array.isArray(saved))return new Set(saved.filter(validId).slice(0,30));
 }catch{/* Favorites remain available for this mount if storage is blocked. */}
 return new Set();
}

export function mountLearnCapital(root,{canUpdate=()=>true,isMapBusy=()=>false}={}){
 if(!root)return ()=>{};
 const doc=root.ownerDocument,win=doc.defaultView,controller=new AbortController();
 const state={tab:'quotes',selected:'',market:'all',range:'month',expanded:false,quotesExpanded:false,failed:false,favorites:readFavorites(win),indicatorMarkup:''};
 const {signal}=controller;
 const chartCache=new Map();
 let chartAbort=null;
 let data=null,signature='',visible=false,last=0,busy=false,pending=false;
 const paint=options=>capitalizeSelection(root,state,data,{...options,chartCache});
 async function loadChartForCurrent(){
  if(!data)return;
  const symbols=sortedSymbols(data.quotes.symbols,state),shown=state.quotesExpanded?symbols:symbols.slice(0,defaultRowCount);
  const selected=symbols.find(row=>row.id===state.selected)||shown.find(row=>row.quote)||shown[0];
  if(!selected||state.range==='month')return;
  const key=`${selected.id}:${state.range}`;
  if(chartCache.has(key))return;
  chartAbort?.abort();
  chartAbort=new AbortController();
  const stop=()=>chartAbort?.abort();
  signal.addEventListener('abort',stop,{once:true});
  try{
   const res=await request(`/api/public/learn-capital/chart?symbol=${encodeURIComponent(selected.id)}&range=${encodeURIComponent(state.range)}`,{signal:chartAbort.signal});
   if(signal.aborted||!root.isConnected)return;
   if(Array.isArray(res?.history)&&res.history.length){
    chartCache.set(key,res);
    paint({interaction:true});
   }
  }catch{/* Keep fallback or existing chart */}
  finally{signal.removeEventListener('abort',stop);}
 }
 function flush(){
  if(!pending||signal.aborted||isMapBusy()||doc.hidden||!root.isConnected)return;
  pending=false;paint();
 }
 async function update(force=false){
  if(signal.aborted||busy||!root.isConnected||doc.hidden||!force&&(!visible||!canUpdate()||Date.now()-last<60000))return;
  last=Date.now();busy=true;
  const attempt=new AbortController(),stop=()=>attempt.abort();
  signal.addEventListener('abort',stop,{once:true});
  const timeout=setTimeout(stop,10000);
  try{
   const payload=readLearnCapital(await request(path,{signal:attempt.signal}));
   if(signal.aborted||!root.isConnected)return;
   const next=JSON.stringify(payload);if(next!==signature||state.failed){data=payload;signature=next;state.failed=false;pending=true;}
  }catch{
   if(signal.aborted||!root.isConnected)return;
   if(!state.failed){state.failed=true;pending=true;}
  }finally{clearTimeout(timeout);signal.removeEventListener('abort',stop);busy=false;flush();}
 }
 const activate=(tab,focus=false)=>{
  if(state.tab!==tab){state.tab=tab;paint({interaction:true});}
  if(focus)root.querySelector('[data-capital-tab="'+tab+'"]')?.focus();
 };
 root.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button){
   const candle=event.target.closest('[data-candle-index]');
   const chart=candle?.closest('[data-capital-chart]');
   if(candle&&chart)selectCandle(chart,candle);
   return;
  }
  if(button.dataset.capitalTab){activate(button.dataset.capitalTab);return;}
  if(button.hasAttribute('data-capital-retry')){void update(true);return;}
  const {capitalIndicator,capitalSymbol,capitalMarket,capitalFavorite,capitalRange}=button.dataset;
  if(capitalIndicator){
   const row=data?.quotes.symbols.find(row=>row.id===capitalIndicator);
   if(!row)return;
   state.tab='quotes';state.selected=row.id;
   if(state.market!=='all'&&state.market!==row.market)state.market=row.market||'all';
   if(sortedSymbols(data.quotes.symbols,state).findIndex(item=>item.id===row.id)>=defaultRowCount)state.quotesExpanded=true;
   paint({interaction:true});
   root.querySelector('[data-capital-heading]')?.focus();
   return;
  }
  if(capitalSymbol)state.selected=capitalSymbol;
  else if(capitalMarket){state.market=capitalMarket;state.selected='';state.quotesExpanded=false;}
  else if(capitalFavorite){
   if(!state.favorites.delete(capitalFavorite))state.favorites.add(capitalFavorite);
   try{win.localStorage.setItem(favoritesKey,JSON.stringify([...state.favorites]));}catch{/* Keep the in-memory selection. */}
  }
  else if(capitalRange){state.range=capitalRange;paint();void loadChartForCurrent();return;}
  else if(button.hasAttribute('data-capital-quotes-more'))state.quotesExpanded=!state.quotesExpanded;
  else if(button.hasAttribute('data-capital-more'))state.expanded=!state.expanded;
  else return;
  // Preserve focus when replacing a control by its corresponding selected state.
  paint();
  if(capitalSymbol&&state.range!=='month')void loadChartForCurrent();
 },{signal});
 root.addEventListener('pointermove',event=>{
  const svg=event.target.closest?.('[data-capital-chart] svg');
  if(!svg)return;
  const chart=svg.closest('[data-capital-chart]');
  const candles=[...chart.querySelectorAll('[data-candle-index]')];
  if(!candles.length)return;
  const rect=svg.getBoundingClientRect();
  if(!rect.width)return;
  const ratio=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
  const idx=Math.min(candles.length-1,Math.max(0,Math.floor(ratio*candles.length)));
  selectCandle(chart,candles[idx]);
 },{signal});
 root.addEventListener('pointerleave',event=>{
  const svg=event.target.closest?.('[data-capital-chart] svg');
  if(svg)resetCandle(svg.closest('[data-capital-chart]'));
 },{signal,capture:true});
 root.addEventListener('keydown',event=>{
  if(!event.target.matches('[data-capital-tab]')||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
  event.preventDefault();
  const tabs=Object.keys(tabNames),index=tabs.indexOf(state.tab),step=event.key==='ArrowRight'?1:-1;
  const tab=event.key==='Home'?tabs[0]:event.key==='End'?tabs.at(-1):tabs[(index+step+tabs.length)%tabs.length];
  activate(tab,true);
 },{signal});
 const observer=new IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting);if(visible){flush();void update();}},{rootMargin:'240px 0px'});
 observer.observe(root);
 doc.addEventListener('visibilitychange',()=>{if(!doc.hidden){flush();void update();}},{signal});
 doc.addEventListener('close',flush,{capture:true,signal});
 // Pointer release can unblock an update that arrived during a world-map drag.
 doc.addEventListener('pointerup',()=>queueMicrotask(flush),{signal});
 const timer=win.setInterval(()=>{flush();void update();},60000);
 return ()=>{controller.abort();observer.disconnect();win.clearInterval(timer);};
}
