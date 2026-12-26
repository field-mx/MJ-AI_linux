import {h,link,button} from '../modules/shared-ui.js';
import {mountWorkModelsPicker,renderWorkModelsPicker} from '../modules/work-models-ui.js';
import {animateNumber,bindDropzone,bindSortableGrid,reorderItems} from '../modules/compose-primitives.js';
import {request} from '../modules/api-client.js';
import {workCategories,workSubcategories} from '../modules/work-categories.js';
import {detectedRuntime,staticPackageHint,runtimeLabels,manifestLabels,formatWorkFileSize,renderWorkDemo,renderWorkSandbox,renderWorkReleasePlan} from '../modules/work-runtime.js';
import {mountPrivateSourcePanel,renderPrivateSourcePanel} from '../modules/private-source-panel.js';
import {ownedEasyWrite,renderWorkThemeEntry} from '../modules/work-theme-entry.js';

const statusLabels={
 draft:'草稿',
 pending_review:'审核中',
 published:'已过审',
 rejected:'已退回'
};

const editorStates=new WeakMap();
const MiB=1024*1024;
const uploadKinds={
 package:{title:'公开程序包',hint:'ZIP · 50 MB 内 · 过审后公开下载',types:{zip:['application/zip',50]},accept:'.zip'},
 demo:{title:'演示视频或动图',hint:'MP4 / WebM 20 MB · GIF / WebP 8 MB',
  types:{mp4:['video/mp4',20],webm:['video/webm',20],gif:['image/gif',8],webp:['image/webp',8]},accept:'video/mp4,video/webm,image/gif,image/webp'},
 cover:{title:'效果展示图',hint:'PNG / JPG / WebP · 每张 5 MB 内',
  types:{png:['image/png',5],jpg:['image/jpeg',5],jpeg:['image/jpeg',5],webp:['image/webp',5]},accept:'image/png,image/jpeg,image/webp'}
};

function imagePreviewUrl(img){
 return img.url==='/api/public/works/media/'+img.id?img.url:'/api/me/community/media/'+encodeURIComponent(img.id);
}

function renderImageList(images){
 return images.map((img,index)=>`<figure class="work-editor-thumb" data-work-img="${h(img.id)}">
  <img src="${h(imagePreviewUrl(img))}" alt="${h(img.alt||'效果图')}" draggable="false">
  ${index===0?'<span class="work-cover-badge compose-cover" data-sort-cover>封面</span>':''}
  <button type="button" class="compose-remove" data-sort-remove aria-label="删除第 ${index+1} 张图片">×</button>
 </figure>`).join('');
}

function renderUploadPreview(kind,files,runtime){
 if(kind==='cover')return renderImageList(files.cover);
 const attachment=files[kind];
 if(!attachment)return '';
 const remove=`<button type="button" class="work-file-remove" data-action="work-remove-file" data-kind="${h(kind)}" aria-label="删除${h(uploadKinds[kind].title)}">×</button>`;
 if(kind==='demo')return `<div class="work-demo-preview">${renderWorkDemo(attachment)}${remove}</div>`;
 const detected=detectedRuntime(attachment);
 const hint=detected==='static_web'&&runtime==='static_web'?staticPackageHint:attachment.entryHint;
 return `<div class="work-package-preview">
  <span class="work-status-pill" title="${h(hint||'')}">${h(runtimeLabels[detected]||'请指定程序类型')}</span>
  <span>${h(attachment.fileName)} · ${h(formatWorkFileSize(attachment.byteSize))}</span>${remove}
 </div>`;
}

const coverCount=images=>'已上传 '+images.length+' / 6 张';

function renderDropzone(kind,files,runtime){
 const {title,hint,accept}=uploadKinds[kind];
 const id='work-'+kind+'-input';
 const action=kind==='package'?'拖拽上传程序 ZIP':kind==='cover'?'拖入或粘贴图片':'添加视频或动图';
 return `<fieldset class="work-upload-field" data-work-upload="${h(kind)}">
  <legend><span class="work-upload-caption"><span>${h(title)}</span>
   ${kind==='cover'?`<span data-work-cover-count aria-live="polite">${h(coverCount(files.cover))}</span>`:''}
  </span></legend>
  <div class="work-dropzone" data-work-dropzone aria-label="选择${h(title)}" aria-describedby="${h(id)}-hint">
   <input type="file" id="${h(id)}" accept="${h(accept)}" ${kind==='cover'?'multiple':''} hidden>
   <strong>${h(action)}</strong><span id="${h(id)}-hint">${h(hint)}</span>
  </div>
  <progress class="work-upload-progress" max="100" value="0" aria-label="${h(title)}上传进度" hidden></progress>
  <div class="work-upload-feedback">
   <p class="work-editor-hint" data-work-upload-status role="status"></p>
  </div>
  ${button('取消上传','work-cancel-upload','hidden','text-button')}
  ${button('重试上传','work-retry-upload','hidden','text-button')}
  <div class="${kind==='cover'?'work-editor-thumbs':'work-upload-preview'}" data-work-upload-preview>${renderUploadPreview(kind,files,runtime)}</div>
 </fieldset>`;
}

