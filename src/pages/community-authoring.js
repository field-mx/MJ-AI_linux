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
export function renderWriterImages(draft){return draft.images.map((image,i)=>`<figure data-writer-image="${h(image.id)}">${i===0?'<span class="community-cover-badge">封面</span>':''}<img src="/api/me/community/media/${h(image.id)}" alt="${h(image.alt||'本人配图')}" width="${h(image.width||200)}" height="${h(image.height||150)}"><figcaption><span class="community-writer-image-actions">${i>0?button('设为封面','community-cover-image',`data-id="${h(image.id)}"`,'text-button'):''}${i>0?button('←','community-move-image',`data-id="${h(image.id)}" data-dir="-1"`,'text-button'):''}${i<draft.images.length-1?button('→','community-move-image',`data-id="${h(image.id)}" data-dir="1"`,'text-button'):''}${button('移除','community-remove-image',`data-id="${h(image.id)}"`,'text-button')}</span><span data-writer-image-error hidden>图片暂时无法读取，文字仍在。</span></figcaption></figure>`).join('');}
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
  <header class="community-compose-heading"><div>${link('返回社区',{view:'community'},'text-button community-compose-back')}<h1 id="community-compose-heading">${item?'编辑帖子':'发布帖子'}</h1></div>${link('我的帖子与草稿',{view:'my-posts'},'secondary-button')}</header>
  ${c.communityComposeNotice?.ownerId===owner&&c.communityComposeNotice.id===draft.id?'<p class="section-note" role="status">'+h(c.communityComposeNotice.text)+'</p>':''}
  <form id="community-editor" class="community-editor portal-form" data-post-id="${h(draft.id)}">
   <div class="community-compose-state"><p data-community-writer-status role="status">${!save.persisted?'浏览器未能保存草稿，当前仅本页内存可用，请复制正文备份。':conflict?'远端状态已有变化，当前输入已保留；发布前请核对最新版本。':'草稿自动保存在本设备。'}</p><p data-community-server-state>${item?h(labels[item.status]||'未公开')+(item.moderationHidden?' · 管理隐藏，不能重新发布':''):'尚未发布'}</p></div>
   <div data-community-conflict ${conflict?'':'hidden'}><p>先查看最新记录，再明确决定使用哪份内容。不会自动覆盖服务器的新版本。</p>${button('查看最新版本','community-view-latest')}${button('保留本地内容，基于最新版本继续','community-rebase')}${button('载入最新内容替换本地稿','community-load-latest')}</div>
   <div class="community-compose-fields">
    <section class="community-editor-media" aria-labelledby="community-compose-images">
     <h2 id="community-compose-images">图片或短视频 <small>可选</small></h2>
     <label class="community-video-drop" data-video-drop>
      <strong>添加短视频</strong><span>拖入或选择 1 个 MP4、WebM 文件，最大 25 MB</span>
      <input type="file" id="community-video-input" accept="video/mp4,video/webm,.mp4,.webm">
     </label>
     <div class="community-video-preview" data-video-preview>${renderWriterVideo(draft)}</div>
     <p role="status" data-video-status></p>
     <button type="button" class="secondary-button" data-video-remove hidden>移除视频</button>
     <label class="community-upload-zone" for="community-image-input"><span class="community-upload-icon" aria-hidden="true">+</span><strong data-image-prompt>添加图片</strong><span data-image-limit>最多 9 张，支持 JPG、PNG 和 WebP</span><input type="file" id="community-image-input" accept="image/jpeg,image/png,image/webp" multiple></label>
     <p class="community-upload-hint">视频可搭配一张封面图。发布前仅自己可见，请上传你有权公开的内容。</p>
     <div data-community-writer-images>${renderWriterImages(draft)}</div><p data-community-upload-status role="status"></p>
    </section>
    <div class="community-compose-copy">
     <label>标题 <span class="community-char-count" data-char-count="title">${draft.title.length}/200</span><input name="title" maxlength="200" required value="${h(draft.title)}" placeholder="填写一个清晰有吸引力的标题"></label>
     <label>小标题（可选）<input name="subtitle" maxlength="60" value="${h(draft.subtitle||'')}" placeholder="一句话补充亮点"></label>
     <label>正文 <span class="community-char-count" data-char-count="body">${draft.body.length}/20000</span><textarea name="body" maxlength="20000" rows="8" required placeholder="分享你的真实经验、踩坑过程或想讨论的问题…">${h(draft.body)}</textarea></label>
     <label>频道分类<select name="topic">${communityTopics.map(topic=>`<option value="${topic.id}" ${draft.topic===topic.id?'selected':''}>${topic.name}</option>`).join('')}</select></label>
     <div class="community-tags-editor" data-community-tags-editor>
      <label>话题标签（最多 5 个）
       <div class="community-tag-input-row">
        <input type="text" data-community-tag-input maxlength="20" placeholder="输入标签后回车，或点击下方推荐">
        <button type="button" class="secondary-button" data-community-tag-add>添加</button>
       </div>
      </label>
      <div class="community-selected-tags" data-community-selected-tags>${(draft.tags||[]).map(t=>`<span class="community-tag-chip">#${h(t)} <button type="button" data-community-tag-remove="${h(t)}" aria-label="移除标签 ${h(t)}">×</button></span>`).join('')}</div>
      <div class="community-suggested-tags"><span class="muted small">热门标签：</span>${popularCommunityTags.map(t=>`<button type="button" class="community-tag-suggest${(draft.tags||[]).includes(t)?' is-selected':''}" data-community-tag-pick="${h(t)}">#${h(t)}</button>`).join('')}</div>
     </div>
     <div data-community-selected-references>${renderSelectedCommunityReferences(draft.selectedReferences)}</div>
    </div>
   </div>
   <div class="community-compose-footer">
    <p data-community-writer-error role="alert"></p>
    <label class="community-public-confirm"><input type="checkbox" name="confirmPublic" checked><span>我已核对内容，确认公开发布到社区。</span></label>
    <div class="portal-actions"><button type="submit" class="primary-button" data-community-publish ${item?.moderationHidden||c.communityWriter.missing?'disabled':''}>${item?.status==='published'?'发布本次修改':'发布笔记'}</button>${button('预览效果','community-preview','','secondary-button')}${button('存草稿','community-save-draft')}${item?.status==='published'?button('撤回当前公开版本','community-withdraw',`data-id="${h(item.id)}"`):''}</div>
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
