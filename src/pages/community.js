import {communityAvatar} from '../modules/community-avatar.js';
import {h,link,date,external} from '../modules/shared-ui.js';
import {communityQuery,communityTopics,communityPostRoute,communityReturnRoute,validateCommunityPayload} from '../modules/community-data.js';
import {readPublicReferences,renderPostReferences} from '../modules/public-references.js';
import {validateDiscussion} from '../modules/community-discussion-data.js';
import {prepareReplyEditor,renderReplyComposer,renderReplies} from './community-discussion.js';

function image(item,{cover=false,lazy=cover}={}){return `<figure class="community-image" data-community-image-id="${h(item.id)}" aria-label="${h(item.alt||'帖子配图')}"><img src="${h(item.url)}" alt="${h(item.alt)}" width="${h(item.width)}" height="${h(item.height)}" ${lazy?'loading="lazy"':''} decoding="async"><figcaption data-community-image-error hidden>图片暂时无法加载，正文仍可阅读。</figcaption>${cover?'':`<a class="community-original-image" href="${h(item.url)}" target="_blank" rel="noopener noreferrer">查看原图</a>`}</figure>`;}
const badge=item=>item.automation===true?'<span class="community-robot">机器人</span>':item.editorial===true?'<span class="community-robot community-editorial">编辑精选</span>':'';
function author(item,{profile=false}={}){return `<div class="community-author">${communityAvatar(item.author)}<span class="community-author-name">${h(item.author.name)}</span>${badge(item)}</div>${profile&&item.author.publicProfile?'<p class="community-public-profile"><a data-route data-author-public-profile="'+h(item.author.publicProfile.id)+'" href="?view=expert&amp;id='+h(item.author.publicProfile.id)+'">作者自愿公开的服务资料</a></p>':''}`;}
function testLabel(item){return item.isTest?'<span class="community-test-label">隔离测试样例</span>':'';}
function communityWritingLinks(c,id,authorId){return link('写帖子',{view:'post-edit'},'primary-button')+link('我的帖子与草稿',{view:'my-posts'},'secondary-button')+link('我的回复与草稿',{view:'my-replies'},'text-button')+link('讨论通知',{view:'community-notifications'},'text-button')+(id&&authorId?(c.user?.id===authorId?link('编辑此帖',{view:'post-edit',id},'secondary-button'):'')+link('举报此帖',{view:'community-report',id},'text-button'):'')+(c.user?.isAdmin&&c.user.emailVerified&&!c.user.isDemo?link('社区举报管理',{view:'community-admin'},'text-button'):'');}
const formats=[{id:'all',name:'全部'},{id:'illustrated',name:'图文'},{id:'text',name:'文字'}];
export function renderCommunityResults(data,route){
 if(!data.items.length)return `<div class="rd-empty"><strong>${data.total?'这一页没有帖子':'没有找到符合条件的帖子'}</strong><p>${route.q?'试试更换关键词，或查看全部帖子。':communityQuery(route).format==='all'?'在社区分享一个你试过的 AI 用法，或抛出一个想讨论的问题。':'可以切换内容类型或主题查看其他帖子。'}</p>${link('查看全部帖子',{view:'community'},'secondary-button')}${link('发布帖子',{view:'post-edit'},'text-button')}</div>${pagination(data,route)}`;
 return `<div class="community-feed">${data.items.map(item=>`<article class="community-card${item.images.length?'':' community-card-text'}" data-post-id="${h(item.id)}" data-topic="${h(item.topic)}">${item.images.length?`<div class="community-card-cover">${image(item.images[0],{cover:true})}${item.images.length>1?`<span class="community-card-image-count" aria-label="${item.images.length} 张配图">${item.images.length} 图</span>`:''}</div>`:''}<div class="community-card-copy">${testLabel(item)}<p class="community-topic">${h(item.topicName)}</p><h2>${link(item.title,communityPostRoute(item.id,route),'community-card-title')}</h2><p class="community-excerpt">${h(item.subtitle||item.excerpt)}</p></div><div class="community-card-footer">${author(item)}<time datetime="${h(item.publishedAt)}" title="${h(date(item.publishedAt))}">${h(date(item.publishedAt).split(' ')[0])}</time></div></article>`).join('')}</div>${pagination(data,route)}`;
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
   ${item.images.map((x,i)=>`<div data-gallery-slide ${i?'hidden':''}>${image(x,{lazy:i>0})}</div>`).join('')}
   ${item.images.length>1?`<div class="community-gallery-nav"><button type="button" data-gallery-direction="-1" aria-label="上一张图片">‹</button><span data-gallery-count aria-live="polite">1 / ${item.images.length}</span><button type="button" data-gallery-direction="1" aria-label="下一张图片">›</button></div>`:''}
 </div>`:'';
 return `<article class="community-post" data-post-id="${h(item.id)}">
  ${gallery}
  <div class="community-post-copy">
  <div class="community-post-heading">
   <div class="community-post-author">${author(item,{profile:true})}${item.editorial===true||item.automation===true?'':`<button type="button" class="secondary-button" data-community-follow="${h(item.author.id)}">关注</button>`}</div>
   <details class="community-follow-list" data-community-follows hidden><summary>我的关注</summary><div data-community-follow-items></div></details>
   ${testLabel(item)}<h1>${h(item.title)}</h1>${item.subtitle?`<p class="community-post-subtitle">${h(item.subtitle)}</p>`:''}
   <div class="community-post-meta">${link('#'+item.topicName,{view:'community',topic:item.topic},'community-post-tag')}
   <p class="community-date"><time datetime="${h(item.publishedAt)}">${h(date(item.publishedAt))}</time>${item.updatedAt&&item.updatedAt!==item.publishedAt?' · 已编辑':''}</p></div>
  </div>
  <div class="community-post-main"><div class="community-body">${h(item.body)}</div>${sourceLinks(item)}${renderPostReferences(references)}</div>
  </div>
 </article>`;
}
export function communityUnavailable(){return '<div class="rd-empty"><strong>这篇帖子暂时无法查看</strong><p>它可能尚未公开、已撤回或地址不存在。这里不会保留之前的正文和图片。</p></div>';}
const readError=()=>'<div class="rd-empty"><strong>社区内容暂时读取失败</strong><p>请稍后重新读取，这不表示社区没有内容。</p></div>';
export async function renderCommunity(route,c){
 const query=communityQuery(route);let payload=null,error=false;
 try{payload=validateCommunityPayload(await c.get('/api/public/community/posts',query));}catch(e){if(e.name==='AbortError')throw e;error=true;}
 c.communitySnapshot={route,payload,error};
 const sideLinks=[['我的帖子与草稿','my-posts'],['我的回复与草稿','my-replies'],['讨论通知','community-notifications']];
 const topics=[{id:'all',name:'推荐'},...communityTopics];
 return `<div class="community-stream">
  <aside class="community-sidebar">
   <div class="community-sidebar-intro"><div><h1 class="community-stream-heading">AI 社区</h1><p>分享做法，聊聊 AI 怎样解决实际问题。</p></div><a class="primary-button community-stream-write" data-route href="?view=post-edit"><span class="community-stream-write-icon" aria-hidden="true">+</span>发布帖子</a></div>
   <nav class="community-topics" aria-label="AI社区频道">${topics.map(t=>`<a data-route class="community-topic-link${query.topic===t.id?' is-active':''}" href="${h(postChannelHref(t.id,query,route))}"${query.topic===t.id?' aria-current="page"':''}>${h(t.name)}</a>`).join('')}</nav>
   <details class="community-my-links"><summary>我的社区</summary><nav aria-label="我的社区">${sideLinks.map(([name,view])=>link(name,{view},'text-button')).join('')}</nav></details>
  </aside>
  <div class="community-feed-area">
   <div class="community-toolbar">
    <form id="community-filters" class="community-feed-search" method="get" action="/">
     <input type="hidden" name="view" value="community"><input type="hidden" name="topic" value="${h(query.topic)}"><input type="hidden" name="format" value="${h(query.format)}">
     <label class="community-search-label" for="community-search">搜索社区帖子</label><input id="community-search" name="q" type="search" maxlength="100" value="${h(query.q)}" placeholder="搜索社区帖子"><button type="submit" class="secondary-button">搜索</button>
    </form>
    <nav class="community-feed-options" aria-label="帖子类型">${formats.map(({id,name})=>`<a class="${query.format===id?'is-active':''}" data-route href="${h(communityFilterHref({...route,q:query.q,topic:query.topic,format:id}))}"${query.format===id?' aria-current="page"':''}>${name}</a>`).join('')}</nav>
   </div>
   ${query.q?`<p class="community-search-feedback">“${h(query.q)}”的搜索结果 ${link('清除搜索',{...route,view:'community',q:undefined,page:1},'text-button')}</p>`:''}
   <p class="community-status${error?'':' community-notice-quiet'}" data-community-notice tabindex="-1" role="status">${error?'本次读取未完成。':'公开内容自动核对'} <button type="button" class="text-button" data-community-retry>重新读取</button></p>
   <section data-community-content aria-label="公开社区帖子">${payload?renderCommunityResults(payload,route):readError()}</section>
  </div>
 </div>`;
}
function communityFilterHref({q,topic,format,limit}){
 const params=new URLSearchParams({view:'community'});if(q)params.set('q',q);if(topic&&topic!=='all')params.set('topic',topic);if(limit)params.set('limit',limit);if(format&&format!=='all')params.set('format',format);return '?'+params;
}
function postChannelHref(topic,query,route){return communityFilterHref({...route,q:query.q,topic,format:query.format});}
export async function renderPost(route,c){
 let payload=null,error=false,missing=false;
 try{payload=validateDiscussion(await c.get('/api/public/community/posts/'+encodeURIComponent(route.id||'')+'/discussion',{page:route.replyPage||undefined,replyId:route.reply||undefined,limit:12,threaded:'1',thread:route.thread,threadPage:route.threadPage}),route.id);}catch(e){if(e.name==='AbortError')throw e;error=true;missing=e.status===404;}
 c.communitySnapshot={route,payload,error,missing};
 const referenceItems=payload?await readPublicReferences(payload.item.references||[],c.get):[];c.discussionSnapshot={route,payload,referenceItems};await prepareReplyEditor(route,c);
 if(missing)for(const card of c.communityOverlay?.background.querySelectorAll('[data-post-id]')||[])if(card.dataset.postId===route.id)card.remove();
 return `<div class="community-reading-layout">
  <div class="community-detail-actions">
   ${link('返回社区内容流',communityReturnRoute(route),'text-button community-return')}
   <button type="button" class="text-button" data-community-share>分享帖子链接</button>
   <a href="#community-discussion-heading" class="text-button" data-community-discussion-link ${payload?'':'hidden'}>查看评论</a>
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
   <h2 id="community-discussion-heading" tabindex="-1">评论</h2>
   <div data-discussion-replies tabindex="-1">${payload?renderReplies(payload.replies,route,c.user?.id):missing?'<p>父帖不可公开，回复不在这里展示。</p>':'<p>讨论读取未完成，可重新读取。</p>'}</div>
   ${renderReplyComposer(route,c)}
  </section></div>
 </div>`;
}
