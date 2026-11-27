import {date,external,h} from './shared-ui.js';
import {request} from './api-client.js';

const path='/api/public/learn-capital';
const stages={filed:'已递表',review:'审核阶段',effective:'登记生效',priced:'已定价',listed:'已上市',withdrawn:'已撤回'};
const tabNames={quotes:'上市行情',ipos:'IPO 动态'};
const ranges={week:'近 5 个交易日',month:'近 1 月'};
const modeNames={real_time:'实时',delayed:'延迟',eod:'日终'};
const validText=(v,max=100)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,100}$/.test(v);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(v)&&Number.isFinite(Date.parse(v));
const safeLink=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}};
const formatPrice=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:4}):'—';
const changeLabel=v=>Number.isFinite(v)?(v>0?'+':'')+v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':'暂无涨跌';
const dateOnly=v=>v.slice(0,10);
const closeToMap=root=>root.parentElement?.querySelector('[data-atlas-stage]');
function normalizedQuote(row){
 const item=row.quote;
 if(!item||!Number.isFinite(item.price)||item.price<=0||!validDate(item.asOf)||!Object.hasOwn(modeNames,item.mode))return null;
 const history=(Array.isArray(item.history)?item.history:[]).filter(p=>p&&validDate(p.date)&&dateOnly(p.date)<=dateOnly(item.asOf)&&Number.isFinite(p.price)&&p.price>0).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(-400);
 const percent=Number.isFinite(item.previousClose)&&item.previousClose>0?((item.price-item.previousClose)/item.previousClose)*100:item.changePercent;
 return {...item,history,changePercent:Number.isFinite(percent)?percent:null};
}

export function readLearnCapital(payload){
 const {quotes,ipos}=payload||{};
 if(!Array.isArray(quotes?.symbols)||!Array.isArray(ipos?.items)||!['not_connected','ready','stale','unavailable'].includes(quotes.status)||!['ready','stale','unavailable','pending'].includes(ipos.status))throw Error('无效的资本动态数据');
 const quoteIds=new Set(),ipoIds=new Set();
 const symbols=quotes.symbols.filter(row=>row&&validId(row.id)&&validText(row.name)&&validText(row.symbol,24)&&validText(row.exchange,40)&&safeLink(row.url)&&!quoteIds.has(row.id)&&quoteIds.add(row.id)).slice(0,6).map(row=>({...row,quote:['ready','stale'].includes(quotes.status)&&validText(row.currency,12)?normalizedQuote(row):null}));
 const items=ipos.items.filter(row=>row&&validId(row.id)&&validText(row.company,160)&&validText(row.market,80)&&validText(row.source,120)&&Object.hasOwn(stages,row.stage)&&['actual','expected'].includes(row.dateKind)&&validDate(row.date)&&safeLink(row.url)&&!ipoIds.has(row.id)&&ipoIds.add(row.id)).slice(0,30);
 return {quotes:{status:quotes.status,lastSuccessAt:quotes.lastSuccessAt,symbols},ipos:{status:ipos.status,lastCheckedAt:ipos.lastCheckedAt,lastSuccessAt:ipos.lastSuccessAt,items}};
}

export function learnCapitalPoints(history,range){
 const byDay=new Map(history.map(point=>[dateOnly(point.date),{date:dateOnly(point.date),price:point.price}]));
 const days=[...byDay.values()];
 if(!days.length)return days;
 if(range==='week')return days.slice(-5);
 const end=new Date(days.at(-1).date+'T00:00:00Z'),offset=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth(),0)).getUTCDate();
 const cutoff=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-1,Math.min(end.getUTCDate(),offset))).toISOString().slice(0,10);
 return days.filter(point=>point.date>=cutoff);
}

