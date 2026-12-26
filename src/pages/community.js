import {renderCommunitySidebar,communityFilterHref} from './community-sidebar.js';
import {communityLikeButton} from '../modules/community-likes.js';
import {mobileReaderHeader,sourceIdentity} from '../modules/mobile-reader-shell.js';
import {communityAvatar} from '../modules/community-avatar.js';
import {creatorIdentity} from '../modules/creator-link.js';
import {h,link,date,external} from '../modules/shared-ui.js';
import {routeUrl} from '../modules/router.js';
import {communityQuery,popularCommunityTags,communityPostRoute,communityReturnRoute,validateCommunityPayload} from '../modules/community-data.js';
import {readPublicReferences,renderPostReferences} from '../modules/public-references.js';
import {validateDiscussion} from '../modules/community-discussion-data.js';
import {prepareReplyEditor,renderReplyComposer,renderReplies} from './community-discussion.js';

function image(item,{cover=false,lazy=cover}={}){return `<figure class="community-image" data-community-image-id="${h(item.id)}" aria-label="${h(item.alt||'帖子配图')}"><img src="${h(item.url)}" alt="${h(item.alt)}" width="${h(item.width)}" height="${h(item.height)}" ${lazy?'loading="lazy"':''} decoding="async"><figcaption data-community-image-error hidden>图片暂时无法加载，正文仍可阅读。</figcaption>${cover?'':`<a class="community-original-image" href="${h(item.url)}" target="_blank" rel="noopener noreferrer">查看原图</a>`}</figure>`;}
const badge=item=>item.automation===true?'<span class="community-robot">机器人</span>':item.editorial===true?'<span class="community-robot community-editorial">编辑精选</span>':'';
function author(item){return `<div class="community-author">${creatorIdentity(item.author,{linkable:!item.automation&&!item.editorial,className:'community-author-name'})}${badge(item)}</div>`;}
function testLabel(item){return item.isTest?'<span class="community-test-label">隔离测试样例</span>':'';}
function communityWritingLinks(c,id,authorId){return link('写帖子',{view:'post-edit'},'primary-button')+link('我的帖子与草稿',{view:'my-posts'},'secondary-button')+link('我的回复与草稿',{view:'my-replies'},'text-button')+link('讨论通知',{view:'community-notifications'},'text-button')+(id&&authorId?(c.user?.id===authorId?link('编辑此帖',{view:'post-edit',id},'secondary-button'):'')+link('举报此帖',{view:'community-report',id},'text-button'):'')+(c.user?.isAdmin&&c.user.emailVerified&&!c.user.isDemo?link('社区举报管理',{view:'community-admin'},'text-button'):'');}
const formats=[{id:'all',name:'全部'},{id:'illustrated',name:'图文'},{id:'text',name:'文字'}];
export function renderCommunityResults(data,route){
 if(!data.items.length)return `<div class="rd-empty"><strong>${data.total?'这一页没有帖子':'没有找到符合条件的帖子'}</strong><p>${route.q?'试试更换关键词，或查看全部帖子。':communityQuery(route).format==='all'?'在社区分享一个你试过的 AI 用法，或抛出一个想讨论的问题。':'可以切换内容类型或主题查看其他帖子。'}</p>${link('查看全部帖子',{view:'community'},'secondary-button')}${link('发布帖子',{view:'post-edit'},'text-button')}</div>${pagination(data,route)}`;
 return `<div class="community-feed">${data.items.map(item=>{
  return `<article class="community-card${item.video||item.images.length?'':' community-card-text'}" data-post-id="${h(item.id)}" data-topic="${h(item.topic)}">${item.video?videoCover(item):item.images.length?`<div class="community-card-cover">${image(item.images[0],{cover:true})}${item.images.length>1?`<span class="community-card-image-count" aria-label="${h(item.images.length)} 张配图">${h(item.images.length)} 图</span>`:''}</div>`:`<div class="community-card-cover"><div class="community-note-poster" aria-hidden="true"><strong>${h(item.title)}</strong><span>${h(item.subtitle||item.excerpt)}</span></div></div>`}<div class="community-card-copy">${testLabel(item)}<h2>${link(item.title,communityPostRoute(item.id,route),'community-card-title')}</h2></div><div class="community-card-footer">${author(item)}<div class="community-card-stats">${communityLikeButton(item,'card')}</div></div></article>`;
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
function videoCover(item){
 const poster=item.images[0]?image(item.images[0],{cover:true}):'<div class="community-video-placeholder" aria-hidden="true"></div>';
 return `<div class="community-card-cover community-video-cover">${poster}<span class="community-play-mark" aria-label="视频">▶ 视频</span></div>`;
}
function renderPostMedia(item){
 if(!item)return '';
 if(item.video){
  const poster=item.images[0];
  return `<video class="community-post-video" controls playsinline preload="metadata" src="/api/public/community/media/${h(item.video.id)}"${poster?` poster="/api/public/community/media/${h(poster.id)}"`:''} aria-label="${h(item.title)}"></video>`;
 }
 if(!item.images.length){
  const lead=item.body.trim().split(/\r?\n\s*\r?\n/,1)[0].replace(/\s+/g,' ');
  const excerpt=Array.from(lead);
  return `<div class="community-text-cover" aria-hidden="true">
   <span>#${h(item.topicName)}</span><strong>${h(item.title)}</strong>
   <p>${h(excerpt.slice(0,160).join(''))}${excerpt.length>160?'…':''}</p>
  </div>`;
 }
 const count=item.images.length;
 return `<div class="community-gallery" data-community-gallery aria-label="帖子图片">
   ${item.images.map((x,i)=>`<div class="community-gallery-slide" data-gallery-slide ${i?'hidden':''}><button type="button" class="community-gallery-zoom" data-community-lightbox-open="${i}" aria-label="放大第 ${i+1} 张图片">${image(x,{cover:true,lazy:i>0})}</button></div>`).join('')}
   ${count>1?`<span class="community-gallery-count" data-gallery-count aria-live="polite">1 / ${count}</span>
   <button type="button" class="community-gallery-arrow community-gallery-prev" data-gallery-direction="-1" aria-label="上一张图片">‹</button>
   <button type="button" class="community-gallery-arrow community-gallery-next" data-gallery-direction="1" aria-label="下一张图片">›</button>
   <div class="community-gallery-dots" aria-label="选择图片">${item.images.map((x,i)=>`<button type="button" data-gallery-index="${i}" aria-label="第 ${i+1} 张图片" aria-pressed="${i===0}"></button>`).join('')}</div>`:''}
   <dialog class="community-lightbox" data-community-lightbox aria-label="图片大图浏览">
    <div class="community-lightbox-inner">
     <button type="button" class="secondary-button community-lightbox-close" data-lightbox-close aria-label="关闭大图">×</button>
     <img class="community-lightbox-img" data-lightbox-img alt="">
     <div class="community-lightbox-nav">
      ${count>1?'<button type="button" class="secondary-button" data-lightbox-prev>上一张</button><span data-lightbox-count></span><button type="button" class="secondary-button" data-lightbox-next>下一张</button>':'<span data-lightbox-count></span>'}
      <a class="text-button" data-lightbox-original target="_blank" rel="noopener noreferrer">查看原图</a>
     </div>
    </div>
   </dialog>
 </div>`;
}
function renderPostHeader(item,route,c){
 const platform=Boolean(item?.automation||item?.editorial||item?.author?.isBot);
 const showFollow=item&&!platform&&!item.isTest&&c.user?.id!==item.author.id;
 const follow=showFollow?`<button type="button" class="community-follow-button" data-community-follow="${h(item.author.id)}" aria-pressed="${h(item.author.following===true)}">${item.author.following?'已关注':'关注'}</button>`:'';
 const menu=`<details class="community-reader-menu"><summary aria-label="更多帖子操作">···</summary><div class="community-reader-menu-items">
   ${item?'<button type="button" class="text-button desktop-post-share" data-community-share>分享笔记</button>':''}
   ${item?.canDelete?`<button type="button" class="text-button community-delete-btn" data-community-delete-post="${h(item.id)}">删除笔记</button>`:''}
   ${communityWritingLinks(c,route.id,item?.author?.id)}
   ${item?'<button type="button" class="text-button" data-action="community-post-task">把这篇讨论带入任务草稿</button>':''}
   <button type="button" class="text-button" data-community-retry>重新读取讨论</button>
  </div></details>`;
 const desktop=`<div class="desktop-post-header"><div class="community-reader-identity">
  ${item?`<div class="community-author">${creatorIdentity(item.author,{linkable:!platform,className:'community-author-name',schoolBadge:true})}${badge(item)}</div>`:''}
  ${!c.communityOverlay?link('返回社区',communityReturnRoute(route),'text-button community-return'):''}
 </div><div class="community-reader-controls">${follow}${menu}</div></div>`;
 const identity=item?creatorIdentity(item.author,{linkable:!platform,className:'mobile-reader-identity',schoolBadge:true}):sourceIdentity('AI 社区');
 return desktop+mobileReaderHeader(identity,follow,menu);
}
function renderPostCopy(item,references,missing){
 if(!item)return missing?communityUnavailable():readError();
 const tags=Array.isArray(item.tags)&&item.tags.length?`<div class="community-post-tags">${item.tags.map(t=>link('#'+t,{view:'community',tag:t},'community-tag')).join('')}</div>`:'';
 return `<article class="community-post-copy" data-post-id="${h(item.id)}">
  ${testLabel(item)}<h1>${h(item.title)}</h1>${item.subtitle?`<p class="community-post-subtitle">${h(item.subtitle)}</p>`:''}
  <div class="community-body">${h(item.body)}</div>
  ${tags}
  <div class="community-post-meta">${link(item.topicName,{view:'community',topic:item.topic},'community-post-tag')}
   <p class="community-date"><time datetime="${h(item.publishedAt)}">${h(date(item.publishedAt))}</time>${item.updatedAt&&item.updatedAt!==item.publishedAt?' · 已编辑':''}</p>
  </div>
  ${item.author.publicProfile?`<p class="community-public-profile">${link('作者自愿公开的服务资料',{view:'expert',id:item.author.publicProfile.id},'text-button').replace('<a ',`<a data-author-public-profile="${h(item.author.publicProfile.id)}" `)}</p>`:''}
  ${sourceLinks(item)}${renderPostReferences(references)}
 </article>`;
}
function renderPostReactions(item){
 if(!item)return '';
 return `${communityLikeButton(item,'post')}
 <button type="button" class="community-action-btn${item.bookmarked?' is-active':''}" data-community-bookmark="${h(item.id)}" aria-label="收藏" aria-pressed="${Boolean(item.bookmarked)}"><svg class="xhs-icon xhs-star" data-reaction-icon viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m12 3.2 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9L12 3.2Z"/></svg><span data-bookmark-count>${h(item.bookmarkCount??0)}</span></button>
 <button type="button" class="community-action-btn" data-community-discussion-link aria-label="查看评论"><svg class="xhs-icon" viewBox="0 0 24 24" width="25" height="25" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5.5l1.6-3.2A8.5 8.5 0 1 1 21 11.5Z"/><circle cx="9.5" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="11.5" r="1" fill="currentColor" stroke="none"/></svg><span data-comment-count>${h(item.commentCount??0)}</span></button>
 <button type="button" class="community-action-btn" data-community-repost="${h(item.id)}" aria-label="转发"><svg class="xhs-icon community-repost-icon" aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M14 5l7 6.5-7 6.5v-4C8.5 14 5.2 15.8 3 19c.8-5.5 4.2-9.5 11-10V5Z"/></svg></button>`;
}
export function renderCommunityPost(item,references=[],{route={view:'post',id:item?.id},c={},replies=null,missing=false,error=false}={}){
 const sort=route.replySort||'oldest';
 const onlyAuthor=route.onlyAuthor==='1'||route.onlyAuthor===true;
 const firstImg=item?.images?.[0];
 const initialAspect=firstImg?.width&&firstImg?.height&&firstImg.width>firstImg.height*1.08?'landscape':'portrait';
 return `<div class="community-reading-layout mobile-reader" data-mobile-reader data-reader-aspect="${initialAspect}">
  <div class="community-xhs-surface">
   <div class="community-xhs-media" data-community-media data-community-part>${renderPostMedia(item)}</div>
   <header class="community-xhs-header" data-community-author data-community-part>${renderPostHeader(item,route,c)}</header>
   <div class="community-xhs-scroll">
    <p data-community-share-status class="community-status" role="status"></p>
    <p class="community-status" data-community-notice tabindex="-1" role="status">${missing?'帖子目前不可公开读取。':error?'本次读取未完成。':''}</p>
    <section data-community-content data-community-part aria-label="帖子正文">${renderPostCopy(item,references,missing)}</section>
    <section class="community-discussion mobile-reader-comments" aria-labelledby="community-discussion-heading">
     <div class="community-discussion-head">
      <h2 id="community-discussion-heading" tabindex="-1">共 <span data-comment-count>${h(item?.commentCount??0)}</span> 条评论</h2>
      <nav class="community-discussion-filters" aria-label="评论排序与筛选">
       ${[['oldest','默认'],['latest','最新'],['hot','最热']].map(([id,name])=>link(name,{...route,reply:undefined,thread:undefined,threadPage:undefined,replySort:id==='oldest'?undefined:id,replyPage:1},`text-button${sort===id?' is-active':''}`)).join('')}
       ${link('只看作者',{...route,reply:undefined,thread:undefined,threadPage:undefined,onlyAuthor:onlyAuthor?undefined:'1',replyPage:1},`text-button${onlyAuthor?' is-active':''}`)}
      </nav>
     </div>
     <button type="button" class="xhs-comment-quick" ${!c.user||c.user.isDemo?'data-reply-login':'data-composer-trigger'}>${communityAvatar({...c.user,name:c.user?.name||'我'})}<span>有话要说，快来评论</span></button>
     <div data-discussion-replies tabindex="-1">${replies?renderReplies(replies,route,c.user?.id,item?.author.id,{mobile:c.mobileReaderEnabled}):missing?'<p>父帖不可公开，回复暂不可查看。</p>':''}</div>
    </section>
   </div>
  </div>
  <footer class="community-xhs-footer xhs-composer-footer" data-composer-footer data-composer-expanded="${c.replyWriter?.draft?.body||c.replyWriter?.draft?.imageIds?.length||c.replyWriter?.draft?.replyTo?'true':'false'}" data-composer-empty="${c.replyWriter?.draft?.body?.trim()||c.replyWriter?.draft?.imageIds?.length?'false':'true'}">
   <div class="xhs-composer-collapsed">
    <button type="button" class="xhs-composer-pill" ${!c.user||c.user.isDemo?'data-reply-login':'data-composer-trigger'} aria-label="写评论">${communityAvatar({...c.user,name:c.user?.name||'我'})}<svg class="xhs-pencil-icon" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg><span class="xhs-composer-pill-label">说点什么…</span></button>
    <div class="community-post-reactions xhs-composer-reactions" data-community-reactions data-community-part>${renderPostReactions(item)}</div>
   </div>
   ${renderReplyComposer(route,c)}
  </footer>
 </div>`;
}
export function communityUnavailable(){return '<div class="rd-empty"><strong>这篇帖子暂时无法查看</strong><p>它可能尚未公开、已撤回或地址不存在。这里不会保留之前的正文和图片。</p></div>';}
const readError=()=>'<div class="rd-empty"><strong>社区内容暂时读取失败</strong><p>请稍后重新读取，这不表示社区没有内容。</p></div>';
export async function renderCommunity(route,c){
 const query=communityQuery(route);let payload=null,error=false;
 try{payload=validateCommunityPayload(await c.get('/api/public/community/posts',query));}catch(e){if(e.name==='AbortError')throw e;error=true;}
 c.communitySnapshot={route,payload,error};
 const sorts=[{id:'latest',name:'最新'},{id:'hot',name:'最热'},...(c.user?[{id:'bookmarked',name:'我的收藏'}]:[])];
 const tagOptions=[...new Set([...popularCommunityTags,...(query.tag&&!popularCommunityTags.includes(query.tag)?[query.tag]:[])])];
 return `<div class="community-stream">
  ${renderCommunitySidebar(route)}
  <div class="community-feed-area">
   <div class="community-toolbar">
    <nav class="community-feed-options" aria-label="排序与帖子类型">
     ${sorts.map(({id,name})=>`<a class="${query.sort===id?'is-active':''}" data-route href="${h(communityFilterHref({...route,q:query.q,topic:query.topic,format:query.format,sort:id,tag:query.tag}))}"${query.sort===id?' aria-current="page"':''}>${h(name)}</a>`).join('')}
     <span class="community-toolbar-sep" aria-hidden="true"></span>
     ${formats.map(({id,name})=>`<a class="${query.format===id?'is-active':''}" data-route href="${h(communityFilterHref({...route,q:query.q,topic:query.topic,format:id,sort:query.sort,tag:query.tag}))}"${query.format===id?' aria-current="page"':''}>${h(name)}</a>`).join('')}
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
export async function renderPost(route,c){
 let payload=null,error=false,missing=false;
 const replySort=['oldest','latest','hot'].includes(route.replySort)?route.replySort:'oldest';
 const onlyAuthor=route.onlyAuthor==='1'||route.onlyAuthor===true;
 try{payload=validateDiscussion(await c.get('/api/public/community/posts/'+encodeURIComponent(route.id||'')+'/discussion',{page:route.replyPage||undefined,replyId:route.reply||undefined,limit:12,threaded:'1',thread:route.thread,threadPage:route.threadPage,sort:replySort==='oldest'?undefined:replySort,onlyAuthor:onlyAuthor?'1':undefined}),route.id);}catch(e){if(e.name==='AbortError')throw e;error=true;missing=e.status===404;}
 c.communitySnapshot={route,payload,error,missing};
 const referenceItems=payload?await readPublicReferences(payload.item.references||[],c.get):[];c.discussionSnapshot={route,payload,referenceItems};await prepareReplyEditor(route,c);
 if(missing)for(const card of c.communityOverlay?.background.querySelectorAll('[data-post-id]')||[])if(card.dataset.postId===route.id)card.remove();
 return renderCommunityPost(payload?.item,referenceItems,{route,c,replies:payload?.replies,missing,error});
}