const modeOptions=[
 ['local_package','本地程序包','上传 ZIP'],
 ['online_service','HTTPS 在线体验','填写体验地址'],
 ['open_source','开源仓库','Git 链接或源码包']
];

const manifestInputs={
 entryFile:[300,'app.py / server.js'],
 installCommand:[600,'pip install -r requirements.txt'],
 startCommand:[600,'python app.py'],
 envHints:[1500,'变量名称和用途']
};

function workChips(name,choices,current,attribute=''){
 return choices.map(option=>`<label><input type="radio" name="${h(name)}" value="${h(option.id)}" ${attribute}
  ${option.id===current?'checked':''}><span>${h(option.name)}</span></label>`).join('');
}
function savedModes(work){
 const modes=Array.isArray(work?.deployMode)?[...work.deployMode]:work?.deployMode?[work.deployMode]:[];
 if(work?.demoUrl)modes.push('online_service');
 if(work?.repoUrl)modes.push('open_source');
 if(work?.packageFile&&(!modes.includes('open_source')||work.runtimeType&&work.runtimeType!=='none'))modes.push('local_package');
 return modeOptions.map(([mode])=>mode).filter(mode=>modes.includes(mode));
}
function renderRuntimeGuide(work){
 const modes=savedModes(work);
 const runtimeType=work?.runtimeType||'none';
 return `<fieldset class="work-runtime-guide"><legend>运行方式</legend>
  <div class="work-runtime-options">${modeOptions.map(([mode,label,hint])=>`
   <label class="work-runtime-option"><input type="radio" name="deployMode" value="${h(mode)}" ${modes[0]===mode?'checked':''}>
    <span><strong>${h(label)}</strong><small>${h(hint)}</small></span></label>`).join('')}
  </div>
  <div class="work-extra-modes">${modeOptions.map(([mode,label])=>`<label hidden>
   <input type="checkbox" name="keepMode" value="${h(mode)}" disabled ${modes.includes(mode)?'checked':''}>同时保留${h(label)}
  </label>`).join('')}
   <button type="button" class="text-button" data-clear-mode hidden>取消选择</button>
  </div>
  <div class="work-runtime-fields" data-work-mode-panel="local_package" ${modes[0]==='local_package'?'':'hidden'}>
   <label>程序类型<select name="runtimeType">${Object.entries(runtimeLabels).map(([id,label])=>
    `<option value="${h(id)}" ${id===runtimeType?'selected':''}>${h(id==='none'?'请选择程序类型':label)}</option>`).join('')}</select></label>
   <fieldset class="work-manifest" data-work-manifest ${['python_backend','node_backend'].includes(runtimeType)?'':'hidden'}>
    <legend>程序启动清单</legend>
    ${Object.entries(manifestLabels).map(([field,label])=>{
     const [max,placeholder]=manifestInputs[field];
     const value=h(work?.runtimeManifest?.[field]||'');
     return `<label>${h(label)}${field==='envHints'
      ?`<textarea name="${h(field)}" rows="2" maxlength="${max}" placeholder="${h(placeholder)}">${value}</textarea>`
      :`<input name="${h(field)}" maxlength="${max}" value="${value}" placeholder="${h(placeholder)}">`}</label>`;
    }).join('')}
   </fieldset>
  </div>
  <div class="work-runtime-fields" data-work-mode-panel="online_service" ${modes[0]==='online_service'?'':'hidden'}>
   <label>HTTPS 体验链接<input name="demoUrl" type="url" maxlength="1000" value="${h(work?.demoUrl||'')}" placeholder="https://..."></label>
   <label class="work-runtime-check"><input name="allowDemoEmbed" type="checkbox" ${work?.allowDemoEmbed?'checked':''}>允许在作品详情页内嵌预览</label>
  </div>
  <div class="work-runtime-fields" data-work-mode-panel="open_source" ${modes[0]==='open_source'?'':'hidden'}>
   <label>开源 Git 仓库链接<input name="repoUrl" type="url" maxlength="1000" value="${h(work?.repoUrl||'')}" placeholder="GitHub / Gitee / GitLab HTTPS 地址"></label>
  </div>
 </fieldset>`;
}

const reviewClock=new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});

export function workTimeline(item){
 const stamp=(label,time)=>Number.isFinite(Date.parse(time))?label+' '+reviewClock.format(new Date(time)):'';
 if(item.status==='draft')return stamp('更新于',item.updatedAt||item.createdAt);
 const submitted=stamp('提交于',item.submittedAt||item.createdAt);
 const result=item.status==='published'?stamp('过审于',item.reviewedAt||item.approvedAt)
  :item.status==='rejected'?stamp('退回于',item.reviewedAt||item.updatedAt)
  :'人工审核中（过审后自动公开并发送站内通知）';
 return [submitted,result].filter(Boolean).join(' · ');
}

async function showOwnedWorks(c,message,replace=true){
 // Keep feedback in the destination header, outside the floating site toast stack.
 c.workSaveNotice=message;
 try{await c.navigate({view:'my-works'},{replace,force:true});}
 finally{delete c.workSaveNotice;}
}

