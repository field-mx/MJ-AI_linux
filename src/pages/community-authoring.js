import {validateOwnedCommunityPost,validateOwnedCommunityList,validateCommunityReportItem,validateCommunityReportList} from '../modules/community-authoring-data.js';
import {h,link,date,button} from '../modules/shared-ui.js';
import {communityTopics,popularCommunityTags} from '../modules/community-data.js';
import {newCommunityDraft,draftFromOwnedPost} from '../modules/community-drafts.js';
import {validateDiscussion} from '../modules/community-discussion-data.js';
import {referenceKey,referenceLabels} from '../modules/public-references.js';
const labels={draft:'未公开草稿',published:'已发布',withdrawn:'已撤回'};
const reportLabels={pending:'待处理',dismissed:'已结束处理',hidden:'已管理隐藏',restored:'已解除隐藏'};
export const reportReasons={spam:'垃圾或重复内容',unsafe:'不适当或有风险的内容',rights:'侵权或隐私问题',other:'其他问题'};
export function renderOwnedPostCard(item){return `<article class="community-owned-card" data-owned-post="${h(item.id)}"><h2>${h(item.title||'未命名帖子')}</h2><p>${h(labels[item.status]||'未公开')}${item.moderationHidden?' · 管理隐藏中':''}</p><p>${item.publishedAt?'原发布 '+h(date(item.publishedAt)):'尚未公开'}</p>${item.moderationHidden?`<p>处理说明：${h(item.moderationNote||'暂不可公开，请核对内容。')}</p>`:''}<div class="portal-actions">${link('编辑与查看状态',{view:'post-edit',id:item.id},'secondary-button')}${item.isPublic?link('打开公开帖子',{view:'post',id:item.id},'text-button'):''}${item.status==='published'?button('撤回帖子','community-withdraw',`data-id="${h(item.id)}"`):''}</div></article>`;}
export function renderOwnedResults(data,route={}){return `<p>服务端共有 ${h(data.total)} 篇本人帖子</p>${data.items.length?data.items.map(renderOwnedPostCard).join(''):'<div class="rd-empty"><strong>当前没有这个状态的本人帖子</strong><p>本设备的未发布草稿在上方单独列出。</p></div>'}<nav class="rd-pagination" aria-label="我的帖子分页">${data.page>1?link('上一页',{...route,view:'my-posts',page:data.page-1},'secondary-button'):''}${data.total>data.pageSize?`<span>第 ${h(data.page)} 页</span>`:''}${data.page*data.pageSize<data.total?link('下一页',{...route,view:'my-posts',page:data.page+1},'secondary-button'):''}</nav>`;}
export function renderWriterVideo(draft){
 if(!draft.video)return '';
 const poster=draft.images[0]?.id;
 return `<video controls playsinline preload="metadata" aria-label="短视频预览" src="/api/me/community/media/${h(draft.video.id)}"${poster?` poster="/api/me/community/media/${h(poster)}"`:''}></video>`;
}
export function renderWriterImages(draft){
 return draft.images.map((image,index)=>`<figure data-writer-image="${h(image.id)}">
  <img src="/api/me/community/media/${h(image.id)}" alt="${h(image.alt||'配图 '+(index+1))}" width="${h(image.width||200)}" height="${h(image.height||150)}" draggable="false">
  <figcaption data-writer-image-error hidden>图片暂不可用</figcaption>
  ${index===0?'<span class="compose-cover" data-sort-cover>封面</span>':''}
  <button type="button" class="compose-remove" data-sort-remove aria-label="删除第 ${index+1} 张图片">×</button>
 </figure>`).join('');
}