export function renderLearnCapital(){
 return `<section class="learn-market" data-learn-capital aria-labelledby="learn-market-title">
  <header class="learn-market-head"><h2 id="learn-market-title">AI 资本动态</h2>
   <div class="learn-market-tabs" role="tablist" aria-label="AI 资本动态分类" data-capital-tabs>
    ${Object.entries(tabNames).map(([id,label])=>`<button type="button" role="tab" id="learn-market-tab-${id}" data-capital-tab="${id}" aria-controls="learn-market-panel" aria-selected="${id==='quotes'}" tabindex="${id==='quotes'?0:-1}">${label}</button>`).join('')}
   </div>
  </header>
  <div class="learn-market-panel" id="learn-market-panel" role="tabpanel" tabindex="0" aria-labelledby="learn-market-tab-quotes" data-capital-panel aria-busy="true"><p class="learn-market-empty">正在读取市场资料…</p></div>
 </section>`;
}

function renderChart(row,range){
 const data=learnCapitalPoints(row.quote.history,range);
 const selected=data.at(-1);
 if(data.length<2)return '<p class="learn-market-empty">这个周期暂没有足够的历史报价。</p>';
 const min=Math.min(...data.map(d=>d.price)),max=Math.max(...data.map(d=>d.price)),height=132;
 const coords=data.map((point,index)=>[20+index*260/(data.length-1),height-12-(min===max?.5:(point.price-min)/(max-min))*(height-24)]);
 const line=coords.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
 const [x,y]=coords.at(-1);
 return `<div class="learn-market-chart" data-capital-chart>
  <div class="learn-market-chart-scale"><span>${h(formatPrice(max))}</span><span>${h(formatPrice(min))}</span></div>
  <svg viewBox="0 0 300 ${height}" role="img" aria-label="${h(row.name+' '+ranges[range]+'股价走势，单位 '+row.currency)}">
   <path class="learn-market-guide" d="M20 12H280 M20 66H280 M20 120H280" /><path class="learn-market-curve" d="${line}" /><circle data-capital-marker cx="${x}" cy="${y}" r="3.5" />
  </svg>
  <div class="learn-market-chart-dates"><time datetime="${h(data[0].date)}">${h(data[0].date)}</time><time datetime="${h(selected.date)}">${h(selected.date)}</time></div>
  <div class="learn-market-observation">
   <label>查看某天<select data-capital-observation>${data.map((entry,index)=>`<option value="${index}" data-x="${coords[index][0]}" data-y="${coords[index][1]}" data-price="${h(formatPrice(entry.price))}"${entry===selected?' selected':''}>${h(entry.date)}</option>`).join('')}</select></label>
   <output data-capital-value>${h(formatPrice(selected.price)+' '+row.currency)}</output>
  </div>
 </div>`;
}

