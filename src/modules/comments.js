import {h,date} from './shared-ui.js';import {request,queryPath} from './api-client.js';import {clientId} from './client-id.js';
export const commentsSection=contentId=>contentId?`<section class="comments-panel" data-comments-target="${h(contentId)}" aria-label="评论区"><h2>评论与交流</h2><p role="status">正在加载评论…</p></section>`:'';
export function mountComments(root,c){
 const panel=root.querySelector('[data-comments-target]');if(!panel)return ()=>{};
 const target=panel.dataset.commentsTarget,controller=new AbortController();let page=1,parentId=null,parentName='',requestId=clientId(),active=true,sequence=0;
 const draftKey='mijie.comment-draft.'+(c.user?.id||'guest')+'.'+target;
 let draft='';try{draft=sessionStorage.getItem(draftKey)||'';}catch{}
 const replyKey='mijie.pending-comment-reply.'+target;
 try{const saved=JSON.parse(sessionStorage.getItem(replyKey)||'null');if(saved){parentId=saved.id;parentName=saved.name;}}catch{}
 const req=(path,options={})=>request(path,{...options,signal:controller.signal}).catch(e=>{if(active&&e.status===401)c.loginForDiscussion(true);throw e;});
 function row(r,ownPending=false){return `<article class="comment-row ${r.parentId?'is-reply':''}" id="${h(r.id)}"><header><strong>${h(r.authorName)}</strong><small>${h(date(r.createdAt))}</small></header><p class="rd-prose">${r.status==='visible'||ownPending?h(r.text):'这条评论已不可见'}</p>${ownPending?'<small>仅你和运营可见 · 待审核</small>':''}<div class="portal-actions">${r.status==='visible'?`<button type="button" class="text-button" data-comment-action="reply" data-id="${h(r.id)}" data-name="${h(r.authorName)}">回复</button>`:''}${c.user?.id===r.authorId&&r.status!=='deleted'?`<button type="button" class="text-button" data-comment-action="delete" data-id="${h(r.id)}">删除</button>`:''}${r.status==='visible'?`<details><summary>举报</summary><form data-comment-report="${h(r.id)}"><label>举报理由<input name="reason" minlength="2" maxlength="500" required></label><button class="secondary-button">提交举报</button></form></details>`:''}</div></article>`;}
 async function load(){
  const seq=++sequence,requestedPage=page;
  try{
   const data=await req(queryPath('/api/public/comments',{targetType:'content',targetId:target,page:requestedPage}));if(!active||seq!==sequence)return;
   let mine=[];if(c.user&&!c.user.isDemo){try{mine=(await req('/api/me/comments')).items.filter(r=>r.contentId===target&&r.status==='pending');}catch{}}
   if(!active||seq!==sequence)return;
   panel.innerHTML=`<h2>评论与交流 <small>${data.visibleCount} 条公开评论</small></h2><p class="portal-muted">围绕内容交流。请勿发布私人联系方式、合同资料或其他人的隐私。</p><div class="comment-list">${data.items.map(r=>row(r)).join('')||'<p>还没有公开评论，欢迎分享你的看法。</p>'}${mine.map(r=>row(r,true)).join('')}</div>${data.total>data.pageSize?`<nav class="rd-pagination"><button type="button" data-comment-action="previous" ${page<=1?'disabled':''}>上一页</button><span>第 ${page} 页</span><button type="button" data-comment-action="next" ${page*data.pageSize>=data.total?'disabled':''}>下一页</button></nav>`:''}<p class="comment-status" role="status"></p>${!c.user?'<button type="button" class="primary-button" data-comment-action="login">登录后评论</button>':c.user.isDemo?'<p>演示账号不能发布正式评论，请使用正式账号。</p>':`<form class="comment-form"><p class="comment-reply-context">${parentId?'回复 '+h(parentName)+' <button type="button" data-comment-action="cancel-reply">取消回复</button>':''}</p><label>发表看法<textarea name="text" rows="4" maxlength="2000" required>${h(draft)}</textarea></label><button class="primary-button">${parentId?'提交回复':'发表评论'}</button></form>`}`;
  }catch(e){if(active&&seq===sequence&&e.name!=='AbortError')panel.innerHTML=`<h2>评论与交流</h2><p role="status">${h(e.message)}。原文仍可继续阅读。</p><button type="button" data-comment-action="reload">重试评论区</button>`;}
 }
 const status=text=>{const el=panel.querySelector('.comment-status');if(el)el.textContent=text;};
 const click=async event=>{const a=event.target.closest('[data-comment-action]');if(!a)return;
  try{const action=a.dataset.commentAction;if(action==='login')return c.loginForDiscussion();if(action==='previous')page--;if(action==='next')page++;if(action==='reply'){parentId=a.dataset.id;parentName=a.dataset.name;requestId=clientId();try{sessionStorage.setItem(replyKey,JSON.stringify({id:parentId,name:parentName}));}catch{}if(!c.user)return c.loginForDiscussion();}if(action==='cancel-reply'){try{sessionStorage.removeItem(replyKey);}catch{}parentId=null;parentName='';requestId=clientId();}if(action==='delete'){if(!confirm('删除这条评论？'))return;await req('/api/comments/'+encodeURIComponent(a.dataset.id),{method:'DELETE'});}await load();if(action==='reply')panel.querySelector('textarea')?.focus();}catch(e){status(e.message);}
 };
 const submit=async event=>{const form=event.target;if(!form.matches('.comment-form,[data-comment-report]'))return;event.preventDefault();
  if(!c.user)return c.loginForDiscussion();const submit=form.querySelector('button');submit.disabled=true;
  try{const f=new FormData(form);if(form.dataset.commentReport){await req('/api/comments/'+encodeURIComponent(form.dataset.commentReport)+'/reports',{method:'POST',body:JSON.stringify({reason:f.get('reason')})});status('举报已收到，运营会核对后处理。');form.reset();}else{const result=await req('/api/comments',{method:'POST',body:JSON.stringify({targetType:'content',targetId:target,parentId,text:f.get('text'),requestId})});draft='';try{sessionStorage.removeItem(draftKey);sessionStorage.removeItem(replyKey);}catch{}parentId=null;parentName='';requestId=clientId();await load();status(result.item.status==='pending'?'评论已提交，待审核后公开。':'评论已发表。');}}catch(e){status(e.message);}finally{submit.disabled=false;}
 };
 const input=event=>{if(event.target.matches('textarea[name=text]')){draft=event.target.value;requestId=clientId();try{sessionStorage.setItem(draftKey,draft);}catch{}}};
 panel.addEventListener('click',click);panel.addEventListener('submit',submit);panel.addEventListener('input',input);load();
 return ()=>{active=false;controller.abort();panel.removeEventListener('click',click);panel.removeEventListener('submit',submit);panel.removeEventListener('input',input);};
}
