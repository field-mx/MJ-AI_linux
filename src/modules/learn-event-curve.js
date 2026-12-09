import {h,external} from './shared-ui.js';

const brands={
 'openai-founded-2015':'openai','chatgpt-2022':'openai','alphago-2016':'google','transformer-2017':'google','deepseek-r1-2025':'deepseek','qwen-invite-2023':'qwen','kimi-k2-2025':'kimi','watson-jeopardy-2011':'ibm','siri-iphone-2011':'apple','google-brain-2012':'google','word2vec-2013':'google','dqn-atari-2013':'google','deepmind-google-2014':'google','resnet-2015':'microsoft','wavenet-2016':'google','alphago-zero-2017':'google','gpt-first-2018':'openai','bert-open-2018':'google','gpt2-2019':'openai','alphastar-2019':'google','gpt3-paper-2020':'openai','alphafold2-casp14-2020':'google','dalle-2021':'openai','copilot-preview-2021':'microsoft','stable-diffusion-2022':'stability','gpt4-2023':'openai','llama2-2023':'meta','gemini1-2023':'google','gpt4o-2024':'openai','o1-preview-2024':'openai','deepseek-v3-2024':'deepseek','qwen3-2025':'qwen','gpt5-2025':'openai','ai-math-research-2026':'openai','gpt6-broader-2026':'openai'
};
const dailyBrands=new Set(['openai','anthropic','google','qwen','deepseek','meta','mistral']);
const releaseBrands={'releases-openai':'openai','releases-deepmind':'google'};
const keywords={'imagenet-2009':'ImageNet','ilsvrc-2010':'ILSVRC','alexnet-2012':'AlexNet','deepmind-founded-2010':'DeepMind','gan-2014':'GAN','doubao-models-2024':'豆包','seedance-1-report-2025':'Seedance 1','seedance2-2026':'Seedance 2'};
const media={
 'deepseek-r1-2025':{src:'assets/portal/timeline/deepseek-r1-benchmark.jpg',width:4702,height:2787,alt:'DeepSeek-R1官方仓库发布的模型评测图',credit:'DeepSeek-AI · 原发布评测图（作者自测）',url:'https://github.com/deepseek-ai/DeepSeek-R1/blob/main/figures/benchmark.jpg',license:'MIT'},
 'kimi-k2-2025':{src:'assets/portal/timeline/kimi-k2-banner.png',width:1920,height:1080,alt:'Kimi K2官方仓库发布的模型介绍图',credit:'Moonshot AI · Kimi K2原发布介绍图',url:'https://github.com/MoonshotAI/Kimi-K2/blob/main/figures/banner.png',license:'Modified MIT'},
 'ai-math-research-2026':{src:'assets/portal/source-images/learn-math-overview.png',width:893,height:1263,alt:'OpenAI数学研究目录原PDF第1页',credit:'OpenAI · 数学研究目录首页',url:'https://github.com/openai/math/blob/main/overview.pdf',license:'Apache-2.0'}
};
const eventKeyword=event=>keywords[event.id]||event.title?.match(/[A-Za-z][A-Za-z0-9.+-]*(?:\s+[0-9.]+)?/)?.[0]||event.title||'事件';

function eventLogo(event){
 const brand=brands[event.id]||(dailyBrands.has(event.logo)?event.logo:releaseBrands[event.sourceId]),name=event.kind==='daily-report'?'讯':eventKeyword(event);
 const capitals=name.match(/[A-Z0-9]/g);
 const monogram=(capitals?.length>=2?capitals:[...name]).slice(0,2).join('');
 const image=brand?`<img data-ai-logo src="assets/portal/logos/${brand}.svg" width="29" height="29" loading="lazy" decoding="async" alt="" draggable="false">`:'';
 return image+`<span class="learn-event-monogram">${h(monogram)}</span>`;
}
function validDate(value){if(!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value||''))return false;const [year,month='01',day='01']=value.split('-'),full=year+'-'+month+'-'+day;return Number.isFinite(Date.parse(full))&&new Date(full).toISOString().slice(0,10)===full;}
function orderedEvents(items){
 const seen=new Set();
 return items.filter(e=>e.published!==false&&validDate(e.eventDate)&&!seen.has(e.id)&&seen.add(e.id))
  .sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id));
}

export function buildEventTimeline(items=[],monthKeys=[],dailyItems=[],dailyDay){
 const milestones=orderedEvents(items);
 const events=orderedEvents([...milestones,...dailyItems]);
 const milestoneCounts=new Map();
 for(const event of milestones){
  const year=Number(event.eventDate.slice(0,4));
  milestoneCounts.set(year,(milestoneCounts.get(year)||0)+1);
 }
 const byYear=new Map();
 for(const event of events){
  const year=Number(event.eventDate.slice(0,4));
  if(!byYear.has(year))byYear.set(year,[]);
  byYear.get(year).push(event);
 }
 const months=monthKeys.filter(month=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month));
 for(const month of months){
  const year=Number(month.slice(0,4));
  if(!byYear.has(year))byYear.set(year,[]);
 }
 const years=[...byYear.keys()].sort((a,b)=>a-b);
 return {events,byYear,years,months,milestoneCounts,dailyDay,first:years[0],last:years.at(-1)};
}

