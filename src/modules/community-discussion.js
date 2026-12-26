import {mountCommentImages,mountCommentLightbox,pendingImages} from './comment-images.js';
import {revealReaderComments} from './mobile-reader-shell.js';
import {mountCommunityReader} from './community-reader.js';
import {openCommunityShareDialog} from './community-share.js';
import {request,queryPath} from './api-client.js';
import {clientId} from './client-id.js';
import {mountNotificationActions} from './notification-actions.js';
import {toggleCommunityLike} from './community-likes.js';
import {hideBrokenCommunityAvatar} from './community-avatar.js';
import {readPublicReferences,referenceKey} from './public-references.js';
import {communitySignature} from './community-data.js';
import {validateDiscussion,validateReply,validateReplyPage,validateNotifications,discussionReplies,notificationCategory} from './community-discussion-data.js';
import {renderCommunityPost} from '../pages/community.js';
import {renderReplyTarget,renderOwnedReplies,renderNotificationResults,replyRow} from '../pages/community-discussion.js';
import {newReplyDraft,prepareReplyPublication,canFinalizeReply} from './community-reply-drafts.js';

export function captureReplyDraft(c,root=globalThis.document?.querySelector('#redesign-content')){
 const form=root?.querySelector('#community-reply-form'),w=c.replyWriter;if(!w||!form||form.inert||form.dataset.ownerId!==w.ownerId||c.user?.id!==w.ownerId)return;
 w.draft={...w.draft,body:form.elements.body.value};if(w.item&&w.draft.baseVersion===w.item.version&&w.draft.body===w.item.body&&JSON.stringify(w.draft.imageIds||[])===JSON.stringify(w.item.imageIds||[])&&!c.replyDrafts.get(w.ownerId,w.draft.postId))return;if(!w.draft.body&&!w.draft.imageIds?.length&&!c.replyDrafts.get(w.ownerId,w.draft.postId))return;
 try{const saved=c.replyDrafts.save(w.ownerId,w.draft);w.draft=saved.draft;w.storageFailed=!saved.persisted;const node=form.querySelector('[data-reply-draft-status]');if(node){node.classList.toggle('sr-only',saved.persisted);node.textContent=saved.persisted?'回复稿已保存到本设备，未发布本次修改。':'浏览器未能保存回复稿，当前只有本页内存，请复制正文备份。';}}
 catch(error){w.storageFailed=true;const node=form.querySelector('[data-reply-draft-status]');if(node){node.classList.remove('sr-only');node.textContent=error.message;}}
}
export function replyMayLeave(c,root){captureReplyDraft(c,root);return !c.replyWriter?.storageFailed||globalThis.confirm('回复稿未能保存到本设备。建议先复制正文备份。仍要离开？');}
const held=(doc,root)=>doc.activeElement?.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||[...doc.querySelectorAll('dialog[open]')].some(dialog=>dialog!==root);
function paintRegion(node,html){const doc=node.ownerDocument,scroller=node.closest('.community-xhs-scroll'),surface=node.closest('.community-xhs-surface'),view=scroller&&doc.defaultView.getComputedStyle(scroller).overflowY==='auto'?scroller:surface&&doc.defaultView.getComputedStyle(surface).display!=='contents'?surface:doc.defaultView,focused=doc.activeElement,inside=node.contains(focused),old=inside?focused.getBoundingClientRect().top:null,href=focused?.getAttribute?.('href'),top=node.getBoundingClientRect().top,scroll=view.scrollTop??view.scrollY;
 const identities=['data-reply-id','data-notification-id','data-owned-reply','data-post-id'],card=focused?.closest?.(identities.map(a=>'['+a+']').join(',')),identity=card&&identities.find(a=>card.hasAttribute(a)),cardId=identity&&card.getAttribute(identity),actions=['data-notification-follow','data-notification-reply','data-notification-read','data-reply-withdraw','data-reply-to','data-reply-like','data-community-follow','data-community-like','data-community-bookmark','data-community-discussion-link','data-gallery-index','data-gallery-direction'],action=actions.find(a=>focused?.hasAttribute?.(a)),actionId=action&&focused.getAttribute(action);node.innerHTML=html;
 if(inside){
  if(doc.activeElement!==doc.body&&doc.activeElement!==doc.documentElement&&doc.activeElement!==focused)return;
  const freshCard=identity?[...node.querySelectorAll('['+identity+']')].find(n=>n.getAttribute(identity)===cardId):null,scope=freshCard||node;
  const exact=href?[...scope.querySelectorAll('a')].find(n=>n.getAttribute('href')===href):action?[...scope.querySelectorAll('['+action+']')].find(n=>n.getAttribute(action)===actionId):focused?.id?doc.getElementById(focused.id):null;
  const target=exact||freshCard||node.closest('#redesign-content')?.querySelector('[data-discussion-private-status],[data-community-notice]')||node;
  if(!target.matches?.('a[href],button,input,textarea,select,[tabindex]'))target.setAttribute('tabindex','-1');target.focus({preventScroll:true});
  view.scrollTo({top:Math.max(0,exact?(view.scrollTop??view.scrollY)+exact.getBoundingClientRect().top-old:scroll),behavior:'instant'});
 }
 else if(focused===doc.body||focused===doc.documentElement)view.scrollTo({top:Math.max(0,scroll+node.getBoundingClientRect().top-top),behavior:'instant'});
}
export function mountCommunityDiscussion(c){
 const doc=globalThis.document,root=doc.querySelector('[data-community-dialog]')||doc.querySelector('#redesign-content'),route=c.route,view=doc.defaultView,controller=new AbortController(),owner=c.user?.id,w=c.replyWriter,form=root.querySelector('#community-reply-form'),parent=root.querySelector('[data-community-content]'),replies=root.querySelector('[data-discussion-replies]'),notice=root.querySelector('[data-community-notice]');
 let active=true,busy=false,deferred=false,resumeTimer=null,known=c.discussionSnapshot?.route===route?c.discussionSnapshot.payload:null,referenceItems=c.discussionSnapshot?.referenceItems||[],signature=known?communitySignature({payload:known,references:referenceItems}):null,parentAvailable=Boolean(known),targetLocated=c.discussionLocateAllowed===false;const locateScroll=view.scrollY;
 const current=()=>active&&c.route===route&&root.isConnected&&c.user?.id===owner;
 const scrollBox=root.querySelector('.community-xhs-scroll');
 const surface=root.querySelector('.community-xhs-surface');
 const mobile=Boolean(c.mobileReaderEnabled&&!c.communityOverlay);
 const authenticate=(action,fields={},ownerId=null)=>c.mobileReaderAuthenticate({route,action,...fields},ownerId);
 const readingScroll=()=>view.getComputedStyle(scrollBox).overflowY==='auto'?scrollBox:surface;
 function showComment(node,{center=false}={}){
  if(mobile){revealReaderComments(node);return;}
  const scroller=readingScroll(),rect=node.getBoundingClientRect();
  const offset=center?(scroller.clientHeight-rect.height)/2:Number.parseFloat(view.getComputedStyle(node).scrollMarginTop)||0;
  scroller.scrollBy({top:rect.top-scroller.getBoundingClientRect().top-offset,behavior:'instant'});
 }
 const media=root.querySelector('[data-community-media]');
 const postParts=[...root.querySelectorAll('[data-community-part]')];
 let replyMarkup=replies.innerHTML;
 const partMarkup=new Map(postParts.map(node=>[node,node.innerHTML]));
 mountCommentLightbox(root,controller.signal);
 const syncReader=mountCommunityReader(root,c,route,controller.signal);
 function refreshPost(item,currentReferences,replyData,missing=false){
  const template=doc.createElement('template');
  template.innerHTML=renderCommunityPost(item,currentReferences,{route,c,replies:replyData,missing});
  const nextParts=[...template.content.querySelectorAll('[data-community-part]')];
  for(const [index,part] of postParts.entries()){
   const html=nextParts[index].innerHTML;
   if(partMarkup.get(part)!==html){paintRegion(part,html);partMarkup.set(part,html);}
  }
  const openThreads=new Set([...replies.querySelectorAll('[data-thread-id][open]')].map(node=>node.dataset.threadId));
  const html=template.content.querySelector('[data-discussion-replies]').innerHTML;
  if(replyMarkup!==html){paintRegion(replies,html);replyMarkup=html;}
  for(const thread of replies.querySelectorAll('[data-thread-id]'))if(openThreads.has(thread.dataset.threadId))thread.open=true;
  for(const count of root.querySelectorAll('[data-comment-count]'))count.textContent=item?.commentCount??0;
  syncReader();images();
 }
 const writerCurrent=()=>current()&&w&&c.replyWriter===w&&form?.isConnected;
 const interacting=()=>held(doc,root)||Boolean(form?.contains(doc.activeElement))||Boolean(w?.busy);
 const say=text=>{if(notice)notice.textContent=text;};
 const error=text=>{const n=form?.querySelector('[data-reply-error]');if(n)n.textContent=text;};
 function writeState(){
  if(!writerCurrent())return;
  const publish=form.querySelector('[data-reply-publish]');
  publish.disabled=Boolean(pictures.uploading||w.busy||w.error||w.conflict||!parentAvailable||w.item?.moderationHidden);
  const target=known&&discussionReplies(known.replies).find(x=>x.id===w.draft.replyTo);
  const reference=w.item?.replyTo;
  const targetEl=form.querySelector('[data-reply-target]');
  const name=target?.author?.name||w.draft.replyToName||(reference?.available?reference.author.name:'');
  targetEl.hidden=!w.draft.replyTo;
  const label=w.draft.replyTo?renderReplyTarget(name):'';
  if(targetEl.innerHTML!==label)targetEl.innerHTML=label;
 }
 function images(){for(const img of media.querySelectorAll('.community-image img'))if(img.complete&&!img.naturalWidth&&img.currentSrc){img.hidden=true;img.closest('figure')?.querySelector('[data-community-image-error]')?.removeAttribute('hidden');}}
 function imageError(event){if(event.target.matches?.('.community-image img')){event.target.hidden=true;event.target.closest('figure')?.querySelector('[data-community-image-error]')?.removeAttribute('hidden');}}
 async function redact(data,currentReferences){const fresh=new Map(discussionReplies(data.replies).map(x=>[x.id,x]));let changed=false;for(const node of replies.querySelectorAll('[data-reply-id]')){
  let item=fresh.get(node.dataset.replyId);if(!item){const checked=validateDiscussion(await request(queryPath('/api/public/community/posts/'+encodeURIComponent(route.id)+'/discussion',{replyId:node.dataset.replyId,limit:30}),{signal:controller.signal}),route.id);if(!current())return;if(checked.replies.selectedReplyMissing){node.remove();changed=true;continue;}item=checked.replies.items.find(x=>x.id===node.dataset.replyId);}
  for(const ref of node.querySelectorAll('[data-reply-reference]'))if(item?.replyTo&&!item.replyTo.available){ref.textContent='· 被回复内容已不可公开读取';changed=true;}
 }const imageIds=new Set(data.item.images.map(x=>x.id));for(const node of media.querySelectorAll('[data-community-image-id]'))if(!imageIds.has(node.dataset.communityImageId)){node.remove();changed=true;}const currentRefs=new Map(currentReferences.map(ref=>[referenceKey(ref),ref]));for(const node of parent.querySelectorAll('[data-public-reference]')){const ref=currentRefs.get(node.dataset.publicReference);if(!ref){node.remove();changed=true;}else {const label=node.querySelector('[data-reference-label]'),state=node.querySelector('[data-reference-status]');if(ref.status==='unavailable'&&label&&label.textContent!=='当前不可公开读取'){label.textContent='当前不可公开读取';changed=true;}const publicLink=label?.querySelector('a'),pending=ref.status==='available'&&(!publicLink||publicLink.textContent!==ref.title),text=ref.status==='read_error'?' · 本次读取失败，尚未重新核验'+(publicLink?'，保留上次公共名称':''):pending?' · 已核对可公开，结束输入后更新资料':'';if(state&&state.textContent!==text){state.textContent=text;changed=true;}}}for(const node of parent.querySelectorAll('[data-author-public-profile]'))if(node.dataset.authorPublicProfile!==data.item.author.publicProfile?.id){(node.closest('.community-public-profile')||node).remove();changed=true;}if(changed){signature=null;replyMarkup=null;for(const part of postParts)partMarkup.delete(part);}}
 function locate(data){if(targetLocated||!route.reply)return;const node=[...replies.querySelectorAll('[data-reply-id]')].find(x=>x.dataset.replyId===route.reply);if(node){if(interacting())return;if(doc.activeElement!==doc.body&&doc.activeElement!==doc.documentElement&&!doc.activeElement?.matches('[data-community-close]')||Math.abs(view.scrollY-locateScroll)>2){targetLocated=true;return;}showComment(node,{center:true});targetLocated=true;}else if(data.replies.selectedReplyMissing){say('这条目标回复已不可公开读取，其余公开讨论仍可阅读。');targetLocated=true;}}
 function readingAnchor(){
  const top=mobile?0:readingScroll().getBoundingClientRect().top;
  const node=[...scrollBox.querySelectorAll('[data-post-id],[data-reply-id]')].find(node=>node.getBoundingClientRect().bottom>top);
  return node?{id:node.id,top:node.getBoundingClientRect().top}:null;
 }
 function restoreReadingAnchor(anchor){
  if(!anchor)return;
  const node=anchor.id?doc.getElementById(anchor.id):parent.querySelector('[data-post-id]');
  if(node?.isConnected){const delta=node.getBoundingClientRect().top-anchor.top;if(mobile)view.scrollBy({top:delta,behavior:'instant'});else readingScroll().scrollTop+=delta;}
 }
 async function read(){if(!current()||doc.hidden)return;if(busy){deferred=true;return;}busy=true;deferred=false;
  try{const data=validateDiscussion(await request(queryPath('/api/public/community/posts/'+encodeURIComponent(route.id)+'/discussion',{page:route.replyPage||undefined,limit:12,replyId:route.reply||undefined,threaded:'1',thread:route.thread,threadPage:route.threadPage,sort:route.replySort&&route.replySort!=='oldest'?route.replySort:undefined,onlyAuthor:route.onlyAuthor==='1'?'1':undefined}),{signal:controller.signal,cache:'reload'}),route.id);if(!current())return;const currentReferences=await readPublicReferences(data.item.references||[],(path,query)=>request(queryPath(path,query),{signal:controller.signal}),referenceItems);if(!current())return;referenceItems=currentReferences;parentAvailable=true;known=data;c.communitySnapshot={route,payload:data,error:false};c.discussionSnapshot={route,payload:data,referenceItems};
   const next=communitySignature({payload:data,references:referenceItems});let anchor=null;if(interacting()){await redact(data,referenceItems);if(!current())return;deferred=next!==signature;if(referenceItems.some(ref=>ref.status==='read_error'))say('部分引用本次读取失败，尚未重新核验；保留上次公共名称，当前输入保持。确认不可公开的资料已移除，结束输入后继续核对。');else if(deferred)say('讨论有变化，输入保持；结束输入后核对最新内容，已确认不可见的回复、引用与配图已移除。');else say('已核对，当前没有新变化；输入保持。');}
   else{
    anchor=readingAnchor();
    if(next!==signature){refreshPost(data.item,referenceItems,data.replies);signature=next;}
    say(referenceItems.some(ref=>ref.status==='read_error')?'部分引用暂时读取失败，可重新读取。':'');
   }
   writeState();restoreReadingAnchor(anchor);locate(data);
  }catch(e){if(!current()||e.name==='AbortError')return;if(e.status===404){for(const card of c.communityOverlay?.background.querySelectorAll('[data-post-id]')||[])if(card.dataset.postId===route.id)card.remove();const focusLost=parent.contains(doc.activeElement)||replies.contains(doc.activeElement);parentAvailable=false;refreshPost(null,[],null,true);signature=null;known=null;c.communitySnapshot={route,payload:null,missing:true};c.discussionSnapshot={route,payload:null,missing:true};say('帖子及回复已不可公开读取。');if(focusLost)notice.focus({preventScroll:true});writeState();}else say('本次讨论读取未完成，当前显示尚未重新核验；输入保持，可重新读取。');}
  finally{busy=false;if(current()&&deferred&&!interacting())resume();}
 }
 async function latest(){if(!writerCurrent()||!w.draft.baseVersion)return null;const data=await request('/api/me/community/replies/'+encodeURIComponent(w.draft.id),{signal:controller.signal});if(!writerCurrent())return null;const item=validateReply(data.item,{ownerId:owner,postId:route.id,replyId:w.draft.id,owned:true});if(w.latest&&w.latest.version>item.version)return w.latest;w.latest=item;w.item=item;form.querySelector('[data-reply-latest-content]').textContent=item.body+'\n'+(item.status==='withdrawn'?'已撤回':item.isPublic?'当前公开':'当前不公开')+(item.moderationHidden?' · 管理隐藏':'');if(item.version!==w.draft.baseVersion){w.conflict=true;form.querySelector('[data-reply-conflict]').hidden=false;}writeState();return item;}
 async function submit(event){if(event.target!==form)return;event.preventDefault();if(!writerCurrent()||w.busy)return;captureReplyDraft(c,root);if(w.error||w.conflict||!parentAvailable){error('请先核对当前帖子与回复状态。输入已保留。');return;}
  if(pictures.uploading||!w.draft.body.trim()&&!pictures.ids.length){error(pictures.uploading?'请等待图片上传完成。':'请填写评论或添加图片。');return;}
  const prepared=prepareReplyPublication(w.draft),sent=structuredClone(w.draft);
  sent.requestId=prepared.payload.requestId;sent.requestFingerprint=prepared.fingerprint;
  if(!sent.baseVersion){
   w.draft=sent;captureReplyDraft(c,root);
   const prevBody=form.elements.body.value;
   const target=known&&discussionReplies(known.replies).find(x=>x.id===sent.replyTo);
   const targetName=target?.author?.name||sent.replyToName||'';
   const optItem={
    id:sent.id,
    postId:route.id,
    author:{id:owner,name:c.user?.name||'我',avatarUrl:c.user?.avatarUrl||''},
    body:prepared.payload.body,images:pendingImages(sent.imageIds),
    publishedAt:new Date().toISOString(),
    updatedAt:new Date().toISOString(),
    liked:false,
    likeCount:0,
    canDelete:true,
    replyTo:sent.replyTo?{id:sent.replyTo,available:true,author:{id:target?.author?.id||'',name:targetName}}:null,
   };
   const tpl=doc.createElement('template');
   tpl.innerHTML=replyRow(optItem,route,owner,known?.item?.author?.id);
   const optNode=tpl.content.firstElementChild;
   optNode.classList.add('is-just-posted');
   let insertedGroup=null,emptyNode=null,createdThread=null;
   if(sent.replyTo){
    const parentRow=[...replies.querySelectorAll('[data-reply-id]')].find(n=>n.dataset.replyId===sent.replyTo);
    const parentGroup=parentRow?.closest('.community-reply-group');
    if(parentGroup){
     let threadEl=parentGroup.querySelector('[data-thread-id]');
     if(!threadEl){
      threadEl=doc.createElement('details');
      threadEl.className='community-reply-thread mobile-comment-thread';
      threadEl.dataset.threadId=sent.replyTo;
      threadEl.innerHTML='<summary>查看 1 条回复</summary>';
      parentGroup.append(threadEl);
      createdThread=threadEl;
     }
     threadEl.open=true;
     threadEl.append(optNode);
    }else{
     replies.prepend(optNode);
    }
   }else{
    emptyNode=replies.querySelector('.rd-empty');
    if(emptyNode)emptyNode.remove();
    insertedGroup=doc.createElement('div');
    insertedGroup.className='community-reply-group';
    insertedGroup.append(optNode);
    replies.prepend(insertedGroup);
   }
   const deltaCount=d=>{for(const n of root.querySelectorAll('[data-comment-count]'))n.textContent=String(Math.max(0,(Number(n.textContent)||0)+d));};
   deltaCount(1);
   w.busy=true;form.inert=true;
   pictures.replace([]);
   w.draft=newReplyDraft(owner,route.id);w.item=null;w.latest=null;
   form.elements.body.value='';
   const statusEl=form.querySelector('[data-reply-draft-status]');
   if(statusEl)statusEl.textContent='回复已发布。新的空白回复尚未提交。';
   w.storageFailed=false;
   writeState();syncEmpty();setExpanded(false);form.elements.body.blur();error('');
   optNode.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
   try{
    const data=await request('/api/me/community/replies/'+encodeURIComponent(sent.id),{method:'PUT',body:JSON.stringify(prepared.payload),signal:controller.signal});
    if(!current())return;
    const item=validateReply(data.item,{ownerId:owner,postId:route.id,replyId:sent.id,owned:true});
    c.replyDrafts.remove(owner,route.id);
    if(optNode.isConnected){optNode.dataset.replyId=item.id;optNode.id='reply-'+item.id;}
    replyMarkup=replies.innerHTML;
    // Optimistic rows are newer than the last server snapshot.
    signature=null;
    c.refreshDiscussionBadge?.();c.toast('回复已发布');
   }catch(e){
    if(!current()||e.name==='AbortError')return;
    if(insertedGroup)insertedGroup.remove();
    else optNode.remove();
    if(createdThread&&!createdThread.querySelector('[data-reply-id]'))createdThread.remove();
    if(emptyNode&&!replies.querySelector('.community-reply-group'))replies.append(emptyNode);
    deltaCount(-1);
    if(writerCurrent()){
     w.draft=sent;form.inert=false;pictures.replace(sent.imageIds||[]);form.elements.body.value=prevBody;captureReplyDraft(c,root);syncEmpty();writeState();setExpanded(true);
     error(e.message+' 当前输入保持。');
     if(e.status===409){w.conflict=true;form.querySelector('[data-reply-conflict]').hidden=false;}
     if(e.status===403)error('当前账号或记录不允许发布，请核对状态。输入保持。');
    }
    if(e.status===401)c.communityAuthenticate(route,owner);
   }finally{
    if(writerCurrent()){form.inert=false;w.busy=false;writeState();if(deferred&&!interacting())resume();}
   }
   return;
  }
  w.draft={...w.draft,requestId:prepared.payload.requestId,requestFingerprint:prepared.fingerprint};captureReplyDraft(c,root);w.busy=true;writeState();error('');
  try{const data=await request('/api/me/community/replies/'+encodeURIComponent(sent.id),{method:'PUT',body:JSON.stringify(prepared.payload),signal:controller.signal});if(!writerCurrent())return;const item=validateReply(data.item,{ownerId:owner,postId:route.id,replyId:sent.id,owned:true});captureReplyDraft(c,root);
   if(canFinalizeReply(sent,w.draft,item)){const removed=c.replyDrafts.remove(owner,route.id);if(!removed){w.storageFailed=true;error('回复已发布，但未能清除本设备旧稿，请在“我的回复”核对，勿重复另发。');w.item=item;w.draft={...w.draft,baseVersion:item.version};captureReplyDraft(c,root);}else{w.draft=newReplyDraft(owner,route.id);w.item=null;w.latest=null;form.elements.body.value='';form.querySelector('[data-reply-draft-status]').textContent='回复已发布。新的空白回复尚未提交。';w.storageFailed=false;c.refreshDiscussionBadge?.();c.toast('回复已发布');await c.navigate({...route,editReply:undefined,replyTo:undefined,reply:item.id,replyPage:undefined,thread:undefined,threadPage:undefined},{replace:true,force:true});return;}}
   else{w.item=item;w.latest=item;if(item.version===sent.baseVersion+1&&item.body===sent.body.trim()&&w.draft.id===sent.id)w.draft.baseVersion=item.version;else{w.conflict=true;form.querySelector('[data-reply-conflict]').hidden=false;}captureReplyDraft(c,root);error('服务器已保存这次回复；提交后继续输入的文字仍在本设备，尚未公开。');}c.refreshDiscussionBadge?.();await read();
  }catch(e){if(!writerCurrent()||e.name==='AbortError')return;error(e.message+' 当前输入保持。');if(e.status===409){w.conflict=true;form.querySelector('[data-reply-conflict]').hidden=false;}if(e.status===401)c.communityAuthenticate(route,owner);if(e.status===403)error('当前账号或记录不允许发布，请核对状态。输入保持。');}
  finally{if(writerCurrent()){w.busy=false;writeState();if(deferred&&!interacting())resume();}}
 }
 const footer=root.querySelector('[data-composer-footer]');
 const setExpanded=expanded=>{if(footer){footer.dataset.composerExpanded=String(expanded);if(expanded)form?.elements.body?.focus({preventScroll:true});}};
 const pictures=mountCommentImages(form,controller.signal,owner,w?.draft.imageIds,ids=>{
  if(!writerCurrent())return;
  w.draft.imageIds=ids;captureReplyDraft(c,root);syncEmpty();writeState();
 });
 const syncEmpty=()=>{if(footer&&form)footer.dataset.composerEmpty=String(pictures.uploading||!form.elements.body.value.trim()&&!pictures.ids.length);};
 syncEmpty();
 async function click(event){const target=event.target;
  if(target.closest('[data-community-retry]')){event.preventDefault();read();}
  if(target.closest('[data-composer-trigger]')){event.preventDefault();setExpanded(true);return;}
  if(target.closest('[data-composer-cancel]')){event.preventDefault();if(writerCurrent()&&!w.busy&&w.draft.replyTo){w.draft.replyTo=null;w.draft.replyToName='';captureReplyDraft(c,root);writeState();}setExpanded(false);form?.elements.body?.blur();return;}
  if(target.closest('[data-composer-at]')&&form?.elements.body){
   event.preventDefault();
   const b=form.elements.body,pos=typeof b.selectionStart==='number'?b.selectionStart:b.value.length,end=typeof b.selectionEnd==='number'?b.selectionEnd:pos;
   b.value=b.value.slice(0,pos)+'@'+b.value.slice(end);
   b.focus({preventScroll:true});b.setSelectionRange?.(pos+1,pos+1);
   captureReplyDraft(c,root);syncEmpty();return;
  }
  if(target.closest('[data-mobile-comment-entry]')||target.closest('[data-reply-login]')){
   event.preventDefault();
   if(mobile){if(writerCurrent())form.elements.body.focus({preventScroll:true});else if(parentAvailable)authenticate('post-focus');}
   else c.communityAuthenticate(route,null);
  }
  const replyLike=target.closest('[data-reply-like]');
  if(replyLike&&!replyLike.disabled){
   event.preventDefault();
   const id=replyLike.dataset.replyLike,next=replyLike.getAttribute('aria-pressed')!=='true';
   if(!owner||c.user?.isDemo){if(mobile)authenticate('post-comment-like',{id,selected:next});else c.communityAuthenticate(route,null);return;}
   try{
    const result=await toggleCommunityLike(replyLike,event,controller.signal);
    if(current()&&known)for(const reply of discussionReplies(known.replies))if(reply.id===id)Object.assign(reply,result);
   }catch(e){if(current()&&e.name!=='AbortError'){if(mobile&&e.status===401)authenticate('post-comment-like',{id,selected:next},owner);else c.toast?.(e.message||'点赞失败');}}
   return;
  }
  const replyDelete=target.closest('[data-reply-delete]');
  if(replyDelete&&!replyDelete.disabled){
   event.preventDefault();
   if(!view.confirm('确认删除这条评论吗？'))return;
   replyDelete.disabled=true;
   try{await request('/api/me/community/replies/'+encodeURIComponent(replyDelete.dataset.replyDelete),{method:'DELETE',signal:controller.signal});if(current()){
     signature=null;replyMarkup=null;
     c.toast?.('评论已删除');
     await read();
    }}
   catch(e){if(current()&&e.name!=='AbortError')c.toast?.(e.message||'删除失败');}
   finally{replyDelete.disabled=false;}
   return;
  }
  if(target.closest('[data-reply-clear-target]')&&writerCurrent()&&!w.busy){event.preventDefault();w.draft.replyTo=null;w.draft.replyToName='';captureReplyDraft(c,root);writeState();form.elements.body.focus({preventScroll:true});return;}
  const replyTo=target.closest('[data-reply-to]');if(replyTo){event.preventDefault();if(!owner||c.user?.isDemo){if(mobile)authenticate('post-reply',{id:replyTo.dataset.replyTo});else c.communityAuthenticate({...route,replyTo:replyTo.dataset.replyTo},null);return;}if(!writerCurrent()||w.busy)return;captureReplyDraft(c,root);if(w.draft.baseVersion||(w.draft.body||pictures.ids.length)&&w.draft.replyTo!==replyTo.dataset.replyTo){error('当前稿件已有内容或属于已发布回复。请先发布、保留或明确放弃当前稿，再改变回复对象。');return;}w.draft.replyTo=replyTo.dataset.replyTo;w.draft.replyToName=replyTo.dataset.replyAuthorName||'';captureReplyDraft(c,root);writeState();setExpanded(true);form.elements.body.focus({preventScroll:mobile});}
  if(target.closest('[data-reply-save]'))captureReplyDraft(c,root);
  if(target.closest('[data-reply-new]')&&writerCurrent()&&!w.busy&&!pictures.uploading){if(!view.confirm('放弃当前本设备稿并写一条新回复？这不会撤回已经公开的版本。'))return;if(!c.replyDrafts.remove(owner,route.id)){error('本设备草稿未能删除，请先复制备份；当前输入保持。');return;}w.draft=newReplyDraft(owner,route.id);w.item=null;w.latest=null;w.conflict=false;w.error=null;w.storageFailed=false;form.elements.body.value='';pictures.replace([]);syncEmpty();form.querySelector('[data-reply-conflict]').hidden=true;form.querySelector('[data-reply-latest-content]').textContent='';error('');writeState();await c.navigate({...route,editReply:undefined,replyTo:undefined,reply:undefined},{replace:true,force:true});}
  if(target.closest('[data-reply-latest]')&&!w?.busy)try{await latest();}catch(e){if(current()&&e.name!=='AbortError')error(e.message);}
  if(target.closest('[data-reply-rebase]')&&writerCurrent()&&!w.busy){try{const item=await latest();if(!item||!writerCurrent())return;if(!view.confirm('保留当前输入，基于刚读取的版本继续？下一次发布会明确替换该版本正文。'))return;w.draft.baseVersion=item.version;w.conflict=false;form.querySelector('[data-reply-conflict]').hidden=true;captureReplyDraft(c,root);writeState();}catch(e){if(current()&&e.name!=='AbortError')error(e.message);}}
  if(target.closest('[data-community-discussion-link]')){event.preventDefault();const heading=root.querySelector('#community-discussion-heading');heading.focus({preventScroll:true});showComment(heading);if(writerCurrent())setExpanded(true);}
 }
 function resume(){if(current()&&deferred&&!interacting()){clearTimeout(resumeTimer);resumeTimer=setTimeout(read,0);}}
 function input(event){if(event.target.closest('#community-reply-form')){captureReplyDraft(c,root);syncEmpty();}}
 function keydown(event){
  if(event.key==='Escape'&&footer?.dataset.composerExpanded==='true'){event.preventDefault();event.stopPropagation();setExpanded(false);form?.elements.body?.blur();return;}
  if(event.target===form?.elements.body&&event.key==='Enter'&&!event.shiftKey&&!event.altKey&&!event.isComposing&&event.keyCode!==229){event.preventDefault();form?.requestSubmit();}
 }
 function beforeUnload(event){captureReplyDraft(c,root);if(w?.storageFailed){event.preventDefault();event.returnValue='';}}
 function focus(){const pending=read();if(w?.draft.baseVersion)latest().catch(e=>{if(writerCurrent()&&[401,403,404].includes(e.status)){w.error='本人回复目前无法管理，请核对账号与记录。输入仍保持。';error(w.error);writeState();}});return pending;}
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('input',input);root.addEventListener('keydown',keydown);root.addEventListener('error',imageError,true);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);doc.addEventListener('visibilitychange',focus);view.addEventListener('focus',focus);view.addEventListener('beforeunload',beforeUnload);
 const timer=setInterval(focus,20000);images();writeState();if(known)locate(known);if(route.thread&&!route.reply){const summary=[...replies.querySelectorAll('[data-thread-id]')].find(thread=>thread.dataset.threadId===route.thread)?.querySelector('summary');if(summary){summary.focus({preventScroll:true});showComment(summary,{center:true});}}
 return()=>{captureReplyDraft(c,root);active=false;controller.abort();clearInterval(timer);clearTimeout(resumeTimer);root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('input',input);root.removeEventListener('keydown',keydown);root.removeEventListener('error',imageError,true);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);doc.removeEventListener('visibilitychange',focus);view.removeEventListener('focus',focus);view.removeEventListener('beforeunload',beforeUnload);if(c.replyWriter===w)c.replyWriter=null;};
}

