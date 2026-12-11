import {hideBrokenCommunityAvatar} from './community-avatar.js';
import {request,queryPath} from './api-client.js';
import {mountFeedMasonry} from './feed-masonry.js';
import {h} from './shared-ui.js';
import {communityQuery,validateCommunityPayload,communitySignature} from './community-data.js';
import {renderCommunityResults,renderCommunityPost,communityUnavailable} from '../pages/community.js';
import {mountCommunityDiscussion} from './community-discussion.js';
import {openCommunityShareDialog} from './community-share.js';

export function mountCommunity(c,{revalidate=false}={}){
 if(c.route?.view==='post')return mountCommunityDiscussion(c);
 const doc=globalThis.document,root=doc?.querySelector('#redesign-content'),route=c.route;
 if(!root||!['community','post'].includes(route?.view))return()=>{};
 const region=root.querySelector('[data-community-content]'),notice=root.querySelector('[data-community-notice]');if(!region||!notice)return()=>{};
 const view=doc.defaultView,detail=route.view==='post',controller=new AbortController();
 let masonry=mountFeedMasonry(region,'community');
 let active=true,busy=false,deferred=false,resumeTimer=null,signature=c.communitySnapshot?.payload?communitySignature(c.communitySnapshot.payload):null,noticeText=null;
 const current=()=>active&&c.route===route&&region.isConnected;
 const interacting=()=>doc.activeElement?.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||doc.querySelector('dialog[open]');
 function setNotice(text){if(text===noticeText)return;noticeText=text;const inside=notice.contains(doc.activeElement);notice.classList?.toggle('community-notice-quiet',!detail&&/^(已核对最新公开内容|已核对公开内容)/.test(text));notice.innerHTML=h(text)+' <button type="button" class="text-button" data-community-retry>重新读取</button>';if(inside)notice.focus({preventScroll:true});}
 function imageError(event){hideBrokenCommunityAvatar(event);const img=event.target;if(!img.matches?.('.community-image img'))return;img.hidden=true;const figure=img.closest('.community-image');figure?.querySelector('[data-community-image-error]')?.removeAttribute('hidden');}
 function checkImages(){for(const img of region.querySelectorAll('[data-community-avatar]'))if(img.complete&&!img.naturalWidth)img.hidden=true;for(const img of region.querySelectorAll('.community-image img'))if(img.complete&&img.naturalWidth===0&&img.currentSrc)imageError({target:img});}
 function paint(html){
  const focused=doc.activeElement,inside=region.contains(focused),post=focused?.closest?.('[data-post-id]')?.dataset.postId,href=focused?.getAttribute?.('href'),scroll=view.scrollY;
  const visible=[...region.querySelectorAll('[data-post-id]')].find(n=>n.getBoundingClientRect().bottom>0),anchor=visible?{id:visible.dataset.postId,top:visible.getBoundingClientRect().top}:null;
  const oldTop=inside?focused.getBoundingClientRect().top:null;
  masonry.destroy();region.innerHTML=html;masonry=mountFeedMasonry(region,'community');checkImages();
  if(inside&&(doc.activeElement===doc.body||doc.activeElement===focused)){
   const card=[...region.querySelectorAll('[data-post-id]')].find(n=>n.dataset.postId===post),target=href?[...(card||region).querySelectorAll('a')].find(n=>n.getAttribute('href')===href):focused.id?doc.getElementById(focused.id):null;
   if(target){target.focus({preventScroll:true});view.scrollTo({top:Math.max(0,view.scrollY+target.getBoundingClientRect().top-oldTop),behavior:'instant'});return;}
   notice.focus({preventScroll:true});notice.scrollIntoView({block:'nearest'});return;
  }
  // A global control or other newly focused element has priority over the old scroll.
  if(focused!==doc.body&&focused!==doc.documentElement&&!inside)return;
  const node=anchor&&[...region.querySelectorAll('[data-post-id]')].find(n=>n.dataset.postId===anchor.id);
  view.scrollTo({top:Math.max(0,node?view.scrollY+node.getBoundingClientRect().top-anchor.top:scroll),behavior:'instant'});
 }
 async function removeNoLongerPublic(payload){
  const posts=new Map((detail?[payload.item]:payload.items).map(post=>[post.id,post]));
  const denied=new Set();let uncertain=false,changed=false;
  // A new post can push an old public post beyond this page. Absence from the
  // page is not proof of withdrawal; confirm it through the same public detail API.
  if(!detail)await Promise.all([...region.querySelectorAll('[data-post-id]')].filter(card=>!posts.has(card.dataset.postId)).map(async card=>{
   const id=card.dataset.postId;
   try{const fresh=validateCommunityPayload(await request('/api/public/community/posts/'+encodeURIComponent(id),{signal:controller.signal}),{detail:true,postId:id});posts.set(id,fresh.item);}
   catch(error){if(error.status===404)denied.add(id);else if(error.name!=='AbortError')uncertain=true;}
  }));
  if(!current())return {uncertain,changed};
  for(const card of region.querySelectorAll('[data-post-id]')){
   const post=posts.get(card.dataset.postId);
   if(denied.has(card.dataset.postId)){const contained=card.contains(doc.activeElement);card.remove();changed=true;if(contained){notice.focus({preventScroll:true});notice.scrollIntoView({block:'nearest'});}continue;}
   if(!post)continue;
   for(const node of card.querySelectorAll('[data-author-public-profile]'))if(node.dataset.authorPublicProfile!==post.author.publicProfile?.id){(node.closest('.community-public-profile')||node).remove();changed=true;}
   const images=new Set(post.images.map(image=>image.id));
   for(const figure of card.querySelectorAll('[data-community-image-id]'))if(!images.has(figure.dataset.communityImageId)){figure.remove();changed=true;}
  }
  return {uncertain,changed};
 }
 async function refresh(){
  if(!current()||doc.hidden)return;if(busy){deferred=true;return;}busy=true;deferred=false;
  try{
   const payload=validateCommunityPayload(await request(detail?'/api/public/community/posts/'+encodeURIComponent(route.id||''):queryPath('/api/public/community/posts',communityQuery(route)),{signal:controller.signal}),{detail,postId:route.id});if(!current())return;
   const next=communitySignature(payload);
   if(detail)root.querySelector('[data-community-discussion-link]')?.removeAttribute('hidden');
   if(interacting()){
    // Fetch even during input: a known loss of public visibility must remove old cards.
    const checked=await removeNoLongerPublic(payload);if(!current())return;
    // Partial privacy pruning changes the DOM, even if a later payload returns
    // to the original A snapshot before blur. Require a fresh complete paint.
    if(checked.changed)signature=null;
    deferred=next!==signature;if(deferred)setNotice(checked.uncertain?'公开列表有变化，部分旧入口暂未重新核验；输入结束后继续读取。':'公开内容有变化，输入结束后重新核对；已确认不可见的入口与配图已移除。');return;
   }
   if(next!==signature){paint(detail?renderCommunityPost(payload.item):renderCommunityResults(payload,route));signature=next;setNotice('已核对最新公开内容，未提交筛选保持不变。');}
   else setNotice('已核对公开内容，当前没有新变化。');
   c.communitySnapshot={route,payload,error:false};
  }catch(error){
   if(!current()||error.name==='AbortError')return;
   if(detail&&error.status===404){root.querySelector('[data-community-discussion-link]')?.setAttribute('hidden','');if(signature!=='missing')paint(communityUnavailable());signature='missing';c.communitySnapshot={route,payload:null,missing:true};setNotice('帖子已不可公开读取，原正文与图片已移除。');}
   else setNotice('本次读取未完成，当前显示尚未重新核验；可重新读取，筛选输入保持不变。');
  }finally{busy=false;if(current()&&deferred&&!interacting())resume();}
 }
 function resume(){if(!current()||!deferred||interacting())return;clearTimeout(resumeTimer);resumeTimer=setTimeout(()=>{if(current())refresh();},0);}
 async function togglePostLike(btn){
  const id=btn.dataset.communityLike;
  if(!id||btn.disabled)return;
  if(!c.user||c.user.isDemo){c.communityAuthenticate?c.communityAuthenticate(route,null):c.toast?.('请先登录正式账号后再点赞');return;}
  const wasLiked=btn.getAttribute('aria-pressed')==='true';
  const icon=btn.querySelector('[data-reaction-icon]'),countEl=btn.querySelector('[data-like-count]');
  const prevCount=Number(countEl?.textContent||0);
  const nextLiked=!wasLiked;
  const paint=(liked,count)=>{
   btn.classList.toggle('is-active',liked);btn.setAttribute('aria-pressed',String(liked));
   icon.textContent=liked?'♥':'♡';countEl.textContent=String(count);
  };
  paint(nextLiked,Math.max(0,prevCount+(nextLiked?1:-1)));
  btn.disabled=true;
  try{
   const res=await request('/api/me/community/posts/'+encodeURIComponent(id)+'/like',{method:'PUT',body:JSON.stringify({liked:nextLiked}),signal:controller.signal});
   if(current())paint(Boolean(res.liked),res.likeCount??Math.max(0,prevCount+(nextLiked?1:-1)));
  }catch(e){
   if(e.name!=='AbortError'&&current()){paint(wasLiked,prevCount);c.toast?.(e.message||'点赞失败，请稍后重试');}
  }finally{btn.disabled=false;}
 }
 async function click(event){
  const likeBtn=event.target.closest('[data-community-like]');
  if(likeBtn){event.preventDefault();togglePostLike(likeBtn);return;}
  if(event.target.closest('[data-community-retry]')){event.preventDefault();refresh();}
  if(event.target.closest('a[href="#community-discussion-heading"]')){event.preventDefault();const heading=region.querySelector('#community-discussion-heading');heading?.focus({preventScroll:true});heading?.scrollIntoView({block:'start',behavior:'instant'});}
  if(event.target.closest('[data-community-share]')){
   const url=new URL(location.href);url.search='';url.searchParams.set('view','post');url.searchParams.set('id',route.id||'');url.hash='';
   const item=c.communitySnapshot?.payload?.item;
   if(item){openCommunityShareDialog(item,{c,url:url.href});return;}
   const status=root.querySelector('[data-community-share-status]');
   try{await view.navigator.clipboard.writeText(url.href);if(current()&&status)status.textContent='帖子链接已复制，可分享给未登录的读者。';}
   catch{if(!current()||!status)return;status.innerHTML='<label>复制这个帖子地址<input class="community-share-link" readonly value="'+h(url.href)+'"></label>';const input=status.querySelector('input');input.focus();input.select();}
  }
 }
 root.addEventListener('click',click);root.addEventListener('error',imageError,true);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);doc.addEventListener('visibilitychange',refresh);view.addEventListener('focus',refresh);
 const timer=setInterval(refresh,60000);checkImages();if(revalidate)refresh();
 const channels=root.querySelector('.community-topics'),selected=channels?.querySelector('[aria-current="page"]');
 if(selected){const box=channels.getBoundingClientRect(),activeBox=selected.getBoundingClientRect();channels.scrollLeft+=activeBox.left<box.left?activeBox.left-box.left:activeBox.right>box.right?activeBox.right-box.right:0;}
 return()=>{active=false;controller.abort();masonry.destroy();clearInterval(timer);clearTimeout(resumeTimer);root.removeEventListener('click',click);root.removeEventListener('error',imageError,true);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);doc.removeEventListener('visibilitychange',refresh);view.removeEventListener('focus',refresh);};
}