function renderQuotes(quotes,selection,range){
 const {symbols}=quotes;
 const selected=symbols.find(row=>row.id===selection&&row.quote)||symbols.find(row=>row.quote);
 if(!selected){
  const state=quotes.status==='not_connected'?'本站行情暂未接入。可到交易所查看报价和走势。':'行情暂时不可用。可到交易所查看报价和走势。';
  return `<p class="learn-market-empty learn-market-quote-note">${state}</p>
  ${symbols.length?`<ul class="learn-market-outlinks">${symbols.map(row=>`<li><a href="${h(safeLink(row.url))}" target="_blank" rel="noopener noreferrer" aria-label="${h(row.name+' '+row.symbol+'：到 '+row.exchange+' 查看行情')}">
  <span><strong>${h(row.name)}</strong><small>${h(row.exchange)} · ${h(row.symbol)}</small></span><span aria-hidden="true">↗</span>
  </a></li>`).join('')}</ul>`:''}`;
 }
 const quote=selected.quote;
 const quoteMode=quote.mode==='delayed'&&Number.isFinite(quote.delayMinutes)&&quote.delayMinutes>0?`延迟 ${quote.delayMinutes} 分钟`:modeNames[quote.mode];
 const session=selected.marketStatus==='closed'?'休市':selected.marketStatus==='open'?'交易中':'';
 return `
 <div class="learn-market-quotes">
  <ul class="learn-market-quotes-rows">${symbols.map(row=>`<li>${row.quote?`<button type="button" data-capital-symbol="${h(row.id)}" aria-pressed="${row===selected}"><span><strong>${h(row.name)}</strong><small>${h(row.exchange+' · '+row.symbol)}</small></span><span class="learn-market-numeric"><strong>${h(formatPrice(row.quote.price)+' '+row.currency)}</strong><small data-change="${Math.sign(row.quote.changePercent||0)}">${h(changeLabel(row.quote.changePercent))}</small></span></button>`:`<a href="${h(safeLink(row.url))}" target="_blank" rel="noopener noreferrer"><span><strong>${h(row.name)}</strong><small>${h(row.exchange+' · '+row.symbol)}</small></span><span>去交易所查看 ↗</span></a>`}</li>`).join('')}</ul>
  <div class="learn-market-chart-pane">
   <div class="learn-market-chart-title"><h3>${h(selected.name)} · ${h(selected.symbol)}</h3><span class="learn-market-badge">${h(quoteMode)}${session?' · '+session:''}</span></div>
   <p class="learn-market-timestamp">${quotes.status==='stale'?'暂未同步，显示上次有效行情 · ':''}报价时间：<time datetime="${h(quote.asOf)}">${h(date(quote.asOf))}</time>（北京时间）</p>
   ${validDate(quotes.lastSuccessAt)?`<p class="learn-market-timestamp">上次成功检查：<time datetime="${h(quotes.lastSuccessAt)}">${h(date(quotes.lastSuccessAt))}</time>（北京时间）</p>`:''}
   <div class="learn-market-range" role="group" aria-label="股价图区间">${Object.entries(ranges).map(([id,label])=>`<button type="button" data-capital-range="${id}" aria-pressed="${range===id}">${label}</button>`).join('')}</div>
   ${renderChart(selected,range)}${external(safeLink(selected.url),'交易所行情')}
  </div>
 </div>`;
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

function capitalizeSelection(root,state,payload,{interaction=false}={}){
 const panel=root.querySelector('[data-capital-panel]');
 const doc=root.ownerDocument,focused=doc.activeElement,tracks=['capitalSymbol','capitalRange','capitalMore','capitalRetry','capitalObservation'];
 const canKeepFocus=!interaction&&panel.contains(focused)&&focused!==panel;
 const focusKey=canKeepFocus?tracks.find(key=>key in focused.dataset):null;
 const focusValue=focusKey?focused.dataset[focusKey]:null;
 const focusHref=canKeepFocus&&focused.matches('a[href]')?focused.getAttribute('href'):null;
 const focusNote=canKeepFocus&&focused.matches('summary')?focused.closest('[data-capital-note]')?.dataset.capitalNote:null;
 const scrollTarget=!interaction?closeToMap(root):null,oldPosition=scrollTarget?.getBoundingClientRect().top;
 const wasAbove=oldPosition!=null&&root.getBoundingClientRect().bottom<=0;
 const opened=new Set([...panel.querySelectorAll('[data-capital-note][open]')].map(node=>node.dataset.capitalNote));
 const observation=panel.querySelector('[data-capital-observation]')?.selectedOptions[0]?.textContent;
 for(const button of root.querySelectorAll('[data-capital-tab]')){
  const selected=button.dataset.capitalTab===state.tab;
  button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
 }
 panel.setAttribute('aria-labelledby','learn-market-tab-'+state.tab);
 panel.setAttribute('aria-busy',String(!payload&&!state.failed));
 if(!payload)panel.innerHTML=state.failed?`<p class="learn-market-empty">暂时无法读取市场资料。<button type="button" class="learn-market-more" data-capital-retry>重试</button></p>`:'<p class="learn-market-empty">正在读取市场资料…</p>';
 else panel.innerHTML=(state.tab==='quotes'?renderQuotes(payload.quotes,state.selected,state.range):renderIpos(payload.ipos,state.expanded,true))+(state.failed?'<p class="learn-market-timestamp">暂时未能刷新，保留已读资料。 <button class="learn-market-more" type="button" data-capital-retry>重试</button></p>':'');
 for(const node of panel.querySelectorAll('[data-capital-note]'))if(opened.has(node.dataset.capitalNote))node.open=true;
 if(observation&&!interaction){
  const select=panel.querySelector('[data-capital-observation]'),same=Array.from(select?.options||[]).find(option=>option.textContent===observation);
  if(same){select.value=same.value;placeObservation(select);}
 }
 if(canKeepFocus){
  const node=focusKey?[...panel.querySelectorAll('button,select')].find(node=>node.dataset[focusKey]===focusValue):focusHref?[...panel.querySelectorAll('a[href]')].find(link=>link.getAttribute('href')===focusHref):focusNote?[...panel.querySelectorAll('[data-capital-note]')].find(note=>note.dataset.capitalNote===focusNote)?.querySelector('summary'):null;
  (node||panel).focus({preventScroll:true});
 }
 if(wasAbove&&scrollTarget.isConnected){
  const delta=scrollTarget.getBoundingClientRect().top-oldPosition;
  if(Math.abs(delta)>1)doc.defaultView.scrollBy({top:delta,behavior:'instant'});
 }
}

function placeObservation(select){
 const option=select.selectedOptions[0],chart=select.closest('[data-capital-chart]');
 if(!option||!chart)return;
 chart.querySelector('[data-capital-marker]').setAttribute('cx',option.dataset.x);
 chart.querySelector('[data-capital-marker]').setAttribute('cy',option.dataset.y);
 const output=chart.querySelector('[data-capital-value]');
 output.textContent=option.dataset.price+' '+output.textContent.split(' ').at(-1);
}

export function mountLearnCapital(root,{canUpdate=()=>true,isMapBusy=()=>false}={}){
 if(!root)return ()=>{};
 const doc=root.ownerDocument,win=doc.defaultView,controller=new AbortController();
 const state={tab:'quotes',selected:'',range:'month',expanded:false,failed:false};
 const {signal}=controller;
 let data=null,signature='',visible=false,last=0,busy=false,pending=false;
 const paint=options=>capitalizeSelection(root,state,data,options);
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
  const button=event.target.closest('button');if(!button)return;
  if(button.dataset.capitalTab){activate(button.dataset.capitalTab);return;}
  if(button.hasAttribute('data-capital-retry')){void update(true);return;}
  if(button.dataset.capitalSymbol)state.selected=button.dataset.capitalSymbol;
  else if(button.dataset.capitalRange)state.range=button.dataset.capitalRange;
  else if(button.hasAttribute('data-capital-more'))state.expanded=!state.expanded;
  else return;
  // Preserve focus when replacing a control by its corresponding selected state.
  paint();
 },{signal});
 root.addEventListener('keydown',event=>{
  if(!event.target.matches('[data-capital-tab]')||!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
  event.preventDefault();
  const tab=event.key==='Home'?'quotes':event.key==='End'?'ipos':state.tab==='quotes'?'ipos':'quotes';
  activate(tab,true);
 },{signal});
 root.addEventListener('change',event=>{if(event.target.matches('[data-capital-observation]'))placeObservation(event.target);},{signal});
 const observer=new IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting);if(visible){flush();void update();}},{rootMargin:'240px 0px'});
 observer.observe(root);
 doc.addEventListener('visibilitychange',()=>{if(!doc.hidden){flush();void update();}},{signal});
 doc.addEventListener('close',flush,{capture:true,signal});
 // Pointer release can unblock an update that arrived during a world-map drag.
 doc.addEventListener('pointerup',()=>queueMicrotask(flush),{signal});
 const timer=win.setInterval(()=>{flush();void update();},60000);
 return ()=>{controller.abort();observer.disconnect();win.clearInterval(timer);};
}
