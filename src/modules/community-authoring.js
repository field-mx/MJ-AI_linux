import {bindDropzone,bindSortableGrid,reorderItems,showFieldHint} from './compose-primitives.js';
import {validCommunityVideo} from './community-data.js';
import {isOwnedCommunityImage,validateOwnedCommunityPost,validateOwnedCommunityList,validateCommunityReportItem,validateCommunityReportList} from './community-authoring-data.js';
import {request,queryPath} from './api-client.js';
import {clientId} from './client-id.js';
import {h} from './shared-ui.js';
import {communityDraftContent,prepareCommunityEditorPublication,prepareCommunityPublication,draftFromOwnedPost,canFinalizeCommunityPublication} from './community-drafts.js';
import {prepareCommunityImage} from './community-images.js';
import {readPublicReferences,referenceKey,renderReferenceItems} from './public-references.js';
import {renderWriterVideo,renderWriterImages,renderWriterPreview,renderOwnedResults,renderReportResults,renderSelectedCommunityReferences} from '../pages/community-authoring.js';

const formFor=root=>root?.querySelector('#community-editor');
function saveBadge(root,ok){
 const node=root.querySelector('[data-community-writer-status]');
 if(node)node.textContent=ok?'已保存':'';
}
export function captureCommunityEditor(c,root=globalThis.document?.querySelector('#redesign-content'),{force=false}={}){
 c.communityFormDrafts??=new Map();
 for(const [selector,kind]of [['#community-report-form','report'],['#community-admin-form','admin']]){const other=root?.querySelector(selector);if(other?.dataset.ownerId){const fields=new FormData(other);c.communityFormDrafts.set(`${kind}:${other.dataset.ownerId}:${other.dataset.id}${kind==='report'?':'+(other.dataset.replyId||'post'):''}`,Object.fromEntries(fields));}}
 const form=formFor(root),writer=c.communityWriter;if(!form||!writer||writer.completed||form.dataset.postId!==writer.id)return null;
 writer.draft={...writer.draft,title:form.elements.title.value,body:form.elements.body.value,topic:form.elements.topic.value};
 if(!force&&writer.item&&writer.draft.baseVersion===writer.item.version&&!c.communityDrafts.get(writer.ownerId,writer.id)&&communityDraftContent(writer.draft)===communityDraftContent(draftFromOwnedPost(writer.item,writer.ownerId))){writer.storageFailed=false;return writer.draft;}
 const notify=!writer.storageFailed||force;
 try{
  const result=c.communityDrafts.save(writer.ownerId,writer.draft);
  writer.draft=result.draft;writer.storageFailed=!result.persisted;
  saveBadge(root,result.persisted);
  if(writer.storageFailed&&notify)c.toast?.('草稿未能保存到设备，请先备份正文。','warning');
 }catch(error){
  writer.storageFailed=true;saveBadge(root,false);
  if(notify)c.toast?.(error.message,'warning');
 }
 return writer.draft;
}
export function communityMayLeave(c,root){
 const draft=captureCommunityEditor(c,root),writer=c.communityWriter;if(!draft||writer?.completed)return true;
 if(writer.uploading){c.toast('媒体仍在上传，请等待完成或先取消上传。');return false;}
 if(writer.storageFailed)return globalThis.confirm('浏览器未能持久保存草稿。离开页面前建议复制正文备份。仍要离开？');return true;
}
export function stopCommunityWriter(c){const w=c.communityWriter;if(w){w.sequence++;w.uploadAbort?.abort();w.clearPreview?.();}c.communityWriter=null;}
const statusText=item=>item.moderationHidden?'管理隐藏中，不能重新发布；本人仍可撤回。':item.status==='published'?'当前服务端为已发布。':item.status==='withdrawn'?'当前服务端为已撤回。':'当前服务端尚未公开。';
function validOwned(item,owner,id){try{validateOwnedCommunityPost(item,{ownerId:owner,postId:id});return true;}catch{return false;}}
export function mountCommunityAuthoring(c){
 const doc=globalThis.document,root=doc?.querySelector('#redesign-content'),route=c.route;if(!root||!['post-edit','my-posts','community-report','community-admin'].includes(route.view))return()=>{};
 const ownerId=c.user?.id,writer=route.view==='post-edit'&&c.communityWriter?.id===route.id?c.communityWriter:null,form=formFor(root),controller=new AbortController(),view=doc.defaultView;
 let active=true,busyRead=false,pendingRead=false,noticeText=null,signature=JSON.stringify(route.view==='my-posts'?c.communityOwnedSnapshot:route.view==='community-admin'&&!route.id?c.communityAdminSnapshot:null),reportRequestId=clientId(),reportFingerprint=null,adminRequest=null;
 const current=()=>active&&c.route===route&&root.isConnected&&c.user?.id===ownerId;
 const writerCurrent=()=>current()&&writer&&c.communityWriter===writer&&form?.isConnected;
 const held=()=>doc.activeElement?.matches('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||doc.querySelector('dialog[open]');
 function notice(text){const node=root.querySelector('[data-community-author-notice]');if(!node||text===noticeText)return;noticeText=text;node.textContent=text+' ';const retry=doc.createElement('button');retry.type='button';retry.className='text-button';retry.dataset.communityAuthorRetry='';retry.textContent='重新读取';node.append(retry);}
 function writerMessage(root,text,error=false){
  if(text&&writerCurrent())c.toast(text,error?'warning':'success');
 }
 function showConflict(item,missing=false){
  if(!writerCurrent())return;
  writer.latest=item;writer.conflict=true;writer.missing=missing;
  const box=root.querySelector('[data-community-conflict]');
  box.hidden=false;
  box.querySelector('p').textContent=missing?'原帖已不可用，已保留本地草稿。':'原帖有新版本，请选择要保留的内容。';
  syncPublish();
 }
 function syncPublish(){
  if(!writerCurrent())return;
  const hidden=Boolean(writer.latest?.moderationHidden);
  form.querySelector('[data-community-moderated]').hidden=!hidden;
  form.querySelector('[data-community-publish]').disabled=Boolean(hidden||writer.missing||writer.busy||writer.uploading);
 }
 function imageError(event){const image=event.target;if(!image.matches?.('[data-writer-image] img,.community-image img'))return;image.hidden=true;image.closest('figure')?.querySelector('[data-writer-image-error],[data-community-image-error]')?.removeAttribute('hidden');}
 const inputVideo=form?.querySelector('#community-video-input');
 const preview=form?.querySelector('[data-video-preview]');
 const removeVideo=form?.querySelector('[data-video-remove]');
 const zone=form?.querySelector('[data-video-drop]');
 const pickVideo=form?.querySelector('[data-pick-video]');
 const imageInput=form?.querySelector('#community-image-input');
 const grid=form?.querySelector('[data-community-writer-images]');
 const mediaAccept=imageInput?.accept;
 let sortGrid;
 function warn(text){if(writerCurrent())c.toast(text,'warning');}
 let localUrl=null;
 function clearPreview(){
  if(localUrl)URL.revokeObjectURL(localUrl);
  localUrl=null;
 }
 function syncVideo(){
  if(!writerCurrent()||!inputVideo)return;
  const has=Boolean(writer.draft.video),pending=Boolean(localUrl),count=writer.draft.images.length;
  const allowVideo=!has&&!pending&&count<=1;
  imageInput.multiple=!has;
  imageInput.accept=allowVideo?mediaAccept:'image/jpeg,image/png,image/webp';
  imageInput.disabled=writer.uploading||writer.busy||(has?count>0:count>=9);
  inputVideo.disabled=pickVideo.disabled=writer.uploading||writer.busy;
  pickVideo.hidden=!allowVideo;
  zone.parentElement.hidden=(has&&count>0)||count>=9||pending;
  zone.setAttribute('aria-disabled',String(imageInput.disabled));
  removeVideo.hidden=!has&&!pending;
  removeVideo.setAttribute('aria-label',pending?'取消视频上传':'删除视频');
  zone.querySelector('[data-image-prompt]').textContent=has?'添加封面图':count?'继续添加':'添加图片或短视频';
  zone.querySelector('.post-drop-hint').hidden=has||count>0;
  zone.querySelector('[data-image-limit]').textContent=has?'可选 1 张 JPG、PNG 或 WebP 图片':
    count>1?'还可添加 '+(9-count)+' 张图片':count?'还可添加 8 张图片或 1 段视频（25 MB 内）':'最多 9 张图片或 1 段视频（25 MB 内）';
  form.elements.body.required=form.elements.title.required=!has;
  if(!pending)preview.innerHTML=renderWriterVideo(writer.draft);
  syncPublish();
 }
 async function uploadVideo(files){
  if(!writerCurrent()||writer.uploading||writer.busy||writer.draft.video||!files.length)return;
  inputVideo.value='';
  if(files.length!==1||writer.draft.images.length>1)return warn('视频只能搭配 1 张封面图。');
  const [file]=files;
  const mime=/\.mp4$/i.test(file.name)?'video/mp4':/\.webm$/i.test(file.name)?'video/webm':'';
  if(!mime||file.type&&file.type!==mime)return warn('请选择 MP4 或 WebM 视频。');
  if(!file.size||file.size>25*1024*1024)return warn('请选择不超过 25 MB 的非空视频。');
  const sequence=++writer.sequence;
  writer.uploading=true;
  writer.uploadAbort=new AbortController();
  writer.uploadRetry=null;
  try{
   localUrl=URL.createObjectURL(file);
   const player=doc.createElement('video');
   player.controls=true;player.playsInline=true;player.src=localUrl;player.preload='metadata';
   player.setAttribute('aria-label','本地视频预览');
   preview.replaceChildren(player);
   syncVideo();
   form.querySelector('[data-community-upload-status]').textContent='正在上传视频…';
   const video=await request('/api/me/community/videos',{method:'POST',signal:writer.uploadAbort.signal,
    headers:{'content-type':mime,'X-File-Name':encodeURIComponent(file.name)},body:file});
   if(!writerCurrent()||sequence!==writer.sequence)return;
   if(!validCommunityVideo(video,'me'))throw Error('上传结果无法确认，请重试。');
   writer.draft.video=video;
   captureCommunityEditor(c,root,{force:true});
   return true;
  }catch(error){
   if(writerCurrent()&&sequence===writer.sequence&&error.name!=='AbortError')warn(error.message);
  }finally{
   if(sequence===writer.sequence){writer.uploading=false;clearPreview();syncVideo();form.querySelector('[data-community-upload-status]').textContent='';}
  }
 }
 async function addMedia(files,progress){
  if(!writerCurrent()||writer.uploading||writer.busy)return;
  const video=file=>file.type.startsWith('video/')||/\.(mp4|webm)$/i.test(file.name);
  const clips=files.filter(video),pictures=files.filter(file=>!video(file));
  if(clips.length){
   if(writer.draft.video||clips.length>1||pictures.length+writer.draft.images.length>1)return warn('每篇最多 1 个视频和 1 张封面图。');
   if(!await uploadVideo(clips))return;
  }
  if(pictures.length)await uploadFiles(pictures,false,progress);
 }
 if(writerCurrent()&&inputVideo){
  writer.clearPreview=clearPreview;
  const options={signal:controller.signal};
  if(writer.storageFailed)warn('草稿未能保存到设备，请先备份正文。');
  bindDropzone(zone,{...options,acceptPaste:true,onFiles:addMedia,onError:error=>warn(error.message)});
  pickVideo.addEventListener('click',()=>inputVideo.click(),options);
  inputVideo.addEventListener('change',()=>uploadVideo([...inputVideo.files]),options);
  removeVideo.addEventListener('click',()=>{
   if(!writerCurrent()||writer.busy||writer.uploading&&!localUrl)return;
   writer.sequence++;writer.uploadAbort?.abort();writer.uploading=false;
   clearPreview();writer.draft.video=null;
   form.querySelector('[data-community-upload-status]').textContent='';
   captureCommunityEditor(c,root,{force:true});syncVideo();
  },options);
  sortGrid=bindSortableGrid(grid,{...options,itemSelector:'[data-writer-image]',
   onReorder(from,to){
    if(!writerCurrent())return;
    writer.draft.images=reorderItems(writer.draft.images,from,to);
    captureCommunityEditor(c,root,{force:true});
   },
   onRemove(index){
    if(!writerCurrent())return;
    writer.draft.images.splice(index,1);
    captureCommunityEditor(c,root,{force:true});paintImages();
    if(!writer.draft.images.length)zone.focus({preventScroll:true});
   }
  });
  syncVideo();
  updateCharCounts();
  view.addEventListener('resize',updateCharCounts,options);
  revealChannel();
  form.elements.topic?.forEach?.(radio=>{
   radio.addEventListener('change',()=>{
    if(radio.checked)revealChannel();
   },options);
  });
 }
 function revealChannel(){
  const strip=form.querySelector('.post-channel-strip');
  const selected=strip?.querySelector('input:checked')?.parentElement;
  if(!selected)return;
  const {left,right}=strip.getBoundingClientRect(),pill=selected.getBoundingClientRect();
  if(pill.right>right)strip.scrollLeft+=pill.right-right+4;
  else if(pill.left<left)strip.scrollLeft-=left-pill.left+4;
 }
 function paintImages(){syncVideo();if(!writerCurrent())return;grid.innerHTML=renderWriterImages(writer.draft);sortGrid.refresh();for(const image of root.querySelectorAll('[data-writer-image] img'))if(image.complete&&!image.naturalWidth)imageError({target:image});}
 function paintTags(){
  if(!writerCurrent())return;
  const tags=writer.draft.tags||[];
  const box=root.querySelector('[data-community-selected-tags]');
  if(box)box.innerHTML=tags.map(t=>`<span class="community-tag-chip">#${h(t)} <button type="button" data-community-tag-remove="${h(t)}" aria-label="移除标签 ${h(t)}">×</button></span>`).join('');
  for(const btn of root.querySelectorAll('[data-community-tag-pick]'))btn.setAttribute('aria-pressed',String(tags.includes(btn.dataset.communityTagPick)));
 }
 function addTag(raw){
  if(!writerCurrent())return;
  const tag=String(raw||'').trim().replace(/^#+/,'').replace(/\s+/g,' ').slice(0,20);
  if(!tag)return;
  const tags=[...(writer.draft.tags||[])];
  if(tags.some(t=>t.toLowerCase()===tag.toLowerCase()))return;
  if(tags.length>=5){showFieldHint(form.querySelector('[data-community-tag-input]'),'最多添加 5 个话题',{signal:controller.signal});return false;}
  tags.push(tag);
  writer.draft={...writer.draft,tags};
  captureCommunityEditor(c,root,{force:true});
  paintTags();return true;
 }
 function updateCharCounts(){
  if(!writerCurrent())return;
  const titleCount=form.querySelector('[data-char-count="title"]');
  const {title,body}=form.elements;
  titleCount.hidden=title.value.length<=160;
  titleCount.textContent='还可输入 '+(200-title.value.length)+' 字';
  body.style.height='auto';
  body.style.height=body.scrollHeight+'px';
 }
 async function readState(){
  if(!current()||doc.hidden)return;if(busyRead){pendingRead=true;return;}busyRead=true;
  try{
   if(writer){
    if(!writerCurrent()||writer.draft.baseVersion===0&&!writer.item)return;
    const data=await request('/api/me/community/posts/'+encodeURIComponent(writer.id),{signal:controller.signal});if(!writerCurrent())return;if(!validOwned(data.item,ownerId,writer.id))throw Error('invalid');
    const item=data.item;
    if(item.version!==writer.draft.baseVersion)showConflict(item);else{writer.latest=item;syncPublish();}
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
  if(!writerCurrent()||writer.busy)return;const draft=captureCommunityEditor(c,root);
  if(draft.video&&!draft.title.trim()){
   form.elements.title.value='视频分享';
   draft.title=form.elements.title.value;
  }
  if(!draft.title.trim()||!draft.video&&!draft.body.trim()){writerMessage(root,'请填写标题和正文。',true);return;}if(writer.uploading){writerMessage(root,'请等待媒体上传完成。',true);return;}if(writer.conflict||writer.missing){form.querySelector('[data-community-conflict]').scrollIntoView({block:'center'});warn('请先处理版本冲突。');return;}if(writer.latest?.moderationHidden){writerMessage(root,'该帖处于管理隐藏，不能通过重新发布绕过。',true);return;}
  let prepared;
  try{prepared=prepareCommunityEditorPublication(draft,writer.item);}
  catch(error){writerMessage(root,error.message,true);return;}
  const {payload,fingerprint,expectedReferences}=prepared,sentUploadSequence=writer.sequence;writer.draft={...draft,requestId:payload.requestId,requestFingerprint:fingerprint};
  try{c.communityDrafts.save(ownerId,writer.draft);}
  catch(error){warn(error.message);return;}
  writer.busy=true;syncPublish();
  try{
   const result=await request('/api/me/community/posts/'+encodeURIComponent(draft.id),{method:'PUT',body:JSON.stringify(payload),signal:controller.signal});if(!validOwned(result.item,ownerId,draft.id))throw Error('发布结果尚未确认，请在我的帖子中核对');
   const latestLocal=c.communityDrafts.get(ownerId,draft.id),item=result.item;
   if(canFinalizeCommunityPublication(draft,latestLocal,item,{uploading:writer.uploading,uploadSequence:writer.sequence,sentUploadSequence,expectedReferences})){c.communityDrafts.remove(ownerId,draft.id);if(writerCurrent()){writer.completed=true;c.toast(result.replayed?'已找到之前的发布结果':'帖子已发布');await c.navigate({view:'post',id:draft.id},{force:true});}}
   else if(writerCurrent()){writer.item=item;showConflict(item);writerMessage(root,item.isPublic?'提交结果已收到，之后的本地输入保持，尚未发布这些新修改。':statusText(item));}
  }catch(error){if(!writerCurrent()||error.name==='AbortError')return;writerMessage(root,error.status===401?'登录已失效，草稿保持，请登录原账号后继续。':error.message,true);if(error.status===401)c.communityAuthenticate(route,ownerId);if(error.status===409){try{const {item}=await request('/api/me/community/posts/'+encodeURIComponent(draft.id),{signal:controller.signal});if(validOwned(item,ownerId,draft.id)&&item.version!==draft.baseVersion)showConflict(item);}catch{}}}
  finally{writer.busy=false;syncPublish();}
 }
 async function uploadPayload(payload,job){
  const result=await request('/api/me/community/media',{method:'POST',body:JSON.stringify(payload),signal:writer.uploadAbort.signal});if(!writerCurrent()||writer.sequence!==job)return;
  const image=result.image;if(!isOwnedCommunityImage(image))throw Error('图片上传结果尚未确认，请重试');
  captureCommunityEditor(c,root);if(!writer.draft.images.some(i=>i.id===image.id)){if(writer.draft.images.length>=9)throw Error('当前稿已有9张图片，请先移除一张');writer.draft.images.push(image);captureCommunityEditor(c,root,{force:true});}writer.uploadRetry=null;paintImages();
 }
 async function uploadFiles(files,retry=false,progress){
  if(!writerCurrent()||writer.uploading||writer.busy)return;
  captureCommunityEditor(c,root);
  const count=(retry?1:files.length)+writer.draft.images.length;
  if(writer.draft.video&&count>1)return warn('视频只能搭配 1 张封面图。');
  if(count>9)return warn('每篇最多添加 9 张图片。');
  writer.uploading=true;writer.uploadAbort=new AbortController();
  if(!retry)writer.uploadRetry=null;
  const job=++writer.sequence,status=form.querySelector('[data-community-upload-status]');
  syncVideo();
  try{
   const batch=retry?[null]:files;
   for(const [i,file] of batch.entries()){
    status.innerHTML='上传图片 '+(i+1)+' / '+batch.length+' <button type="button" class="text-button" data-action="community-cancel-upload">取消</button>';
    if(!retry){
     const image=await prepareCommunityImage(file);
     if(!writerCurrent()||job!==writer.sequence)return;
     writer.uploadRetry={actorId:ownerId,requestId:clientId(),...image};
    }
    progress?.((i+.25)/batch.length*100);
    await uploadPayload(writer.uploadRetry,job);
    if(!writerCurrent()||job!==writer.sequence)return;
    progress?.((i+1)/batch.length*100);
   }
   status.textContent='';
  }catch(error){
   if(!writerCurrent()||job!==writer.sequence||error.name==='AbortError')return;
   status.textContent='';warn(error.message);
   if(writer.uploadRetry){
    const retryButton=doc.createElement('button');
    retryButton.type='button';retryButton.className='text-button';
    retryButton.dataset.action='community-retry-upload';retryButton.textContent='重试上传';status.append(retryButton);
   }
  }finally{
   if(writerCurrent()&&job===writer.sequence){writer.uploading=false;syncVideo();}
  }
 }

 function openPreview(){
  const draft=captureCommunityEditor(c,root)||writer.draft;
  c.showDialog('帖子预览',renderWriterPreview(draft));
  const dialog=doc.querySelector('#rd-dialog');
  const track=dialog?.querySelector('.post-preview-slider');
  if(!track)return;
  const dots=[...dialog.querySelectorAll('[data-slide-index]')];
  const life=new AbortController(),opts={signal:life.signal};
  function closePreview(){
   life.abort();
   track.querySelector('video')?.pause();
   controller.signal.removeEventListener('abort',closePreview);
  }
  dialog.addEventListener('close',closePreview,opts);
  controller.signal.addEventListener('abort',closePreview,{once:true});
  if(!dots.length)return;
  const selected=()=>Math.round(track.scrollLeft/Math.max(1,track.clientWidth));
  const go=index=>track.scrollTo({left:index*track.clientWidth,
   behavior:view.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  dots.forEach((dot,i)=>dot.addEventListener('click',()=>go(i),opts));
  track.addEventListener('scroll',()=>{
   const active=selected();
   dots.forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===active)));
  },{...opts,passive:true});
  track.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
   event.preventDefault();
   go(selected()+(event.key==='ArrowLeft'?-1:1));
  },opts);
 }
 async function withdraw(id){
  if(!globalThis.confirm('撤回后，访客将无法读取这篇帖子的正文和配图。本人记录和草稿仍保留。确定撤回？'))return;
  const {item}=await request('/api/me/community/posts/'+encodeURIComponent(id),{signal:controller.signal});if(!validOwned(item,ownerId,id))throw Error('本人状态读取未完成');
  const draft=draftFromOwnedPost(item,ownerId),{payload}=prepareCommunityPublication(draft,'withdrawn');await request('/api/me/community/posts/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(payload),signal:controller.signal});if(!current())return;
  c.toast('已撤回，访客不可再读取');if(writerCurrent()){writer.completed=true;captureCommunityEditor(c,root);}await c.navigate({view:'my-posts'},{force:true});
 }
 function paintSelectedReferences(){
  root.querySelector('[data-community-selected-references]').innerHTML=renderSelectedCommunityReferences(writer.draft.selectedReferences);
 }
 async function click(event){
  const removal=event.target.closest('[data-community-remove-selected-reference]');
  if(removal&&writerCurrent()&&!writer.busy){
   writer.draft.selectedReferences=(writer.draft.selectedReferences||[]).filter(ref=>referenceKey(ref)!==removal.dataset.communityRemoveSelectedReference);
   captureCommunityEditor(c,root,{force:true});
   paintSelectedReferences();
   const next=root.querySelector('[data-community-remove-selected-reference]')||root.querySelector('[data-community-publish]');
   next?.focus({preventScroll:true});
   return;
  }
  const tagRemove=event.target.closest('[data-community-tag-remove]');
  if(tagRemove&&writerCurrent()){event.preventDefault();writer.draft={...writer.draft,tags:(writer.draft.tags||[]).filter(t=>t!==tagRemove.dataset.communityTagRemove)};captureCommunityEditor(c,root,{force:true});paintTags();form.querySelector('[data-community-tag-input]').focus();return;}
  const tagPick=event.target.closest('[data-community-tag-pick]');
  if(tagPick&&writerCurrent()){event.preventDefault();const t=tagPick.dataset.communityTagPick;if((writer.draft.tags||[]).includes(t)){writer.draft={...writer.draft,tags:(writer.draft.tags||[]).filter(x=>x!==t)};captureCommunityEditor(c,root,{force:true});paintTags();}else addTag(t);return;}
  const node=event.target.closest('[data-action]');if(event.target.closest('[data-community-author-retry]')){event.preventDefault();readState();}if(!node)return;
  const action=node.dataset.action;if(!action.startsWith('community-'))return;
  try{
   if(action==='community-save-draft'&&writerCurrent())captureCommunityEditor(c,root,{force:true});
   if(action==='community-preview'&&writerCurrent())openPreview();
   if(action==='community-cancel-upload'&&writerCurrent()){
    writer.sequence++;writer.uploadAbort?.abort();writer.uploading=false;writer.uploadRetry=null;
    root.querySelector('[data-community-upload-status]').textContent='';syncVideo();
   }
   if(action==='community-retry-upload'&&writerCurrent()&&writer.uploadRetry)await uploadFiles([],true);
   if(action==='community-discard-draft'&&globalThis.confirm('仅删除当前账号在本设备保存的这份草稿，不会撤回服务端帖子。确定删除？')){const ok=c.communityDrafts.remove(ownerId,node.dataset.id);c.toast(ok?'本设备草稿已删除':'设备删除未成功，本页已忽略，请稍后重试');await c.navigate(route,{replace:true,force:true});}
   if(action==='community-withdraw')await withdraw(node.dataset.id);
   if(['community-view-latest','community-rebase','community-load-latest'].includes(action)&&writerCurrent()){
    if(writer.busy||writer.uploading)return warn('请等待当前操作完成。');
    captureCommunityEditor(c,root);const {item}=await request('/api/me/community/posts/'+encodeURIComponent(writer.id),{signal:controller.signal});if(!writerCurrent()||!validOwned(item,ownerId,writer.id))return;writer.latest=item;
    if(action==='community-view-latest'){const latestReferences=await readPublicReferences(item.references||[],(path,query)=>request(queryPath(path,query),{signal:controller.signal}));if(!writerCurrent())return;c.showDialog('当前服务端版本',`<h3>${h(item.title)}</h3><p>${h(statusText(item))}</p><div class="community-body">${h(item.body)}</div><h4>该服务端版本的引用</h4><ul>${latestReferences.length?renderReferenceItems(latestReferences):'<li>没有附带引用</li>'}</ul><p>你的本地输入仍保留，尚未替换。</p>`);return;}
    if(item.moderationHidden&&action==='community-rebase'){writerMessage(root,'管理隐藏尚未解除，不能重新公开。',true);return;}
    if(!globalThis.confirm(action==='community-load-latest'?'用服务端最新文字、配图和引用替换本设备草稿？当前本地修改将被替换。':'保留当前本地文字、配图与引用，下一次明确发布会以它更新刚核对的新版本。确定继续？'))return;
    captureCommunityEditor(c,root);
    writer.draft=action==='community-load-latest'?draftFromOwnedPost(item,ownerId):{...writer.draft,baseVersion:item.version};
    writer.item=item;writer.latest=item;writer.conflict=false;writer.missing=false;
    form.elements.title.value=writer.draft.title;
    form.elements.body.value=writer.draft.body;
    form.elements.topic.value=writer.draft.topic;
    revealChannel();
    form.querySelector('[data-community-tag-input]').value='';
    writer.uploadRetry=null;form.querySelector('[data-community-upload-status]').textContent='';
    captureCommunityEditor(c,root,{force:true});
    paintImages();paintTags();paintSelectedReferences();updateCharCounts();
    root.querySelector('[data-community-conflict]').hidden=true;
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
 const keydown=event=>{
  if(event.target.matches('[data-community-tag-input]')&&event.key==='Enter'&&!event.isComposing&&event.keyCode!==229){
   event.preventDefault();
   if(addTag(event.target.value)!==false)event.target.value='';
  }
 };
 const beforeUnload=event=>{if(!writerCurrent())return;captureCommunityEditor(c,root);if(writer.storageFailed||writer.uploading){event.preventDefault();event.returnValue='';}};
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('input',input);root.addEventListener('keydown',keydown);root.addEventListener('error',imageError,true);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);doc.addEventListener('visibilitychange',readState);view.addEventListener('focus',readState);view.addEventListener('beforeunload',beforeUnload);const timer=setInterval(readState,60000);
 return()=>{captureCommunityEditor(c,root);active=false;controller.abort();clearPreview();if(writer){writer.sequence++;writer.uploadAbort?.abort();}clearInterval(timer);root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('input',input);root.removeEventListener('keydown',keydown);root.removeEventListener('error',imageError,true);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);doc.removeEventListener('visibilitychange',readState);view.removeEventListener('focus',readState);view.removeEventListener('beforeunload',beforeUnload);};
}