export function mountDiscussionPrivate(c){
 const doc=globalThis.document,view=doc.defaultView,root=doc.querySelector('#redesign-content'),route=c.route,owner=c.user.id,notifications=route.view==='community-notifications',isFriendsTab=notifications&&notificationCategory(route)==='friends',controller=new AbortController(),region=root.querySelector('[data-discussion-private-results]'),status=root.querySelector('[data-discussion-private-status]');let active=true,busy=false,deferred=false,writing=false,data=notifications?c.discussionNotificationsSnapshot:c.ownedRepliesSnapshot,friendsData=isFriendsTab?c.discussionFriendsSnapshot||null:null,signature=communitySignature(isFriendsTab?{data,friendsData}:data),writeKeys=new Map();
 const current=()=>active&&c.route===route&&c.user?.id===owner&&root.isConnected;
 mountCommentLightbox(root,controller.signal);
 const path=notifications?'/api/me/community/notifications':'/api/me/community/replies';
 const retry=root.querySelector('[data-discussion-private-retry]');
 const heldOpen=()=>held(doc)||actions?.editing();
 const resume=()=>{if(current()&&deferred&&!heldOpen())read();};
 const actions=notifications?mountNotificationActions(region,c,{current,lookup:id=>data?.items.find(n=>n.id===id),signal:controller.signal,resume}):null;
 async function read(){
  if(!current()||doc.hidden)return;if(busy){deferred=true;return;}busy=true;deferred=false;
  try{
   const resultPromise=request(queryPath(path,{page:route.page||1,limit:20,...(notifications?{category:notificationCategory(route)}:{})}),{signal:controller.signal});
   const friendsPromise=isFriendsTab
    ? (c.user?.isDemo?Promise.resolve({isDemo:true,friends:[],incomingRequests:[],outgoingRequests:[],pendingCount:0}):request('/api/me/friends',{signal:controller.signal}).catch(err=>{if(err?.name==='AbortError')throw err;return {error:true,friends:[],incomingRequests:[],outgoingRequests:[],pendingCount:0};}))
    : Promise.resolve(null);
   const [result,nextFriends]=await Promise.all([resultPromise,friendsPromise]);if(!current())return;
   const next=notifications?validateNotifications(result):validateReplyPage(result,{ownerId:owner,owned:true});
   if(heldOpen()){
    let uncertain=false;
    if(notifications)for(const node of region.querySelectorAll('[data-notification-id]')){
     let fresh=next.items.find(n=>n.id===node.dataset.notificationId),missing=false;
     if(!fresh)try{const one=await request(path+'/'+encodeURIComponent(node.dataset.notificationId),{signal:controller.signal});fresh=validateNotifications({items:[one.item],total:1,page:1,pageSize:1,unreadCount:one.item?.readAt===null?1:0}).items[0];}catch(e){if(e.status===404)missing=true;else if([401,403].includes(e.status)||e.name==='AbortError')throw e;else uncertain=true;}
     if(!current())return;
     if(missing||fresh&&!fresh.available){node.innerHTML='<p>通知内容已不可见</p>';signature=null;}
    }
    deferred=true;if(!notifications||uncertain)status.textContent=uncertain?'部分旧通知尚未重新核验，当前输入保持，结束后继续读取。':'状态有待更新，输入结束后重新核对。';return;
   }
   const nextSig=communitySignature(isFriendsTab?{data:next,friendsData:nextFriends}:next);
   if(nextSig!==signature){paintRegion(region,notifications?renderNotificationResults(next,route,nextFriends):renderOwnedReplies(next,route));actions?.revealTab();signature=nextSig;}
   data=next;friendsData=nextFriends;c.discussionNotificationsSnapshot=notifications?next:c.discussionNotificationsSnapshot;if(isFriendsTab)c.discussionFriendsSnapshot=nextFriends;
   status.textContent=notifications?'':'已核对当前账号的最新状态。';if(notifications)retry.hidden=!nextFriends?.error;
  }catch(e){if(!current()||e.name==='AbortError')return;if(e.status===401||e.status===403){const focusLost=region.contains(doc.activeElement);region.innerHTML='';if(focusLost){status.setAttribute('tabindex','-1');status.focus({preventScroll:true});}data=null;friendsData=null;signature=null;status.textContent='当前账号无法读取这些资料，原内容已移除。';}else status.textContent=notifications?'通知暂时读取失败。':'本次读取未完成，当前显示尚未重新核验。';if(notifications)retry.hidden=false;}
  finally{busy=false;if(current()&&deferred&&!heldOpen())setTimeout(read,0);}
 }
 if(notifications)c.refreshDiscussionNotifications=read;
 async function click(event){const t=event.target;if(t.closest('[data-discussion-private-retry]'))read();const discard=t.closest('[data-reply-discard]');if(discard){if(!view.confirm('删除这份本设备回复稿？服务端回复不受影响。'))return;if(!c.replyDrafts.remove(owner,discard.dataset.replyDiscard)){status.textContent='本设备未能删除稿件，请稍后再试。';return;}await c.navigate(route,{replace:true,force:true});return;}
  const row=notifications&&!t.closest('a,button,form')?t.closest('[data-notification-id]'):null;
  const mark=t.closest('[data-notification-read]')||row?.querySelector('[data-notification-read]'),withdraw=t.closest('[data-reply-withdraw]');if(!mark&&!withdraw||writing)return;const id=mark?.dataset.notificationRead||withdraw.dataset.replyWithdraw,item=data?.items.find(x=>x.id===id);if(!item)return;if(withdraw&&!view.confirm('撤回这条公开回复？本人仍可在“我的回复”核对。'))return;
  const payload=mark?{actorId:owner}: {actorId:owner,postId:item.postId,expectedVersion:item.version,status:'withdrawn'},fingerprint=JSON.stringify({id,...payload}),key=writeKeys.get(fingerprint)||clientId();writeKeys.set(fingerprint,key);writing=true;(mark||withdraw).setAttribute('aria-disabled','true');
  try{await request(mark?path+'/'+encodeURIComponent(id)+'/read':path+'/'+encodeURIComponent(id),{method:mark?'POST':'PUT',body:JSON.stringify({...payload,requestId:key}),signal:controller.signal});if(current()){c.refreshDiscussionBadge?.();await read();}}catch(e){if(current()&&e.name!=='AbortError'){status.textContent=e.message+' 请重新读取后核对，未重复提交。';if(e.status===401)c.communityAuthenticate(route,owner);}}finally{writing=false;if(current()&&(mark||withdraw).isConnected)(mark||withdraw).removeAttribute('aria-disabled');}
 }
 const imageError=event=>{hideBrokenCommunityAvatar(event);if(event.target.matches('[data-notification-cover]'))event.target.parentElement.hidden=true;};
 root.addEventListener('error',imageError,true);root.addEventListener('click',click);doc.addEventListener('focusout',resume);doc.addEventListener('visibilitychange',read);view.addEventListener('focus',read);const timer=setInterval(read,30000);
 return()=>{active=false;if(c.refreshDiscussionNotifications===read)c.refreshDiscussionNotifications=null;controller.abort();clearInterval(timer);root.removeEventListener('error',imageError,true);root.removeEventListener('click',click);doc.removeEventListener('focusout',resume);doc.removeEventListener('visibilitychange',read);view.removeEventListener('focus',read);};
}

