import {imagePicker,imagePreview,commentThumbnails} from '../modules/comment-images.js';
import {renderCommunitySidebar} from './community-sidebar.js';
import {communityLikeButton} from '../modules/community-likes.js';
import {creatorIdentity} from '../modules/creator-link.js';
import {communityAvatar} from '../modules/community-avatar.js';
import {routeUrl} from '../modules/router.js';
import {h,link,date} from '../modules/shared-ui.js';
import {validateReply,validateReplyPage,validateNotifications,notificationCategories,notificationCategory} from '../modules/community-discussion-data.js';
import {newReplyDraft,replyDraftFromOwned} from '../modules/community-reply-drafts.js';
import {renderFriendRequestsPanel} from './users.js';

function pages(data,route,key='page'){return `<nav class="rd-pagination" aria-label="讨论分页">${data.page>1?link('上一页',{...route,[key]:data.page-1},'secondary-button'):''}<span>共 ${h(data.total)} 条 · 第 ${h(data.page)} 页</span>${data.page*data.pageSize<data.total?link('下一页',{...route,[key]:data.page+1},'secondary-button'):''}</nav>`;}
export function replyRow(item,route,ownerId,postAuthorId){
 if(item.deleted)return `<article class="community-reply community-reply-deleted mobile-comment-row mobile-comment-deleted" data-reply-id="${h(item.id)}" id="reply-${h(item.id)}" tabindex="-1"><p class="community-reply-deleted-text muted">该评论已删除</p></article>`;
 const isPostAuthor=postAuthorId&&item.author.id===postAuthorId;
 return `<article class="community-reply mobile-comment-row" data-reply-id="${h(item.id)}" id="reply-${h(item.id)}" tabindex="-1"><p class="community-reply-author">${creatorIdentity(item.author)}${isPostAuthor?'<span class="community-author-tag">作者</span>':''}${item.replyTo?` <span data-reply-reference="${h(item.replyTo.id)}">· ${item.replyTo.available?'回复 '+h(item.replyTo.author.name):'被回复内容已不可公开读取'}</span>`:''}</p><div class="community-body">${h(item.body)}</div>${commentThumbnails(item.images)}<div class="comment-meta-row"><p class="community-date">${h(date(item.publishedAt))}${item.updatedAt!==item.publishedAt?' · 已编辑':''}</p><div class="portal-actions"><button type="button" class="text-button" data-reply-to="${h(item.id)}" data-reply-author-name="${h(item.author.name)}">回复</button>${item.author.id===ownerId?link('编辑',{...route,editReply:item.id,reply:undefined},'text-button'):''}${item.canDelete?`<button type="button" class="text-button community-delete-btn" data-reply-delete="${h(item.id)}">删除</button>`:''}${link('举报',{view:'community-report',id:route.id,replyId:item.id},'text-button')}</div></div>${communityLikeButton(item,'reply')}</article>`;
}
export function renderReplies(data,route,ownerId,postAuthorId,{mobile=false}={}){
 if(!data.items.length)return data.total>0
  ? '<div class="rd-empty">这一页暂无公开评论</div>'+pages(data,{...route,reply:undefined,thread:undefined,threadPage:undefined},'replyPage')
  : '<div class="rd-empty">暂时没有评论，来抢个沙发吧</div>';
 const threads = new Map((data.threads||[]).map(thread=>[thread.id,thread]));
 const reset={...route,reply:undefined,thread:undefined,threadPage:undefined};
 return data.items.map(item=>{
  const thread=threads.get(item.id);
  const preview=thread?.preview||(thread?.page===1?thread.items[0]:null);
  const remaining=thread?.page===1?thread.items.slice(1):thread?.items||[];
  const expanded=thread&&(thread.open||route.thread===item.id||preview?.id===route.reply||remaining.some(child=>child.id===route.reply));
  const mobileChildren=thread?.total?`<details class="community-reply-thread mobile-comment-thread" data-thread-id="${h(item.id)}"${expanded?' open':''}>
   <summary>查看 ${h(thread.total)} 条回复</summary>
   ${preview?replyRow(preview,route,ownerId,postAuthorId):''}
   ${remaining.map(child=>replyRow(child,route,ownerId,postAuthorId)).join('')}
   ${thread.total>thread.pageSize?pages(thread,{...reset,replyPage:data.page,thread:item.id},'threadPage'):''}
  </details>`:'';
  const desktopChildren=thread?`<div class="community-reply-children">
   ${preview?replyRow(preview,route,ownerId,postAuthorId):''}
   ${thread.total>1?`<details class="community-reply-thread" data-thread-id="${h(item.id)}" ${thread.open||route.thread===item.id?'open':''}>
    <summary>展开 ${h(thread.total-1)} 条回复</summary>
    ${remaining.map(child=>replyRow(child,route,ownerId,postAuthorId)).join('')}
    ${thread.total>thread.pageSize?pages(thread,{...reset,replyPage:data.page,thread:item.id},'threadPage'):''}
   </details>`:''}
  </div>`:'';
  return `<div class="community-reply-group">${replyRow(item,route,ownerId,postAuthorId)}${mobile?mobileChildren:desktopChildren}</div>`;
 }).join('')+(data.total>data.pageSize||data.page>1?pages(data,reset,'replyPage'):'');
}
export async function prepareReplyEditor(route,c){
 c.replyWriter=null;if(!c.user)return null;const owner=c.user.id,local=c.replyDrafts.get(owner,route.id);let draft=local,item=null,error=null;
 if(route.editReply){try{const data=await c.get('/api/me/community/replies/'+encodeURIComponent(route.editReply));item=validateReply(data.item,{ownerId:owner,postId:route.id,replyId:route.editReply,owned:true});if(local&&local.id!==item.id&&local.body){error='已有另一份未提交回复稿。请先处理当前草稿，再编辑另一条回复。';}else if(!local||local.id!==item.id)draft=replyDraftFromOwned(item,owner);}catch(e){if(e.name==='AbortError')throw e;error=e.status===403?'当前账号无权编辑这条回复。':'这条本人回复暂时无法读取，请先回到“我的回复”核对；已有稿件保持。';}}
 draft??=newReplyDraft(owner,route.id,route.replyTo||null);if(route.replyTo&&!draft.body&&draft.baseVersion===0)draft.replyTo=route.replyTo;c.replyWriter={ownerId:owner,draft,item,busy:false,error,conflict:Boolean(item&&draft.id===item.id&&draft.baseVersion!==item.version),storageFailed:c.replyDrafts.failed(owner)};return c.replyWriter;
}
export function renderReplyTarget(name){
 return `回复 ${name?'@'+h(name):'这条评论'} <button type="button" class="text-button" data-reply-clear-target aria-label="取消回复对象">×</button>`;
}
export function renderReplyComposer(route,c){
 const writer=c.replyWriter;
 if(!c.user||c.user.isDemo)return '';
 if(!writer)return '';
 return `<form id="community-reply-form" class="community-reply-composer xhs-composer-expanded" data-owner-id="${h(writer.ownerId)}">
  <p data-reply-target ${writer.draft.replyTo?'':'hidden'}>${writer.draft.replyTo?renderReplyTarget(writer.draft.replyToName):''}</p>
  <p data-reply-draft-status class="${writer.storageFailed?'has-error':'sr-only'}" role="status">${writer.storageFailed?'浏览器未能保存回复稿，请复制备份。':''}</p>
  <p data-reply-error role="alert">${h(writer.error||'')}</p>
  <div data-reply-conflict ${writer.conflict?'':'hidden'}>
   <p>服务端版本已有变化，当前输入保持。</p>
   <button type="button" class="text-button" data-reply-latest>查看最新版本</button><pre data-reply-latest-content></pre>
   <button type="button" class="text-button" data-reply-rebase>保留输入并继续</button>
  </div>
  ${imagePreview}
  <label class="xhs-composer-field"><span class="sr-only">公开评论</span><textarea name="body" maxlength="5000" rows="2" enterkeyhint="send" placeholder="说点什么…">${h(writer.draft.body)}</textarea></label>
  <div class="xhs-composer-actions">
   <div class="comment-pick-group"><button type="button" class="xhs-at-btn" data-composer-at aria-label="提及用户">@</button>${imagePicker}</div>
   <div class="xhs-composer-submit-group">
    <details class="community-reply-options">
     <summary aria-label="评论草稿选项">···</summary>
     <div><button type="button" class="text-button" data-reply-save>存草稿</button><button type="button" class="text-button" data-reply-new>写新评论</button></div>
    </details>
    <button type="button" class="xhs-cancel-btn" data-composer-cancel>取消</button>
    <button type="submit" class="primary-button xhs-send-btn" data-reply-publish aria-label="${writer.draft.baseVersion?'保存修改':'发送公开评论'}" ${writer.error?'disabled':''}>${writer.draft.baseVersion?'保存':'发送'}</button>
   </div>
  </div>
 </form>`;
}
export function renderOwnedReplies(data,route){return `${data.items.map(item=>`<article class="community-owned-card" data-owned-reply="${h(item.id)}"><h2>本人回复</h2><div class="community-body">${h(item.body)}</div>${commentThumbnails(item.images)}<p>${item.status==='published'?'已发布':'已撤回'}${item.moderationHidden?' · 管理隐藏':''}${!item.isPublic?' · 当前不公开':''}</p>${item.moderationHidden?`<p>处理说明：${h(item.moderationNote||'暂不可公开')}</p>`:''}<div class="portal-actions">${link('查看讨论与编辑',{view:'post',id:item.postId,editReply:item.id},'secondary-button')}${item.status==='published'?`<button type="button" class="text-button" data-reply-withdraw="${h(item.id)}">撤回回复</button>`:''}</div></article>`).join('')||'<div class="rd-empty"><strong>你还没有已提交的回复</strong></div>'}${pages(data,route)}`;}
export async function renderMyReplies(route,c){let data=null;try{data=validateReplyPage(await c.get('/api/me/community/replies',{page:route.page||1,limit:20}),{ownerId:c.user.id,owned:true});}catch(e){if(e.name==='AbortError')throw e;}c.ownedRepliesSnapshot=data;const drafts=c.replyDrafts.list(c.user.id);return `<header class="learn-intro"><h1>我的回复与草稿</h1><p>仅当前账号可见，本设备草稿与服务端回复状态分开。</p>${link('返回社区',{view:'community'},'secondary-button')}${link('讨论通知',{view:'community-notifications'},'text-button')}</header><section><h2>本设备未提交的回复稿</h2>${c.replyDrafts.hadCorrupt(c.user.id)?'<p role="alert">部分草稿无法恢复，请检查已有备份。</p>':''}${drafts.length?drafts.map(d=>`<article class="community-owned-card"><div class="community-body">${h(d.body||'尚未输入正文')}</div>${link('继续这份回复稿',{view:'post',id:d.postId},'secondary-button')}<button type="button" class="text-button" data-reply-discard="${h(d.postId)}">删除这份本设备稿</button></article>`).join(''):'<p>本设备没有当前账号的回复稿。</p>'}</section><p data-discussion-private-status role="status">${data?'本人回复会自动核对。':'本人回复读取未完成，不表示没有记录。'}</p><button type="button" class="text-button" data-discussion-private-retry>重新读取</button><section data-discussion-private-results>${data?renderOwnedReplies(data,route):''}</section>`;}
const notificationActions={
 community_reply:'评论了你的帖子',
 community_post_like:'赞了你的帖子',
 community_reply_like:'赞了你的评论',
 community_follow:'开始关注你了',
 friend_request:'向你发送了好友申请',
 friend_accepted:'已通过你的好友申请'
};
const notificationEmpty={comments:'暂无评论通知',likes:'暂无点赞通知',follows:'暂无新增关注',friends:'暂无好友申请记录',works:'暂无作品审核通知'};
function renderNotificationTabs(route,data,friendsData=null){
 return `<nav class="notification-tabs" aria-label="讨论通知分类">${notificationCategories.map(([id,label])=>{
  const active=notificationCategory(route)===id;
  const unread=data?.unreadByCategory?.[id]||0;
  const count=id==='friends'?Math.max(unread,Number(friendsData?.pendingCount)||0):unread;
  return `<a data-route href="${h(routeUrl({view:'community-notifications',category:id}))}"${active?' aria-current="page"':''}>
   ${h(label)}${count?`<span class="notification-tab-count" aria-label="${h(count)} 条未读">${h(count)}</span>`:''}
  </a>`;
 }).join('')}</nav>`;
}
function notificationTime(iso){
 const minutes=Math.floor((Date.now()-Date.parse(iso))/60000);
 if(minutes<1)return '刚刚';
 if(minutes<60)return minutes+'分钟前';
 if(minutes<1440)return Math.floor(minutes/60)+'小时前';
 if(minutes<10080)return Math.floor(minutes/1440)+'天前';
 return date(iso);
}
function notificationReply(n){
 const id='notice-reply-'+h(n.id);
 return `<div class="notification-actions">
  <button type="button" class="notification-pill" data-notification-reply="${h(n.replyId)}" aria-controls="${id}" aria-expanded="false">回复</button>
  ${communityLikeButton(n,'notification')}
 </div>
 <form id="${id}" class="notification-reply" data-notification-reply-form hidden>
  <textarea name="body" rows="2" maxlength="5000" required aria-label="回复 ${h(n.actor.name)}" placeholder="回复 @${h(n.actor.name)}"></textarea>
  <div class="notification-actions">
   <button type="button" class="notification-pill" data-notification-cancel>取消</button>
   <button type="submit" class="notification-pill" data-notification-send>发送</button>
  </div>
  <p role="alert"></p>
 </form>`;
}
function renderNotificationRow(n){
 const work=n.type==='work_approved'||n.type==='work_rejected',approved=n.type==='work_approved';
 const reply=n.available&&n.type==='community_reply';
 const target=n.available&&n.postId?{view:'post',id:n.postId,reply:n.replyId}:null;
 const cover=target&&n.coverUrl?`<a class="notification-cover" data-route href="${h(routeUrl(target))}" aria-label="查看帖子 ${h(n.postTitle)}">
  <img src="${h(n.coverUrl)}" alt="" width="48" height="48" loading="lazy" decoding="async" data-notification-cover></a>`:'';
 const avatar=work?`<span class="community-avatar" aria-hidden="true">${approved?'✓':'↩'}</span>`:
  n.available?communityAvatar(n.actor):'<span class="community-avatar" aria-hidden="true">·</span>';
 const name=work?`<strong>${h(n.workTitle)}</strong>`:!n.available?'通知内容已不可见':
  creatorIdentity(n.actor,{avatar:false})+(n.actor.isFriend?'<span class="notification-friend-tag">你的好友</span>':'');
 const action=work?(approved?'已过审':'已退回'):n.available?notificationActions[n.type]:'';
 const text=work?(approved?'存证编号：'+n.workCode:'退回原因：'+n.reason):n.available?n.excerpt:null;
 const follow=n.available&&n.type==='community_follow'?`<button type="button" class="notification-pill notification-follow" data-notification-follow="${h(n.actor.id)}" aria-pressed="${Boolean(n.actor.isFollowing)}">${n.actor.isFollowing?'已关注':'回关'}</button>`:'';
 const workLink=approved?link('查看公开页',{view:'work',id:n.workCode},'notification-pill'):
  work?link('编辑作品',{view:'work-edit',id:n.workId},'notification-pill'):'';
 const friendLink=n.available&&n.type==='friend_accepted'?link('查看好友',{view:'friends'},'notification-pill'):'';
 return `<li class="notification-row" data-notification-id="${h(n.id)}">
  ${avatar}
  <div class="notification-content">
   <p class="notification-event">${name}</p>
   <div class="notification-meta">
    ${target?`<a data-route href="${h(routeUrl(target))}" title="${h(n.postTitle)}">${h(action)}</a>`:h(action)}
    <time datetime="${h(n.createdAt)}" title="${h(date(n.createdAt))}">${h(notificationTime(n.createdAt))}</time>
   </div>
   ${text?`<p class="notification-excerpt">${h(text)}</p>`:''}
   ${reply?notificationReply(n):''}
  </div>
  ${cover||follow||workLink||friendLink}
  ${n.readAt?'':`<button type="button" class="notification-marker" data-notification-read="${h(n.id)}" aria-label="标为已读" title="标为已读"></button>`}
 </li>`;
}
export function renderNotificationResults(data,route,friendsData=null){
 const category=notificationCategory(route);
 const friendsPanel=category==='friends'?renderFriendRequestsPanel(friendsData):'';
 const listHtml=data
  ? (data.items.length?`<ul class="notification-list">${data.items.map(renderNotificationRow).join('')}</ul>`:
     `<p class="notification-empty">${h(data.total?'这一页没有通知':notificationEmpty[category])}</p>`)+
    (data.total>data.pageSize||data.page>1?pages(data,{...route,category}):'')
  : '';
 return renderNotificationTabs(route,data,friendsData)+
  friendsPanel+
  (category==='friends'&&listHtml?`<div class="notification-friends-log"><h2 class="notification-friends-log-title">通知记录</h2>${listHtml}</div>`:listHtml);
}
export async function renderCommunityNotifications(route,c){
 const category=notificationCategory(route);
 let data=null,friendsData=null;
 const noticesReq=c.get('/api/me/community/notifications',{page:route.page||1,limit:20,category}).then(validateNotifications);
 const friendsReq=category==='friends'
  ? (c.user?.isDemo?Promise.resolve({isDemo:true,friends:[],incomingRequests:[],outgoingRequests:[],pendingCount:0}):c.get('/api/me/friends'))
  : Promise.resolve(null);
 const [noticesRes,friendsRes]=await Promise.allSettled([noticesReq,friendsReq]);
 if(noticesRes.status==='fulfilled')data=noticesRes.value;
 else if(noticesRes.reason?.name==='AbortError')throw noticesRes.reason;
 if(category==='friends'){
  if(friendsRes.status==='fulfilled')friendsData=friendsRes.value;
  else if(friendsRes.reason?.name==='AbortError')throw friendsRes.reason;
  else friendsData={error:true,friends:[],incomingRequests:[],outgoingRequests:[],pendingCount:0};
 }
 c.discussionNotificationsSnapshot=data;
 c.discussionFriendsSnapshot=friendsData;
 const failed=!data||Boolean(friendsData?.error);
 return `<div class="community-stream">
  ${renderCommunitySidebar(route)}
  <section class="notification-inbox" aria-label="讨论通知">
   <section aria-label="通知列表" data-discussion-private-results>${data||friendsData?renderNotificationResults(data,route,friendsData):renderNotificationTabs(route,null)}</section>
   <p class="notification-status" data-discussion-private-status role="status">${data?'':'通知暂时读取失败。'}</p>
   <button type="button" class="notification-pill" data-discussion-private-retry ${failed?'':'hidden'}>重新读取</button>
  </section>
 </div>`;
}
