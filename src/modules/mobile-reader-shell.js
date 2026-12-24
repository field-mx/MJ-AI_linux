import {likeIcon} from './like-button.js';
import {communityAvatar,hideBrokenCommunityAvatar} from './community-avatar.js';
import {creatorIdentity} from './creator-link.js';
import {h} from './shared-ui.js';

export const mobileReaderQuery = '(max-width: 899px)';

const icons = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  share: '<path d="M14 5l7 6.5-7 6.5v-4C8.5 14 5.2 15.8 3 19c.8-5.5 4.2-9.5 11-10V5Z"/>',
  comment: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5.5l1.6-3.2A8.5 8.5 0 1 1 21 11.5Z"/><circle cx="9.5" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="11.5" r="1" fill="currentColor" stroke="none"/>',
  heart: '<path d="M20.8 8.5c0 4.5-8.8 9.8-8.8 9.8S3.2 13 3.2 8.5a4.5 4.5 0 0 1 8.8-1.2 4.5 4.5 0 0 1 8.8 1.2Z"/>',
  star: '<path d="m12 3 2.7 5.4 6 .9-4.3 4.2 1 6L12 16.7l-5.4 2.8 1-6-4.3-4.2 6-.9L12 3Z"/>',
};
export function readerIcon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

export function sourceIdentity(name, person) {
  if (person) return creatorIdentity(person,{schoolBadge:true,className:'mobile-reader-identity'});
  return `<span class="mobile-reader-identity">${communityAvatar({name,id:''})}<span>${h(name)}</span></span>`;
}

export function mobileReaderHeader(identity, follow='', more='') {
  return `<div class="mobile-reader-header-content">
    <button class="mobile-reader-icon-button" type="button" data-mobile-back aria-label="返回">${readerIcon('back')}</button>
    ${identity}${follow}
    <button class="mobile-reader-icon-button" type="button" data-mobile-share aria-label="分享">${readerIcon('share')}</button>
    ${more}
  </div>`;
}

export function mobileReaderQuick(user) {
  const name=user?.name||'我';
  return `<button class="mobile-reader-quick" type="button" data-mobile-comment-entry>
    ${communityAvatar({...user,name})}<span>有话要说，快来评论</span>
  </button>`;
}

export function mobileReaderReaction(kind, count, active=false) {
  const labels={like:'点赞',bookmark:'收藏',comment:'查看评论',focus:'查看评论'};
  const icon={like:'heart',bookmark:'star',comment:'comment',focus:'comment'};
  return `<button class="mobile-reader-reaction${kind==='like'?' like-button':''}" type="button" data-article-action="${h(kind)}" data-reaction-kind="${h(kind)}" aria-label="${h(labels[kind]||'操作')}"${kind==='comment'||kind==='focus'?'':` aria-pressed="${h(active)}"`}>${kind==='like'?likeIcon:readerIcon(icon[kind])}<span data-mobile-count${kind==='like'?' data-like-count':''}>${h(count)}</span></button>`;
}

export function mobileReaderFeedLine(identity, liked, count) {
  return `<div class="mobile-card-feed-line">${identity}<span class="mobile-card-likes${liked?' is-active':''}">${readerIcon('heart')}<span>${h(count??0)}</span></span></div>`;
}

export function revealReaderComments(heading) {
  heading?.focus({preventScroll:true});
  heading?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}

async function copyReaderUrl(doc, text) {
  try {
    await doc.defaultView.navigator.clipboard.writeText(text);
    return true;
  } catch {
    const oldFocus=doc.activeElement,field=doc.createElement('textarea');
    field.value=text;
    field.className='mobile-reader-copy-field';
    field.readOnly=true;
    doc.body.append(field);
    field.select();
    try { return doc.execCommand('copy'); }
    finally { field.remove();oldFocus?.focus({preventScroll:true}); }
  }
}

export function mountMobileReaderShell(root,c,route,signal) {
  const doc=root.ownerDocument,view=doc.defaultView;
  root.addEventListener('error',hideBrokenCommunityAvatar,{signal,capture:true});
  for(const avatar of root.querySelectorAll('[data-community-avatar]')){
    if(avatar.complete&&!avatar.naturalWidth)avatar.hidden=true;
  }
  root.addEventListener('click',async event=>{
    if(event.target.closest('[data-mobile-back]')){c.mobileReaderBack(route);return;}
    if(!event.target.closest('[data-mobile-share]'))return;
    const url=view.location.href,title=root.querySelector('h1')?.textContent||doc.title;
    const navigator=view.navigator;
    if(typeof navigator.share==='function'){
      try{await navigator.share({url,title});return;}
      catch(error){if(error.name==='AbortError')return;}
    }
    try{if(await copyReaderUrl(doc,url)){c.toast('链接已复制');return;}}catch{}
    c.toast('无法复制链接，可从地址栏复制');
  },{signal});
}
