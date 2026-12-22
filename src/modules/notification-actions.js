import {request} from './api-client.js';
import {toggleCommunityLike} from './community-likes.js';
import {validateReply} from './community-discussion-data.js';
import {newReplyDraft,prepareReplyPublication,canFinalizeReply} from './community-reply-drafts.js';

// No navigation or full-list repaint while writing. A failed retry keeps the
// same publication ID without overwriting the post reader's separate draft.
export function mountNotificationActions(region,c,{current,lookup,signal,resume}){
 const route=c.route,owner=c.user.id,drafts=new WeakMap();
 const rowFor=node=>node.closest('[data-notification-id]');
 const itemFor=node=>lookup(rowFor(node)?.dataset.notificationId);
 const editing=()=>Boolean(region.querySelector('[data-notification-reply-form]:not([hidden]),[data-notification-follow]:disabled,[data-notification-like]:disabled'));
 function revealTab(){
  const tabs=region.querySelector('.notification-tabs'),tab=tabs?.querySelector('[aria-current]');
  if(!tab||tabs.scrollWidth<=tabs.clientWidth)return;
  const offset=tab.getBoundingClientRect().left-tabs.getBoundingClientRect().left;
  if(offset<0||offset+tab.offsetWidth>tabs.clientWidth)tabs.scrollLeft+=offset-(tabs.clientWidth-tab.offsetWidth)/2;
 }
 function setOpen(form,open){
  const toggle=rowFor(form).querySelector('[data-notification-reply]');
  form.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
  (open?form.elements.body:toggle).focus({preventScroll:true});
  if(!open)resume();
 }
 function report(error,form){
  if(!current()||error.name==='AbortError')return;
  if(error.status===401)c.communityAuthenticate(route,owner);
  else if(form)form.querySelector('[role=alert]').textContent=error.message;
  else c.toast?.(error.message);
 }
 async function submit(event){
  const form=event.target.closest('[data-notification-reply-form]');
  if(!form)return;
  event.preventDefault();
  const item=itemFor(form),field=form.elements.body,send=form.querySelector('[data-notification-send]');
  if(!current()||form.hidden||send.disabled||!item?.available||item.type!=='community_reply')return;
  if(!field.value.trim()){field.focus();return;}
  if(c.user.isDemo){c.communityAuthenticate(route,null);return;}
  const cancel=form.querySelector('[data-notification-cancel]'),toggle=rowFor(form).querySelector('[data-notification-reply]');
  send.disabled=cancel.disabled=toggle.disabled=field.readOnly=true;
  form.querySelector('[role=alert]').textContent='';
  try{
   const draft=drafts.get(form)||newReplyDraft(owner,item.postId,item.replyId);
   draft.body=field.value;
   const {payload,fingerprint}=prepareReplyPublication(draft);
   drafts.set(form,{...draft,requestId:payload.requestId,requestFingerprint:fingerprint});
   const data=await request('/api/me/community/replies/'+encodeURIComponent(draft.id),{method:'PUT',body:JSON.stringify(payload),signal});
   if(!current()||!form.isConnected)return;
   const saved=validateReply(data.item,{ownerId:owner,postId:item.postId,replyId:draft.id,owned:true});
   if(!canFinalizeReply(draft,draft,saved))throw Error('回复未发布');
   drafts.delete(form);
   form.reset();
   toggle.disabled=false;
   setOpen(form,false);
   c.toast?.('回复已发布');
  }catch(error){report(error,form);}
  finally{send.disabled=cancel.disabled=toggle.disabled=field.readOnly=false;}
 }
 async function click(event){
  const button=event.target.closest('[data-notification-follow],[data-notification-reply],[data-notification-cancel],[data-notification-like]');
  if(!button||button.disabled||!current())return;
  const item=itemFor(button);
  if(!item?.available)return;
  if(c.user.isDemo){c.communityAuthenticate(route,null);return;}
  if(button.hasAttribute('data-notification-follow')){
   if(item.type!=='community_follow'||item.actor.id!==button.dataset.notificationFollow)return;
   button.disabled=true;
   try{
    const result=await request('/api/me/follows/'+encodeURIComponent(item.actor.id),{method:item.actor.isFollowing?'DELETE':'POST',signal});
    if(!current())return;
    item.actor.isFollowing=Boolean(result.following);
    button.setAttribute('aria-pressed',String(item.actor.isFollowing));
    button.textContent=item.actor.isFollowing?'已关注':'回关';
   }catch(error){report(error);}
   finally{button.disabled=false;resume();}
   return;
  }
  if(item.type!=='community_reply')return;
  if(button.hasAttribute('data-notification-like')){
   if(item.replyId!==button.dataset.replyLike)return;
   try{
    const result=await toggleCommunityLike(button,event,signal);
    if(current())Object.assign(item,result);
   }catch(error){report(error);}
   finally{resume();}
   return;
  }
  const form=rowFor(button).querySelector('[data-notification-reply-form]');
  if(button.hasAttribute('data-notification-cancel')){
   drafts.delete(form);
   form.reset();
   form.querySelector('[role=alert]').textContent='';
  }
  setOpen(form,form.hidden);
 }
 region.addEventListener('click',click,{signal});
 region.addEventListener('submit',submit,{signal});
 revealTab();
 return {editing,revealTab};
}
