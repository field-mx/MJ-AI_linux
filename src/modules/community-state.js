import {communityKey} from './community-data.js';
// UI state only: no cached public bodies or images survive a visibility check.
export function createCommunityState(){
 const entries=new Map();
 function capture(root,route){
  if(route?.view!=='community'||!root?.querySelector('#community-filters'))return;
  const doc=root.ownerDocument,view=doc.defaultView,form=root.querySelector('#community-filters'),focused=doc.activeElement;
  const visible=[...root.querySelectorAll('[data-post-id]')].find(n=>n.getBoundingClientRect().bottom>0);
  const post=focused?.closest?.('[data-post-id]');
  const search=root.querySelector('.community-stream-search'),personal=root.querySelector('.community-stream-personal'),channels=root.querySelector('.community-topics');
  const entry={q:form.elements.q.value,topic:form.elements.topic.value,searchOpen:search?.open,personalOpen:personal?.open,channelScroll:channels?.scrollLeft,scrollY:view.scrollY,anchor:visible?.dataset.postId,top:visible?.getBoundingClientRect().top,focusPost:post?.dataset.postId,focusName:form.contains(focused)?focused.name:null};
  const key=communityKey(route);entries.delete(key);entries.set(key,entry);if(entries.size>20)entries.delete(entries.keys().next().value);
 }
 function restore(root,route,{initialFocus}={}){
  if(route.view!=='community')return;const entry=entries.get(communityKey(route));if(!entry)return;
  const doc=root.ownerDocument,view=doc.defaultView,form=root.querySelector('#community-filters');if(!form)return;
  form.elements.q.value=entry.q;form.elements.topic.value=entry.topic;
  const search=root.querySelector('.community-stream-search'),personal=root.querySelector('.community-stream-personal'),channels=root.querySelector('.community-topics');
  if(search&&entry.searchOpen!==undefined)search.open=entry.searchOpen;
  if(personal&&entry.personalOpen!==undefined)personal.open=entry.personalOpen;
  if(channels&&entry.channelScroll!==undefined)channels.scrollLeft=entry.channelScroll;
  // Respect any control the reader has focused while the fresh GET was pending.
  const now=doc.activeElement;if(now?.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||doc.querySelector('dialog[open]')||now!==doc.body&&now!==initialFocus&&now!==doc.documentElement)return;
  const cards=[...root.querySelectorAll('[data-post-id]')],anchor=cards.find(n=>n.dataset.postId===entry.anchor);
  let target=entry.focusPost?cards.find(n=>n.dataset.postId===entry.focusPost)?.querySelector('.community-card-title'):entry.focusName?form.elements[entry.focusName]:null;
  if(entry.focusPost&&!target)target=root.querySelector('[data-community-notice]');
  target?.focus({preventScroll:true});
  if(entry.focusPost&&!cards.some(n=>n.dataset.postId===entry.focusPost)){target?.scrollIntoView({block:'nearest'});return;}
  view.scrollTo({top:Math.max(0,anchor?view.scrollY+anchor.getBoundingClientRect().top-entry.top:entry.scrollY),behavior:'instant'});
 }
 return {capture,restore};
}
