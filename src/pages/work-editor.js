import {h,link,button} from '../modules/shared-ui.js';
import {mountWorkModelsPicker,renderWorkModelsPicker} from '../modules/work-models-ui.js';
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
 package:{title:'公开程序包',hint:'最多 50 MB · 自动识别程序类型 · 过审后 ZIP 可公开下载',types:{zip:['application/zip',50]},accept:'.zip'},
 demo:{title:'演示视频 / 动图',hint:'MP4 / WebM · 20 MB 以内，GIF / WebP · 8 MB 以内',
  types:{mp4:['video/mp4',20],webm:['video/webm',20],gif:['image/gif',8],webp:['image/webp',8]},accept:'video/mp4,video/webm,image/gif,image/webp'},
 cover:{title:'效果展示图',hint:'PNG / JPG / WebP · 每张 5 MB 以内 · 最多 6 张',
  types:{png:['image/png',5],jpg:['image/jpeg',5],jpeg:['image/jpeg',5],webp:['image/webp',5]},accept:'image/png,image/jpeg,image/webp'}
};

function imagePreviewUrl(img){
 return img.url==='/api/public/works/media/'+img.id?img.url:'/api/me/community/media/'+encodeURIComponent(img.id);
}

function renderImageList(images){
 return images.map((img,index)=>`<figure class="work-editor-thumb" data-work-img="${h(img.id)}">
  <img src="${h(imagePreviewUrl(img))}" alt="${h(img.alt||'效果图')}">
  ${index===0?'<span class="work-cover-badge">封面</span>':''}
  <figcaption class="work-thumb-actions">
   ${button('前移','work-move-image',`data-id="${h(img.id)}" data-direction="-1"${index===0?' disabled':''}`,'text-button')}
   ${button('后移','work-move-image',`data-id="${h(img.id)}" data-direction="1"${index===images.length-1?' disabled':''}`,'text-button')}
   ${button('移除','work-remove-image',`data-id="${h(img.id)}"`,'text-button')}
  </figcaption>
 </figure>`).join('');
}

function packageHint(pkg,runtime){
 const detected=detectedRuntime(pkg);
 if(detected==='static_web'){
  return runtime==='static_web'?staticPackageHint:'检测到纯前端网页应用。如需站内试用，请选择本地程序包和纯前端网页应用。';
 }
 return pkg.entryHint||(detected==='unknown'
  ?'请手动选择程序类型。网页工具需将 index.html 放在 ZIP 根目录，并移除服务端脚本。'
  :'已识别为'+runtimeLabels[detected]+'，请填写程序启动清单。');
}

function renderUploadPreview(kind,files,runtime){
 if(kind==='cover')return renderImageList(files.cover);
 const attachment=files[kind];
 if(!attachment)return '';
 const remove=button('移除','work-remove-file',`data-kind="${h(kind)}"`,'text-button');
 if(kind==='demo')return renderWorkDemo(attachment)+remove;
 return `<div class="work-package-preview">
  <p><strong>${h(packageHint(attachment,runtime))}</strong></p>
  <p><strong>${h(attachment.fileName)}</strong> · ${h(formatWorkFileSize(attachment.byteSize))}</p>
  <p>${h(attachment.hasIndexHtml?'已检测到 index.html':'未检测到 index.html')}，${h(attachment.hasServerScripts?'含服务端文件':'未检测到服务端文件')}</p>
  <p>SHA-256 <code class="work-hash">${h(attachment.sha256)}</code></p>${remove}
 </div>`;
}

const coverCount=images=>'已上传 '+images.length+' / 6 张';