export async function renderMyWorks(route,c){
 const [data,trial]=await Promise.all([
  request('/api/me/works',{signal:c.abort?.signal}),
  request('/api/easywrite',{signal:c.abort?.signal}).catch(error=>{if(error.name==='AbortError')throw error;return null;})
 ]);
 const easyWrite=ownedEasyWrite(trial,c.user?.id);
 const items=Array.isArray(data?.items)?data.items:[];
 const totals=items.reduce((acc,w)=>({
  views:acc.views+(w.stats?.views||0),
  promptCopies:acc.promptCopies+(w.stats?.promptCopies||0),
  demoClicks:acc.demoClicks+(w.stats?.demoClicks||0),
  downloadClicks:acc.downloadClicks+(w.stats?.downloadClicks||0)
 }),{views:0,promptCopies:0,demoClicks:0,downloadClicks:0});
 return `<section class="work-editor-page" data-my-works>
  <header class="work-editor-head">
   <div><p class="portal-kicker">创作者工作台</p><h1>我的 AI 作品</h1>${c.workSaveNotice?`<p class="work-save-result" role="status">${h(c.workSaveNotice)}</p>`:'<p>管理草稿、审核进度、已颁发的 MJ: 存证编号与作品使用数据。</p>'}</div>
   <div class="works-hub-actions">${button('刷新状态','work-refresh-owned','','text-button')}${link('上架新作品',{view:'work-edit'},'primary-button')}${link('浏览应用案例',{view:'works'},'secondary-button')}</div>
  </header>
  ${easyWrite?`<div class="work-owned-list"><article class="work-owned-card" data-owned-work="easywrite">
   <h2>${h(easyWrite.title)}</h2><p>${h(easyWrite.summary)}</p>
   <div class="work-owned-actions">${link('查看公开页',{view:'work',id:easyWrite.id},'text-button')}${renderWorkThemeEntry(easyWrite)}</div>
  </article></div>`:''}
  ${items.length?`<div class="work-stats-summary" aria-label="作品总数据概览">
   <article class="work-stat-box"><span>总浏览量</span><strong>${h(totals.views)}</strong></article>
   <article class="work-stat-box"><span>提示词复制</span><strong>${h(totals.promptCopies)}</strong></article>
   <article class="work-stat-box"><span>体验点击</span><strong>${h(totals.demoClicks)}</strong></article>
   <article class="work-stat-box"><span>下载点击</span><strong>${h(totals.downloadClicks)}</strong></article>
  </div>
  <div class="work-owned-list">${items.map(item=>`<article class="work-owned-card" data-owned-work="${h(item.id)}">
   <div class="work-owned-meta">
    <span class="work-status-pill is-${h(item.status)}">${h(statusLabels[item.status]||item.status)}</span>
    ${item.workCode?`<span class="work-code-badge">${h(item.workCode)} · v${h(item.currentVersion||1)}</span>`:''}
    <span class="work-timeline">${h(workTimeline(item))}</span>
   </div>
   <h2>${h(item.title)}</h2>
   <p>${h(item.summary)}</p>
   <div class="work-owned-stats">
    <span>浏览 ${h(item.stats?.views||0)}</span>
    <span>复制提示词 ${h(item.stats?.promptCopies||0)}</span>
    <span>体验点击 ${h(item.stats?.demoClicks||0)}</span>
    <span>下载点击 ${h(item.stats?.downloadClicks||0)}</span>
   </div>
   ${item.status==='rejected'&&item.reviewNote?`<p class="work-reject-note" role="status">退回原因：${h(item.reviewNote)}</p>`:''}
   <div class="work-owned-actions">
    ${link('编辑',{view:'work-edit',id:item.id},'secondary-button')}
    ${c.user?.isDemo?'':renderWorkThemeEntry(item)}
    ${(item.status==='draft'||item.status==='rejected')?button('提交审核','work-submit-owned',`data-id="${h(item.id)}"`,'primary-button'):''}
    ${item.status==='published'?link('查看公开页',{view:'work',id:item.workCode||item.id},'text-button'):''}
    ${button('删除','work-delete-owned',`data-id="${h(item.id)}"`,'text-button')}
   </div>
  </article>`).join('')}</div>`:`<div class="rd-empty"><strong>还没有上传过 AI 作品</strong><p>你可以上架 Skill 提示词、AI App 或实战案例，过审后将自动颁发唯一 MJ: 存证编号。</p>${link('立即上架作品',{view:'work-edit'},'primary-button')}</div>`}
 </section>`;
}

