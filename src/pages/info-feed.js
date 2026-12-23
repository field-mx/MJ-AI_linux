import {mobileReaderFeedLine,sourceIdentity} from '../modules/mobile-reader-shell.js';
import {h,link} from '../modules/shared-ui.js';
import {newsImage,hasOriginalNewsImage} from '../modules/news-card.js';
import {renderInfoRankingPreview} from '../modules/info-ranking-preview.js';
import {infoChannels,infoChannel,infoSection,infoFeedQuery,infoFeedRoute,infoFeedDetail,infoItemKey} from '../modules/info-feed-data.js';

export function infoFeedOptions(rows,selected,label){return `<option value="">${label}</option>${selected&&!rows.some(row=>row.id===selected)?`<option selected value="${h(selected)}">当前筛选（分类暂未读取）</option>`:''}${rows.map(row=>`<option value="${h(row.id)}"${row.id===selected?' selected':''}>${h(row.name)}</option>`).join('')}`;}
const options=infoFeedOptions;
const readable=(item,route)=>infoSection(route)?item.kind==='source_case'||item.kind==='editorial_guide':item.kind==='news'&&hasOriginalNewsImage(item.infoMedia);
export function renderIndustryPicker(rows,route){
 if(infoSection(route)!=='industry'||!rows.length)return '';
 return `<nav class="info-industry-picker" aria-label="浏览行业">${[{name:'全部行业',id:''},...rows].map(({id,name})=>{const active=(route.industry||'')===id;return `<a data-route href="${h(href(infoFeedRoute(route,{industry:id,page:1})))}" class="info-industry-choice${active?' is-active':''}"${active?' aria-current="page"':''}>${h(name)}</a>`;}).join('')}</nav>`;
}
function card(item,route){
 const target=infoFeedDetail(item,route),cover=newsImage({...item.infoMedia,displayTitle:item.title},{showCaption:false});
 const heading=infoSection(route)?'h3':'h2';
 const source=item.source?.name||item.sourceTypeLabel||item.infoMedia?.sourceName||'觅解 AI';
 return `<article class="info-stream-card${cover?'':' info-stream-text'}" data-info-item="${h(infoItemKey(item))}" data-info-kind="${h(item.kind)}"${item.kind==='news'&&target?` data-card-reader="${h(item.id)}"`:''}>
  ${cover?`<div class="info-stream-cover" data-card-reader-cover>${target?`<a data-route href="${h(href(target))}" aria-label="阅读：${h(item.title)}">${cover}</a>`:cover}</div>`:''}
  <div class="info-stream-copy"><${h(heading)}>${target?link(item.title,target,'info-stream-title'):h(item.title)}</${h(heading)}>
   <p class="info-stream-caution" data-info-media-status${item.infoMediaError?'':' hidden'}>${item.infoMediaError?'图片暂时无法加载，可继续阅读。':''}</p>
  </div>
  ${mobileReaderFeedLine(sourceIdentity(source),item.liked,item.likeCount)}
 </article>`;
}
export function renderInfoFeedResults(data,route){
 if(data.readFailure)return '<div class="info-stream-empty"><h2>内容暂时读取失败</h2><p>请重新读取，这不表示没有相关资料。</p><button type="button" class="secondary-button" data-info-retry>重新读取</button></div>';
 const section=infoSection(route),items=data.items.filter(item=>readable(item,route));
 if(!items.length)return `<div class="info-stream-empty"><h2>暂无符合条件的已收录内容</h2><p>可以切换频道或调整筛选；没有结果不表示 AI 没有这项能力。</p>${link('返回推荐',infoFeedRoute({}, {page:1}),'secondary-button')}</div>${renderInfoLoadState(data)}`;
 const grid=`<div class="info-stream-grid">${renderInfoFeedCards(items,route)}</div>${renderInfoLoadState(data)}`;
 return section?`<section class="info-practice-list" aria-labelledby="info-practice-title"><div class="info-practice-heading"><h2 id="info-practice-title">文字资料</h2><span>${h(data.total)} 份</span></div>${grid}</section>`:grid;
}
export function renderInfoFeedCards(items,route){return items.filter(item=>readable(item,route)).map(item=>card(item,route)).join('');}
export function renderInfoLoadState(data){const more=data.hasMore??((data.lastPage||data.page)*data.pageSize<data.total);return `<div class="info-stream-end" data-info-stream-end role="status" aria-live="polite"><span data-info-load-message>${more?'继续向下浏览，自动加载更多':'暂时没有更多资讯了'}</span><button type="button" class="text-button" data-info-load-retry hidden>重试加载</button></div>`;}
export function renderInfoFeed(data,route={}, {rankingDashboard}={}){
 const channel=infoChannel(route),section=infoSection(route),query=infoFeedQuery(route),facets=data.facets||{},filtered=Boolean(query.q||query.industry||query.task);
 return `<section class="info-stream" data-info-feed data-info-loaded-pages="${h(data.loadedPages||1)}"><h1 class="sr-only" tabindex="-1">AI 资讯</h1>
 <div data-info-ranking-preview>${renderInfoRankingPreview(rankingDashboard,route)}</div>
 <div class="info-stream-toolbar"><nav class="info-stream-channels" aria-label="AI应用内容频道">${infoChannels.map(item=>`<a data-route class="info-stream-channel${channel.id===item.id?' is-active':''}" href="${h(href(infoFeedRoute(route,{channel:item.id,page:1})))}"${channel.id===item.id?' aria-current="page"':''}>${h(item.name)}</a>`).join('')}</nav><div class="info-stream-tools"><details class="info-stream-filter"><summary aria-label="筛选${filtered?'，已选':''}" title="筛选"${filtered?' class="is-filtered"':''}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></summary><form id="info-feed-filters" method="get" action="/"><input type="hidden" name="view" value="info"><input type="hidden" name="channel" value="${h(channel.id)}">${['sourceType','topic','sort','limit'].filter(key=>key==='sort'?route.sort:query[key]).map(key=>`<input type="hidden" name="${key}" value="${h(query[key])}">`).join('')}<label>关键词<input type="search" name="q" maxlength="200" value="${h(query.q||'')}" autocomplete="off" placeholder="例如：预测、图像、编程…"></label><label>工作行业<select name="industry">${options(facets.industries||[],query.industry,'全部行业')}</select></label><label>任务类型<select name="task">${options(facets.taskTypes||[],query.task,'全部任务')}</select></label><div><button class="primary-button" type="submit">应用筛选</button>${link('清除条件',infoFeedRoute(route,{q:undefined,industry:undefined,task:undefined,page:1}),'text-button')}</div></form></details><button type="button" class="info-stream-refresh" aria-label="刷新" title="刷新" ${section?'data-info-retry':'data-info-source-refresh'} aria-busy="false"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg></button></div></div>
 ${renderIndustryPicker(facets.industries||[],route)}
 <p class="info-stream-notice${data.readFailure||data.meta?.hasError||data.unavailable?'':' is-quiet'}" data-info-notice role="status" tabindex="-1">${data.readFailure?'本次读取未完成。':data.unavailable?'部分资料状态已变化，不可读入口已移除。':data.meta?.hasError?'部分来源尚未完成核对，当前为已保存的公开资料。':''}</p><div data-info-results>${renderInfoFeedResults(data,route)}</div>
 <button type="button" data-info-top class="info-back-to-top" aria-label="回到页面最上方" hidden><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 19V5m-7 7 7-7 7 7"/></svg></button></section>`;
}
function href(route){const params=new URLSearchParams();for(const [key,value]of Object.entries(route))if(value!==undefined&&value!==null&&value!=='')params.set(key,value);return '?'+params;}
