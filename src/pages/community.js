import {communityAvatar} from '../modules/community-avatar.js';
import {h,link,date,external} from '../modules/shared-ui.js';
import {communityQuery,communityTopics,popularCommunityTags,communityPostRoute,communityReturnRoute,validateCommunityPayload} from '../modules/community-data.js';
import {readPublicReferences,renderPostReferences} from '../modules/public-references.js';
import {validateDiscussion} from '../modules/community-discussion-data.js';
import {prepareReplyEditor,renderReplyComposer,renderReplies} from './community-discussion.js';
import {loadInfoRankings,renderInfoRankingPreview} from '../modules/info-ranking-preview.js';

function image(item,{cover=false,lazy=cover}={}){return `<figure class="community-image" data-community-image-id="${h(item.id)}" aria-label="${h(item.alt||'帖子配图')}"><img src="${h(item.url)}" alt="${h(item.alt)}" width="${h(item.width)}" height="${h(item.height)}" ${lazy?'loading="lazy"':''} decoding="async"><figcaption data-community-image-error hidden>图片暂时无法加载，正文仍可阅读。</figcaption>${cover?'':`<a class="community-original-image" href="${h(item.url)}" target="_blank" rel="noopener noreferrer">查看原图</a>`}</figure>`;}
const badge=item=>item.automation===true?'<span class="community-robot">机器人</span>':item.editorial===true?'<span class="community-robot community-editorial">编辑精选</span>':'';
function author(item,{profile=false}={}){return `<div class="community-author">${communityAvatar(item.author)}<span class="community-author-name">${h(item.author.name)}</span>${badge(item)}</div>${profile&&item.author.publicProfile?'<p class="community-public-profile"><a data-route data-author-public-profile="'+h(item.author.publicProfile.id)+'" href="?view=expert&amp;id='+h(item.author.publicProfile.id)+'">作者自愿公开的服务资料</a></p>':''}`;}
function testLabel(item){return item.isTest?'<span class="community-test-label">隔离测试样例</span>':'';}
function communityWritingLinks(c,id,authorId){return link('写帖子',{view:'post-edit'},'primary-button')+link('我的帖子与草稿',{view:'my-posts'},'secondary-button')+link('我的回复与草稿',{view:'my-replies'},'text-button')+link('讨论通知',{view:'community-notifications'},'text-button')+(id&&authorId?(c.user?.id===authorId?link('编辑此帖',{view:'post-edit',id},'secondary-button'):'')+link('举报此帖',{view:'community-report',id},'text-button'):'')+(c.user?.isAdmin&&c.user.emailVerified&&!c.user.isDemo?link('社区举报管理',{view:'community-admin'},'text-button'):'');}
const formats=[{id:'all',name:'全部'},{id:'illustrated',name:'图文'},{id:'text',name:'文字'}];
export function renderCommunityResults(data,route){
 if(!data.items.length)return `<div class="rd-empty"><strong>${data.total?'这一页没有帖子':'没有找到符合条件的帖子'}</strong><p>${route.q?'试试更换关键词，或查看全部帖子。':communityQuery(route).format==='all'?'在社区分享一个你试过的 AI 用法，或抛出一个想讨论的问题。':'可以切换内容类型或主题查看其他帖子。'}</p>${link('查看全部帖子',{view:'community'},'secondary-button')}${link('发布帖子',{view:'post-edit'},'text-button')}</div>${pagination(data,route)}`;
 return `<div class="community-feed">${data.items.map(item=>{
  const tags=Array.isArray(item.tags)&&item.tags.length?`<div class="community-card-tags">${item.tags.slice(0,3).map(t=>`<span class="community-tag">#${h(t)}</span>`).join('')}</div>`:'';
  const likeCount=item.likeCount??0;
  const commentCount=item.commentCount??0;
  return `<article class="community-card${item.images.length?'':' community-card-text'}" data-post-id="${h(item.id)}" data-topic="${h(item.topic)}">${item.images.length?`<div class="community-card-cover">${image(item.images[0],{cover:true})}${item.images.length>1?`<span class="community-card-image-count" aria-label="${item.images.length} 张配图">${item.images.length} 图</span>`:''}</div>`:''}<div class="community-card-copy">${testLabel(item)}<p class="community-topic">${h(item.topicName)}</p><h2>${link(item.title,communityPostRoute(item.id,route),'community-card-title')}</h2><p class="community-excerpt">${h(item.subtitle||item.excerpt)}</p>${tags}</div><div class="community-card-footer">${author(item)}<div class="community-card-stats"><button type="button" class="community-stat-btn${item.liked?' is-active':''}" data-community-like="${h(item.id)}" aria-pressed="${item.liked?'true':'false'}" aria-label="点赞">${item.liked?'♥':'♡'} <span data-like-count>${likeCount}</span></button><a class="community-stat-link" data-route href="?view=post&amp;id=${encodeURIComponent(item.id)}#community-discussion-heading" aria-label="评论数">💬 ${commentCount}</a></div></div></article>`;
 }).join('')}</div>${pagination(data,route)}`;
}
function pagination(data,route){return data.total>data.pageSize||data.page>1?`<nav class="rd-pagination" aria-label="社区分页">${data.page>1?link('上一页',{...route,view:'community',page:data.page-1},'secondary-button'):''}<span>第 ${h(data.page)} 页 · 共 ${h(data.total)} 篇公开帖子</span>${data.page*data.pageSize<data.total?link('下一页',{...route,view:'community',page:data.page+1},'secondary-button'):''}</nav>`:'';}
function sourceLinks(item){
 if(!Array.isArray(item.sourceLinks))return '';
 const sources=item.sourceLinks.slice(0,8).flatMap(source=>{
  const href=typeof source==='string'?source:source?.url;
  try{const url=new URL(href);if(url.protocol!=='https:'||url.username||url.password)return [];return [external(url.href,source?.title||source?.label||source?.name||url.hostname)];}catch{return [];}
 });
 return sources.length?`<section class="community-editorial-sources" aria-label="资料出处"><h2>资料出处</h2><ul>${sources.map(source=>`<li>${source}</li>`).join('')}</ul></section>`:'';
}
export function renderCommunityPost(item,references=[]){
 const gallery=item.images.length?`<div class="community-gallery" data-community-gallery aria-label="帖子图片">
   ${item.images.map((x,i)=>`<div data-gallery-slide ${i?'hidden':''}><button type="button" class="community-gallery-zoom" data-community-lightbox-open="${i}" aria-label="点击放大查看图片">${image(x,{lazy:i>0})}</button></div>`).join('')}
   ${item.images.length>1?`<div class="community-gallery-nav"><button type="button" data-gallery-direction="-1" aria-label="上一张图片">‹</button><span data-gallery-count aria-live="polite">1 / ${item.images.length}</span><button type="button" data-gallery-direction="1" aria-label="下一张图片">›</button></div>`:''}
   <dialog class="community-lightbox" data-community-lightbox aria-label="图片大图浏览">
    <div class="community-lightbox-inner">
     <button type="button" class="secondary-button community-lightbox-close" data-lightbox-close aria-label="关闭大图">✕</button>
     <img class="community-lightbox-img" data-lightbox-img src="" alt="">
     <div class="community-lightbox-nav">
      ${item.images.length>1?'<button type="button" class="secondary-button" data-lightbox-prev>上一张</button><span data-lightbox-count></span><button type="button" class="secondary-button" data-lightbox-next>下一张</button>':'<span data-lightbox-count></span>'}
     </div>
    </div>
   </dialog>
 </div>`:'';
 const tags=Array.isArray(item.tags)&&item.tags.length?`<div class="community-post-tags">${item.tags.map(t=>`<a data-route class="community-tag" href="?view=community&amp;tag=${encodeURIComponent(t)}">#${h(t)}</a>`).join('')}</div>`:'';
 return `<article class="community-post" data-post-id="${h(item.id)}">
  ${gallery}
  <div class="community-post-copy">
  <div class="community-post-heading">
   <div class="community-post-author">${author(item,{profile:true})}${item.editorial===true||item.automation===true?'':`<button type="button" class="secondary-button" data-community-follow="${h(item.author.id)}">关注</button>`}</div>
   <details class="community-follow-list" data-community-follows hidden><summary>我的关注</summary><div data-community-follow-items></div></details>
   ${testLabel(item)}<h1>${h(item.title)}</h1>${item.subtitle?`<p class="community-post-subtitle">${h(item.subtitle)}</p>`:''}
   <div class="community-post-meta">${link('#'+item.topicName,{view:'community',topic:item.topic},'community-post-tag')}
   <p class="community-date"><time datetime="${h(item.publishedAt)}">${h(date(item.publishedAt))}</time>${item.updatedAt&&item.updatedAt!==item.publishedAt?' · 已编辑':''}</p></div>
   ${tags}
  </div>
  <div class="community-post-main"><div class="community-body">${h(item.body)}</div>${sourceLinks(item)}${renderPostReferences(references)}
   <div class="community-action-bar" data-community-action-bar>
    <button type="button" class="secondary-button community-action-btn${item.liked?' is-active':''}" data-community-like="${h(item.id)}" aria-pressed="${item.liked?'true':'false'}">${item.liked?'♥ 已赞':'♡ 点赞'} <span data-like-count>${item.likeCount??0}</span></button>
    <button type="button" class="secondary-button community-action-btn${item.bookmarked?' is-active':''}" data-community-bookmark="${h(item.id)}" aria-pressed="${item.bookmarked?'true':'false'}">${item.bookmarked?'★ 已收藏':'☆ 收藏'} <span data-bookmark-count>${item.bookmarkCount??0}</span></button>
    <a href="#community-discussion-heading" class="secondary-button community-action-btn">💬 评论 ${item.commentCount??0}</a>
    <button type="button" class="secondary-button community-action-btn" data-community-share>↗ 分享</button>
   </div>
  </div>
  </div>
 </article>`;
}
export function communityUnavailable(){return '<div class="rd-empty"><strong>这篇帖子暂时无法查看</strong><p>它可能尚未公开、已撤回或地址不存在。这里不会保留之前的正文和图片。</p></div>';}
const readError=()=>'<div class="rd-empty"><strong>社区内容暂时读取失败</strong><p>请稍后重新读取，这不表示社区没有内容。</p></div>';
export async function renderCommunity(route,c){
 const query=communityQuery(route);let payload=null,error=false;
 try{payload=validateCommunityPayload(await c.get('/api/public/community/posts',query));}catch(e){if(e.name==='AbortError')throw e;error=true;}
 c.communitySnapshot={route,payload,error};
 const rankings=await loadInfoRankings((path,query)=>c.get(path,query));
 c.infoRankingDashboard=rankings;
 const rankingPreview=`<div class="community-ranking-preview" data-info-ranking-preview>${renderInfoRankingPreview(rankings,route,undefined,{returnContext:false})}</div>`;
 const sideLinks=[['我的帖子与草稿','my-posts'],['我的回复与草稿','my-replies'],['讨论通知','community-notifications']];
 const topics=[{id:'all',name:'推荐'},...communityTopics];
 const sorts=[{id:'latest',name:'最新'},{id:'hot',name:'最热'},...(c.user?[{id:'bookmarked',name:'我的收藏'}]:[])];
 const tagOptions=[...new Set([...popularCommunityTags,...(query.tag&&!popularCommunityTags.includes(query.tag)?[query.tag]:[])])];
 return `<div class="community-stream">
  ${rankingPreview}
  <aside class="community-sidebar">
   <div class="community-sidebar-intro"><div><h1 class="community-stream-heading">AI 社区</h1><p>分享做法，聊聊 AI 怎样解决实际问题。</p></div><a class="primary-button community-stream-write" data-route href="?view=post-edit"><span class="community-stream-write-icon" aria-hidden="true">+</span>发布笔记</a></div>
   <nav class="community-topics" aria-label="AI社区频道">${topics.map(t=>`<a data-route class="community-topic-link${query.topic===t.id?' is-active':''}" href="${h(postChannelHref(t.id,query,route))}"${query.topic===t.id?' aria-current="page"':''}>${h(t.name)}</a>`).join('')}</nav>
   <details class="community-my-links"><summary>我的社区</summary><nav aria-label="我的社区">${sideLinks.map(([name,view])=>link(name,{view},'text-button')).join('')}</nav></details>
  </aside>
  <div class="community-feed-area">
   <div class="community-toolbar">
    <form id="community-filters" class="community-feed-search" method="get" action="/">
     <input type="hidden" name="view" value="community"><input type="hidden" name="topic" value="${h(query.topic)}"><input type="hidden" name="format" value="${h(query.format)}"><input type="hidden" name="sort" value="${h(query.sort)}"><input type="hidden" name="tag" value="${h(query.tag)}">
     <label class="community-search-label" for="community-search">搜索社区帖子</label><input id="community-search" name="q" type="search" maxlength="100" value="${h(query.q)}" placeholder="搜索社区帖子"><button type="submit" class="secondary-button">搜索</button>
    </form>
    <nav class="community-feed-options" aria-label="排序与帖子类型">
     ${sorts.map(({id,name})=>`<a class="${query.sort===id?'is-active':''}" data-route href="${h(communityFilterHref({...route,q:query.q,topic:query.topic,format:query.format,sort:id,tag:query.tag}))}"${query.sort===id?' aria-current="page"':''}>${name}</a>`).join('')}
     <span class="community-toolbar-sep" aria-hidden="true"></span>
     ${formats.map(({id,name})=>`<a class="${query.format===id?'is-active':''}" data-route href="${h(communityFilterHref({...route,q:query.q,topic:query.topic,format:id,sort:query.sort,tag:query.tag}))}"${query.format===id?' aria-current="page"':''}>${name}</a>`).join('')}
    </nav>
   </div>
   <nav class="community-tag-bar" aria-label="热门标签">
    <a data-route class="community-tag-pill${!query.tag?' is-active':''}" href="${h(communityFilterHref({...route,q:query.q,topic:query.topic,format:query.format,sort:query.sort,tag:''}))}">全部标签</a>
    ${tagOptions.map(t=>`<a data-route class="community-tag-pill${query.tag===t?' is-active':''}" href="${h(communityFilterHref({...route,q:query.q,topic:query.topic,format:query.format,sort:query.sort,tag:query.tag===t?'':t}))}">#${h(t)}</a>`).join('')}
   </nav>
   ${query.q?`<p class="community-search-feedback">“${h(query.q)}”的搜索结果 ${link('清除搜索',{...route,view:'community',q:undefined,page:1},'text-button')}</p>`:''}
   <p class="community-status${error?'':' community-notice-quiet'}" data-community-notice tabindex="-1" role="status">${error?'本次读取未完成。':'公开内容自动核对'} <button type="button" class="text-button" data-community-retry>重新读取</button></p>
   <section data-community-content aria-label="公开社区帖子">${payload?renderCommunityResults(payload,route):readError()}</section>
  </div>
 </div>`;
}
function communityFilterHref({q,topic,format,limit,sort,tag}){
 const params=new URLSearchParams({view:'community'});if(q)params.set('q',q);if(topic&&topic!=='all')params.set('topic',topic);if(limit)params.set('limit',limit);if(format&&format!=='all')params.set('format',format);if(sort&&sort!=='latest')params.set('sort',sort);if(tag)params.set('tag',tag);return '?'+params;
}
function postChannelHref(topic,query,route){return communityFilterHref({...route,q:query.q,topic,format:query.format,sort:query.sort,tag:query.tag});}
export async function renderPost(route,c){
 let payload=null,error=false,missing=false;
 const replySort=['oldest','latest','hot'].includes(route.replySort)?route.replySort:'oldest';
 const onlyAuthor=route.onlyAuthor==='1'||route.onlyAuthor===true;
 try{payload=validateDiscussion(await c.get('/api/public/community/posts/'+encodeURIComponent(route.id||'')+'/discussion',{page:route.replyPage||undefined,replyId:route.reply||undefined,limit:12,threaded:'1',thread:route.thread,threadPage:route.threadPage,sort:replySort==='oldest'?undefined:replySort,onlyAuthor:onlyAuthor?'1':undefined}),route.id);}catch(e){if(e.name==='AbortError')throw e;error=true;missing=e.status===404;}
 c.communitySnapshot={route,payload,error,missing};
 const referenceItems=payload?await readPublicReferences(payload.item.references||[],c.get):[];c.discussionSnapshot={route,payload,referenceItems};await prepareReplyEditor(route,c);
 if(missing)for(const card of c.communityOverlay?.background.querySelectorAll('[data-post-id]')||[])if(card.dataset.postId===route.id)card.remove();
 return `<div class="community-reading-layout">
  <div class="community-detail-actions">
   ${link('返回社区内容流',communityReturnRoute(route),'text-button community-return')}
   <button type="button" class="text-button" data-community-share>分享笔记</button>
   <a href="#community-discussion-heading" class="text-button" data-community-discussion-link ${payload?'':'hidden'}>查看评论</a>
   ${payload?.item?.canDelete?`<button type="button" class="text-button community-delete-btn" data-community-delete-post="${h(payload.item.id)}">删除笔记</button>`:''}
   <details class="community-reader-menu"><summary>更多</summary><div class="community-reader-menu-items">
    ${communityWritingLinks(c,route.id,payload?.item?.author?.id)}
    ${payload?'<button type="button" class="text-button" data-action="community-post-task">把这篇讨论带入任务草稿</button>':''}
    <button type="button" class="text-button" data-community-retry>重新读取讨论</button>
   </div></details>
  </div>
  <p data-community-share-status class="community-status" role="status"></p>
  <p class="community-status" data-community-notice tabindex="-1" role="status">${missing?'帖子目前不可公开读取。':error?'本次读取未完成。':''}</p>
  <div class="community-reader-post-layout"><section data-community-content aria-label="帖子正文">${payload?renderCommunityPost(payload.item,referenceItems):missing?communityUnavailable():readError()}</section>
  <section class="community-discussion" aria-labelledby="community-discussion-heading">
   <div class="community-discussion-head">
    <h2 id="community-discussion-heading" tabindex="-1">评论${payload?.item?.commentCount!==undefined?` (${h(payload.item.commentCount)})`:''}</h2>
    <nav class="community-discussion-filters" aria-label="评论排序与筛选">
     ${[['oldest','默认'],['latest','按最新'],['hot','按热度']].map(([id,name])=>link(name,{...route,replySort:id==='oldest'?undefined:id,replyPage:1},`text-button${replySort===id?' is-active':''}`)).join('')}
     ${link('只看楼主',{...route,onlyAuthor:onlyAuthor?undefined:'1',replyPage:1},`text-button${onlyAuthor?' is-active':''}`)}
    </nav>
   </div>
   <div data-discussion-replies tabindex="-1">${payload?renderReplies(payload.replies,route,c.user?.id,payload.item.author?.id):missing?'<p>父帖不可公开，回复不在这里展示。</p>':'<p>讨论读取未完成，可重新读取。</p>'}</div>
   ${renderReplyComposer(route,c)}
  </section></div>
 </div>`;
}
