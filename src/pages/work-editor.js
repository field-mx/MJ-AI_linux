import {h,link,button,date} from '../modules/shared-ui.js';
import {request} from '../modules/api-client.js';
import {workCategories,workSubcategories} from '../modules/work-categories.js';

const statusLabels={
 draft:'草稿',
 pending_review:'审核中',
 published:'已过审',
 rejected:'已退回'
};

let editorImages=[];

function renderImageList(){
 if(!editorImages.length)return '<p class="work-editor-hint">暂未上传效果图（可选，最多 6 张 PNG/JPG/WEBP）。</p>';
 return editorImages.map(img=>`<figure class="work-editor-thumb" data-work-img="${h(img.id)}">
  <img src="/api/me/community/media/${h(img.id)}" alt="${h(img.alt||'效果图')}">
  <figcaption>${button('移除','work-remove-image',`data-id="${h(img.id)}"`,'text-button')}</figcaption>
 </figure>`).join('');
}

export async function renderMyWorks(route,c){
 const data=await request('/api/me/works',{signal:c.abort?.signal});
 const items=Array.isArray(data?.items)?data.items:[];
 const totals=items.reduce((acc,w)=>({
  views:acc.views+(w.stats?.views||0),
  promptCopies:acc.promptCopies+(w.stats?.promptCopies||0),
  demoClicks:acc.demoClicks+(w.stats?.demoClicks||0),
  downloadClicks:acc.downloadClicks+(w.stats?.downloadClicks||0)
 }),{views:0,promptCopies:0,demoClicks:0,downloadClicks:0});
 return `<section class="work-editor-page" data-my-works>
  <header class="work-editor-head">
   <div><p class="portal-kicker">创作者工作台</p><h1>我的 AI 作品</h1><p>管理草稿、审核进度、已颁发的 MJ: 存证编号与作品使用数据。</p></div>
   <div class="works-hub-actions">${link('上架新作品',{view:'work-edit'},'primary-button')}${link('浏览应用案例',{view:'works'},'secondary-button')}</div>
  </header>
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
    <time>${h(date(item.updatedAt))}</time>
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
    ${(item.status==='draft'||item.status==='rejected')?button('提交审核','work-submit-owned',`data-id="${h(item.id)}"`,'primary-button'):''}
    ${item.status==='published'?link('查看公开页',{view:'work',id:item.workCode||item.id},'text-button'):''}
    ${button('删除','work-delete-owned',`data-id="${h(item.id)}"`,'text-button')}
   </div>
  </article>`).join('')}</div>`:`<div class="rd-empty"><strong>还没有上传过 AI 作品</strong><p>你可以上架 Skill 提示词、AI App 或实战案例，过审后将自动颁发唯一 MJ: 存证编号。</p>${link('立即上架作品',{view:'work-edit'},'primary-button')}</div>`}
 </section>`;
}

export async function renderWorkEditor(route,c){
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
 editorImages=Array.isArray(work?.coverImages)?work.coverImages.map(img=>({...img})):[];
 const isPublished=work?.status==='published';

 return `<section class="work-editor-page" data-work-editor>
  <header class="work-editor-head">
   <div><p class="portal-kicker">创作者工作台</p><h1>${work?'编辑 AI 作品':'上架我的 AI 作品'}</h1><p>${work?.workCode?`当前存证编号：${h(work.workCode)} · v${h(work.currentVersion||1)}`:'过审后将自动颁发唯一类 arXiv 存证编号（MJ:YYMM.NNNNN）并生成 SHA-256 指纹。'}</p></div>
   <div class="works-hub-actions">${link('我的作品列表',{view:'my-works'},'secondary-button')}</div>
  </header>

  <form id="work-editor-form" class="portal-form work-editor-form" data-work-id="${h(work?.id||'')}">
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
   <label>详细介绍、适用场景与使用效果（最多 5000 字）<textarea name="description" rows="6" maxlength="5000" placeholder="描述输入要求、输出效果、适用人群等">${h(work?.description||'')}</textarea></label>

   <div class="work-type-panel" data-skill-panel ${type==='skill'?'':'hidden'}>
    <label>一键安装提示词 / 命令（Skill 类型提交审核必填，最多 4000 字）
     <textarea name="installPrompt" rows="5" maxlength="4000" placeholder="粘贴完整的 System Prompt、Skill 定义或安装命令">${h(work?.installPrompt||'')}</textarea>
    </label>
   </div>

   <div class="work-type-panel" data-app-panel>
    <div class="form-grid">
     <label>免费体验链接（可选，仅支持 HTTPS）<input name="demoUrl" type="url" value="${h(work?.demoUrl||'')}" placeholder="https://...（不填也可提交过审）"></label>
     <label>下载 / 仓库链接（可选，仅支持 HTTPS）<input name="downloadUrl" type="url" value="${h(work?.downloadUrl||'')}" placeholder="https://...（不填也可提交过审）"></label>
    </div>
    <label>效果演示视频链接（可选，仅支持 HTTPS）<input name="videoUrl" type="url" value="${h(work?.videoUrl||'')}" placeholder="https://..."></label>
   </div>

   <fieldset class="work-images-fieldset">
    <legend>效果展示图（可选，最多 6 张）</legend>
    <input type="file" id="work-image-input" accept="image/png,image/jpeg,image/webp" multiple>
    <p data-work-upload-status role="status" class="work-editor-hint"></p>
    <div class="work-editor-thumbs" data-work-thumbs>${renderImageList()}</div>
   </fieldset>

   <label>标签（逗号分隔，最多 8 个）<input name="tags" value="${h((work?.tags||[]).join('，'))}" placeholder="例如：DeepSeek，科研，自动化"></label>

   ${isPublished?`<label>本次更新说明（已过审作品修改后将进入复审，原编号 ${h(work.workCode)} 保持不变并生成 v${h((work.currentVersion||1)+1)}）
    <input name="changeNote" maxlength="200" placeholder="简述本次更新了什么">
   </label>`:''}

   <p class="work-editor-status" data-work-editor-status role="status"></p>
   <div class="work-owned-actions">
    <button type="submit" class="secondary-button" data-submit-mode="draft">保存草稿</button>
    <button type="submit" class="primary-button" data-submit-mode="submit">提交审核</button>
   </div>
  </form>
 </section>`;
}