export function mountDiscussionBadge(c,bridge){
 const doc=globalThis.document,view=doc.defaultView;let owner=null,busy=false,sequence=0,controller=null,enabled=bridge.getState?.()?.notificationsEnabled!==false;
 const badge=()=>doc.querySelector('#discussion-unread-count');
 async function refresh(){enabled=bridge.getState?.()?.notificationsEnabled!==false;const user=bridge.getUser(),currentOwner=user&&!user.isDemo?user.id:null;if(currentOwner!==owner){owner=currentOwner;sequence++;controller?.abort();busy=false;if(badge())badge().textContent='';}if(!owner||doc.hidden)return;if(busy)return;busy=true;const seq=sequence,who=owner;controller=new AbortController();try{const data=validateNotifications(await request('/api/me/community/notifications?limit=1',{signal:controller.signal}));if(seq!==sequence||bridge.getUser()?.id!==who)return;if(badge()){badge().textContent=enabled&&data.unreadCount?String(data.unreadCount):'';}}catch(e){if(seq===sequence&&e.name!=='AbortError'&&badge()){badge().textContent='';}}finally{if(seq===sequence)busy=false;}}
 function preference(event){enabled=event.detail?.enabled!==false;if(!enabled&&badge())badge().textContent='';refresh();}c.refreshDiscussionBadge=refresh;doc.addEventListener('mijie-notification-preference',preference);doc.addEventListener('visibilitychange',refresh);view.addEventListener('focus',refresh);setInterval(refresh,30000);refresh();
}