export function renderWriterPreview(draft){
 const slides=draft.video?[renderWriterVideo(draft)]:draft.images.map((image,i)=>
  `<img src="/api/me/community/media/${h(image.id)}" alt="${h(image.alt||'配图 '+(i+1))}">`);
 const title=draft.title.trim()||(draft.video?'视频分享':'未填写标题');
 const topic=communityTopics.find(item=>item.id===draft.topic);
 return `<article class="community-post-preview">
  ${slides.length?`<div class="post-preview-slider" tabindex="0" role="region" aria-label="媒体预览">
   ${slides.map((html,i)=>`<figure role="group" aria-label="第 ${i+1} 项，共 ${slides.length} 项">${html}</figure>`).join('')}
  </div>`:''}
  ${slides.length>1?`<div class="post-preview-dots" role="group" aria-label="切换图片">
   ${slides.map((_,i)=>`<button type="button" data-slide-index="${i}" aria-label="查看第 ${i+1} 张图片" aria-pressed="${i===0}"></button>`).join('')}
  </div>`:''}
  <h3>${h(title)}</h3>
  ${draft.subtitle?`<p class="muted">${h(draft.subtitle)}</p>`:''}
  <div class="community-body">${h(draft.body.trim())}</div>
  <p class="community-post-tags">${h(topic?.name)} ${(draft.tags||[]).map(t=>`<span class="community-tag">#${h(t)}</span>`).join(' ')}</p>
 </article>`;
}

export function renderSelectedCommunityReferences(references=[]){
 if(!references.length)return '';
 return `<ul class="community-selected-references" aria-label="已带入的公开资料">${references.map(ref=>`<li class="community-tag-chip">
  <span>${h(referenceLabels[ref.kind])} · ${h(ref.id)}</span>
  <button type="button" data-community-remove-selected-reference="${h(referenceKey(ref))}" aria-label="移除 ${h(ref.id)}">×</button>
 </li>`).join('')}</ul>`;
}
export async function renderPostEditor(route,c,freshPostId){
 const owner=c.user.id,local=c.communityDrafts.get(owner,route.id);let item=null,missing=false,error=null;
 const fresh=Boolean(freshPostId&&freshPostId===route.id&&route.new==='1'&&!local);
 if(fresh){
  if(c.user.isDemo||c.user.disabledAt||c.user.communityPlatformRole)
   error='当前账号不能使用社区写作，请使用已启用的正式账号。';
 }else try{const data=await c.get('/api/me/community/posts/'+encodeURIComponent(route.id));item=validateOwnedCommunityPost(data.item,{ownerId:owner,postId:route.id});}catch(e){if(e.name==='AbortError')throw e;if(e.status===401)c.communityAuthenticate?.(route,owner);if(e.status===404)missing=true;else error=e.status===403?(route.new==='1'?'当前账号不能使用社区写作，请使用已启用的正式账号。':'当前记录不属于此账号，或当前账号没有编辑它的权限。请从“我的帖子”选择本人记录。'):'本人帖子暂时读取失败，请稍后重新打开；已有本设备草稿保持。';}
 if(error)return `<header class="learn-intro"><h1>${route.new==='1'?'社区写作暂不可用':'这条记录目前无法编辑'}</h1><p>${h(error)}</p>${link('返回社区',{view:'community'},'secondary-button')}${link('我的帖子',{view:'my-posts'},'text-button')}</header>`;
 if(missing&&!local&&route.new!=='1')return `<div class="rd-empty"><strong>这条本人记录不存在或不属于当前账号</strong><p>没有载入其他账号的内容。你可以回到自己的帖子，或另写新帖。</p>${link('我的帖子',{view:'my-posts'},'secondary-button')}${link('另写新帖',{view:'post-edit'},'text-button')}</div>`;
 let draft=local||(item?draftFromOwnedPost(item,owner):newCommunityDraft(owner,route.id));
 if(!local&&!item&&route.new==='1'&&route.topic==='help')draft.topic='help';
 let save={draft,persisted:true};
 try{if(local||!item){save=c.communityDrafts.save(owner,draft);draft=save.draft;}}catch(e){return `<div class="rd-empty"><strong>${h(e.message)}</strong>${link('管理本设备草稿',{view:'my-posts'},'secondary-button')}</div>`;}
 const conflict=Boolean(item&&draft.baseVersion!==item.version||missing&&draft.baseVersion>0);
 c.communityWriter={ownerId:owner,id:draft.id,draft,item,conflict,latest:item,missing:missing&&draft.baseVersion>0,busy:false,uploading:false,sequence:0,storageFailed:!save.persisted};
 return `<section class="community-compose" aria-labelledby="community-compose-heading">
  <header class="community-compose-heading">
   ${link('返回社区',{view:'community'},'text-button community-compose-back')}
   <h1 id="community-compose-heading">${item?'编辑帖子':'发布帖子'}</h1>
  </header>
  ${c.communityComposeNotice?.ownerId===owner&&c.communityComposeNotice.id===draft.id?'<p class="section-note" role="status">'+h(c.communityComposeNotice.text)+'</p>':''}
  <form id="community-editor" class="community-editor portal-form" data-post-id="${h(draft.id)}">
   <div data-community-conflict ${conflict?'':'hidden'}>
    <p>${missing?'原帖已不可用，已保留本地草稿。':'原帖有新版本，请选择要保留的内容。'}</p>
    ${button('查看新版本','community-view-latest') }${button('保留本地稿','community-rebase')}${button('载入新版本','community-load-latest')}
   </div>
   <p data-community-moderated role="alert" ${item?.moderationHidden?'':'hidden'}>帖子已被隐藏，暂时无法发布。</p>
   <section class="community-editor-media" aria-label="图片和短视频">
    <div class="post-drop-shell">
     <div class="post-drop" data-video-drop>
      <svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 4-4 3 3 4-5 6 6"/></svg>
      <strong data-image-prompt>添加图片或短视频</strong>
      <span><span class="post-drop-hint">拖入文件或粘贴图片 · </span><span data-image-limit>最多 9 张图片或 1 段视频（25 MB 内）</span></span>
      <input type="file" id="community-image-input" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,.mp4,.webm" multiple hidden>
     </div>
     <button type="button" data-pick-video aria-label="选择 MP4 或 WebM 短视频" title="添加短视频">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/></svg>
     </button>
     <input type="file" id="community-video-input" accept="video/mp4,video/webm,.mp4,.webm" hidden>
    </div>
    <div class="post-video-player">
     <div class="community-video-preview" data-video-preview>${renderWriterVideo(draft)}</div>
     <button type="button" class="compose-remove" data-video-remove aria-label="删除视频" hidden>×</button>
    </div>
    <div data-community-writer-images>${renderWriterImages(draft)}</div>
    <p role="status" data-community-upload-status></p>
   </section>
   <div class="post-writing">
    <label class="post-title"><span class="sr-only">标题</span>
     <input name="title" maxlength="200" ${draft.video?'':'required'} value="${h(draft.title)}" placeholder="添加标题" aria-describedby="post-title-left">
     <span id="post-title-left" data-char-count="title" hidden></span>
    </label>
    <label class="post-body"><span class="sr-only">正文</span>
     <textarea name="body" maxlength="20000" rows="4" ${draft.video?'':'required'} placeholder="分享你的想法…">${h(draft.body)}</textarea>
    </label>
   </div>
   <fieldset class="post-channels">
    <legend class="sr-only">选择频道</legend>
    <div class="post-channel-strip">${communityTopics.map(t=>`<label><input type="radio" name="topic" value="${h(t.id)}" ${draft.topic===t.id?'checked':''}><span>${h(t.name)}</span></label>`).join('')}</div>
   </fieldset>
   <div class="community-tags-editor" data-community-tags-editor>
    <div class="post-tag-line">
     <div data-community-selected-tags>${(draft.tags||[]).map(t=>`<span class="community-tag-chip">#${h(t)} <button type="button" data-community-tag-remove="${h(t)}" aria-label="移除标签 ${h(t)}">×</button></span>`).join('')}</div>
     <input type="text" data-community-tag-input maxlength="20" placeholder="# 添加话题，回车确认" aria-label="添加话题，按回车确认，最多 5 个">
    </div>
    <div class="community-suggested-tags" aria-label="热门话题">${popularCommunityTags.map(t=>`<button type="button" class="community-tag-suggest" data-community-tag-pick="${h(t)}" aria-pressed="${(draft.tags||[]).includes(t)}">#${h(t)}</button>`).join('')}</div>
   </div>
   <div data-community-selected-references>${renderSelectedCommunityReferences(draft.selectedReferences)}</div>
   <div class="community-compose-footer">
    <span data-community-writer-status>${save.persisted&&(local||!item)?'已保存':''}</span>
    <div class="portal-actions">
     ${button('存草稿','community-save-draft','','text-button')}
     ${button('预览','community-preview','','secondary-button')}
     <button type="submit" class="primary-button" data-community-publish ${item?.moderationHidden||c.communityWriter.missing?'disabled':''}>${item?.status==='published'?'发布修改':'发布'}</button>
     ${item?.status==='published'?button('撤回帖子','community-withdraw',`data-id="${h(item.id)}"`,'text-button'):''}
    </div>
   </div>
  </form>
 </section>`;
}
export async function renderMyPosts(route,c){
 const drafts=c.communityDrafts.list(c.user.id);let data=null;try{data=validateOwnedCommunityList(await c.get('/api/me/community/posts',{status:route.status||'all',page:route.page||1,limit:20}),c.user.id);}catch(e){if(e.name==='AbortError')throw e;data=null;}
 c.communityOwnedSnapshot=data;
 return `<header class="learn-intro"><p class="portal-kicker">AI社区 · 本人管理</p><h1>我的帖子与草稿</h1><p>只显示当前账号的帖子；本设备草稿与服务端公开状态分开。</p>${link('写新帖子',{view:'post-edit'},'primary-button')}${link('返回社区',{view:'community'},'text-button')}${data?.canModerate?link('社区举报管理',{view:'community-admin'},'secondary-button'):''}</header><section class="community-local-drafts"><h2>本设备草稿与未发布修改</h2>${c.communityDrafts.hadCorrupt(c.user.id)?'<p role="alert">部分本设备草稿格式无法恢复，请检查已有备份。</p>':''}${drafts.length?drafts.map(d=>`<article class="community-owned-card"><h3>${h(d.title||'未命名草稿')}</h3><p>${d.baseVersion?'已有帖子尚未提交的修改':'尚未发布'} · 最近编辑 ${h(date(d.updatedAt))}</p>${link('继续编辑',{view:'post-edit',id:d.id},'secondary-button')}${button('删除本设备草稿','community-discard-draft',`data-id="${h(d.id)}"`,'text-button')}</article>`).join(''):'<p>当前设备没有此账号的草稿。</p>'}</section><form id="community-owned-filters"><label>帖子状态<select name="status">${[['all','全部状态'],['published','已发布'],['withdrawn','已撤回'],['draft','历史私有草稿']].map(([id,label])=>`<option value="${id}" ${(route.status||'all')===id?'selected':''}>${label}</option>`).join('')}</select></label><button type="submit" class="secondary-button">查看</button></form><p data-community-author-notice role="status">${data?'本人状态会自动核对。':'本人帖子读取未完成，可重新读取。'} <button type="button" class="text-button" data-community-author-retry>重新读取</button></p><section data-community-owned-results>${data?renderOwnedResults(data,route):'<p>暂时无法读取服务端状态，不表示没有帖子。本设备草稿保持。</p>'}</section>`;
}
export async function renderCommunityReport(route,c){
 const saved=c.communityFormDrafts?.get(`report:${c.user.id}:${route.id}:${route.replyId||'post'}`)||{};
 let item,reply;try{const data=route.replyId?validateDiscussion(await c.get('/api/public/community/posts/'+encodeURIComponent(route.id)+'/discussion',{replyId:route.replyId}),route.id):await c.get('/api/public/community/posts/'+encodeURIComponent(route.id));item=data.item;if(!item||item.id!==route.id)throw Error('invalid');if(route.replyId){reply=data.replies.items.find(x=>x.id===route.replyId);if(!reply)throw Error('unavailable');}}catch(e){if(e.name==='AbortError')throw e;return `<div class="rd-empty"><strong>这条内容目前无法举报</strong><p>可能已不再公开。已有输入不会发布为帖子。</p>${link('返回社区',{view:'community'},'secondary-button')}</div>`;}
 return `<header class="learn-intro"><h1>${reply?'举报回复':'举报帖子'}</h1><p>${h(item.title)}</p>${reply?`<div class="community-body">${h(reply.body)}</div>`:''}<p>举报内容仅提供给授权运营者核对，不会自动公开举报人，也不会因一次举报就自动隐藏内容。</p>${link('返回帖子',{view:'post',id:item.id,reply:route.replyId},'secondary-button')}</header><form id="community-report-form" class="community-editor portal-form" data-owner-id="${h(c.user.id)}" data-id="${h(item.id)}" data-reply-id="${h(route.replyId||'')}"><label>原因<select name="reason">${Object.entries(reportReasons).map(([id,label])=>`<option value="${id}" ${saved.reason===id?'selected':''}>${h(label)}</option>`).join('')}</select></label><label>具体说明（可选）<textarea name="detail" maxlength="500" rows="5">${h(saved.detail||'')}</textarea></label><p data-community-report-result role="status"></p><button type="submit" class="primary-button">提交举报</button></form>`;
}
function reportCard(item){return `<article class="community-owned-card"><h2>${h((item.targetType==='reply'?'回复举报 · '+item.snapshot?.parent?.title:null)||item.snapshot?.title||item.currentPost?.title||'帖子举报')}</h2><p>${h(reportLabels[item.status]||item.status)} · ${h(reportReasons[item.reason]||item.reason)} · ${h(date(item.createdAt))}</p>${link('查看并处理',{view:'community-admin',id:item.id},'secondary-button')}</article>`;}
export function renderReportResults(data,route){return `${data.items.length?data.items.map(reportCard).join(''):'<div class="rd-empty"><strong>当前没有这个状态的举报</strong></div>'}<nav class="rd-pagination">${data.page>1?link('上一页',{...route,page:data.page-1},'secondary-button'):''}<span>共 ${h(data.total)} 条</span>${data.page*data.pageSize<data.total?link('下一页',{...route,page:data.page+1},'secondary-button'):''}</nav>`;}
export async function renderCommunityAdmin(route,c){
 const saved=c.communityFormDrafts?.get(`admin:${c.user.id}:${route.id}`)||{};
 try{
  if(!route.id){const data=await c.get('/api/admin/community/reports',{status:route.status||'pending',page:route.page||1,limit:20});validateCommunityReportList(data);c.communityAdminSnapshot=data;return `<header class="learn-intro"><h1>社区举报管理</h1><p>仅正式启用运营者可读取举报及处理记录。</p>${link('返回社区',{view:'community'},'secondary-button')}</header><nav class="community-topics">${[['pending','待处理'],['all','全部记录']].map(([status,label])=>link(label,{view:'community-admin',status},'secondary-button')).join('')}</nav><p data-community-author-notice role="status">举报状态会自动核对。 <button type="button" class="text-button" data-community-author-retry>重新读取</button></p><section data-community-admin-results>${renderReportResults(data,route)}</section>`;}
  const {item}=await c.get('/api/admin/community/reports/'+encodeURIComponent(route.id));validateCommunityReportItem(item);c.communityAdminReport=item;const target=item.targetType==='reply'?item.currentReply:item.currentPost;
  return `<header class="learn-intro"><h1>核对社区举报</h1>${link('返回举报列表',{view:'community-admin'},'secondary-button')}</header><article class="community-post"><p>${h(reportLabels[item.status]||item.status)} · ${h(reportReasons[item.reason]||item.reason)}</p><p>举报人：${h(item.reporter.name)} · ${h(date(item.createdAt))}</p><p>举报说明：${h(item.detail||'未补充')}</p><h2>举报时公开${item.targetType==='reply'?'回复':'帖子'}</h2><h3>${h(item.snapshot.title||item.snapshot.parent?.title)}</h3><div class="community-body">${h(item.snapshot.body)}</div><div class="community-gallery">${(item.snapshot.images||[]).map(i=>`<figure class="community-image"><img src="${h(i.url)}" alt="${h(i.alt)}" width="${h(i.width)}" height="${h(i.height)}"><figcaption data-community-image-error hidden>配图暂时无法读取，举报时的文字仍可核对。</figcaption></figure>`).join('')}</div><p>当前目标：${item.targetType==='reply'?'回复':'帖子'} ${target?h(labels[target.status]||target.status)+(target.moderationHidden?' · 管理隐藏':''):'已不存在'}。处理前将重新核验目标版本。</p><form id="community-admin-form" class="portal-form" data-owner-id="${h(c.user.id)}" data-id="${h(item.id)}"><label>处理说明（隐藏/恢复时作者可见）<textarea name="note" maxlength="500" rows="4">${h(saved.note||'')}</textarea></label><p data-community-admin-result role="alert"></p><div class="portal-actions"><button type="submit" name="action" value="dismiss" class="secondary-button">结束举报，不隐藏内容</button>${target?`<button type="submit" name="action" value="hide" class="primary-button">隐藏并阻止作者重新公开</button>${target.moderationHidden?'<button type="submit" name="action" value="restore" class="secondary-button">解除管理隐藏</button>':''}`:''}</div><p>处理只作用于上方标明的目标。解除管理隐藏不会强制公开作者已经撤回的内容，也不会恢复不可公开的父帖。</p></form><h2>处理记录</h2>${item.events.map(event=>`<p>${h(date(event.createdAt))} · ${h(event.actor.name)} · ${h(event.action)}<br>${h(event.note||'未补充说明')}</p>`).join('')||'<p>尚无处理记录。</p>'}</article>`;
 }catch(e){if(e.name==='AbortError')throw e;return `<div class="rd-empty"><strong>${e.status===403?'当前账号没有正式社区运营权限':'举报管理资料暂时无法读取'}</strong><p>${e.status===403?'需要已启用、非演示、已验证运营邮箱的管理员身份。':'请稍后重新进入，处理输入未自动提交。'}</p>${link('返回社区',{view:'community'},'secondary-button')}</div>`;}
}