export async function renderWorkEditor(route,c){
 if(route.tool==='easywrite'){
  const trial=await request('/api/easywrite',{signal:c.abort?.signal});
  if(!trial.canConfigure)return '<section class="rd-empty"><h1>仅 EasyWrite 已绑定的上传者可管理私有源包</h1><a class="secondary-button" href="/tools/easywrite/">返回 EasyWrite</a></section>';
  return `<section class="work-editor-page" data-work-editor>
   <header class="work-editor-head">
    <div><p class="portal-kicker">创作者工作台</p><h1>EasyWrite 私有源包</h1></div>
    <div class="works-hub-actions"><a class="secondary-button" href="/tools/easywrite/">返回 EasyWrite 试用设置</a></div>
   </header>
   ${renderPrivateSourcePanel({endpoint:'/api/me/tools/easywrite/private-source',ownerId:trial.viewerId})}
  </section>`;
 }
 let work=null;
 if(route.id){
  const data=await request('/api/me/works',{signal:c.abort?.signal});
  work=(data?.items||[]).find(w=>w.id===route.id)||null;
  if(!work)return `<section class="rd-empty"><h1>未找到该作品或无权编辑</h1>${link('返回我的作品',{view:'my-works'},'secondary-button')}</section>`;
 }
 const type=work?.type||'skill';
 const category=work?.category||workCategories[0].id;
 const subs=workSubcategories(category);
 const subCategory=subs.some(s=>s.id===work?.subCategory)?work.subCategory:(subs[0]?.id||'');
 const files={package:work?.packageFile||null,demo:work?.demoVideo||null,cover:work?.coverImages||[]};
 const isPublished=work?.status==='published';

 const types=[{id:'skill',name:'Skill 提示词'},{id:'app',name:'AI 应用'},{id:'case',name:'实战案例'}];
 return `<section class="work-editor-page work-compose" data-work-editor>
  <header class="work-editor-head">
   <h1>${work?'编辑作品':'上架作品'}</h1>
   ${work?.workCode?`<span class="work-code-badge">${h(work.workCode)} · v${h(work.currentVersion||1)}</span>`:''}
   ${!work&&!c.user?.isDemo?'<span class="work-award">首次过审预计 +<span data-work-points>50</span> 积分</span>':''}
   ${link('我的作品',{view:'my-works'},'text-button')}
  </header>
  <form id="work-editor-form" class="portal-form work-editor-form" data-work-id="${h(work?.id||'')}" data-work-files="${h(JSON.stringify(files))}">
   <section class="work-main-media" aria-label="作品素材">
    ${renderDropzone('cover',files)}
    <div class="work-extra-media">
     ${renderDropzone('demo',files)}
     <div data-work-package-panel>${renderDropzone('package',files,work?.runtimeType)}</div>
    </div>
   </section>
   <section class="work-core" aria-label="作品信息">
    <div class="work-title-pair">
     <input name="title" aria-label="作品名称" required maxlength="100" value="${h(work?.title||'')}" placeholder="作品名称">
     <input name="summary" aria-label="一句话简介" required maxlength="200" value="${h(work?.summary||'')}" placeholder="一句话介绍作品能做什么">
    </div>
    ${renderWorkModelsPicker(work)}
    <fieldset class="work-choice"><legend>作品类型</legend>
     <div>${workChips('type',types,type,'data-work-type-select')}</div>
    </fieldset>
    <fieldset class="work-choice"><legend>应用场景</legend>
     <div>${workChips('category',workCategories,category,'data-work-category-select')}</div>
    </fieldset>
    <fieldset class="work-choice work-sub-choices"><legend>细分场景</legend>
     <div data-work-sub-select>${workChips('subCategory',subs,subCategory)}</div>
    </fieldset>
   </section>
   ${renderRuntimeGuide(work)}
   <details class="work-advanced" data-work-advanced>
    <summary>高级选项（可选）</summary>
    <div class="work-advanced-fields">
     <div data-skill-panel ${type==='skill'||work?.installPrompt?'':'hidden'}>
      <label>安装提示词或命令（Skill 提交必填）
       <textarea name="installPrompt" rows="4" maxlength="4000" placeholder="粘贴提示词、Skill 定义或安装命令">${h(work?.installPrompt||'')}</textarea>
      </label>
     </div>
     <label>使用说明<textarea name="description" rows="5" maxlength="5000" placeholder="使用步骤、适用场景与效果">${h(work?.description||'')}</textarea></label>
     <label>演示视频链接<input name="videoUrl" type="url" value="${h(work?.videoUrl||'')}" placeholder="https://..."></label>
     <label>外部下载链接<input name="downloadUrl" type="url" value="${h(work?.downloadUrl||'')}" placeholder="https://..."></label>
     <label>标签<input name="tags" value="${h((work?.tags||[]).join('，'))}" placeholder="用逗号分隔，最多 8 个"></label>
     ${isPublished?`<label>本次更新说明<input name="changeNote" maxlength="200" placeholder="简述本次更新了什么"></label>`:''}
     ${work?'<button type="button" class="secondary-button" data-work-private-open aria-haspopup="dialog">管理作者私有源包</button>':renderPrivateSourcePanel()}
     ${renderWorkSandbox(work)}
     <div class="work-release-plan" data-work-release-plan></div>
    </div>
   </details>
   ${isPublished?'<p class="work-editor-hint">修改后存草稿会暂时下架，提交审核通过后重新公开。</p>':''}
   <div class="work-owned-actions">
    <span class="work-editor-status" data-work-editor-status role="status">${work?'已保存':''}</span>
    <button type="submit" class="text-button" data-submit-mode="draft">存草稿</button>
    <button type="submit" class="primary-button" data-submit-mode="submit">提交审核</button>
   </div>
  </form>
  ${work?`<dialog class="work-private-dialog" aria-labelledby="work-private-source-title">
   <button type="button" class="text-button" data-work-private-close>关闭</button>
   ${renderPrivateSourcePanel({endpoint:'/api/me/works/'+encodeURIComponent(work.id)+'/private-source',ownerId:c.user?.id})}
  </dialog>`:''}
 </section>`;
}