export function historyTimeline(data){
 return buildEventTimeline(data?.chartItems??data?.items??[],[...Object.keys(data?.months||{}),data?.month].filter(Boolean),data?.dailyItems||[],data?.daily?.day);
}

export function nearestTimelineYear(years,value){
 return years.reduce((nearest,year)=>Math.abs(year-value)<Math.abs(nearest-value)?year:nearest,years[0]);
}

export function timelinePosition(year,first,last){return first===last?.5:(year-first)/(last-first);}

const periodName=year=>year<1980?'人工智能的起点':year<2006?'机器学习走向应用':year<2017?'深度学习兴起':year<2022?'大模型逐步成形':'生成式 AI 走进日常';
const monthLabel=month=>Number(month.slice(5))+'月';
function compactDate(event){
 const [,month,day]=event.eventDate.split('-');
 if(day)return Number(month)+'月'+Number(day)+'日';
 return month?monthLabel(event.eventDate):event.dateLabel||event.eventDate;
}
function eventRow(event){
 return `<li><button class="learn-history-event" type="button" data-learn-event="${h(event.id)}" aria-haspopup="dialog" aria-expanded="false">
  <span class="learn-history-logo" aria-hidden="true">${eventLogo(event)}</span>
  <span class="learn-history-event-copy"><span class="learn-history-event-date"><time datetime="${h(event.eventDate)}">${h(compactDate(event))}</time>${event.verification?`<span> · ${h(event.verification)}</span>`:""}</span><strong>${h(event.title)}</strong></span>
  <span class="learn-history-chevron" aria-hidden="true">›</span>
 </button></li>`;
}

export function renderTimelineSelection(model,year,month){
 const all=model.byYear.get(year)||[],prefix=String(year)+'-';
 const months=[...new Set([...model.months,...all.map(row=>row.eventDate.slice(0,7))]
  .filter(value=>value.startsWith(prefix)))].sort();
 if(month&&!months.includes(month))months.push(month);
 const events=(month?all.filter(row=>row.eventDate===month||row.eventDate.startsWith(month+'-')):[...all]).sort((a,b)=>
  b.eventDate.localeCompare(a.eventDate)||Number(b.kind==='daily-highlight')-Number(a.kind==='daily-highlight')||
  String(b.publishedAt||'').localeCompare(a.publishedAt||'')||a.id.localeCompare(b.id));
 const limit=events.some(event=>event.verification)?6:4;
 const shown=events.slice(0,limit),more=events.slice(limit);
 const synced=model.dailyDay?.startsWith(prefix)?model.dailyDay:null;
 const list=rows=>`<ul aria-label="${year}年事件">${rows.map(eventRow).join('')}</ul>`;
 return `<div class="learn-history-selection-head">
   <div><p class="learn-history-year" aria-hidden="true">${year}</p><h3>${periodName(year)}</h3>${synced?`<p class="learn-history-sync">每日进展 · ${h(compactDate({eventDate:synced}))}同步</p>`:""}</div>
   <label class="learn-history-month"><span class="sr-only">选择月份</span><select data-history-month>
    <option value="">全年</option>${months.map(key=>`<option value="${h(key)}"${key===month?' selected':''}>${monthLabel(key)}</option>`).join('')}
   </select></label>
  </div><div class="learn-history-events">
   ${shown.length?list(shown):`<p class="learn-history-empty">${month?monthLabel(month):year+'年'}暂无已收录的事件。</p>`}
   ${more.length?`<details class="learn-history-more" data-learn-details="history-events"><summary>更多事件（${more.length}）</summary>${list(more)}</details>`:''}
  </div>`;
}

function renderYearChart(model){
 const {milestoneCounts,first,last}=model;
 const steps=last-first+1;
 const maximum=Math.max(1,...milestoneCounts.values());
 const width=Math.min(9,700/steps);
 const bars=[...milestoneCounts].map(([year,count])=>{
  const height=48*count/maximum;
  const x=1000*timelinePosition(year,first,last)-width/2;
  return `<rect data-history-bar="${year}" x="${x}" y="${56-height}" width="${width}" height="${height}" rx="2"/>`;
 }).join('');
 return `<svg viewBox="0 0 1000 56" preserveAspectRatio="none" aria-hidden="true"><path d="M0 56H1000" vector-effect="non-scaling-stroke"/>${bars}</svg>`;
}

function axisYears(first,last){
 const step=last-first>55?20:last-first>18?10:Math.max(1,Math.ceil((last-first)/4));
 const points=[first];
 for(let year=Math.ceil((first+step/2)/step)*step;year<last-step/2;year+=step)points.push(year);
 if(last!==first)points.push(last);
 return points;
}

