import {h,link,button,external,date} from '../modules/shared-ui.js';
import {creatorIdentity} from '../modules/creator-link.js';
import {request} from '../modules/api-client.js';
import {workCategoryName,workSubName,workTypeName} from '../modules/work-categories.js';

let activeWork=null;

function safeHttps(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}

function trackWork(workId,event){
 if(!workId||!event)return;
 request('/api/public/works/'+encodeURIComponent(workId)+'/track',{method:'POST',body:JSON.stringify({event})}).catch(()=>{});
}

function renderVersions(work,versions){
 const list=Array.isArray(versions)?versions:[];
 return `<details class="work-provenance">
  <summary>防抄袭存证记录 · ${h(work.workCode||'待颁发')} · v${h(work.currentVersion||1)}</summary>
  <div class="work-provenance-body">
   <p><strong>首次过审时间：</strong>${h(work.approvedAt?date(work.approvedAt):'暂未记录')}</p>
   <p><strong>当前 SHA-256 指纹：</strong><code class="work-hash">${h(work.fingerprint||'—')}</code></p>
   ${list.length?`<ul class="work-version-list">${list.slice().reverse().map(v=>`<li>
    <strong>v${h(v.version)}</strong> · <span>${h(date(v.publishedAt))}</span>
    ${v.changeNote?`<span class="work-version-note">${h(v.changeNote)}</span>`:''}
    <code class="work-hash">${h(v.fingerprint)}</code>
   </li>`).join('')}</ul>`:''}
  </div>
 </details>`;
}

export function renderWorkDetailBody(payload){
 const {work,author,versions,otherWorks}=payload;
 const code=work.workCode||work.id;
 const demo=safeHttps(work.demoUrl),dl=safeHttps(work.downloadUrl),video=safeHttps(work.videoUrl);
 const images=Array.isArray(work.coverImages)?work.coverImages:[];
 return `<article class="work-detail" data-work-detail data-work-id="${h(work.id)}" data-work-code="${h(code)}">
  <header class="work-detail-head">
   <div class="work-detail-badges">
    <span class="work-code-badge" data-work-code-badge>存证编号 ${h(code)} · v${h(work.currentVersion||1)}</span>
    ${button('复制编号','work-copy-code',`data-code="${h(code)}"`,'secondary-button')}
    <span class="works-hub-tag works-hub-tag-category">${h(workCategoryName(work.category))}</span>
    <span class="works-hub-tag">${h(workSubName(work.category,work.subCategory))}</span>
    <span class="works-hub-tag works-hub-tag-type">${h(workTypeName(work.type))}</span>
   </div>
   <h1>${h(work.title)}</h1>
   <p class="work-detail-summary">${h(work.summary)}</p>
   ${author?`<div class="work-detail-author">${creatorIdentity(author)}</div>`:''}
   ${renderVersions(work,versions)}
  </header>

  ${images.length?`<section class="work-gallery" aria-label="效果展示图">
   ${images.map((img,idx)=>`<figure class="work-gallery-item">
    <button type="button" class="work-gallery-btn" data-action="work-lightbox" data-url="${h(img.url)}" data-alt="${h(img.alt||work.title)}">
     <img src="${h(img.url)}" alt="${h(img.alt||`${work.title} 效果图 ${idx+1}`)}" loading="lazy">
    </button>
   </figure>`).join('')}
  </section>`:''}

  ${video?`<p class="work-video-link">${external(video,'观看效果演示视频')}</p>`:''}

  ${work.installPrompt?`<section class="work-skill-box" aria-label="一键安装提示词">
   <div class="work-skill-head">
    <h2>一键安装提示词 / 命令</h2>
    ${button('一键复制安装提示词','work-copy-prompt','','primary-button')}
   </div>
   <pre class="work-prompt-code"><code data-work-install-prompt>${h(work.installPrompt)}</code></pre>
  </section>`:''}

  ${(demo||dl)?`<section class="work-app-links" aria-label="体验与获取">
   ${demo?`<a class="primary-button" href="${h(demo)}" target="_blank" rel="noopener noreferrer" data-action="work-track-link" data-track-event="demo_click" data-id="${h(work.id)}">免费在线体验 ↗</a>`:''}
   ${dl?`<a class="secondary-button" href="${h(dl)}" target="_blank" rel="noopener noreferrer" data-action="work-track-link" data-track-event="download_click" data-id="${h(work.id)}">下载 / 获取源码 ↗</a>`:''}
  </section>`:''}

  ${work.description?`<section class="work-description">
   <h2>详细介绍与适用场景</h2>
   <div class="work-description-body">${h(work.description)}</div>
  </section>`:''}

  ${Array.isArray(work.tags)&&work.tags.length?`<div class="work-tags">${work.tags.map(t=>`<span class="works-hub-tag">${h(t)}</span>`).join('')}</div>`:''}

  <footer class="work-conversion-bar">
   ${author?link('找作者定制开发',{view:'direct-help',target:author.id,work:code},'primary-button'):''}
   ${button('去任务广场公开招募','work-to-publish','','secondary-button')}
  </footer>

  ${Array.isArray(otherWorks)&&otherWorks.length?`<section class="work-other-works">
   <h2>该作者的其他公开作品</h2>
   <div class="works-hub-grid">${otherWorks.map(item=>`<article class="works-hub-card">
    <p class="works-hub-card-tags"><span class="works-hub-tag work-code-mini">${h(item.workCode||item.id)}</span><span class="works-hub-tag works-hub-tag-type">${h(workTypeName(item.type))}</span></p>
    <h3>${link(item.title,{view:'work',id:item.workCode||item.id},'works-hub-card-title')}</h3>
    <p class="works-hub-card-summary">${h(item.summary)}</p>
   </article>`).join('')}</div>
  </section>`:''}
 </article>`;
}