export function readReleaseFields(fields,state){
 const deployMode=[...new Set([...fields.getAll('deployMode'),...fields.getAll('keepMode')])];
 const local=deployMode.includes('local_package');
 const online=deployMode.includes('online_service');
 const openSource=deployMode.includes('open_source');
 return {
  type:fields.get('type'),
  deployMode,
  runtimeType:local?String(fields.get('runtimeType')||'none'):'none',
  packageFile:(local||openSource)?state.files.package:null,
  demoUrl:online?String(fields.get('demoUrl')||''):'',
  allowDemoEmbed:online&&fields.has('allowDemoEmbed'),
  repoUrl:openSource?String(fields.get('repoUrl')||''):'',
  downloadUrl:String(fields.get('downloadUrl')||''),
  installPrompt:String(fields.get('installPrompt')||'')
 };
}

function refreshReleasePlan(form,state){
 const preview=form.querySelector('[data-work-release-plan]');
 const html=renderWorkReleasePlan(readReleaseFields(new FormData(form),state));
 if(preview.innerHTML!==html)preview.innerHTML=html;
}

function refreshRuntimeGuide(form,state){
 const current=new FormData(form).getAll('deployMode')[0];
 const {demoUrl,repoUrl,runtimeType}=form.elements;
 const extras={
  local_package:state.files.package&&(current!=='open_source'||runtimeType.value!=='none'),
  online_service:demoUrl?.value.trim(),
  open_source:repoUrl?.value.trim()
 };
 for(const input of form.querySelectorAll('[name=keepMode]')){
  const visible=current!==input.value&&Boolean(extras[input.value]);
  input.disabled=input.parentElement.hidden=!visible;
 }
 form.querySelector('[data-clear-mode]').hidden=!current||Boolean(state.files.package);
 const modes=[current,...new FormData(form).getAll('keepMode')];
 for(const panel of form.querySelectorAll('[data-work-mode-panel]')){
  panel.hidden=panel.dataset.workModePanel!==current;
  for(const field of panel.querySelectorAll('input,textarea,select'))field.disabled=!modes.includes(panel.dataset.workModePanel);
 }
 const type=form.elements.runtimeType.value;
 const isNode=type==='node_backend';
 form.elements.entryFile.placeholder=isNode?'server.js':'app.py';
 form.elements.installCommand.placeholder=isNode?'npm ci':'pip install -r requirements.txt';
 form.elements.startCommand.placeholder=isNode?'node server.js':'python app.py';
 form.querySelector('[data-work-manifest]').hidden=!['python_backend','node_backend'].includes(type);
 refreshUploadPreview(form.querySelector('[data-work-upload="package"]'),'package',state);
 refreshReleasePlan(form,state);
}

function refreshUploadPreview(field,kind,state){
 const runtime=kind==='package'?field.closest('form').elements.runtimeType:null;
 const preview=field.querySelector('[data-work-upload-preview]');
 const html=renderUploadPreview(kind,state.files,runtime?.disabled?'none':runtime?.value);
 if(preview.innerHTML!==html)preview.innerHTML=html;
 if(kind==='cover'){
  field.querySelector('[data-work-cover-count]').textContent=coverCount(state.files.cover);
  state.grid?.refresh();
 }
}

function markChanged(form){
 form.querySelector('[data-work-editor-status]').textContent='未保存';
}
function refreshEditorButtons(form,state){
 for(const button of form.querySelectorAll('button[type="submit"]'))button.disabled=state.saving||state.uploading.size>0;
}

// Package-derived fields belong to one upload. Reset before validation or transfer,
// including when the replacement is invalid or is cancelled.
function setPackage(form,state,pkg){
 const {runtimeType,type,installPrompt}=form.elements;
 const local=form.querySelector('[name="deployMode"][value="local_package"]');
 const keepRuntime=!state.files.package&&local.checked&&state.manualRuntime;
 state.files.package=pkg;
 form.querySelector('[data-work-editor-status]').textContent='';
 if(!pkg){
  // A manual choice before the first ZIP belongs to this upload, never to its replacement.
  if(!keepRuntime)runtimeType.value='none';
  state.manualRuntime=keepRuntime;
  if(state.autoLocal)local.checked=false;
  if(state.autoApp)type.value='skill';
  state.autoLocal=false;
  state.autoApp=false;
 }else{
  const runtime=detectedRuntime(pkg);
  const keep=form.querySelector('[name=keepMode][value=local_package]');
  keep.checked=true;
  if(!local.checked&&!form.elements.deployMode?.value){
   state.autoLocal=true;
   local.checked=true;
  }
  if(runtime!=='unknown'&&runtimeType.value==='none')runtimeType.value=runtime;
  if(runtime!=='unknown'&&type.value==='skill'&&!installPrompt.value.trim()&&!state.manualType){
   type.value='app';
   state.autoApp=true;
  }
 }
 form.querySelector('[data-skill-panel]').hidden=type.value!=='skill'&&!installPrompt.value;
 refreshRuntimeGuide(form,state);
}