function renderDropzone(kind,files,runtime){
 const {title,hint,accept}=uploadKinds[kind];
 const id='work-'+kind+'-input';
 return `<fieldset class="work-upload-field" data-work-upload="${h(kind)}"><legend>${h(title)}</legend>
  <input class="work-file-input" type="file" id="${h(id)}" aria-describedby="${h(id)}-hint" accept="${h(accept)}" ${kind==='cover'?'multiple':''}>
  <label class="work-dropzone" for="${h(id)}" data-work-dropzone>
   <strong>${kind==='package'?'拖拽上传程序 ZIP':kind==='cover'?'拖拽图片到这里':'拖拽文件到这里'}，或点击选择</strong><span id="${h(id)}-hint">${h(hint)}</span>
  </label>
  <progress class="work-upload-progress" max="100" value="0" aria-label="${h(title)}上传进度" hidden></progress>
  <div class="work-upload-feedback">
   <p class="work-editor-hint" data-work-upload-status role="status"></p>
   ${kind==='cover'?`<span data-work-cover-count aria-live="polite">${h(coverCount(files.cover))}</span>`:''}
  </div>
  ${button('取消上传','work-cancel-upload','hidden','text-button')}
  ${button('重试上传','work-retry-upload','hidden','text-button')}
  <div class="${kind==='cover'?'work-editor-thumbs':'work-upload-preview'}" data-work-upload-preview>${renderUploadPreview(kind,files,runtime)}</div>
 </fieldset>`;
}

const modeOptions=[
 ['local_package','本地程序包','纯前端网页、桌面程序或 Python / Node 后端。'],
 ['online_service','提供 HTTPS 在线体验','已有公开体验地址，可和程序 ZIP 一起提交。'],
 ['open_source','想开源分享','提供 Git 仓库链接、ZIP 源码包，或两者皆可。']
];

const manifestInputs={
 entryFile:[300,'app.py / server.js'],
 installCommand:[600,'pip install -r requirements.txt'],
 startCommand:[600,'python app.py'],
 envHints:[1500,'变量名称和用途']
};

