import {h,link,button,date} from '../modules/shared-ui.js';
import {routeUrl} from '../modules/router.js';
import {request} from '../modules/api-client.js';
import {communityAvatar} from '../modules/community-avatar.js';
import {findSchool,renderSchoolBadge} from '../modules/school-badge.js';
import {openCreatorMessage} from './creator-profile.js';

const count=value=>Math.max(0,Number(value)||0);
const escapeAttrSelector=value=>typeof CSS!=='undefined'&&typeof CSS.escape==='function'?CSS.escape(String(value)):String(value).replace(/["\\]/g,'\\$&');

export function renderFriendControls({userId,friendStatus='none',friendRequestId=null}={}){
 const idAttr=`data-user-id="${h(userId||'')}"`;
 const reqAttr=`data-request-id="${h(friendRequestId||'')}"`;
 let inner='';
 if(friendStatus==='friends'){
  inner='<span class="friend-status-chip is-friends">已是好友</span>';
 }else if(friendStatus==='outgoing_pending'){
  inner=`<span class="friend-status-chip is-pending">已申请</span>`+
   `<button type="button" class="text-button friend-btn-subtle" data-action="friend-cancel" ${idAttr} ${reqAttr}>撤回</button>`;
 }else if(friendStatus==='incoming_pending'){
  inner=`<button type="button" class="primary-button friend-btn friend-btn-accept" data-action="friend-accept" ${idAttr} ${reqAttr}>同意好友</button>`+
   `<button type="button" class="text-button friend-btn-subtle" data-action="friend-decline" ${idAttr} ${reqAttr}>拒绝</button>`;
 }else{
  inner=`<button type="button" class="secondary-button friend-btn friend-btn-add" data-action="friend-add-open" ${idAttr}>加好友</button>`;
 }
 return `<span class="friend-action-group" data-friend-group ${idAttr} data-friend-status="${h(friendStatus||'none')}" ${reqAttr}>${inner}</span>`;
}

export function syncFriendControls(userId,friendStatus,friendRequestId=null){
 if(typeof document==='undefined'||!userId)return;
 const selector=`[data-friend-group][data-user-id="${escapeAttrSelector(userId)}"]`;
 for(const group of document.querySelectorAll(selector)){
  group.outerHTML=renderFriendControls({userId,friendStatus,friendRequestId});
 }
}

function resolveTargetUserName(node){
 const cardName=node?.closest?.('[data-user-card],.friend-row')?.querySelector('.user-card-name')?.textContent?.trim();
 if(cardName)return cardName;
 const profileName=node?.closest?.('[data-creator-profile]')?.querySelector('h1')?.textContent?.trim();
 if(profileName)return profileName;
 return '';
}

function renderAvatarWithEmblem(user){
 return `<a class="user-card-avatar-link" data-route href="${h(routeUrl({view:'creator',id:user.id}))}" aria-label="查看用户主页">`+
  `<span class="user-card-avatar-wrap">${communityAvatar({...user,name:user.name||'用户'})}${renderSchoolBadge(user,{size:'sm',overlay:true})}</span></a>`;
}

function schoolLine(user){
 const schoolName=findSchool(user.schoolId)?.name||user.schoolName||'';
 return [schoolName,user.major].filter(Boolean).join(' · ');
}

export function renderUserCard(item){
 const isSelf=Boolean(item.viewerState?.isSelf);
 const following=Boolean(item.viewerState?.following);
 const school=schoolLine(item);
 const bioLine=item.signature||item.headline||'';
 const worksCount=count(item.stats?.worksCount);
 const followersCount=count(item.stats?.followersCount);
 const actions=isSelf
  ? link('进入我的主页',{view:'creator',id:item.id},'secondary-button')
  : `<button type="button" class="${following?'secondary-button':'primary-button'} user-follow-btn" data-action="user-follow" data-id="${h(item.id)}" data-following="${following}" aria-pressed="${following}">${following?'已关注':'+ 关注'}</button>`+
    renderFriendControls({
     userId:item.id,
     userName:item.name,
     friendStatus:item.viewerState?.friendStatus||'none',
     friendRequestId:item.viewerState?.friendRequestId||null
    })+
    `<button type="button" class="secondary-button user-dm-btn" data-action="user-message" data-id="${h(item.id)}">私聊</button>`;

 return `<article class="user-card" data-user-card="${h(item.id)}">
  <div class="user-card-head">
   ${renderAvatarWithEmblem(item)}
   <div class="user-card-identity">
    <h2 class="user-card-title"><a class="user-card-name" data-route href="${h(routeUrl({view:'creator',id:item.id}))}">${h(item.name||'用户')}</a></h2>
    ${school?`<p class="user-card-school">${h(school)}</p>`:''}
    ${bioLine?`<p class="user-card-bio">${h(bioLine)}</p>`:''}
    <p class="user-card-stats"><span>作品 <strong>${h(worksCount)}</strong></span><span>粉丝 <strong data-user-followers>${h(followersCount)}</strong></span></p>
   </div>
  </div>
  <div class="user-card-actions">${actions}</div>
 </article>`;
}

function renderPagination(data,route){
 const totalPages=Math.max(1,Math.ceil(count(data.total)/Math.max(1,count(data.pageSize)||20)));
 const page=Math.max(1,count(data.page)||1);
 if(totalPages<=1&&page<=1)return '';
 const prev=page>1?link('上一页',{view:'users',...(route.q?{q:route.q}:{}),page:page-1},'secondary-button'):'';
 const next=page<totalPages?link('下一页',{view:'users',...(route.q?{q:route.q}:{}),page:page+1},'secondary-button'):'';
 return `<nav class="rd-pagination users-pagination" aria-label="用户列表分页">${prev}<span>第 ${h(page)} / ${h(totalPages)} 页 · 共 ${h(count(data.total))} 位</span>${next}</nav>`;
}

export function renderUsersBody(data,route={}){
 const q=String(data?.query??route.q??'').trim();
 const total=count(data?.total);
 const items=Array.isArray(data?.items)?data.items:[];
 const heading=q
  ? `<h1>搜索用户名「${h(q)}」</h1><p class="users-page-summary">共找到 <strong>${h(total)}</strong> 位用户</p>`
  : `<h1>发现创作者</h1><p class="users-page-summary">共 <strong>${h(total)}</strong> 位活跃用户</p>`;
 const resetAction=q?link('查看全部活跃创作者',{view:'users'},'secondary-button'):'';
 const listMarkup=items.length
  ? `<div class="users-grid">${items.map(renderUserCard).join('')}</div>${renderPagination(data,route)}`
  : `<div class="users-empty rd-empty"><h2>${q?`没有找到用户名包含「${h(q)}」的用户`:'暂无活跃创作者'}</h2>${q?link('查看全部活跃创作者',{view:'users'},'primary-button'):''}</div>`;

 return `<section class="users-page" data-users-page>
  <header class="users-page-header">
   <div class="users-page-heading">${heading}</div>
   ${resetAction?`<div class="users-page-actions">${resetAction}</div>`:''}
  </header>
  ${listMarkup}
 </section>`;
}

export async function renderUsersPage(route,c){
 const q=String(route.q||'').trim();
 const page=Math.max(1,Number.parseInt(String(route.page||1),10)||1);
 try{
  const data=await c.get('/api/public/users',{...(q?{q}:{}),page,pageSize:20});
  return renderUsersBody(data,{...route,q,page});
 }catch(error){
  if(error.name==='AbortError')throw error;
  return `<section class="rd-empty" role="status"><h1>用户列表读取失败</h1><p>${h(error.message||'请稍后重试')}</p>${button('重新读取','retry','','secondary-button')}</section>`;
 }
}

export function renderIncomingRequestRow(req){
 const u=req.user||{};
 const school=schoolLine(u);
 return `<article class="friend-row" data-friend-request-row="${h(req.id)}">
  <div class="friend-row-main">
   ${renderAvatarWithEmblem(u)}
   <div class="friend-row-copy">
    <div class="friend-row-title">
     <a class="user-card-name" data-route href="${h(routeUrl({view:'creator',id:u.id}))}">${h(u.name||'用户')}</a>
     ${req.createdAt?`<time datetime="${h(req.createdAt)}">${h(date(req.createdAt))}</time>`:''}
    </div>
    ${school?`<p class="user-card-school">${h(school)}</p>`:''}
    ${req.message?`<p class="friend-request-note">「${h(req.message)}」</p>`:'<p class="friend-request-note is-muted">请求添加你为好友</p>'}
   </div>
  </div>
  <div class="friend-row-actions">
   <button type="button" class="primary-button" data-action="friend-accept" data-request-id="${h(req.id)}" data-user-id="${h(u.id)}">同意</button>
   <button type="button" class="secondary-button" data-action="friend-decline" data-request-id="${h(req.id)}" data-user-id="${h(u.id)}">拒绝</button>
  </div>
 </article>`;
}

function renderFriendRow(entry){
 const u=entry.user||{};
 const school=schoolLine(u);
 const bioLine=u.signature||u.headline||'';
 return `<article class="friend-row" data-friend-user-row="${h(u.id)}">
  <div class="friend-row-main">
   ${renderAvatarWithEmblem(u)}
   <div class="friend-row-copy">
    <div class="friend-row-title">
     <a class="user-card-name" data-route href="${h(routeUrl({view:'creator',id:u.id}))}">${h(u.name||'用户')}</a>
     <span class="friend-status-chip is-friends">好友</span>
    </div>
    ${school?`<p class="user-card-school">${h(school)}</p>`:''}
    ${bioLine?`<p class="user-card-bio">${h(bioLine)}</p>`:''}
   </div>
  </div>
  <div class="friend-row-actions">
   <button type="button" class="primary-button" data-action="user-message" data-id="${h(u.id)}">私聊</button>
   ${link('主页',{view:'creator',id:u.id},'secondary-button')}
   <button type="button" class="text-button friend-btn-danger" data-action="friend-remove-open" data-user-id="${h(u.id)}">解除好友</button>
  </div>
 </article>`;
}

export function renderOutgoingRequestRow(req){
 const u=req.user||{};
 const school=schoolLine(u);
 return `<article class="friend-row" data-friend-outgoing-row="${h(req.id)}">
  <div class="friend-row-main">
   ${renderAvatarWithEmblem(u)}
   <div class="friend-row-copy">
    <div class="friend-row-title">
     <a class="user-card-name" data-route href="${h(routeUrl({view:'creator',id:u.id}))}">${h(u.name||'用户')}</a>
     <span class="friend-status-chip is-pending">等待确认</span>
     ${req.createdAt?`<time datetime="${h(req.createdAt)}">${h(date(req.createdAt))}</time>`:''}
    </div>
    ${school?`<p class="user-card-school">${h(school)}</p>`:''}
    ${req.message?`<p class="friend-request-note">附言：${h(req.message)}</p>`:''}
   </div>
  </div>
  <div class="friend-row-actions">
   <button type="button" class="secondary-button" data-action="friend-cancel" data-request-id="${h(req.id)}" data-user-id="${h(u.id)}">撤回</button>
  </div>
 </article>`;
}

export function renderFriendRequestsPanel(data){
 if(!data)return '';
 if(data.isDemo){
  return `<section class="notification-friends-panel" data-notification-friends-panel>
   <p class="friends-empty">演示账号暂不支持好友申请功能，请使用正式账号登录。</p>
  </section>`;
 }
 if(data.error){
  return `<section class="notification-friends-panel" data-notification-friends-panel role="status">
   <p class="friends-empty">好友申请列表暂时读取失败，请点击下方重新读取。</p>
  </section>`;
 }
 const incoming=Array.isArray(data.incomingRequests)?data.incomingRequests:[];
 const outgoing=Array.isArray(data.outgoingRequests)?data.outgoingRequests:[];
 return `<section class="notification-friends-panel" data-notification-friends-panel aria-label="好友申请处理">
  <div class="notification-friends-group">
   <header class="friends-section-head notification-friends-head">
    <h2>收到的好友申请${incoming.length?`（${h(incoming.length)}）`:''}</h2>
    <div class="notification-friends-shortcuts">
     ${link('我的好友',{view:'friends'},'notification-pill')}
     ${link('搜索用户',{view:'users'},'notification-pill')}
    </div>
   </header>
   ${incoming.length
    ? `<div class="friends-list">${incoming.map(renderIncomingRequestRow).join('')}</div>`
    : '<p class="friends-empty">暂无待处理的好友申请</p>'}
  </div>
  <div class="notification-friends-group">
   <header class="friends-section-head">
    <h2>我发出的申请${outgoing.length?`（${h(outgoing.length)}）`:''}</h2>
   </header>
   ${outgoing.length
    ? `<div class="friends-list">${outgoing.map(renderOutgoingRequestRow).join('')}</div>`
    : '<p class="friends-empty">暂无等待对方确认的申请</p>'}
  </div>
 </section>`;
}

export function renderFriendsHubBody(data){
 const friends=Array.isArray(data?.friends)?data.friends:[];
 const incoming=Array.isArray(data?.incomingRequests)?data.incomingRequests:[];
 const pendingCount=count(data?.pendingCount??incoming.length);

 return `<section class="friends-hub" data-friends-hub>
  <header class="friends-hub-header">
   <div class="friends-hub-title">
    ${link('返回个人中心',{view:'profile'},'secondary-button friends-back-link')}
    <h1>我的好友</h1>
   </div>
   <div class="friends-hub-actions">
    ${link('搜索用户',{view:'users'},'primary-button rooms-find-users')}
   </div>
  </header>
  ${pendingCount?`<div class="friends-pending-banner" data-friends-pending-banner>
   <span>你有 <strong>${h(pendingCount)}</strong> 条待处理的好友申请</span>
   ${link('去通知中心处理',{view:'community-notifications',category:'friends'},'secondary-button')}
  </div>`:''}
  <div class="friends-hub-sections">
   <section class="friends-section" aria-labelledby="friends-list-heading">
    <header class="friends-section-head">
     <h2 id="friends-list-heading">我的好友（${h(friends.length)}）</h2>
    </header>
    ${friends.length
     ? `<div class="friends-list">${friends.map(renderFriendRow).join('')}</div>`
     : `<p class="friends-empty">还没有好友，${link('去按用户名搜索创作者',{view:'users'},'text-button')}</p>`}
   </section>
  </div>
 </section>`;
}

export async function renderFriendsHub(route,c){
 if(c.user?.isDemo){
  return `<section class="friends-hub" data-friends-hub>
   <header class="friends-hub-header">
    <div class="friends-hub-title">${link('返回个人中心',{view:'profile'},'secondary-button friends-back-link')}<h1>我的好友</h1></div>
   </header>
   <div class="rd-empty"><h2>演示账号暂不支持好友功能</h2><p>请使用正式账号登录后添加和管理好友。</p></div>
  </section>`;
 }
 try{
  const data=await c.get('/api/me/friends');
  return renderFriendsHubBody(data);
 }catch(error){
  if(error.name==='AbortError')throw error;
  return `<section class="friends-hub" data-friends-hub>
   <header class="friends-hub-header">
    <div class="friends-hub-title">${link('返回个人中心',{view:'profile'},'secondary-button friends-back-link')}<h1>我的好友</h1></div>
   </header>
   <div class="rd-empty" role="status"><h2>好友列表读取失败</h2><p>${h(error.message||'请稍后重试')}</p>${button('重新读取','retry','','secondary-button')}</div>
  </section>`;
 }
}

function paintUserFollow(btn,followersEl,following,total){
 btn.dataset.following=String(following);
 btn.setAttribute('aria-pressed',String(following));
 btn.textContent=following?'已关注':'+ 关注';
 btn.classList.toggle('secondary-button',following);
 btn.classList.toggle('primary-button',!following);
 if(followersEl)followersEl.textContent=String(count(total));
}

async function toggleUserFollow(btn,c){
 if(btn.disabled)return;
 const id=btn.dataset.id;
 if(!c.user){c.creatorAuthenticate(id,false,'follow');return;}
 const card=btn.closest('[data-user-card]');
 const followersEl=card?.querySelector('[data-user-followers]');
 const following=btn.dataset.following==='true';
 const prevTotal=count(followersEl?.textContent);
 btn.disabled=true;
 paintUserFollow(btn,followersEl,!following,prevTotal+(following?-1:1));
 try{
  const result=await request('/api/me/follows/'+encodeURIComponent(id),{method:following?'DELETE':'POST'});
  paintUserFollow(btn,followersEl,result.following,result.followersCount);
 }catch(error){
  paintUserFollow(btn,followersEl,following,prevTotal);
  if(btn.isConnected){
   if(error.status===401)c.creatorAuthenticate(id,false,'follow');
   else c.toast(error.message,'error');
  }
 }finally{btn.disabled=false;}
}

function openFriendRequestDialog(a,c){
 const userId=a.dataset.userId;
 const userName=resolveTargetUserName(a);
 if(!userId)return;
 if(!c.user){c.creatorAuthenticate(userId,false,'follow');return;}
 c.showDialog('添加好友',`<form id="friend-request-form" class="friend-request-form" data-user-id="${h(userId)}">
  <p class="friend-request-target">向 <strong>${h(userName||'该用户')}</strong> 发送好友申请</p>
  <label>
   <span>打招呼附言（选填，最多 120 字）</span>
   <textarea name="message" rows="3" maxlength="120" placeholder="你好，想认识一下交流 AI 项目"></textarea>
  </label>
  <p class="friend-request-error" data-friend-form-error role="alert"></p>
  <div class="friend-request-actions">
   <button type="button" class="secondary-button" data-action="close-dialog">取消</button>
   <button type="submit" class="primary-button">发送申请</button>
  </div>
 </form>`);
}

function openRemoveFriendDialog(a,c){
 const userId=a.dataset.userId;
 const userName=resolveTargetUserName(a)||'该用户';
 if(!userId)return;
 c.showDialog('解除好友关系',`<div class="friend-confirm-body">
  <p>确定要解除与 <strong>${h(userName)}</strong> 的好友关系吗？解除后仍可重新发送好友申请。</p>
  <div class="friend-request-actions">
   <button type="button" class="secondary-button" data-action="close-dialog">取消</button>
   <button type="button" class="primary-button friend-btn-danger-solid" data-action="friend-remove-confirm" data-user-id="${h(userId)}">确认解除</button>
  </div>
 </div>`);
}

async function afterFriendMutation(c){
 c.refreshDiscussionBadge?.();
 if(c.route?.view==='community-notifications'){
  if(typeof c.refreshDiscussionNotifications==='function'){
   await c.refreshDiscussionNotifications();
  }else{
   await c.navigate(c.route,{replace:true,force:true,preserveScroll:true});
  }
  return;
 }
 if(c.route?.view==='friends'||(c.route?.view==='rooms'&&c.route?.tab==='friends')){
  await c.navigate(c.route,{replace:true,force:true,preserveScroll:true});
 }
}

export async function handleUsersAction(a,c){
 const action=a.dataset.action;
 if(action==='user-follow'){await toggleUserFollow(a,c);return true;}
 if(action==='user-message'){
  if(a.disabled)return true;
  const id=a.dataset.id;
  if(!id)return true;
  a.disabled=true;
  try{await openCreatorMessage(id,c);}
  catch(error){if(error.status===401)c.creatorAuthenticate(id,false,'message');else throw error;}
  finally{a.disabled=false;}
  return true;
 }
 if(action==='friend-add-open'){openFriendRequestDialog(a,c);return true;}
 if(action==='friend-remove-open'){openRemoveFriendDialog(a,c);return true;}
 if(action==='friend-cancel'){
  if(a.disabled)return true;
  const requestId=a.dataset.requestId,userId=a.dataset.userId;
  if(!c.user){c.creatorAuthenticate(userId,false,'follow');return true;}
  if(!requestId)return true;
  a.disabled=true;
  try{
   const result=await request('/api/me/friends/requests/'+encodeURIComponent(requestId),{method:'DELETE'});
   syncFriendControls(userId,result.friendStatus||'none',result.friendRequestId||null);
   c.toast('已撤回好友申请');
   await afterFriendMutation(c);
  }catch(error){
   if(error.status===401)c.creatorAuthenticate(userId,false,'follow');
   else c.toast(error.message,'error');
  }finally{a.disabled=false;}
  return true;
 }
 if(action==='friend-accept'||action==='friend-decline'){
  if(a.disabled)return true;
  const requestId=a.dataset.requestId,userId=a.dataset.userId;
  if(!c.user){c.creatorAuthenticate(userId,false,'follow');return true;}
  if(!requestId)return true;
  const decision=action==='friend-accept'?'accept':'decline';
  a.disabled=true;
  try{
   const result=await request('/api/me/friends/requests/'+encodeURIComponent(requestId)+'/'+decision,{method:'POST'});
   syncFriendControls(userId,result.friendStatus||(decision==='accept'?'friends':'none'),null);
   c.toast(decision==='accept'?'已同意好友申请':'已拒绝好友申请');
   await afterFriendMutation(c);
  }catch(error){
   if(error.status===401)c.creatorAuthenticate(userId,false,'follow');
   else c.toast(error.message,'error');
  }finally{a.disabled=false;}
  return true;
 }
 if(action==='friend-remove-confirm'){
  if(a.disabled)return true;
  const userId=a.dataset.userId;
  if(!userId)return true;
  if(!c.user){c.creatorAuthenticate(userId,false,'follow');return true;}
  a.disabled=true;
  try{
   const result=await request('/api/me/friends/'+encodeURIComponent(userId),{method:'DELETE'});
   document.querySelector('#rd-dialog')?.close();
   syncFriendControls(userId,result.friendStatus||'none',null);
   c.toast('已解除好友关系');
   await afterFriendMutation(c);
  }catch(error){
   if(error.status===401)c.creatorAuthenticate(userId,false,'follow');
   else c.toast(error.message,'error');
  }finally{a.disabled=false;}
  return true;
 }
 return false;
}

export async function handleUsersSubmit(form,c){
 if(form.id!=='friend-request-form')return false;
 const submit=form.querySelector('[type=submit]');
 const errorEl=form.querySelector('[data-friend-form-error]');
 if(submit?.disabled)return true;
 const userId=form.dataset.userId;
 const message=String(new FormData(form).get('message')||'').trim();
 if(!c.user){document.querySelector('#rd-dialog')?.close();c.creatorAuthenticate(userId,false,'follow');return true;}
 if(submit)submit.disabled=true;
 if(errorEl)errorEl.textContent='';
 try{
  const result=await request('/api/me/friends/requests',{method:'POST',body:JSON.stringify({targetUserId:userId,message})});
  document.querySelector('#rd-dialog')?.close();
  syncFriendControls(userId,result.friendStatus,result.friendRequestId||null);
  if(result.autoAccepted)c.toast('对方也向你发过申请，你们已自动成为好友');
  else if(result.friendStatus==='friends')c.toast('你们已经是好友了');
  else c.toast('好友申请已发送');
  await afterFriendMutation(c);
 }catch(error){
  if(error.status===401){document.querySelector('#rd-dialog')?.close();c.creatorAuthenticate(userId,false,'follow');}
  else if(errorEl)errorEl.textContent=error.message||'发送失败，请重试';
  else c.toast(error.message,'error');
 }finally{if(submit)submit.disabled=false;}
 return true;
}
