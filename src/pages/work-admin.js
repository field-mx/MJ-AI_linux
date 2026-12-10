import {h,link,button,date,external} from '../modules/shared-ui.js';
import {request} from '../modules/api-client.js';
import {workCategoryName,workSubName,workTypeName} from '../modules/work-categories.js';
import {deployLabels,runtimeLabels,runtimeStatusLabels,manifestLabels,formatWorkFileSize,renderWorkDemo,renderWorkSandbox,renderWorkReleasePlan} from '../modules/work-runtime.js';

const tabs=[
 ['pending_review','待审核'],
 ['published','已过审'],
 ['rejected','已退回'],
 ['all','全部'],
 ['easywrite','EasyWrite 试点']
];

function renderEasyWriteAdmin(author){
 const creatorLink=author?link(author.name||'查看作者主页',{view:'creator',id:author.id}):'尚未绑定上传者';
 return `<section class="work-admin-card" aria-labelledby="easywrite-admin-title">
  <h2 id="easywrite-admin-title">EasyWrite 试点</h2>
  <p>当前上传者 ${creatorLink}</p>
  <div class="work-admin-hosting">
   <label>上传者的公开作者 ID<input type="text" required maxlength="100" data-easywrite-creator value="${h(author?.id||'')}" autocomplete="off"></label>
   <p class="work-editor-hint">从已确认的作者主页获取 ID。新上传者绑定后，公式识别关闭，直到上传者本人选择开放方式。</p>
   ${button('绑定上传者','work-admin-easywrite','','secondary-button')}
  </div>
  <p><a href="/tools/easywrite/" target="_blank" rel="noopener">打开 EasyWrite 试用页</a></p>
 </section>`;
}

function renderWorkRuntime(item){
 const modes=(Array.isArray(item.deployMode)?item.deployMode:[item.deployMode]).map(mode=>deployLabels[mode]).filter(Boolean);
 const manifest=Object.entries(manifestLabels).filter(([field])=>item.runtimeManifest?.[field]);
 const pkg=item.packageFile;
 const packageUrl='/api/public/works/'+encodeURIComponent(item.id)+'/package';
 const backend=['python_backend','node_backend'].includes(item.runtimeType);
 const configure=backend&&item.status==='published'&&(item.hostedEligible||item.configuredSandboxUrl);
 return `<section class="work-admin-runtime" aria-label="运行与源码">
  <p><strong>运行方式</strong> ${h(modes.join('、')||'未选择')}</p>
  <p><strong>程序类型</strong> ${h(runtimeLabels[item.runtimeType]||'无运行环境')}</p>
  <p><strong>运行状态</strong> ${h(runtimeStatusLabels[item.runtimeStatus]||'未托管')}</p>
  <div class="work-release-plan" data-work-release-plan>${renderWorkReleasePlan(item,{review:true})}</div>
  ${pkg?`<div class="work-package-preview"><p><strong>${h(pkg.fileName)}</strong> · ${h(formatWorkFileSize(pkg.byteSize))} · ${h(pkg.fileCount)} 个文件</p>
   <p>${h(pkg.hasIndexHtml?'已检测到 index.html':'未检测到 index.html')}，${h(pkg.hasServerScripts?'含服务端文件':'未检测到服务端文件')}</p>
   <p>SHA-256 <code class="work-hash">${h(pkg.sha256)}</code></p>
   <a class="secondary-button" href="${h(packageUrl)}" download>下载 ZIP</a></div>`:''}
  ${manifest.length?`<details><summary>查看程序启动清单</summary><dl class="work-admin-manifest">
   ${manifest.map(([field,label])=>`<dt>${h(label)}</dt><dd>${h(item.runtimeManifest[field])}</dd>`).join('')}
  </dl></details>`:''}
  ${item.repoUrl?external(item.repoUrl,'查看开源仓库'):''}
  ${renderWorkDemo(item.demoVideo)}
  ${renderWorkSandbox(item)}
  ${configure?`<div class="work-admin-hosting">
   <label>专用服务器 HTTPS 地址<input type="url" maxlength="1000" data-admin-sandbox="${h(item.id)}" value="${h(item.configuredSandboxUrl||'')}" placeholder="https://..." autocomplete="off"></label>
   <p class="work-editor-hint">${item.hostedEligible?'留空可暂停在线托管。':'当前 Star 排名在 Top 10 之外，可清空已配置的地址。'}</p>
   ${button('保存托管网址','work-admin-runtime',`data-id="${h(item.id)}"`,'secondary-button')}
  </div>`:''}
 </section>`;
}

