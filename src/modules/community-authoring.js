import {isOwnedCommunityImage,validateOwnedCommunityPost,validateOwnedCommunityList,validateCommunityReportItem,validateCommunityReportList} from './community-authoring-data.js';
import {request,queryPath} from './api-client.js';
import {clientId} from './client-id.js';
import {h} from './shared-ui.js';
import {communityDraftContent,prepareCommunityPublication,draftFromOwnedPost,canFinalizeCommunityPublication} from './community-drafts.js';
import {prepareCommunityImage} from './community-images.js';
import {readPublicReferences,renderReferenceItems,referenceKey} from './public-references.js';
import {renderWriterImages,renderOwnedResults,renderReportResults} from '../pages/community-authoring.js';

const formFor=root=>root?.querySelector('#community-editor');
function writerMessage(root,text,error=false){const node=root?.querySelector(error?'[data-community-writer-error]':'[data-community-writer-status]');if(node)node.textContent=text;}
export function captureCommunityEditor(c,root=globalThis.document?.querySelector('#redesign-content'),{force=false}={}){
 c.communityFormDrafts??=new Map();
 for(const [selector,kind]of [['#community-report-form','report'],['#community-admin-form','admin']]){const other=root?.querySelector(selector);if(other?.dataset.ownerId){const fields=new FormData(other);c.communityFormDrafts.set(`${kind}:${other.dataset.ownerId}:${other.dataset.id}${kind==='report'?':'+(other.dataset.replyId||'post'):''}`,Object.fromEntries(fields));}}
 const form=formFor(root),writer=c.communityWriter;if(!form||!writer||writer.completed||form.dataset.postId!==writer.id)return null;
 writer.draft={...writer.draft,title:form.elements.title.value,subtitle:form.elements.subtitle.value,body:form.elements.body.value,topic:form.elements.topic.value};
 if(!force&&writer.item&&writer.draft.baseVersion===writer.item.version&&!c.communityDrafts.get(writer.ownerId,writer.id)&&communityDraftContent(writer.draft)===communityDraftContent(draftFromOwnedPost(writer.item,writer.ownerId))){writer.storageFailed=false;return writer.draft;}
 try{const result=c.communityDrafts.save(writer.ownerId,writer.draft);writer.draft=result.draft;writer.storageFailed=!result.persisted;writerMessage(root,result.persisted?'本设备草稿已保存，本次修改尚未公开。':'浏览器未能保存草稿，当前仅本页内存保留，请复制正文备份。');}
 catch(error){writer.storageFailed=true;writerMessage(root,error.message,true);}return writer.draft;
}
export function communityMayLeave(c,root){
 const draft=captureCommunityEditor(c,root),writer=c.communityWriter;if(!draft||writer?.completed)return true;
 if(writer.uploading){c.toast('图片仍在处理或上传，请等待完成，或先取消图片上传再离开。');return false;}
 if(writer.storageFailed)return globalThis.confirm('浏览器未能持久保存草稿。离开页面前建议复制正文备份。仍要离开？');return true;
}
export function stopCommunityWriter(c){const w=c.communityWriter;if(w){w.sequence++;w.uploadAbort?.abort();}c.communityWriter=null;}
const statusText=item=>item.moderationHidden?'管理隐藏中，不能重新发布；本人仍可撤回。':item.status==='published'?'当前服务端为已发布。':item.status==='withdrawn'?'当前服务端为已撤回。':'当前服务端尚未公开。';
function validOwned(item,owner,id){try{validateOwnedCommunityPost(item,{ownerId:owner,postId:id});return true;}catch{return false;}}
export function mountCommunityAuthoring(c){
 const doc=globalThis.document,root=doc?.querySelector('#redesign-content'),route=c.route;if(!root||!['post-edit','my-posts','community-report','community-admin'].includes(route.view))return()=>{};
 const ownerId=c.user?.id,writer=route.view==='post-edit'&&c.communityWriter?.id===route.id?c.communityWriter:null,form=formFor(root),controller=new AbortController(),view=doc.defaultView;
 let active=true,busyRead=false,pendingRead=false,noticeText=null,signature=JSON.stringify(route.view==='my-posts'?c.communityOwnedSnapshot:route.view==='community-admin'&&!route.id?c.communityAdminSnapshot:null),reportRequestId=clientId(),reportFingerprint=null,adminRequest=null;
 const current=()=>active&&c.route===route&&root.isConnected&&c.user?.id===ownerId;
 const writerCurrent=()=>current()&&writer&&c.communityWriter===writer&&form?.isConnected;
 let referenceSequence=0;
 function paintReferences(){if(!writerCurrent())return;const list=root.querySelector('[data-community-reference-items]');if(!list)return;const focusLost=list.contains(doc.activeElement);list.innerHTML=writer.referenceItems?.length?renderReferenceItems(writer.referenceItems,{editable:true}):'<li>当前没有附带资料引用。</li>';const summary=list.closest('details')?.querySelector('summary');if(summary)summary.textContent=writer.referenceItems?.length?'核对附带的 '+writer.referenceItems.length+' 份公开资料':'可选：为问题附带公开资料';const details=list.closest('details');if(details&&writer.referenceItems?.length)details.open=true;if(focusLost)root.querySelector('[data-community-reference-retry]')?.focus({preventScroll:true});}
 async function recheckReferences(){
  if(!writerCurrent())return;const token=++referenceSequence,selected=JSON.stringify(writer.draft.references||[]);writer.referencesLoading=true;
  try{const items=await readPublicReferences(writer.draft.references||[],(path,query)=>request(queryPath(path,query),{signal:controller.signal}),writer.referenceItems||[]);if(!writerCurrent()||token!==referenceSequence||JSON.stringify(writer.draft.references||[])!==selected)return;writer.referenceItems=items;paintReferences();root.querySelector('[data-community-reference-status]').textContent=items.some(item=>item.status==='unavailable')?'部分引用已不可公开读取，请移除或重新选择。':items.some(item=>item.status==='read_error')?'本次部分资料尚未重新核验，请重试或移除；正文草稿保持。':'已核对当前引用，发布时服务器会再次检查。';}
  finally{if(writerCurrent()&&token===referenceSequence)writer.referencesLoading=false;}
 }

 const held=()=>doc.activeElement?.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||doc.querySelector('dialog[open]');
 function notice(text){const node=root.querySelector('[data-community-author-notice]');if(!node||text===noticeText)return;noticeText=text;node.textContent=text+' ';const retry=doc.createElement('button');retry.type='button';retry.className='text-button';retry.dataset.communityAuthorRetry='';retry.textContent='重新读取';node.append(retry);}
 function showConflict(item,missing=false){if(!writerCurrent())return;writer.latest=item;writer.conflict=true;writer.missing=missing;if(item){root.querySelector('[data-community-server-state]').textContent=statusText(item);root.querySelector('h1').textContent='编辑帖子';}root.querySelector('[data-community-conflict]')?.removeAttribute('hidden');writerMessage(root,missing?'这条本人记录已不可用，输入仍保存在本设备，请核对账号和记录。':'远端记录已变化，当前文字与配图草稿保持；请查看最新版本后明确继续。');if(missing)root.querySelector('[data-community-publish]').disabled=true;}
 function imageError(event){const image=event.target;if(!image.matches?.('[data-writer-image] img,.community-image img'))return;image.hidden=true;image.closest('figure')?.querySelector('[data-writer-image-error],[data-community-image-error]')?.removeAttribute('hidden');}
 function paintImages(){if(!writerCurrent())return;root.querySelector('[data-community-writer-images]').innerHTML=renderWriterImages(writer.draft);for(const image of root.querySelectorAll('[data-writer-image] img'))if(image.complete&&!image.naturalWidth)imageError({target:image});}
 function paintTags(){
  if(!writerCurrent())return;
  const tags=writer.draft.tags||[];
  const box=root.querySelector('[data-community-selected-tags]');
  if(box)box.innerHTML=tags.map(t=>`<span class="community-tag-chip">#${h(t)} <button type="button" data-community-tag-remove="${h(t)}" aria-label="移除标签 ${h(t)}">×</button></span>`).join('');
  for(const btn of root.querySelectorAll('[data-community-tag-pick]'))btn.classList.toggle('is-selected',tags.includes(btn.dataset.communityTagPick));
 }
 function addTag(raw){
  if(!writerCurrent())return;
  const tag=String(raw||'').trim().replace(/^#+/,'').replace(/\s+/g,' ').slice(0,20);
  if(!tag)return;
  const tags=[...(writer.draft.tags||[])];
  if(tags.some(t=>t.toLowerCase()===tag.toLowerCase()))return;
  if(tags.length>=5){writerMessage(root,'最多添加 5 个标签。',true);return;}
  tags.push(tag);
  writer.draft={...writer.draft,tags};
  c.communityDrafts.save(ownerId,writer.draft);
  paintTags();
 }
 function updateCharCounts(){
  if(!form)return;
  const titleCount=form.querySelector('[data-char-count="title"]');
  const bodyCount=form.querySelector('[data-char-count="body"]');
  if(titleCount)titleCount.textContent=`${form.elements.title.value.length}/200`;
  if(bodyCount)bodyCount.textContent=`${form.elements.body.value.length}/20000`;
 }
 async function readState(){
  if(!current()||doc.hidden)return;if(busyRead){pendingRead=true;return;}busyRead=true;
  try{
   if(writer){
    if(!writerCurrent()||writer.draft.baseVersion===0&&!writer.item)return;
    const data=await request('/api/me/community/posts/'+encodeURIComponent(writer.id),{signal:controller.signal});if(!writerCurrent())return;if(!validOwned(data.item,ownerId,writer.id))throw Error('invalid');
    const item=data.item;root.querySelector('[data-community-server-state]').textContent=statusText(item);root.querySelector('[data-community-publish]').disabled=Boolean(item.moderationHidden);
    if(item.version!==writer.draft.baseVersion)showConflict(item);else writer.latest=item;
   }else if(route.view==='community-admin'&&route.id){
    const {item}=await request('/api/admin/community/reports/'+encodeURIComponent(route.id),{signal:controller.signal});if(!current())return;validateCommunityReportItem(item);const previous=c.communityAdminReport;if(item.version!==previous?.version||item.currentPost?.version!==previous?.currentPost?.version||item.currentReply?.version!==previous?.currentReply?.version){const note=root.querySelector('[data-community-admin-result]');if(note)note.textContent='举报或目标状态已有变化，当前说明保持；请返回列表重新打开最新记录后再处理。';}
   }else if(route.view==='my-posts'||route.view==='community-admin'&&!route.id){
    const own=route.view==='my-posts',path=own?'/api/me/community/posts':'/api/admin/community/reports',data=await request(queryPath(path,{status:route.status||(own?'all':'pending'),page:route.page||1,limit:20}),{signal:controller.signal});if(!current())return;
    if(own)validateOwnedCommunityList(data,ownerId);else validateCommunityReportList(data);
    if(held()){pendingRead=true;return;}
    const next=JSON.stringify(data);if(next!==signature){const region=root.querySelector(own?'[data-community-owned-results]':'[data-community-admin-results]'),focused=doc.activeElement,href=region?.contains(focused)?focused.getAttribute('href'):null,top=href?focused.getBoundingClientRect().top:null,scroll=view.scrollY;
     if(region){region.innerHTML=own?renderOwnedResults(data,route):renderReportResults(data,route);if(href){const target=[...region.querySelectorAll('a')].find(a=>a.getAttribute('href')===href);target?.focus({preventScroll:true});if(target)view.scrollTo({top:Math.max(0,view.scrollY+target.getBoundingClientRect().top-top),behavior:'instant'});else root.querySelector('[data-community-author-notice]')?.scrollIntoView({block:'nearest'});}else if(focused===doc.body)view.scrollTo({top:scroll,behavior:'instant'});}signature=next;
    }notice('已核对当前本人或运营状态，输入保持。');
   }
  }catch(error){if(!current()||error.name==='AbortError')return;if(writer&&error.status===404)showConflict(null,true);else if([401,403].includes(error.status)&&!writer){captureCommunityEditor(c,root);if(route.view==='community-admin'&&route.id)root.innerHTML='<div class="rd-empty"><strong>当前账号已无法读取运营资料</strong><p>已移除原举报内容和操作，请核对身份与权限后重新进入。</p></div>';else{const region=root.querySelector('[data-community-owned-results],[data-community-admin-results]');if(region)region.textContent='当前账号无法继续读取这部分私人内容，请重新登录或核对权限。';}signature=null;notice('当前账号已无法读取这部分资料。');}else if(writer){writerMessage(root,[401,403].includes(error.status)?'登录或账号权限已变化，输入仍为本设备草稿；请重新登录原账号后继续。':'本人状态暂未核验，手工输入保持，可稍后重读。',true);}else notice('本次状态读取未完成，当前内容尚未重新核验。');}
  finally{busyRead=false;}
 }
 function resume(){if(current()&&pendingRead&&!held()){pendingRead=false;readState();}}
 async function putPublication(){
  if(!writerCurrent()||writer.busy)return;const draft=captureCommunityEditor(c,root),prepared=prepareCommunityPublication(draft),recovering=Boolean(draft.requestId&&prepared.payload.requestId===draft.requestId&&draft.requestFingerprint===prepared.fingerprint);const verified=new Map((writer.referenceItems||[]).map(ref=>[referenceKey(ref),ref]));if(writer.referencesLoading||!recovering&&(draft.references||[]).some(ref=>verified.get(referenceKey(ref))?.status!=='available')){writerMessage(root,'引用尚未完成核对，请先重试或移除不可用引用；正文草稿保持。',true);return;}if(!form.elements.confirmPublic.checked){writerMessage(root,'请先确认本次正文与配图可以公开。',true);return;}if(!draft.title.trim()||!draft.body.trim()){writerMessage(root,'请填写标题和正文。',true);return;}if(writer.uploading){writerMessage(root,'请等待配图上传完成。',true);return;}if(writer.conflict||writer.missing){writerMessage(root,'请先核对远端变化并明确继续，再发布当前稿。',true);return;}if(writer.latest?.moderationHidden){writerMessage(root,'该帖处于管理隐藏，不能通过重新发布绕过。',true);return;}
  const {payload,fingerprint}=prepared,sentUploadSequence=writer.sequence;writer.draft={...draft,requestId:payload.requestId,requestFingerprint:fingerprint};c.communityDrafts.save(ownerId,writer.draft);writer.busy=true;root.querySelector('[data-community-publish]').disabled=true;writerMessage(root,'正在提交本次公开内容…');
  try{
   const result=await request('/api/me/community/posts/'+encodeURIComponent(draft.id),{method:'PUT',body:JSON.stringify(payload),signal:controller.signal});if(!validOwned(result.item,ownerId,draft.id))throw Error('发布结果尚未确认，请在我的帖子中核对');
   const latestLocal=c.communityDrafts.get(ownerId,draft.id),item=result.item;
   if(canFinalizeCommunityPublication(draft,latestLocal,item,{uploading:writer.uploading,uploadSequence:writer.sequence,sentUploadSequence})){c.communityDrafts.remove(ownerId,draft.id);if(writerCurrent()){writer.completed=true;c.toast(result.replayed?'已找到之前的发布结果':'帖子已发布');await c.navigate({view:'post',id:draft.id},{force:true});}}
   else if(writerCurrent()){writer.item=item;showConflict(item);writerMessage(root,item.isPublic?'提交结果已收到，之后的本地输入保持，尚未发布这些新修改。':statusText(item));}
  }catch(error){if(!writerCurrent()||error.name==='AbortError')return;writerMessage(root,error.status===401?'登录已失效，草稿保持，请登录原账号后继续。':error.status===409?'远端版本或请求结果已有变化，草稿保持，请先核对最新记录。':error.message,true);if(error.status===401)c.communityAuthenticate(route,ownerId);if(error.status===409){try{const {item}=await request('/api/me/community/posts/'+encodeURIComponent(draft.id),{signal:controller.signal});if(validOwned(item,ownerId,draft.id))showConflict(item);}catch{}}}
  finally{writer.busy=false;if(writerCurrent())root.querySelector('[data-community-publish]').disabled=Boolean(writer.latest?.moderationHidden||writer.missing);}
 }
 async function uploadPayload(payload,job){
  const result=await request('/api/me/community/media',{method:'POST',body:JSON.stringify(payload),signal:writer.uploadAbort.signal});if(!writerCurrent()||writer.sequence!==job)return;
  const image=result.image;if(!isOwnedCommunityImage(image))throw Error('图片上传结果尚未确认，请重试');
  captureCommunityEditor(c,root);if(!writer.draft.images.some(i=>i.id===image.id)){if(writer.draft.images.length>=9)throw Error('当前稿已有9张图片，请先移除一张');writer.draft.images.push(image);c.communityDrafts.save(ownerId,writer.draft);}writer.uploadRetry=null;paintImages();
 }
 async function uploadFiles(files,retry=false){
  if(!writerCurrent()||writer.uploading)return;captureCommunityEditor(c,root);if(!retry&&files.length+writer.draft.images.length>9){writerMessage(root,'每篇最多9张图片，请减少选择数量。',true);return;}
  writer.uploading=true;writer.uploadAbort=new AbortController();const job=++writer.sequence,input=root.querySelector('#community-image-input'),status=root.querySelector('[data-community-upload-status]');input.disabled=true;status.innerHTML='正在处理并上传本人私有配图… <button type="button" class="text-button" data-action="community-cancel-upload">取消图片上传</button>';
  try{if(retry){await uploadPayload(writer.uploadRetry,job);}else for(const file of files){const image=await prepareCommunityImage(file);if(!writerCurrent()||job!==writer.sequence)break;const payload={actorId:ownerId,requestId:clientId(),...image};writer.uploadRetry=payload;await uploadPayload(payload,job);if(!writerCurrent()||job!==writer.sequence)break;}if(writerCurrent()&&job===writer.sequence)status.textContent='已完成的配图已保存到本人草稿，发布前仅本人可预览。';}
  catch(error){if(!writerCurrent()||job!==writer.sequence||error.name==='AbortError')return;status.textContent=error.message;if(writer.uploadRetry){const retryButton=doc.createElement('button');retryButton.type='button';retryButton.className='text-button';retryButton.dataset.action='community-retry-upload';retryButton.textContent='重试这张图片';status.append(retryButton);}}
  finally{if(writerCurrent()&&job===writer.sequence){writer.uploading=false;input.disabled=false;input.value='';}}
 }
 async function withdraw(id){
  if(!globalThis.confirm('撤回后，访客将无法读取这篇帖子的正文和配图。本人记录和草稿仍保留。确定撤回？'))return;
  const {item}=await request('/api/me/community/posts/'+encodeURIComponent(id),{signal:controller.signal});if(!validOwned(item,ownerId,id))throw Error('本人状态读取未完成');
  const draft=draftFromOwnedPost(item,ownerId),{payload}=prepareCommunityPublication(draft,'withdrawn');await request('/api/me/community/posts/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(payload),signal:controller.signal});if(!current())return;
  c.toast('已撤回，访客不可再读取');if(writerCurrent()){writer.completed=true;captureCommunityEditor(c,root);}await c.navigate({view:'my-posts'},{force:true});
 }
 async function click(event){
  const removeReference=event.target.closest('[data-community-reference-remove]');
  if(removeReference&&writerCurrent()){event.preventDefault();captureCommunityEditor(c,root);referenceSequence++;writer.referencesLoading=false;writer.draft={...writer.draft,references:(writer.draft.references||[]).filter(ref=>ref.kind!==removeReference.dataset.kind||ref.id!==removeReference.dataset.id)};writer.referenceItems=(writer.referenceItems||[]).filter(ref=>ref.kind!==removeReference.dataset.kind||ref.id!==removeReference.dataset.id);captureCommunityEditor(c,root,{force:true});paintReferences();return;}
  if(event.target.closest('[data-community-reference-retry]')&&writerCurrent()){event.preventDefault();try{await recheckReferences();}catch(error){if(error.name!=='AbortError'&&writerCurrent())root.querySelector('[data-community-reference-status]').textContent='引用暂时未能重新核对，正文保持。';}return;}

  const tagRemove=event.target.closest('[data-community-tag-remove]');
  if(tagRemove&&writerCurrent()){event.preventDefault();writer.draft={...writer.draft,tags:(writer.draft.tags||[]).filter(t=>t!==tagRemove.dataset.communityTagRemove)};c.communityDrafts.save(ownerId,writer.draft);paintTags();return;}
  const tagPick=event.target.closest('[data-community-tag-pick]');
  if(tagPick&&writerCurrent()){event.preventDefault();const t=tagPick.dataset.communityTagPick;if((writer.draft.tags||[]).includes(t)){writer.draft={...writer.draft,tags:(writer.draft.tags||[]).filter(x=>x!==t)};c.communityDrafts.save(ownerId,writer.draft);paintTags();}else addTag(t);return;}
  if(event.target.closest('[data-community-tag-add]')&&writerCurrent()){event.preventDefault();const inp=root.querySelector('[data-community-tag-input]');addTag(inp?.value);if(inp)inp.value='';return;}
  const node=event.target.closest('[data-action]');if(event.target.closest('[data-community-author-retry]')){event.preventDefault();readState();}if(!node)return;
  const action=node.dataset.action;if(!action.startsWith('community-'))return;
  try{
   if(action==='community-save-draft'){captureCommunityEditor(c,root,{force:true});c.toast(writer?.storageFailed?'尚未保存到设备，请复制正文备份。':'本设备草稿已保存，未发布。');}
   if(action==='community-remove-image'&&writerCurrent()){captureCommunityEditor(c,root);writer.draft.images=writer.draft.images.filter(i=>i.id!==node.dataset.id);c.communityDrafts.save(ownerId,writer.draft);paintImages();}
   if(action==='community-cover-image'&&writerCurrent()){captureCommunityEditor(c,root);const idx=writer.draft.images.findIndex(i=>i.id===node.dataset.id);if(idx>0){const [picked]=writer.draft.images.splice(idx,1);writer.draft.images.unshift(picked);c.communityDrafts.save(ownerId,writer.draft);paintImages();}}
   if(action==='community-move-image'&&writerCurrent()){captureCommunityEditor(c,root);const idx=writer.draft.images.findIndex(i=>i.id===node.dataset.id),next=idx+Number(node.dataset.dir);if(idx>=0&&next>=0&&next<writer.draft.images.length){[writer.draft.images[idx],writer.draft.images[next]]=[writer.draft.images[next],writer.draft.images[idx]];c.communityDrafts.save(ownerId,writer.draft);paintImages();}}
   if(action==='community-preview'&&writerCurrent()){const draft=captureCommunityEditor(c,root)||writer.draft;c.showDialog('笔记预览',`<article class="community-post-preview">${draft.images?.length?`<img class="community-preview-cover" src="/api/me/community/media/${h(draft.images[0].id)}" alt="">`:''}<h3>${h(draft.title||'未填写标题')}</h3>${draft.subtitle?`<p class="muted">${h(draft.subtitle)}</p>`:''}${(draft.tags||[]).length?`<p class="community-post-tags">${draft.tags.map(t=>`<span class="community-tag">#${h(t)}</span>`).join(' ')}</p>`:''}<div class="community-body">${h(draft.body||'尚未填写正文')}</div></article>`);}
   if(action==='community-cancel-upload'&&writerCurrent()){writer.sequence++;writer.uploadAbort?.abort();writer.uploading=false;writer.uploadRetry=null;root.querySelector('#community-image-input').disabled=false;root.querySelector('[data-community-upload-status]').textContent='已取消未完成配图，已成功上传的配图与文字草稿保持。';}
   if(action==='community-retry-upload'&&writerCurrent()&&writer.uploadRetry)await uploadFiles([],true);
   if(action==='community-discard-draft'&&globalThis.confirm('仅删除当前账号在本设备保存的这份草稿，不会撤回服务端帖子。确定删除？')){const ok=c.communityDrafts.remove(ownerId,node.dataset.id);c.toast(ok?'本设备草稿已删除':'设备删除未成功，本页已忽略，请稍后重试');await c.navigate(route,{replace:true,force:true});}
   if(action==='community-withdraw')await withdraw(node.dataset.id);
   if(['community-view-latest','community-rebase','community-load-latest'].includes(action)&&writerCurrent()){
    captureCommunityEditor(c,root);const {item}=await request('/api/me/community/posts/'+encodeURIComponent(writer.id),{signal:controller.signal});if(!writerCurrent()||!validOwned(item,ownerId,writer.id))return;writer.latest=item;
    if(action==='community-view-latest'){const latestReferences=await readPublicReferences(item.references||[],(path,query)=>request(queryPath(path,query),{signal:controller.signal}));if(!writerCurrent())return;c.showDialog('当前服务端版本',`<h3>${h(item.title)}</h3><p>${h(statusText(item))}</p><div class="community-body">${h(item.body)}</div><h4>该服务端版本的引用</h4><ul>${latestReferences.length?renderReferenceItems(latestReferences):'<li>没有附带引用</li>'}</ul><p>你的本地输入仍保留，尚未替换。</p>`);return;}
    if(item.moderationHidden&&action==='community-rebase'){writerMessage(root,'管理隐藏尚未解除，不能重新公开。',true);return;}
    if(!globalThis.confirm(action==='community-load-latest'?'用服务端最新文字、配图和引用替换本设备草稿？当前本地修改将被替换。':'保留当前本地文字、配图与引用，下一次明确发布会以它更新刚核对的新版本。确定继续？'))return;
    writer.draft=action==='community-load-latest'?draftFromOwnedPost(item,ownerId):{...writer.draft,baseVersion:item.version};writer.item=item;writer.conflict=false;writer.missing=false;c.communityDrafts.save(ownerId,writer.draft);form.elements.title.value=writer.draft.title;form.elements.subtitle.value=writer.draft.subtitle||"";form.elements.body.value=writer.draft.body;form.elements.topic.value=writer.draft.topic;form.elements.confirmPublic.checked=false;paintImages();referenceSequence++;writer.referenceItems=(writer.draft.references||[]).map(ref=>({...ref,status:'read_error'}));paintReferences();root.querySelector('[data-community-conflict]').hidden=true;root.querySelector('[data-community-server-state]').textContent=statusText(item);root.querySelector('[data-community-publish]').disabled=Boolean(item.moderationHidden);await recheckReferences();if(writerCurrent())writerMessage(root,'已按你的选择替换或保留文字、配图与引用，请重新核对公开范围；尚未发布。');
   }
  }catch(error){if(!current()||error.name==='AbortError')return;if(writer)writerMessage(root,error.message,true);else c.toast(error.message,'error');}
 }
 async function submit(event){
  const target=event.target;if(!['community-editor','community-report-form','community-admin-form','community-owned-filters'].includes(target.id))return;event.preventDefault();
  if(target.id==='community-editor'){await putPublication();return;}if(target.id==='community-owned-filters'){await c.navigate({view:'my-posts',status:new FormData(target).get('status'),page:1},{replace:true});return;}
  const values=new FormData(target),buttons=[...target.querySelectorAll('button')],result=target.querySelector('[role=status],[role=alert]');buttons.forEach(b=>b.disabled=true);
  try{
   if(target.id==='community-report-form'){
    const payload={actorId:ownerId,postId:target.dataset.id,...(target.dataset.replyId?{targetType:'reply',replyId:target.dataset.replyId}:{}),reason:values.get('reason'),detail:values.get('detail')},fingerprint=JSON.stringify(payload);if(reportFingerprint!==null&&reportFingerprint!==fingerprint)reportRequestId=clientId();reportFingerprint=fingerprint;
    const data=await request('/api/me/community/reports',{method:'POST',body:JSON.stringify({...payload,requestId:reportRequestId}),signal:controller.signal});if(current())result.textContent=data.changed===false?'此帖子已有你的举报记录，本次未重复新增。':'举报已收到，由授权运营者核对；不会因一次举报自动隐藏内容。';
   }else{
    const item=c.communityAdminReport,action=event.submitter?.value;if(!['dismiss','hide','restore'].includes(action))return;
    const payload={actorId:ownerId,expectedReportVersion:item.version,expectedPostVersion:item.currentPost?.version??0,...(item.targetType==='reply'?{expectedReplyVersion:item.currentReply?.version??0}:{}),action,note:values.get('note')},fingerprint=JSON.stringify(payload);if(!adminRequest||adminRequest.fingerprint!==fingerprint)adminRequest={fingerprint,requestId:clientId()};
    await request('/api/admin/community/reports/'+encodeURIComponent(item.id),{method:'POST',body:JSON.stringify({...payload,requestId:adminRequest.requestId}),signal:controller.signal});if(current()){if(target.elements.note.value===payload.note)target.elements.note.value='';captureCommunityEditor(c,root);c.toast('处理结果已保存');await c.navigate(route,{replace:true,force:true});}
   }
  }catch(error){if(current()&&error.name!=='AbortError'){result.textContent=error.message+(error.status===409?' 当前输入保持，请重新打开核对最新版本后再处理。':'');captureCommunityEditor(c,root);if(error.status===401)c.communityAuthenticate(route,ownerId);if(error.status===403&&target.id==='community-admin-form')root.innerHTML='<div class="rd-empty"><strong>当前账号已没有正式运营权限</strong><p>原举报内容与操作已移除，未提交说明仅在原账号本页内存中保留。</p></div>';}}
  finally{if(current())buttons.forEach(b=>b.disabled=false);}
 }
 function input(event){if(event.target.closest('#community-editor,#community-report-form,#community-admin-form')){captureCommunityEditor(c,root);updateCharCounts();}}
 const keydown=event=>{if(event.target.matches('[data-community-tag-input]')&&event.key==='Enter'){event.preventDefault();addTag(event.target.value);event.target.value='';}};
 const change=event=>{if(event.target.id==='community-image-input'&&writerCurrent())uploadFiles([...event.target.files]);};
 const beforeUnload=event=>{if(!writerCurrent())return;captureCommunityEditor(c,root);if(writer.storageFailed||writer.uploading){event.preventDefault();event.returnValue='';}};
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('input',input);root.addEventListener('keydown',keydown);root.addEventListener('change',change);root.addEventListener('error',imageError,true);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);doc.addEventListener('visibilitychange',readState);view.addEventListener('focus',readState);view.addEventListener('beforeunload',beforeUnload);const timer=setInterval(readState,60000);
 return()=>{captureCommunityEditor(c,root);active=false;controller.abort();if(writer){writer.sequence++;writer.uploadAbort?.abort();}clearInterval(timer);root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('input',input);root.removeEventListener('keydown',keydown);root.removeEventListener('change',change);root.removeEventListener('error',imageError,true);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);doc.removeEventListener('visibilitychange',readState);view.removeEventListener('focus',readState);view.removeEventListener('beforeunload',beforeUnload);};
}