export function renderEventTimeline(data){
 const history=data?.items||[],model=historyTimeline(data);
 const {first,last}=model,hasData=first!==undefined;
 const included=new Set(model.events.map(row=>row.id));
 const archive=orderedEvents(history).filter(row=>!included.has(row.id));
 return `<section class="learn-history" data-learn-chart aria-labelledby="learn-history-title">
  <header class="learn-history-heading">
   <h2 id="learn-history-title" class="sr-only">AI 历史长河</h2>
   ${hasData?`<p>${first===last?first:first+'–'+last}</p>`:''}
  </header>
  ${hasData?`<div class="learn-history-card">
   <div class="learn-history-controls">
    <div class="learn-history-tools">
     <div class="learn-history-step" role="group" aria-label="切换年份">
      <button type="button" data-history-step="-1" aria-label="上一个有记录的年份"${first===last?' disabled':''}>‹</button>
      <label class="learn-history-select"><span class="sr-only">选择年份</span><select data-history-year>
       ${model.years.map(year=>`<option value="${year}"${year===last?' selected':''}>${year}年</option>`).join('')}
      </select></label>
      <button type="button" data-history-step="1" aria-label="下一个有记录的年份" disabled>›</button>
     </div>
     <button class="learn-history-latest" type="button" data-history-latest disabled>最新</button>
    </div>
    <div class="learn-history-figure">
     <div class="learn-history-axis-caption"><span>各年里程碑</span><span data-history-count aria-hidden="true">${model.milestoneCounts.get(last)||0} 件</span></div>
     <div class="learn-history-plot" data-history-plot style="--history-position:${timelinePosition(last,first,last)}">
      ${renderYearChart(model)}<span class="learn-history-playhead" aria-hidden="true"></span>
      <input type="range" min="${first}" max="${last}" value="${last}" step="1" data-history-range
       aria-label="拖动浏览 AI 历史年份" aria-valuetext="${last}年，里程碑${model.milestoneCounts.get(last)||0}件"${first===last?' disabled':''}>
     </div>
     <div class="learn-history-ticks" aria-hidden="true">${axisYears(first,last).map(year=>`<span style="--tick-position:${timelinePosition(year,first,last)}">${year}</span>`).join('')}</div>
    </div>
   </div>
   <div class="learn-history-selection" data-history-selection>${renderTimelineSelection(model,last,'')}</div>
   ${data?.meta?.hasError?`<p class="learn-history-status">部分来源待核对，保留已收录内容。</p>`:''}
  </div>`:`<p class="learn-history-empty">暂未读取到大事件。</p>`}
  ${archive.length?`<details class="learn-history-archive" data-learn-details="history"><summary>其他原始记录（${archive.length}）</summary><ul>${archive.map(eventRow).join('')}</ul></details>`:''}
 </section>`;
}
export function renderEventReader(event,items=[]){
 const events=orderedEvents(items),index=events.findIndex(row=>row.id===event.id),image=media[event.id];
 const source=external(event.canonicalUrl,event.sourceName||'阅读原始来源');
 const summary=String(event.meaning||'暂无已核实说明，请阅读原始来源。').split(/(?<=[。！？])\s*/).filter(Boolean).map(p=>`<p>${h(p)}</p>`).join('');
 const context=index<0?[]:[['此前',events[index-1]],['此后',events[index+1]]].filter(([,row])=>row);
 return `<article class="learn-event-reader">
  <header class="marker-card-heading"><span class="marker-card-logo" data-marker-card-logo aria-hidden="true">${eventLogo(event)}</span><div><p class="learn-detail-date">${h(event.dateLabel||event.eventDate)}</p><h2 id="learn-dialog-title">${h(event.title)}</h2></div></header>
  <div class="learn-event-copy">${event.verification?`<p class="learn-fine">资料状态 · ${h(event.verification)}</p>`:""}${summary}${event.needsCheck?'<p>来源尚待重新核实，当前保留已收录资料。</p>':''}
   ${event.selectionReason?`<p><strong>${event.provisional?'暂定入选理由':'入选理由'}</strong> ${h(event.selectionReason)}</p>`:''}
   <p>${source}</p>${event.evidence?.some(item=>item.url!==event.canonicalUrl)?`<ul>${event.evidence.filter(item=>item.url!==event.canonicalUrl).map(item=>`<li>${external(item.url,item.title||'核对依据')}</li>`).join('')}</ul>`:''}
  </div>
  ${image?`<figure class="learn-event-media"><img data-event-image src="${image.src}" alt="${image.alt}" width="${image.width}" height="${image.height}" loading="lazy" decoding="async"><p data-event-image-error hidden>原图暂时无法加载，正文和来源仍可阅读。</p><figcaption>${h(image.credit)} · ${external(image.url,'图片原始出处')} · ${h(image.license)} · <a href="${image.src}" target="_blank" rel="noopener noreferrer">查看原图</a></figcaption></figure>`:''}
  ${event.sourceTitle?`<p class="learn-fine">原文标题：${h(event.sourceTitle)}</p>`:''}
  ${context.length?`<footer class="learn-event-context">${context.map(([label,row])=>`<p>${label} · ${h(row.dateLabel)}<br>${h(row.title)}</p>`).join('')}</footer>`:''}
 </article>`;
}
