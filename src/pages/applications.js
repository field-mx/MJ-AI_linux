import {h,link,button,external,date} from '../modules/shared-ui.js';
import {applicationSearchReturn} from '../modules/application-search-context.js';

const missing='尚未提供，保持未知';
const shownDate=value=>value?/^\d{4}-\d{2}-\d{2}$/.test(value)?h(value):h(date(value)):'来源未提供';
const prose=value=>h(value||missing);
const activeIndustry=(route,meta)=>route.view==='industry'?route.id||'':route.industry||meta.industry||'';
const activeTask=(route,meta)=>route.task||meta.task||'';
function checkText(check){
 if(!check)return'尚无自动来源核对记录';
 if(check.lastCheckOutcome==='fetch_error')return'本次未能读取来源，保留已保存资料';
 if(check.lastCheckOutcome==='content_issue')return'原文证据待核对，保留可靠版本';
 if(check.lastCheckOutcome==='ready'&&!check.needsCheck)return'来源核对成功';
 return'最近核对结果未完整分类，保留可读资料';
}
function sourceDetails(item){
 const source=item.source,check=source?.check,urls=[...new Set((item.evidenceUrls||[]).filter(url=>url&&url!==source?.url))];
 return `<details class="application-source" data-application-source="${h(item.id)}"><summary>原始出处与核对时间</summary>${source?.url?`<p>${external(source.url,'阅读原始材料')}</p>`:'<p>原始材料链接待补充。</p>'}${source?.title||source?.excerpt?`<div class="application-original"><strong>原文节选</strong>${source.title?`<p>${h(source.title)}</p>`:''}${source.excerpt?`<p>${h(source.excerpt)}</p>`:''}</div>`:''}${urls.length?`<p>${urls.map((url,i)=>external(url,'补充依据 '+(i+1))).join(' · ')}</p>`:''}<dl class="application-dates"><div><dt>原始发表</dt><dd>${shownDate(item.publishedAt)}</dd></div><div><dt>原文修订</dt><dd>${shownDate(item.sourceUpdatedAt)}</dd></div><div><dt>本站整理</dt><dd>${item.curatedAt?shownDate(item.curatedAt):'未记录'}</dd></div><div><dt>最近核对</dt><dd>${check?.lastAttemptAt?shownDate(check.lastAttemptAt):'尚无记录'}</dd></div><div><dt>最近内容变化</dt><dd>${check?.lastContentChangeAt?shownDate(check.lastContentChangeAt):'尚无记录'}</dd></div></dl><p class="application-note">${h(checkText(check))}。</p></details>`;
}
function detailRoute(item,route,meta){
 const industry=activeIndustry(route,meta),id=industry&&industry!=='all'?industry:item.industryId||item.industryIds?.[0];
 return id?{view:'industry',id,applicationId:item.id,...(activeTask(route,meta)&&activeTask(route,meta)!=='all'?{task:activeTask(route,meta)}:{}),industry:industry&&industry!=='all'?industry:'all'}:null;
}
export function applicationListRoute(route={},meta={}){
 const search=applicationSearchReturn(route);if(search)return search;
 // The application list now lives in the AI 应用案例 hub; legacy industry/task filters no longer have a list view of their own.
 return{view:'works'};
}
const practiceTypes={case:'应用案例',tutorial:'实践教程',research:'研究资料'};
function practiceCard(item,route,meta,detailed){
 const {practice,source}=item,heading=detailed?'h2':'h4',target=detailRoute(item,route,meta);
 return `<article class="application-card${detailed?' application-card-detailed':''}" id="application-${h(item.id)}" data-application-id="${h(item.id)}" data-application-kind="source_case"><header><span class="application-kind">${h(practiceTypes[practice.type])}</span><${heading}>${h(detailed?'资料要点':item.title)}</${heading}><p class="application-nature">${h(practice.summary)}</p></header><p class="application-note">${h(practice.sourceName)}${practice.author&&practice.author!==practice.sourceName?' · '+h(practice.author):''}${item.publishedAt?' · '+shownDate(item.publishedAt):''}</p>${detailed?`<p class="application-classification">${h(item.classificationNote)}</p><p class="application-note">${h(item.limitations)}</p><div class="application-actions">${external(source.url,'阅读原文').replace('<a ','<a class="secondary-button" ')}${button('带这份公开资料到社区提问','community-compose',`data-kind="application" data-id="${h(item.id)}"`,'text-button')}</div>${practice.origin==='feed'?sourceDetails(item):''}`:target?link('了解详情',target,'secondary-button'):''}</article>`;
}
function card(item,route,meta,detailed){
 if(item.practice)return practiceCard(item,route,meta,detailed);
 const sourced=item.kind==='source_case',heading=detailed?'h3':'h4',target=detailRoute(item,route,meta),fields=detailed?[
  ['任务',item.task],['输入资料',item.inputExample],['方法 · '+(sourced?'作者说明':'编辑建议'),null],
  [sourced?'作者展示的产出':'期望输出示例',item.outputExample],['结果尺度与前提',item.resultScope],['限制与人工复核',item.limitations],
 ]:[['任务',item.task],[sourced?'作者展示的产出':'期望输出示例',item.outputExample],['限制与前提',item.limitations]];
 return `<article class="application-card${detailed?' application-card-detailed':''}" id="application-${h(item.id)}" data-application-id="${h(item.id)}" data-application-kind="${sourced?'source_case':'editorial_guide'}"><header><span class="application-kind">${sourced?'官方案例 / 研究报告':'起步指南'}</span>${route.view==='work'?'':`<${heading}>${h(item.title||'未命名应用资料')}</${heading}>`}${item.sourceNature?`<p class="application-nature">${h(item.sourceNature)}</p>`:''}</header>${item.annotationMayBeOutdated?'<p class="application-alert">原文已更新，请对照原始出处核对最新细节。</p>':''}${item.needsCheck?'<p class="application-alert">来源字段与本站整理存在差异，当前保留稳定版本。</p>':''}<dl class="application-fields">${fields.map(([label,value])=>`<div><dt>${h(label)}</dt><dd>${label.startsWith('方法 · ')?(item.aiAssistedSteps?.length?`<ol>${item.aiAssistedSteps.map(step=>`<li>${h(step)}</li>`).join('')}</ol>`:h(missing)):prose(value)}</dd></div>`).join('')}</dl>${detailed&&item.classificationNote?`<p class="application-classification">适用场景：${h(item.classificationNote)}</p>`:''}<div class="application-actions">${!detailed&&target?link('查看输入、方法与依据',target,'secondary-button'):''}${detailed?link('浏览模型目录',{view:'models'},'secondary-button'):''}${detailed&&route.view==='industry'?button('将这个场景带入需求草稿','industry-publish',`data-id="${h(item.id)}"`,'text-button'):''}${button('带这份公开资料到社区提问','community-compose',`data-kind="application" data-id="${h(item.id)}"`,'text-button')}</div>${sourced?sourceDetails(item):`<p class="application-note">整理日期：${item.curatedAt?shownDate(item.curatedAt):'未记录'}。</p>`}</article>`;
}