function sendUpload(kind,file,mimeType,signal,onProgress){
 return new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(new DOMException('已取消','AbortError'));
  const xhr=new XMLHttpRequest();
  const abort=()=>xhr.abort();
  const fail=message=>{
   const code=xhr.getResponseHeader('X-Request-Id')?.slice(0,8);
   reject(new Error(message+(code?'（请求编号 '+code+'）':'')));
  };
  xhr.open('POST','/api/me/works/'+(kind==='package'?'upload-package':'upload-media'));
  xhr.responseType='json';
  xhr.timeout=120_000;
  xhr.setRequestHeader('Content-Type',mimeType);
  xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));
  if(kind!=='package')xhr.setRequestHeader('X-Media-Kind',kind);
  xhr.upload.onprogress=event=>{if(event.lengthComputable&&event.total>0)onProgress(event.loaded/event.total);};
  xhr.upload.onload=()=>onProgress(1);
  xhr.onload=()=>{
   if(xhr.status>=200&&xhr.status<300&&xhr.response?.[kind==='package'?'packageFile':'media'])resolve(xhr.response);
   else fail(xhr.response?.error||'上传失败，请重试');
  };
  xhr.onerror=()=>fail('网络连接中断，请检查网络后重试');
  xhr.ontimeout=()=>fail('上传或检测超过 2 分钟，请重试');
  xhr.onabort=()=>reject(new DOMException('已取消','AbortError'));
  xhr.onloadend=()=>signal.removeEventListener('abort',abort);
  signal.addEventListener('abort',abort,{once:true});
  xhr.send(file);
 });
}

async function uploadFiles(field,files,state){
 const kind=field.dataset.workUpload;
 if(!files.length||state.saving||state.signal.aborted)return;
 if(state.uploading.has(kind)){
  if(kind!=='package')return;
  state.uploading.get(kind).abort();
 }
 const controller=new AbortController();
 const abort=()=>controller.abort();
 state.signal.addEventListener('abort',abort,{once:true});
 state.uploading.set(kind,controller);
 state.retry.delete(kind);
 const form=field.closest('form');
 const input=field.querySelector('input');
 const status=field.querySelector('[data-work-upload-status]');
 const progress=field.querySelector('.work-upload-progress');
 const cancel=field.querySelector('[data-action="work-cancel-upload"]');
 const retry=field.querySelector('[data-action="work-retry-upload"]');
 let completed=0;
 let retryable=false;
 try{
  if(kind==='package')setPackage(form,state,null);
  refreshEditorButtons(form,state);
  input.disabled=kind!=='package';
  cancel.hidden=false;
  retry.hidden=true;
  progress.value=0;
  progress.hidden=false;
  status.textContent='正在读取文件…';
  if(kind!=='cover'&&files.length!==1)throw new Error('每次请选择一个文件');
  if(kind==='cover'&&state.files.cover.length+files.length>6)throw new Error('最多只能上传 6 张效果图');
  const validated=files.map(file=>{
   const extension=file.name.split('.').at(-1).toLowerCase();
   const types=uploadKinds[kind].types;
   if(!Object.hasOwn(types,extension))throw new Error('不支持此格式：'+file.name);
   const [mimeType,max]=types[extension];
   if(!file.size||file.size>max*MiB)throw new Error(file.name+' 需为非空文件，且不超过 '+max+' MB');
   return {file,mimeType};
  });
  retryable=true;
  for(const {file,mimeType} of validated){
   const onProgress=fraction=>{
    if(controller.signal.aborted)return;
    progress.value=100*(completed+fraction)/validated.length;
    status.textContent=fraction>=1?'传输完成，正在服务端检测文件与包结构…'
     :'正在传输 '+file.name+'（'+Math.floor(100*fraction)+'%）…';
   };
   // Read only the first byte locally. XHR streams the original File without a second copy.
   await file.slice(0,1).arrayBuffer();
   controller.signal.throwIfAborted();
   onProgress(0);
   const result=await sendUpload(kind,file,mimeType,controller.signal,onProgress);
   controller.signal.throwIfAborted();
   if(kind==='package')setPackage(form,state,result.packageFile);
   else{
    if(kind==='cover')state.files.cover.push({...result.media,alt:'作品效果图'});
    else state.files[kind]=result.media;
    refreshUploadPreview(field,kind,state);
   }
   completed++;
  }
  progress.value=100;
  progress.hidden=true;
  status.textContent='上传并检测完成';
  if(state.form?.isConnected)markChanged(form);
 }catch(error){
  if(state.uploading.get(kind)!==controller||state.signal.aborted)return;
  status.textContent=controller.signal.aborted?'上传已取消':error.name==='NotReadableError'?'无法读取文件，请重新选择':error.message||'上传失败';
  progress.hidden=true;
  if(retryable){
   state.retry.set(kind,files.slice(completed));
   retry.hidden=false;
  }
 }finally{
  state.signal.removeEventListener('abort',abort);
  if(state.uploading.get(kind)===controller){
   cancel.hidden=true;
   input.disabled=false;
   state.uploading.delete(kind);
   refreshEditorButtons(form,state);
  }
 }
}