function readFileAsImagePayload(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error('图片读取失败'));
  reader.onload=()=>{
   const dataUrl=String(reader.result||'');
   const comma=dataUrl.indexOf(',');
   if(comma<0)return reject(new Error('图片格式无效'));
   const dataBase64=dataUrl.slice(comma+1);
   const img=new Image();
   img.onerror=()=>reject(new Error('无法解析图片尺寸'));
   img.onload=()=>resolve({dataBase64,mimeType:file.type,width:img.naturalWidth,height:img.naturalHeight});
   img.src=dataUrl;
  };
  reader.readAsDataURL(file);
 });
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
  return true;
 }
 if(target.id==='work-image-input'){
  const files=[...(target.files||[])];
  if(!files.length)return true;
  const status=document.querySelector('[data-work-upload-status]');
  const thumbs=document.querySelector('[data-work-thumbs]');
  if(editorImages.length+files.length>6){
   if(status)status.textContent='最多只能上传 6 张效果图';
   target.value='';
   return true;
  }
  if(status)status.textContent='正在上传图片…';
  try{
   for(const file of files){
    const payload=await readFileAsImagePayload(file);
    const reqId='wimg_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);
    const res=await request('/api/me/community/media',{
     method:'POST',
     body:JSON.stringify({actorId:c.user.id,requestId:reqId,...payload,alt:'作品效果图'})
    });
    if(res?.image?.id)editorImages.push({id:res.image.id,url:`/api/public/community/media/${res.image.id}`,alt:'作品效果图'});
   }
   if(thumbs)thumbs.innerHTML=renderImageList();
   if(status)status.textContent='图片上传完成';
  }catch(error){
   if(status)status.textContent=error.message||'图片上传失败';
  }finally{
   target.value='';
  }
  return true;
 }
 return false;
}

export async function handleWorkEditorAction(a,c){
 if(a.dataset.action==='work-remove-image'){
  const id=a.dataset.id;
  editorImages=editorImages.filter(img=>img.id!==id);
  const thumbs=document.querySelector('[data-work-thumbs]');
  if(thumbs)thumbs.innerHTML=renderImageList();
  return true;
 }
 if(a.dataset.action==='work-submit-owned'){
  const id=a.dataset.id;
  a.disabled=true;
  try{
   await request(`/api/me/works/${encodeURIComponent(id)}/submit`,{method:'POST',body:JSON.stringify({})});
   c.toast?.('已提交审核');
   await c.navigate({view:'my-works'},{replace:true,force:true});
  }finally{a.disabled=false;}
  return true;
 }
 if(a.dataset.action==='work-delete-owned'){
  const id=a.dataset.id;
  a.disabled=true;
  try{
   await request(`/api/me/works/${encodeURIComponent(id)}`,{method:'DELETE'});
   c.toast?.('作品已删除');
   await c.navigate({view:'my-works'},{replace:true,force:true});
  }finally{a.disabled=false;}
  return true;
 }
 return false;
}

export async function handleWorkEditorSubmit(form,c,submitter){
 if(form.id!=='work-editor-form')return false;
 const f=new FormData(form);
 const submitMode=submitter?.dataset?.submitMode==='submit';
 const workId=form.dataset.workId||'';
 const splitTags=String(f.get('tags')||'').split(/[,，、]/).map(s=>s.trim()).filter(Boolean);
 const body={
  type:f.get('type'),
  category:f.get('category'),
  subCategory:f.get('subCategory'),
  title:String(f.get('title')||''),
  summary:String(f.get('summary')||''),
  description:String(f.get('description')||''),
  installPrompt:String(f.get('installPrompt')||''),
  demoUrl:String(f.get('demoUrl')||''),
  downloadUrl:String(f.get('downloadUrl')||''),
  videoUrl:String(f.get('videoUrl')||''),
  tags:splitTags,
  coverImages:editorImages,
  changeNote:f.has('changeNote')?String(f.get('changeNote')||''):undefined,
  submit:submitMode
 };
 const status=form.querySelector('[data-work-editor-status]');
 const buttons=[...form.querySelectorAll('button[type="submit"]')];
 buttons.forEach(b=>{b.disabled=true;});
 try{
  const res=workId
   ?await request(`/api/me/works/${encodeURIComponent(workId)}`,{method:'PUT',body:JSON.stringify(body)})
   :await request('/api/me/works',{method:'POST',body:JSON.stringify(body)});
  c.toast?.(submitMode?'作品已提交审核':'草稿已保存');
  await c.navigate({view:'my-works'},{force:true});
  return Boolean(res);
 }catch(error){
  if(status)status.textContent=error.message||'保存失败';
  if(error.status===401)c.navigate({view:'work-edit'});
  return true;
 }finally{
  buttons.forEach(b=>{b.disabled=false;});
 }
}