export async function renderWorkAdmin(route,c){
 if(!c.user?.isAdmin||c.user?.isDemo){
  return `<section class="rd-empty"><h1>仅管理员可访问作品审核队列</h1>${link('返回首页',{view:'learn'},'secondary-button')}</section>`;
 }
 const status=route.status||'pending_review';
 const easywrite=status==='easywrite';
 const path=easywrite?'/api/admin/works/easywrite':'/api/admin/works?status='+encodeURIComponent(status);
 const data=await request(path,{signal:c.abort?.signal});
 const items=Array.isArray(data?.items)?data.items:[];

 return `<section class="work-admin-page" data-work-admin>
  <header class="work-editor-head">
   <div><p class="portal-kicker">站长运营后台</p><h1>创作者作品审核队列</h1><p>审核通过后将自动颁发唯一类 arXiv 存证编号（MJ:YYMM.NNNNN）并记录 SHA-256 指纹。</p></div>
  </header>
  <nav class="works-hub-types" aria-label="审核状态筛选">
   ${tabs.map(([id,label])=>`<a data-route class="works-hub-pill${status===id?' is-active':''}" href="?view=work-admin&status=${h(id)}">${h(label)}</a>`).join('')}
  </nav>
  ${easywrite?renderEasyWriteAdmin(data.author):items.length?`<div class="work-admin-list">${items.map(item=>`<article class="work-admin-card" data-admin-work="${h(item.id)}">
   <div class="work-owned-meta">
    <span class="work-status-pill is-${h(item.status)}">${h(item.status)}</span>
    ${item.workCode?`<span class="work-code-badge">${h(item.workCode)} · v${h(item.currentVersion||1)}</span>`:''}
    <span class="works-hub-tag works-hub-tag-category">${h(workCategoryName(item.category))}</span>
    <span class="works-hub-tag">${h(workSubName(item.category,item.subCategory))}</span>
    <span class="works-hub-tag works-hub-tag-type">${h(workTypeName(item.type))}</span>
    <time>${h(date(item.updatedAt))}</time>
   </div>
   <h2>${h(item.title)}</h2>
   <p><strong>作者：</strong>${h(item.author?.name||item.authorId)}</p>
   <p><strong>核心效果：</strong>${h(item.summary)}</p>
   ${item.description?`<details><summary>展开详细介绍</summary><p class="work-admin-desc">${h(item.description)}</p></details>`:''}
   ${item.installPrompt?`<details><summary>查看安装提示词</summary><pre class="work-prompt-code"><code>${h(item.installPrompt)}</code></pre></details>`:''}
   <p class="work-admin-links">
    ${item.downloadUrl?external(item.downloadUrl,'下载链接'):''}
    ${item.videoUrl?external(item.videoUrl,'视频链接'):''}
   </p>
   ${renderWorkRuntime(item)}
   ${Array.isArray(item.coverImages)&&item.coverImages.length?`<div class="work-editor-thumbs">${item.coverImages.map(img=>`<figure class="work-editor-thumb"><img src="/api/admin/works/${h(item.id)}/media/${h(img.id)}" alt="${h(img.alt||'效果图')}"></figure>`).join('')}</div>`:''}
   <div class="work-admin-review-box">
    <label>审核备注 / 退回原因<input type="text" maxlength="500" data-admin-note="${h(item.id)}" value="${h(item.reviewNote||'')}" placeholder="通过可留空，退回请填写修改建议"></label>
    <div class="work-owned-actions">
     ${button('审核通过并颁发编号','work-admin-approve',`data-id="${h(item.id)}"`,'primary-button')}
     ${button('退回并填原因','work-admin-reject',`data-id="${h(item.id)}"`,'secondary-button')}
    </div>
   </div>
  </article>`).join('')}</div>`:`<div class="rd-empty"><strong>当前状态下暂无待处理作品</strong></div>`}
 </section>`;
}

export async function handleWorkAdminAction(a,c){
 const approve=a.dataset.action==='work-admin-approve';
 const reject=a.dataset.action==='work-admin-reject';
 const runtime=a.dataset.action==='work-admin-runtime';
 const easywrite=a.dataset.action==='work-admin-easywrite';
 if(!approve&&!reject&&!runtime&&!easywrite)return false;
 if(easywrite){
  const input=a.closest('.work-admin-hosting')?.querySelector('[data-easywrite-creator]');
  if(!input?.reportValidity())return true;
  a.disabled=true;
  try{
   await request('/api/admin/works/easywrite',{method:'PUT',body:JSON.stringify({creatorId:input.value.trim()})});
   c.toast?.('已绑定 EasyWrite 上传者');
   await c.navigate(c.route,{replace:true,force:true});
  }finally{a.disabled=false;}
  return true;
 }
 const id=a.dataset.id;
 if(runtime){
  const input=a.closest('.work-admin-hosting')?.querySelector('[data-admin-sandbox]');
  if(!input?.reportValidity())return true;
  a.disabled=true;
  try{
   const res=await request(`/api/admin/works/${encodeURIComponent(id)}/runtime`,{
    method:'POST',body:JSON.stringify({sandboxUrl:input.value.trim()})
   });
   c.toast?.(res.work?.sandboxUrl?'已保存专用服务器地址':'已暂停在线托管');
   await c.navigate(c.route,{replace:true,force:true});
  }finally{a.disabled=false;}
  return true;
 }
 const noteInput=document.querySelector(`[data-admin-note="${CSS.escape(id)}"]`);
 const note=noteInput?noteInput.value.trim():'';
 if(reject&&!note){
  c.toast?.('退回作品请填写退回原因');
  noteInput?.focus();
  return true;
 }
 a.disabled=true;
 try{
  const res=await request(`/api/admin/works/${encodeURIComponent(id)}/review`,{
   method:'POST',
   body:JSON.stringify({decision:approve?'approve':'reject',note})
  });
  c.toast?.(approve?`已通过并颁发编号 ${res?.work?.workCode||''}`:'已退回给作者修改');
  await c.navigate(c.route,{replace:true,force:true});
 }finally{a.disabled=false;}
 return true;
}