export async function renderWorkDetail(route,c){
 const id=String(route.id||'').trim();
 if(!id)return `<section class="rd-empty"><h1>缺少作品编号</h1>${link('返回应用案例',{view:'works'},'secondary-button')}</section>`;
 try{
  const payload=await request('/api/public/works/'+encodeURIComponent(id),{signal:c.abort?.signal});
  activeWork=payload.work;
  trackWork(activeWork?.id,'view');
  return renderWorkDetailBody(payload);
 }catch(error){
  if(error.name==='AbortError')throw error;
  activeWork=null;
  return `<section class="rd-empty" role="status"><h1>${error.status===404?'作品不存在或尚未公开':'作品详情读取失败'}</h1>${link('返回应用案例',{view:'works'},'secondary-button')}</section>`;
 }
}

export async function handleWorkDetailAction(a,c){
 if(a.dataset.action==='work-copy-code'){
  const code=a.dataset.code||activeWork?.workCode||activeWork?.id||'';
  if(!code)return true;
  try{await navigator.clipboard.writeText(code);c.toast?.('存证编号已复制：'+code);}
  catch{c.showDialog?.('复制存证编号',`<label>存证编号<input readonly value="${h(code)}"></label>`);}
  return true;
 }
 if(a.dataset.action==='work-copy-prompt'){
  const text=activeWork?.installPrompt||document.querySelector('[data-work-install-prompt]')?.textContent||'';
  if(!text)return true;
  if(activeWork?.id)trackWork(activeWork.id,'copy_prompt');
  try{await navigator.clipboard.writeText(text);c.toast?.('安装提示词已复制，可直接粘贴使用');}
  catch{c.showDialog?.('复制安装提示词',`<textarea readonly rows="8">${h(text)}</textarea>`);}
  return true;
 }
 if(a.dataset.action==='work-track-link'){
  const workId=a.dataset.id||activeWork?.id,event=a.dataset.trackEvent;
  if(workId&&event)trackWork(workId,event);
  return true;
 }
 if(a.dataset.action==='work-lightbox'){
  const url=a.dataset.url,alt=a.dataset.alt||'作品效果图';
  if(url)c.showDialog?.('效果图预览',`<figure class="work-lightbox-figure"><img src="${h(url)}" alt="${h(alt)}"></figure>`);
  return true;
 }
 if(a.dataset.action==='work-to-publish'){
  if(!activeWork)return true;
  const code=activeWork.workCode||activeWork.id;
  await c.publish({
   title:`参考作品：${activeWork.title}（${code}）`.slice(0,80),
   description:`参考作品：${activeWork.title}\n存证编号：${code}\n核心效果：${activeWork.summary}\n\n我的具体定制需求：`
  });
  return true;
 }
 return false;
}
