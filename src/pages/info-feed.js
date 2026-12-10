import {mobileReaderFeedLine,mobileReaderTextCover,sourceIdentity} from '../modules/mobile-reader-shell.js';
import {h,link,external} from '../modules/shared-ui.js';
import {newsImage,hasOriginalNewsImage} from '../modules/news-card.js';
import {renderInfoRankingPreview} from '../modules/info-ranking-preview.js';
import {infoChannels,infoChannel,infoSection,infoFeedQuery,infoFeedRoute,infoFeedDetail,infoItemKey} from '../modules/info-feed-data.js';

export function infoFeedOptions(rows,selected,label){return `<option value="">${label}</option>${selected&&!rows.some(row=>row.id===selected)?`<option selected value="${h(selected)}">当前筛选（分类暂未读取）</option>`:''}${rows.map(row=>`<option value="${h(row.id)}"${row.id===selected?' selected':''}>${h(row.name)}</option>`).join('')}`;}
const options=infoFeedOptions;
const practiceTypes={case:'应用案例 · 来源自述',tutorial:'实践教程',research:'研究资料'};
const readable=(item,route)=>infoSection(route)?item.kind==='source_case'||item.kind==='editorial_guide':item.kind==='news'&&hasOriginalNewsImage(item.infoMedia);
export function renderIndustryPicker(rows,route){
 if(infoSection(route)!=='industry'||!rows.length)return '';
 return `<nav class="info-industry-picker" aria-label="浏览行业">${[{name:'全部行业',id:''},...rows].map(({id,name})=>{const active=(route.industry||'')===id;return `<a data-route href="${h(href(infoFeedRoute(route,{industry:id,page:1})))}" class="info-industry-choice${active?' is-active':''}"${active?' aria-current="page"':''}>${h(name)}</a>`;}).join('')}</nav>`;
}
function card(item,route){
 const target=infoFeedDetail(item,route),section=infoSection(route),practice=item.practice,cover=newsImage({...item.infoMedia,displayTitle:item.title},{showCaption:false}),guide=item.kind==='editorial_guide',sourced=item.kind==='source_case';
 const hasBrief=Boolean(item.infoMedia?.aiBrief||item.aiBrief);
 const hasExtracted=Boolean(item.infoMedia?.extracted?.highlights?.length||item.extracted?.highlights?.length);
 const badgeText=hasBrief?'AI简报':hasExtracted?'原文要点':'';
 const nature=practiceTypes[practice?.type]||(guide?'编辑指南':sourced?'作者资料':item.infoMedia?.category||'AI资讯'),copy=practice?.summary||item.infoMedia?.summary||item.task||item.outputExample||item.source?.excerpt||'',source=item.source?.name||item.sourceTypeLabel||'来源归属待核',publishedAt=Object.hasOwn(item,'publishedAt')?item.publishedAt:item.infoMedia?.publishedAt,publicationDate=typeof publishedAt==='string'&&/^\d{4}-\d{2}-\d{2}/.test(publishedAt)?publishedAt.slice(0,10):null;
 const heading=section?'h3':'h2';
 const mobile=mobileReaderFeedLine(sourceIdentity(source),item.liked,item.likeCount);
 const textCover=cover?'':mobileReaderTextCover(copy||item.title);
 return `<article class="info-stream-card${cover?'':' info-stream-text'}" data-info-item="${h(infoItemKey(item))}" data-info-kind="${h(item.kind)}"${item.kind==='news'&&target?` data-card-reader="${h(item.id)}"`: ''}>${textCover}${cover?`<div class="info-stream-cover" data-card-reader-cover>${target?`<a data-route href="${h(href(target))}" aria-label="阅读：${h(item.title)}">${cover}</a>`:cover}</div>`:''}<div class="info-stream-copy"><p class="info-stream-nature">${h(nature)}${badgeText?` <span class="info-stream-badge">${badgeText}</span>`:''}</p><${heading}>${target?link(item.title,target,'info-stream-title'):h(item.title)}</${heading}>${copy?`<p class="info-stream-excerpt">${h(copy)}</p>`:''}${item.needsCheck||item.annotationMayBeOutdated?'<p class="info-stream-caution">来源有待核差异，请对照原文。</p>':''}<p class="info-stream-caution" data-info-media-status${item.infoMediaError?'':' hidden'}>${item.infoMediaError?'配图暂未核对，文字仍可阅读。':''}</p><p class="info-stream-source"><span>${h(source)}</span>${publicationDate?`<time datetime="${h(publicationDate)}">${h(publicationDate)}</time>`:''}</p><details class="info-stream-evidence" data-info-evidence="${h(infoItemKey(item))}"><summary>来源与说明</summary><p>${h(item.sourceNature||(guide?'本站编辑的起步示例，不是交付或收益证明。':'的输入、方法与使用前提。'))}</p>${item.classificationNote?`<p>${h(item.classificationNote)}</p>`:''}${item.source?.url?external(item.source.url,'查看原始出处'):''}</details></div>${mobile}</article>`;
}
export function renderInfoFeedResults(data,route){
 if(data.readFailure)return '<div class="info-stream-empty"><h2>内容暂时读取失败</h2><p>请重新读取，这不表示没有相关资料。</p><button type="button" class="secondary-button" data-info-retry>重新读取</button></div>';
 const section=infoSection(route),items=data.items.filter(item=>readable(item,route));
 if(!items.length)return `<div class="info-stream-empty"><h2>暂无符合条件的已收录内容</h2><p>可以切换频道或调整筛选；没有结果不表示 AI 没有这项能力。</p>${link('返回推荐',infoFeedRoute({}, {page:1}),'secondary-button')}</div>${renderInfoLoadState(data)}`;
 const grid=`<div class="info-stream-grid">${renderInfoFeedCards(items,route)}</div>${renderInfoLoadState(data)}`;
 return section?`<section class="info-practice-list" aria-labelledby="info-practice-title"><div class="info-practice-heading"><h2 id="info-practice-title">文字资料</h2><span>${data.total} 份</span></div>${grid}</section>`:grid;
}
export function renderInfoFeedCards(items,route){return items.filter(item=>readable(item,route)).map(item=>card(item,route)).join('');}
export function renderInfoLoadState(data){const more=data.hasMore??((data.lastPage||data.page)*data.pageSize<data.total);return `<div class="info-stream-end" data-info-stream-end role="status" aria-live="polite"><span data-info-load-message>${more?'继续向下浏览，自动加载更多':'暂时没有更多资讯了'}</span><button type="button" class="text-button" data-info-load-retry hidden>重试加载</button></div>`;}
export function renderInfoFeed(data,route={}, {rankingDashboard}={}){
 const channel=infoChannel(route),section=infoSection(route),query=infoFeedQuery(route),facets=data.facets||{},filtered=Boolean(query.q||query.industry||query.task);
 return `<section class="info-stream" data-info-feed data-info-loaded-pages="${data.loadedPages||1}"><h1 class="sr-only" tabindex="-1">AI 资讯</h1>
 <div data-info-ranking-preview>${renderInfoRankingPreview(rankingDashboard,route)}</div>
 <div class="info-stream-toolbar"><nav class="info-stream-channels" aria-label="AI应用内容频道">${infoChannels.map(item=>`<a data-route class="info-stream-channel${channel.id===item.id?' is-active':''}" href="${h(href(infoFeedRoute(route,{channel:item.id,page:1})))}"${channel.id===item.id?' aria-current="page"':''}>${h(item.name)}</a>`).join('')}</nav><div class="info-stream-tools"><details class="info-stream-filter"><summary>筛选${filtered?' · 已选':''}</summary><form id="info-feed-filters" method="get" action="/"><input type="hidden" name="view" value="info"><input type="hidden" name="channel" value="${h(channel.id)}">${['sourceType','topic','sort','limit'].filter(key=>key==='sort'?route.sort:query[key]).map(key=>`<input type="hidden" name="${key}" value="${h(query[key])}">`).join('')}<label>关键词<input type="search" name="q" maxlength="200" value="${h(query.q||'')}" autocomplete="off" placeholder="例如：预测、图像、编程…"></label><label>工作行业<select name="industry">${options(facets.industries||[],query.industry,'全部行业')}</select></label><label>任务类型<select name="task">${options(facets.taskTypes||[],query.task,'全部任务')}</select></label><div><button class="primary-button" type="submit">应用筛选</button>${link('清除条件',infoFeedRoute(route,{q:undefined,industry:undefined,task:undefined,page:1}),'text-button')}</div></form></details><details class="info-stream-more"><summary>更多</summary><div>${link('选工具',{view:'models'},'text-button')}${link('别人都在用AI做什么',infoFeedRoute({}, {channel:'cases'}),'text-button')}</div></details><button type="button" class="text-button info-stream-refresh" ${section?'data-info-retry':'data-info-source-refresh'} aria-busy="false">${section?'↻ 重新读取资料':'↻ 刷新资讯'}</button></div></div>
 ${renderIndustryPicker(facets.industries||[],route)}
 <div class="info-stream-directory"><details class="info-stream-coverage"><summary>收录范围与来源</summary><p>${h(data.meta?.coverage?.scopeText||'现有公开应用、编辑指南及资讯；来源材料')}</p><p>${section?'后台每 5 分钟检查公开来源，有符合条件的资料才会更新。应用案例、教程和研究资料均可核对原始出处。':'推荐图文仅展示有对应原图的报道；文字资料可切换频道或按行业查找。'}</p><button type="button" class="text-button" data-info-retry>重新读取资料</button></details><span class="info-stream-page-size">向下滚动 · 发现更多 AI 应用</span></div>
 <p class="info-stream-notice${data.readFailure||data.meta?.hasError||data.unavailable?'':' is-quiet'}" data-info-notice role="status" tabindex="-1">${data.readFailure?'本次读取未完成。':data.unavailable?'部分资料状态已变化，不可读入口已移除。':data.meta?.hasError?'部分来源尚未完成核对，当前为已保存的公开资料。':''}</p><div data-info-results>${renderInfoFeedResults(data,route)}</div>
 <button type="button" data-info-top class="info-back-to-top" aria-label="回到页面最上方" hidden><span aria-hidden="true">↑</span>回到顶部</button></section>`;
}
function href(route){const params=new URLSearchParams();for(const [key,value]of Object.entries(route))if(value!==undefined&&value!==null&&value!=='')params.set(key,value);return '?'+params;}