function renderRuntimeGuide(work,files){
 const modes=Array.isArray(work?.deployMode)?work.deployMode:work?.deployMode?[work.deployMode]:work?.demoUrl?['online_service']:[];
 const runtimeType=work?.runtimeType||'none';
 return `<fieldset class="work-runtime-guide"><legend>软件怎么跑？</legend>
  <div data-work-package-panel>${renderDropzone('package',files,runtimeType)}</div>
  <p class="work-editor-hint">上传后可手动调整。也可直接提供在线体验或开源链接，支持多选。</p>
  <div class="work-runtime-options">${modeOptions.map(([mode,label,hint])=>`
   <label class="work-runtime-option"><input type="checkbox" name="deployMode" value="${h(mode)}" ${modes.includes(mode)?'checked':''}>
    <span><strong>${h(label)}</strong><small>${h(hint)}</small></span></label>`).join('')}
  </div>
  <div class="work-runtime-fields" data-work-mode-panel="local_package" ${modes.includes('local_package')?'':'hidden'}>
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
  <div class="work-runtime-fields" data-work-mode-panel="online_service" ${modes.includes('online_service')?'':'hidden'}>
   <label>HTTPS 体验链接<input name="demoUrl" type="url" maxlength="1000" value="${h(work?.demoUrl||'')}" placeholder="https://..."></label>
   <label class="work-runtime-check"><input name="allowDemoEmbed" type="checkbox" ${work?.allowDemoEmbed?'checked':''}>允许在作品详情页内嵌预览（iframe）</label>
  </div>
  <div class="work-runtime-fields" data-work-mode-panel="open_source" ${modes.includes('open_source')?'':'hidden'}>
   <label>开源 Git 仓库链接<input name="repoUrl" type="url" maxlength="1000" value="${h(work?.repoUrl||'')}" placeholder="GitHub / Gitee / GitLab HTTPS 地址"></label>
  </div>
  <div class="work-release-plan" data-work-release-plan aria-live="polite"></div>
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

 return `<section class="work-editor-page" data-work-editor>
  <header class="work-editor-head">
   <div><p class="portal-kicker">创作者工作台</p><h1>${work?'编辑 AI 作品':'上架我的 AI 作品'}</h1><p>${work?.workCode?`当前存证编号：${h(work.workCode)} · v${h(work.currentVersion||1)}`:'过审后将自动颁发唯一类 arXiv 存证编号（MJ:YYMM.NNNNN）并生成 SHA-256 指纹。'}</p></div>
   <div class="works-hub-actions">${link('我的作品列表',{view:'my-works'},'secondary-button')}${work?'<button type="button" class="secondary-button" data-private-source-jump aria-controls="private-source">作者私有源包</button>':''}</div>
  </header>

  ${renderWorkSandbox(work)}
  <form id="work-editor-form" class="portal-form work-editor-form" data-work-id="${h(work?.id||'')}" data-work-files="${h(JSON.stringify(files))}">
   ${renderRuntimeGuide(work,files)}
   <div class="form-grid">
    <label>作品类型
     <select name="type" data-work-type-select required>
      <option value="skill" ${type==='skill'?'selected':''}>Skill / 一键安装提示词</option>
      <option value="app" ${type==='app'?'selected':''}>AI App / 软件工具</option>
      <option value="case" ${type==='case'?'selected':''}>实战案例</option>
     </select>
    </label>
    <label>一级应用场景
     <select name="category" data-work-category-select required>
      ${workCategories.map(cat=>`<option value="${h(cat.id)}" ${cat.id===category?'selected':''}>${h(cat.name)}</option>`).join('')}
     </select>
    </label>
    <label>二级细分场景
     <select name="subCategory" data-work-sub-select required>
      ${subs.map(s=>`<option value="${h(s.id)}" ${s.id===subCategory?'selected':''}>${h(s.name)}</option>`).join('')}
     </select>
    </label>
   </div>

   <label>作品标题<input name="title" required maxlength="100" value="${h(work?.title||'')}" placeholder="例如：科研论文文献综述一键整理 Skill"></label>
   <label>一句话核心效果（最多 200 字）<input name="summary" required maxlength="200" value="${h(work?.summary||'')}" placeholder="访客一眼看懂它能解决什么问题"></label>
   ${renderWorkModelsPicker(work)}
   <label>详细介绍、适用场景与使用效果（最多 5000 字）<textarea name="description" rows="6" maxlength="5000" placeholder="描述输入要求、输出效果、适用人群等">${h(work?.description||'')}</textarea></label>

   <div class="work-type-panel" data-skill-panel ${type==='skill'?'':'hidden'}>
    <label>一键安装提示词 / 命令（Skill 类型提交审核必填，最多 4000 字）
     <textarea name="installPrompt" rows="5" maxlength="4000" placeholder="粘贴完整的 System Prompt、Skill 定义或安装命令">${h(work?.installPrompt||'')}</textarea>
    </label>
   </div>

   ${renderDropzone('demo',files)}
   <label>外部效果演示视频链接（可选）<input name="videoUrl" type="url" value="${h(work?.videoUrl||'')}" placeholder="https://..."></label>
   <label>外部下载链接（可选）<input name="downloadUrl" type="url" value="${h(work?.downloadUrl||'')}" placeholder="https://..."></label>

   <label>标签（逗号分隔，最多 8 个）<input name="tags" value="${h((work?.tags||[]).join('，'))}" placeholder="例如：DeepSeek，科研，自动化"></label>

   ${isPublished?`<label>本次更新说明（已过审作品修改后将进入复审，原编号 ${h(work.workCode)} 保持不变并生成 v${h((work.currentVersion||1)+1)}）
    <input name="changeNote" maxlength="200" placeholder="简述本次更新了什么">
   </label>`:''}

   ${renderDropzone('cover',files)}
   <p class="work-editor-status" data-work-editor-status role="status"></p>
   <div class="work-owned-actions">
    <button type="submit" class="secondary-button" data-submit-mode="draft">保存草稿</button>
    <button type="submit" class="primary-button" data-submit-mode="submit">提交审核</button>
   </div>
  </form>
  ${renderPrivateSourcePanel(work?{endpoint:'/api/me/works/'+encodeURIComponent(work.id)+'/private-source',ownerId:c.user?.id}:undefined)}
 </section>`;
}

function readReleaseFields(fields,state){
 const deployMode=fields.getAll('deployMode');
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
 const modes=new FormData(form).getAll('deployMode');
 for(const panel of form.querySelectorAll('[data-work-mode-panel]')){
  panel.hidden=!modes.includes(panel.dataset.workModePanel);
  for(const field of panel.querySelectorAll('input,textarea,select'))field.disabled=panel.hidden;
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
 if(kind==='cover')field.querySelector('[data-work-cover-count]').textContent=coverCount(state.files.cover);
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
  if(!local.checked){
   state.autoLocal=true;
   local.checked=true;
  }
  if(runtime!=='unknown'&&runtimeType.value==='none')runtimeType.value=runtime;
  if(runtime!=='unknown'&&type.value==='skill'&&!installPrompt.value.trim()&&!state.manualType){
   type.value='app';
   state.autoApp=true;
  }
 }
 form.querySelector('[data-skill-panel]').hidden=type.value!=='skill';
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
 const progress=field.querySelector('progress');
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
  status.textContent='上传并检测完成';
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
 const state={files:JSON.parse(form.dataset.workFiles),signal,uploading:new Map(),retry:new Map(),saving:false};
 state.picker=mountWorkModelsPicker(content,signal);
 editorStates.set(form,state);
 form.removeAttribute('data-work-files');
 refreshRuntimeGuide(form,state);
 form.addEventListener('input',event=>{
  if(event.target.matches('[name="demoUrl"],[name="repoUrl"],[name="downloadUrl"],[name="installPrompt"]'))refreshReleasePlan(form,state);
 },{signal});
 for(const field of form.querySelectorAll('[data-work-upload]')){
  const zone=field.querySelector('[data-work-dropzone]');
  let depth=0;
  const fileDrag=event=>Array.from(event.dataTransfer?.types||[]).includes('Files');
  zone.addEventListener('dragenter',event=>{
   if(!fileDrag(event))return;
   event.preventDefault();
   depth++;
   zone.classList.add('is-dragover');
  },{signal});
  zone.addEventListener('dragover',event=>{
   if(!fileDrag(event))return;
   event.preventDefault();
   event.dataTransfer.dropEffect='copy';
  },{signal});
  zone.addEventListener('dragleave',()=>{
   depth=Math.max(0,depth-1);
   if(!depth)zone.classList.remove('is-dragover');
  },{signal});
  zone.addEventListener('drop',event=>{
   if(!fileDrag(event))return;
   event.preventDefault();
   depth=0;
   zone.classList.remove('is-dragover');
   void uploadFiles(field,[...event.dataTransfer.files],state);
  },{signal});
 }
}

export async function handleWorkEditorChange(target,c){
 if(target.matches('[data-work-category-select]')){
  const subSelect=target.form?.querySelector('[data-work-sub-select]');
  if(!subSelect)return true;
  const subs=workSubcategories(target.value);
  subSelect.innerHTML=subs.map(s=>`<option value="${h(s.id)}">${h(s.name)}</option>`).join('');
  return true;
 }
 if(target.matches('[data-work-type-select]')){
  const skillPanel=target.form?.querySelector('[data-skill-panel]');
  if(skillPanel)skillPanel.hidden=target.value!=='skill';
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
 if(target.matches('[name="deployMode"],[name="runtimeType"]')){
  if(target.value==='local_package')state.autoLocal=false;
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
   [images[index],images[destination]]=[images[destination],images[index]];
  }
  if(kind!=='package')refreshUploadPreview(field,kind,state);
  state.retry.delete(kind);
  field.querySelector('[data-action="work-retry-upload"]').hidden=true;
  field.querySelector('progress').hidden=true;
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
 if(state.files.package&&!release.packageFile){
  status.textContent='要提交此 ZIP，请选择本地程序包或开源分享。若无需提交，请移除 ZIP。';
  return true;
 }
 if(submitMode&&release.deployMode.includes('local_package')){
  if(release.runtimeType==='none'){
   status.textContent='请选择程序类型。网页工具需将 index.html 放在 ZIP 根目录。';
   return true;
  }
  if(release.runtimeType==='static_web'&&detectedRuntime(release.packageFile)!=='static_web'){
   status.textContent='请上传根目录含 index.html 且不含服务端脚本的纯前端 ZIP，或更正程序类型。';
   return true;
  }
 }
 if(!state.picker?.validate())return true;
 state.saving=true;
 refreshEditorButtons(form,state);
 try{
  const res=workId
   ?await request(`/api/me/works/${encodeURIComponent(workId)}`,{method:'PUT',body:JSON.stringify(body)})
   :await request('/api/me/works',{method:'POST',body:JSON.stringify(body)});
  await showOwnedWorks(c,submitMode?'作品已提交审核':'草稿已保存',false);
  return Boolean(res);
 }catch(error){
  if(status)status.textContent=error.message||'保存失败';
  if(error.status===401)c.navigate({view:'work-edit'});
  return true;
 }finally{
  state.saving=false;
  refreshEditorButtons(form,state);
 }
}