export function mountWorkEditor(content,c){
 const signal=c.abort.signal;
 mountPrivateSourcePanel(content,signal);
 const form=content.querySelector('#work-editor-form');
 if(!form)return;
 const state={form,files:JSON.parse(form.dataset.workFiles),signal,uploading:new Map(),retry:new Map(),saving:false};
 const points=content.querySelector('[data-work-points]');
 if(points){points.textContent='0';animateNumber(points,50,{signal});}
 state.picker=mountWorkModelsPicker(content,signal);
 editorStates.set(form,state);
 form.removeAttribute('data-work-files');
 refreshRuntimeGuide(form,state);
 const dialog=content.querySelector('.work-private-dialog');
 if(dialog){
  form.querySelector('[data-work-private-open]').addEventListener('click',()=>dialog.showModal(),{signal});
  dialog.querySelector('[data-work-private-close]').addEventListener('click',()=>dialog.close(),{signal});
  signal.addEventListener('abort',()=>dialog.close(),{once:true});
 }
 form.addEventListener('invalid',event=>{
  const details=event.target.closest('details');
  if(details)details.open=true;
  const panel=event.target.closest('[data-work-mode-panel]');
  if(panel?.hidden){
   form.elements.deployMode.value=panel.dataset.workModePanel;
   refreshRuntimeGuide(form,state);
  }
 },{capture:true,signal});
 form.addEventListener('input',event=>{
  if(event.target.matches('[data-work-model-search],[data-work-model-name],input[type=file]'))return;
  markChanged(form);
  if(event.target.matches('[name="demoUrl"],[name="repoUrl"],[name="downloadUrl"],[name="installPrompt"]'))refreshReleasePlan(form,state);
 },{signal});
 for(const field of form.querySelectorAll('[data-work-upload]')){
  const zone=field.querySelector('[data-work-dropzone]');
  const cover=field.dataset.workUpload==='cover';
  bindDropzone(zone,{signal,acceptPaste:cover,onFiles:files=>{void uploadFiles(field,files,state);}});
  if(cover){
   state.grid=bindSortableGrid(field.querySelector('[data-work-upload-preview]'),{
    itemSelector:'[data-work-img]',signal,
    onReorder(from,to){
     state.files.cover=reorderItems(state.files.cover,from,to);
     markChanged(form);
    },
    onRemove(index){
     state.files.cover.splice(index,1);
     refreshUploadPreview(field,'cover',state);
     markChanged(form);
     if(!state.files.cover.length)zone.focus({preventScroll:true});
    }
   });
  }
 }
 form.addEventListener('click',event=>{
  if(!event.target.closest('[data-clear-mode]'))return;
  for(const mode of form.querySelectorAll('[name=deployMode],[name=keepMode]'))mode.checked=false;
  markChanged(form);
  refreshRuntimeGuide(form,state);
  form.querySelector('[name=deployMode]').focus();
 },{signal});
}

export async function handleWorkEditorChange(target,c){
 if(target.matches('[data-work-category-select]')){
  const subSelect=target.form?.querySelector('[data-work-sub-select]');
  if(!subSelect)return true;
  const subs=workSubcategories(target.value);
  subSelect.innerHTML=workChips('subCategory',subs,subs[0]?.id);
  return true;
 }
 if(target.matches('[data-work-type-select]')){
  const skillPanel=target.form?.querySelector('[data-skill-panel]');
  if(skillPanel)skillPanel.hidden=target.value!=='skill'&&!target.form.elements.installPrompt.value;
  const state=editorStates.get(target.form);
  if(state){
   state.autoApp=false;
   state.manualType=true;
   refreshReleasePlan(target.form,state);
  }
  return true;
 }
 const state=editorStates.get(target.form);
 if(!state)return false;
 if(target.matches('[name="deployMode"],[name="keepMode"],[name="runtimeType"]')){
  if(target.name==='deployMode')state.autoLocal=false;
  if(target.name==='runtimeType')state.manualRuntime=target.value!=='none';
  refreshRuntimeGuide(target.form,state);
  return true;
 }
 const field=target.closest('[data-work-upload]');
 if(target.type==='file'&&field){
  const files=[...target.files];
  target.value='';
  await uploadFiles(field,files,state);
  return true;
 }
 return false;
}