export function worksBackLink(introUrl){
 const label=introUrl?'返回案例介绍':'返回 AI 应用案例';
 return `<a class="back-link work-back-link"${introUrl?' data-work-back-intro':''} data-route href="${h(introUrl||'/?view=works')}" aria-label="${label}" title="${label}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg></a>`;
}

export function renderApplicationIntroduction(item){
 const industry=item.industryId||item.industryIds?.[0];
 return `<section class="work-detail" data-work-mode="intro" data-application-intro="${h(item.id)}">
  <header class="work-detail-head"><div class="work-title-row">
   ${worksBackLink()}
   <h1>${h(item.title)}</h1>
  </div></header>
  ${card(item,{view:'work'}, {},true)}
  ${industry?link('查看行业资料',{view:'industry',id:industry,applicationId:item.id},'text-button'):''}
 </section>`;
}

export function renderApplications(payload,route={}, {detailed=false,heading=true}={}){
 const {items=[],industries=[],taskTypes=[],meta={}}=payload||{},industry=activeIndustry(route,meta),task=activeTask(route,meta),selected=route.applicationId||null,visible=selected?items.filter(item=>item.id===selected):items,sources=visible.filter(item=>item.kind==='source_case'),guides=visible.filter(item=>item.kind!=='source_case'),selectionMissing=Boolean(meta.selectedMissing||selected&&!visible.length);
 const options=(rows,value,all)=>`<option value="">${all}</option>${value&&value!=='all'&&!rows.some(row=>row.id===value)?`<option value="${h(value)}" selected>${all.replace('全部','当前')}筛选（分类暂未读取）</option>`:''}${rows.map(row=>`<option value="${h(row.id)}"${row.id===value?' selected':''}>${h(row.name)}</option>`).join('')}`;
 const back=applicationListRoute(route,meta);
 return `<div class="applications-region" data-applications data-applications-revision="${h(meta.applicationRevision||'')}" data-applications-error="${Boolean(meta.hasError)}" data-applications-detailed="${Boolean(detailed)}" data-applications-heading="${Boolean(heading)}" data-applications-industry="${h(industry==='all'?'':industry)}" data-applications-task="${h(task==='all'?'':task)}">${heading?'<header class="applications-heading"><p class="portal-kicker">从具体工作出发</p><h2>AI 应用资料与实践</h2><p>按行业与任务浏览公开案例、研究报告与实操指南。</p></header>':''}${detailed||selected?`<p>${link('返回应用筛选结果',back,'text-button')}</p>`:''}<form id="application-filters" class="application-filters"><label for="application-industry">工作行业<select id="application-industry" name="industry">${options(industries,industry,'全部行业')}</select></label><label for="application-task">想完成的任务<select id="application-task" name="task">${options(taskTypes,task,'全部任务')}</select></label><div class="application-filter-actions"><button type="submit" class="secondary-button">筛选应用</button>${button('清除筛选','applications-clear','','text-button')}</div><p class="application-filter-draft" data-applications-filter-draft hidden>筛选条件尚未提交，列表仍按上次条件显示。</p></form><p class="application-notice" data-applications-notice role="status" aria-live="polite" tabindex="-1">${meta.hasError?'应用资料读取暂未完成，可重新读取。':''}</p>${selectionMissing?'<div class="application-empty"><h3>这份资料未收录或已撤回</h3><p>请选择其他公开资料，原有筛选可以保留。</p></div>':meta.hasError&&!visible.length?'<div class="application-empty"><h3>暂时无法读取应用资料</h3><p>当前无法判断是否有符合条件的资料，请重新读取。</p></div>':!visible.length?'<div class="application-empty"><h3>当前筛选条件暂无收录资料</h3><p>可清除筛选或调整行业、任务条件继续浏览。</p></div>':''}${selectionMissing||meta.hasError&&!visible.length?'':detailed?`<div class="application-detail-stack">${visible.map(item=>card(item,route,meta,true)).join('')}</div>`:`<section class="application-source-group"><h3>公开案例与研究报告 · ${sources.length} 份</h3>${sources.length?`<div class="application-grid">${sources.map(item=>card(item,route,meta,false)).join('')}</div>`:visible.length?'<p class="application-note">当前条件暂无公开案例，可查看下方起步指南。</p>':''}</section>${guides.length?`<details class="application-guides" data-application-source="editorial-guides"><summary>起步指南 · ${guides.length} 份</summary><div class="application-grid">${guides.map(item=>card(item,route,meta,false)).join('')}</div></details>`:''}`}<footer class="application-sync"><p>${meta.scheduled?'按来源周期自动核对。':'自动核对未开启。'} 最近完成：${meta.lastCompletedAt?shownDate(meta.lastCompletedAt):'尚无记录'} · 内容变化：${meta.lastContentChangeAt?shownDate(meta.lastContentChangeAt):'尚无记录'}（案例与指南均源自公开材料整理，具体落地效果请结合实际场景验证。）</p><button type="button" id="applications-retry" data-applications-retry class="secondary-button">重新读取应用资料</button></footer></div>`;
}