export async function handleWorkEditorAction(a,c){
 const action=a.dataset.action;
 if(action==='work-refresh-owned'){
  a.disabled=true;
  try{await c.navigate({view:'my-works'},{replace:true,force:true});}
  finally{a.disabled=false;}
  return true;
 }
 if(action==='work-cancel-upload'||action==='work-retry-upload'){
  const field=a.closest('[data-work-upload]');
  const state=editorStates.get(a.closest('form'));
  if(!field||!state||state.saving)return true;
  const kind=field.dataset.workUpload;
  if(action==='work-cancel-upload')state.uploading.get(kind)?.abort();
  else await uploadFiles(field,state.retry.get(kind)||[],state);
  return true;
 }
 if(['work-remove-image','work-move-image','work-remove-file'].includes(action)){
  const field=a.closest('[data-work-upload]');
  const state=editorStates.get(a.closest('form'));
  if(!field||!state||state.saving)return true;
  const kind=field.dataset.workUpload;
  if(state.uploading.has(kind))return true;
  if(action==='work-remove-file'){
   if(kind==='package')setPackage(a.closest('form'),state,null);
   else state.files[kind]=null;
  }
  else if(action==='work-remove-image')state.files.cover=state.files.cover.filter(image=>image.id!==a.dataset.id);
  else{
   const images=state.files.cover;
   const index=images.findIndex(image=>image.id===a.dataset.id);
   const destination=index+Number(a.dataset.direction);
   if(index<0||destination<0||destination>=images.length)return true;
   state.files.cover=reorderItems(images,index,destination);
  }
  if(kind!=='package')refreshUploadPreview(field,kind,state);
  state.retry.delete(kind);
  field.querySelector('[data-action="work-retry-upload"]').hidden=true;
  field.querySelector('.work-upload-progress').hidden=true;
  if(state.form.isConnected)markChanged(state.form);
  field.querySelector('[data-work-upload-status]').textContent='';
  return true;
 }
 if(a.dataset.action==='work-submit-owned'){
  const id=a.dataset.id;
  a.disabled=true;
  try{
   await request(`/api/me/works/${encodeURIComponent(id)}/submit`,{method:'POST',body:JSON.stringify({})});
   await showOwnedWorks(c,'已提交审核');
  }finally{a.disabled=false;}
  return true;
 }
 if(a.dataset.action==='work-delete-owned'){
  const id=a.dataset.id;
  a.disabled=true;
  try{
   await request(`/api/me/works/${encodeURIComponent(id)}`,{method:'DELETE'});
   await showOwnedWorks(c,'作品已删除');
  }finally{a.disabled=false;}
  return true;
 }
 return false;
}

export async function handleWorkEditorSubmit(form,c,submitter){
 if(form.id!=='work-editor-form')return false;
 const state=editorStates.get(form);
 if(!state||state.saving||state.uploading.size)return true;
 const f=new FormData(form);
 const release=readReleaseFields(f,state);
 const backend=['python_backend','node_backend'].includes(release.runtimeType);
 const submitMode=submitter?.dataset?.submitMode==='submit';
 const workId=form.dataset.workId||'';
 const splitTags=String(f.get('tags')||'').split(/[,，、]/).map(s=>s.trim()).filter(Boolean);
 const body={
  ...release,
  usedModels:state.picker?.models,
  category:f.get('category'),
  subCategory:f.get('subCategory'),
  title:String(f.get('title')||''),
  summary:String(f.get('summary')||''),
  description:String(f.get('description')||''),
  runtimeManifest:backend?Object.fromEntries(Object.keys(manifestLabels).map(name=>[name,String(f.get(name)||'')])):{},
  packageFile:release.packageFile?.id||null,
  demoVideo:state.files.demo?{id:state.files.demo.id,durationHint:state.files.demo.durationHint||''}:null,
  videoUrl:String(f.get('videoUrl')||''),
  tags:splitTags,
  coverImages:state.files.cover,
  changeNote:f.has('changeNote')?String(f.get('changeNote')||''):undefined,
  submit:submitMode
 };
 const status=form.querySelector('[data-work-editor-status]');
 function invalid(message){
  status.textContent=message;
  c.toast?.(message,'warning');
  return true;
 }
 if(state.files.package&&!release.packageFile){
  return invalid('请选择本地程序包、开源仓库，或删除 ZIP。');
 }
 if(submitMode&&release.deployMode.includes('local_package')){
  if(release.runtimeType==='none'){
   return invalid('请选择程序类型。网页工具需将 index.html 放在 ZIP 根目录。');
  }
  if(release.runtimeType==='static_web'&&detectedRuntime(release.packageFile)!=='static_web'){
   return invalid('请上传根目录含 index.html 且不含服务端脚本的纯前端 ZIP，或更正程序类型。');
  }
 }
 if(!state.picker?.validate())return true;
 if(submitMode&&release.type==='skill'&&!release.installPrompt.trim()){
  form.querySelector('[data-work-advanced]').open=true;
  status.textContent='请填写 Skill 安装提示词或命令';
  form.elements.installPrompt.focus();
  return true;
 }
 state.saving=true;
 status.textContent=submitMode?'提交中…':'保存中…';
 form.inert=true;
 refreshEditorButtons(form,state);
 try{
  const res=workId
   ?await request(`/api/me/works/${encodeURIComponent(workId)}`,{method:'PUT',body:JSON.stringify(body)})
   :await request('/api/me/works',{method:'POST',body:JSON.stringify(body)});
  await showOwnedWorks(c,submitMode?'作品已提交审核':'草稿已保存',false);
  return Boolean(res);
 }catch(error){
  invalid(error.message||'保存失败');
  if(error.status===401)c.navigate({view:'work-edit'});
  return true;
 }finally{
  state.saving=false;
  form.inert=false;
  refreshEditorButtons(form,state);
 }
}
