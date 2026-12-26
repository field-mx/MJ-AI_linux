import {mountWorkCard} from '../modules/work-card.js';
import {renderApplicationIntroduction,worksBackLink} from './applications.js';
import {easyWriteTool,renderBuiltinToolExample} from '../modules/builtin-tools.js';
import {workRoute,routeUrl} from '../modules/router.js';
import {renderWorkModelList,renderWorkModelLogos} from '../modules/work-models-ui.js';
import {creatorCardData, mountCreatorBio} from '../modules/work-creator.js';
import {mountWorkComments} from '../modules/work-comments.js';
import {mountWorkThemeRuntime} from '../modules/work-theme-runtime.js';
import {mountWorkStudio} from '../modules/work-studio-editor.js';
import {savedPageTheme} from '../modules/work-page-theme.js';
import {h,link,button,date} from '../modules/shared-ui.js';
import {communityAvatar} from '../modules/community-avatar.js';
import {renderSchoolBadge} from '../modules/school-badge.js';
import {request} from '../modules/api-client.js';
import {workCategoryName,workSubName,workTypeName} from '../modules/work-categories.js';
import {workCount,workCoverImages,workEmbedPath,workExternalEmbed,workHttps,workImageUrl,workLegacyMedia,workLocalSandbox,workUploadedDemo} from '../modules/work-public-media.js';

const statsFields=['views','demoClicks','promptCopies','downloadClicks'];
const ENTER_FULLSCREEN_PATH='M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3';
const EXIT_FULLSCREEN_PATH='M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3';

function renderProvenanceDrawer(work,code,versions){
 const list=Array.isArray(versions)?versions:[];
 return `<details class="work-meta-drawer work-provenance-drawer">
  <summary>作品信息与防抄袭存证 · ${h(code)}</summary>
  <div class="work-meta-drawer-body">
   <div class="work-detail-badges">
    <span class="work-code-badge" data-work-code-badge>存证编号 ${h(code)} · v${h(work.currentVersion||1)}</span>
    ${button('复制编号','work-copy-code',`data-code="${h(code)}"`,'text-button')}
    <span class="works-hub-tag works-hub-tag-category">${h(workCategoryName(work.category))}</span>
    <span class="works-hub-tag">${h(workSubName(work.category,work.subCategory))}</span>
    <span class="works-hub-tag works-hub-tag-type">${h(workTypeName(work.type))}</span>
    ${work.hostedEligible===true?`<span class="works-hub-tag work-hosted">${work.deploymentMode==='pinned'?'站长精选':work.runtimeStatus==='top10_hosted'?'Top 10 托管中':'Top 10 托管资格'}</span>`:''}
   </div>
   <div class="work-provenance-body">
    <p><strong>防抄袭存证记录：</strong>v${h(work.currentVersion||1)}</p>
    <p><strong>首次过审时间：</strong>${h(work.approvedAt?date(work.approvedAt):'暂未记录')}</p>
    <p><strong>当前 SHA-256 指纹：</strong><code class="work-hash">${h(work.fingerprint||'—')}</code></p>
    ${list.length?`<ul class="work-version-list">${list.slice().reverse().map(v=>`<li>
     <strong>v${h(v.version)}</strong> · <span>${h(date(v.publishedAt))}</span>
     ${v.changeNote?`<span class="work-version-note">${h(v.changeNote)}</span>`:''}
     <code class="work-hash">${h(v.fingerprint)}</code>
    </li>`).join('')}</ul>`:''}
   </div>
  </div>
 </details>`;
}

function authorSidebar(author,otherWorks,{code,following,viewerId,provenanceHtml=''}){
 if(!author?.id)return '';
 const name=author.name||'创作者';
 const identity=[author.schoolName,author.major].filter(Boolean).join(' · ');
 const attrs=`data-id="${h(author.id)}"`;
 const own=author.id===viewerId;
 const {banner,theme,bio,tags,links,works}=creatorCardData(author,otherWorks);
 const stats=author.stats||{};
 return `<aside class="work-detail-sidebar" data-theme-block="author_ip" aria-label="作品作者">
  <section class="work-author-card work-creator-card">
   <div class="author-banner" data-theme="${h(theme)}" aria-hidden="true">${banner?`<img src="${h(banner)}" alt="">`:''}</div>
   <div class="author-content">
    <div class="author-identity">
     <div class="author-avatar">${communityAvatar({...author,name})}${renderSchoolBadge(author,{size:'sm',overlay:true})}</div>
     <div class="author-name"><p class="author-role">应用创作者</p><h2>${h(name)}</h2></div>
    </div>
    ${identity?`<div class="author-school"><p>${h(identity)}</p></div>`:''}
    ${author.headline?`<p class="author-text">${h(author.headline)}</p>`:''}
    ${author.signature&&author.signature!==author.headline?`<p class="author-signature">${h(author.signature)}</p>`:''}
    ${bio||own?`<section class="author-about"><h3>个人介绍</h3>
     ${bio?`<p class="author-bio" id="work-bio">${h(bio)}</p><button type="button" data-bio-toggle aria-controls="work-bio" aria-expanded="false" hidden>展开全部</button>`
      :link('添加一段个人介绍',{view:'provider-edit'},'author-edit-bio')}
    </section>`:''}
    ${tags.length?`<ul class="author-tags" aria-label="技能与方向">${tags.map(tag=>`<li>${h(tag)}</li>`).join('')}</ul>`:''}
    ${links.length?`<ul class="author-links" aria-label="公开外链">${links.map(({url,label})=>`<li>${publicExternalLink(url,label,{className:'author-external'})}</li>`).join('')}</ul>`:''}
    <dl class="author-stats">
     <div><dt>关注</dt><dd>${h(workCount(stats.followingCount))}</dd></div>
     <div><dt>粉丝</dt><dd data-work-followers aria-live="polite">${h(workCount(stats.followersCount))}</dd></div>
     <div><dt>获赞与收藏</dt><dd>${h(workCount(stats.likesAndFavoritesCount))}</dd></div>
     <div><dt>作品</dt><dd>${h(workCount(stats.worksCount))}</dd></div>
    </dl>
    ${own?'':`<div class="author-actions">
     ${button(following?'已关注':'关注','work-toggle-follow',attrs+` aria-pressed="${h(following)}"`,'primary-button work-follow-button')}
     ${button('私信','creator-message',attrs)}
     ${link('约单',{view:'direct-help',target:author.id,work:code},'secondary-button')}
    </div>`}
    <div class="author-links author-home">${link('进入完整主页 →',{view:'creator',id:author.id})}</div>
   </div>
   ${works.length?`<section class="author-other-works">
    <h3>TA 的其他作品</h3>
    <ul>${works.map(item=>`<li>${link(item.title,{view:'work',id:item.workCode||item.id},'work-other-title')}<span>★ ${h(workCount(item.starsCount))}</span></li>`).join('')}</ul>
   </section>`:''}
  </section>
  ${provenanceHtml}
 </aside>`;
}

function publicExternalLink(url,label,{className='secondary-button',event=''}={}){
 return url?`<a class="${h(className)}" href="${h(url)}" target="_blank" rel="noopener noreferrer"${event?` data-action="work-track-link" data-track-event="${h(event)}"`:''}>${h(label)}</a>`:'';
}

function renderPrimaryMedia(work){
 const upload=workUploadedDemo(work);
 if(upload){
  const html=upload.kind==='video'
   ?`<video class="work-detail-demo-media" controls muted playsinline preload="metadata" src="${h(upload.url)}" aria-label="作品演示视频" data-work-media></video>`
   :`<img class="work-detail-demo-media" src="${h(upload.url)}" alt="作品演示动图" data-work-media>`;
  return {kind:'upload',html};
 }
 const legacy=workLegacyMedia(work);
 if(legacy&&legacy.kind!=='link'){
  return {kind:'legacy',html:`<iframe class="work-detail-demo-media" src="${h(workEmbedPath(work,'media'))}" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" loading="lazy" title="${h(work.title)} 作品演示"></iframe>`};
 }
 const cover=workCoverImages(work)[0];
 if(cover){
  return {kind:'cover',html:`<button type="button" class="work-stage-cover-btn" data-action="work-lightbox" data-url="${h(cover.url)}" data-alt="${h(cover.alt||work.title)}"><img class="work-detail-demo-media" src="${h(cover.url)}" alt="${h(cover.alt||work.title)}" data-work-media></button>`};
 }
 return null;
}

function demoSection(work,{primaryMediaKind=null,open=false}={}){
 const upload=primaryMediaKind==='upload'?null:workUploadedDemo(work);
 const legacy=(upload||primaryMediaKind==='upload'||primaryMediaKind==='legacy')?null:workLegacyMedia(work);
 const allImages=workCoverImages(work);
 const images=primaryMediaKind==='cover'?allImages.slice(1):allImages;
 let media='';
 if(upload){
  media=upload.kind==='video'
   ?`<video class="work-detail-demo-media" controls muted playsinline preload="metadata" src="${h(upload.url)}" aria-label="作品演示视频" data-work-media></video>`
   :`<img class="work-detail-demo-media" src="${h(upload.url)}" alt="作品演示动图" data-work-media>`;
 }
 if(legacy&&legacy.kind!=='link'){
  media=`<iframe class="work-detail-demo-media" src="${h(workEmbedPath(work,'media'))}" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" loading="lazy" title="${h(work.title)} 作品演示"></iframe>`;
 }
 const tags=Array.isArray(work.tags)?work.tags:[];
 if(!media&&!legacy&&!images.length&&!tags.length)return '<div class="work-empty-theme" data-theme-block="demo_gallery"></div>';
 return `<details class="work-meta-drawer work-demo-drawer wt-theme-card" data-theme-block="demo_gallery"${open?' open':''}>
  <summary>${media||legacy||images.length?'作品演示与效果图':'案例标签'}</summary>
  <div class="work-meta-drawer-body work-demo-body">
   ${media}
   ${legacy?publicExternalLink(legacy.url,'新窗口观看演示 ↗',{className:'text-button'}):''}
   ${images.length?`<div class="work-gallery" aria-label="效果展示图">
    ${images.map((img,idx)=>`<figure class="work-gallery-item">
     <button type="button" class="work-gallery-btn" data-action="work-lightbox" data-url="${h(img.url)}" data-alt="${h(img.alt||work.title)}">
      <img src="${h(img.url)}" alt="${h(img.alt||`${work.title} 效果图 ${idx+1}`)}" loading="lazy" data-work-media>
     </button>
    </figure>`).join('')}
   </div>`:''}
   ${tags.length?`<div class="work-tags">${tags.map(t=>`<span class="works-hub-tag">${h(t)}</span>`).join('')}</div>`:''}
  </div>
 </details>`;
}

function sourceLinks(work,code){
 const repo=workHttps(work.repoUrl),download=workHttps(work.downloadUrl);
 const packageLink=work.packageFile?`<a class="secondary-button" href="/api/public/works/${h(encodeURIComponent(code))}/package">下载源码压缩包 (.zip)</a>`:'';
 return packageLink+publicExternalLink(repo,'访问 Git 开源仓库 ↗')+
  (repo===download?'':publicExternalLink(download,'下载 / 获取源码 ↗',{event:'download_click'}));
}

function installPrompt(work){
 return work.installPrompt?`<div class="work-skill-box" aria-label="一键安装提示词">
  <div class="work-skill-head"><h3>一键安装提示词 / 命令</h3>${button('一键复制安装提示词','work-copy-prompt','','primary-button')}</div>
  <pre class="work-prompt-code"><code data-work-install-prompt>${h(work.installPrompt)}</code></pre>
 </div>`:'';
}

function trialTarget(work,{preview=false}={}){
 const publicTrial=work.canTryOnPlatform===true;
 if(!publicTrial&&!preview)return null;
 // A private preview can only point to this work's own authenticated sandbox.
 const local=workLocalSandbox(preview&&!publicTrial&&work.packageFile?.id
  ?{...work,sandboxUrl:'/sandbox/works/'+work.id+'/index.html'}:work);
 if(local)return {frame:local,open:local};
 const embedded=publicTrial&&workExternalEmbed(work);
 return embedded?{frame:workEmbedPath(work,'tryout'),open:embedded}:null;
}

function accessActions(work,{denied=false}={}){
 const builtin=work.id===easyWriteTool.id;
 const rank=workCount(work.pointsRank??work.starRank);
 if(builtin||trialTarget(work)){
  const destination=builtin?easyWriteTool.url+'?from=intro':routeUrl(workRoute(work,'try'));
  return `<a class="primary-button" data-work-try ${builtin?'':'data-route '}href="${h(destination)}">进入在线体验 →</a>
   <span class="work-rank-badge" data-work-rank>${builtin?'内置应用':work.deploymentMode==='pinned'?'站长精选 · 支持平台直接体验':'Top 10 服务器直接运行'}</span>`;
 }
 if(rank&&(work.hostedEligible===false||rank>10)){
  const message=(work.pointsRank?'当前积分排名第 ':'当前 Star 排名第 ')+rank+' 名 · 暂未获得在线体验名额';
  return `<span data-work-rank role="status">${h(message)}</span>
   <button type="button" data-work-support data-action="work-toggle-star" class="secondary-button" aria-pressed="${work.viewerStarred===true}">${work.viewerStarred?'已打星支持':'打星支持'}</button>`;
 }
 if(denied)return '<span data-work-rank role="status">此案例暂未开放平台体验</span>';
 return rank?`<span class="work-rank-badge" data-work-rank>当前 Star 排名第 ${h(rank)} 名</span>`:'';
}

function introStage(work,{privatePreview,denied}){
 const builtin=work.id===easyWriteTool.id;
 const primaryMedia=builtin?{kind:'example',html:renderBuiltinToolExample(easyWriteTool)}:renderPrimaryMedia(work);
 const actions=privatePreview?'':accessActions(work,{denied});
 const html=`<div class="work-overview">
  ${renderWorkModelList(work.usedModels)}
  ${privatePreview?'':`<div class="work-stage-actions" data-work-access aria-live="polite">${actions}</div>`}
  ${primaryMedia?`<div class="work-stage-media">${primaryMedia.html}</div>`:''}
  ${installPrompt(work)}
 </div>`;
 return {html,primaryMediaKind:primaryMedia?.kind||null};
}

function tryoutSection(work,{frame,open}){
 return `<div class="work-direct-stage is-sandbox" data-work-tryout-stage>
   <div class="work-stage-corner-tools" role="group" aria-label="画布操作">
    ${renderWorkModelLogos(work.usedModels)}
    <button type="button" class="work-stage-icon-btn" data-action="work-fullscreen" aria-pressed="false" aria-label="全屏试用" title="全屏试用"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ENTER_FULLSCREEN_PATH}"/></svg><span>全屏试用</span></button>
    <a class="work-stage-icon-btn" href="${h(open)}" target="_blank" rel="noopener noreferrer" data-action="work-track-link" data-track-event="demo_click" aria-label="新窗口打开" title="新窗口打开"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5h5v5M19 5l-9 9M19 14v5H5V5h5"/></svg></a>
   </div>
   <div class="work-stage-scroll"><iframe class="work-sandbox-iframe" src="${h(frame)}" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" title="${h(work.title)}"></iframe></div>
  </div>`;
}

function sourceDrawerSection(sources,open){
 return `<details class="work-meta-drawer work-source-drawer wt-theme-card" data-theme-block="source_actions"${open&&sources?' open':''}>
  <summary>源码下载与同类定制招募</summary>
  <div class="work-meta-drawer-body work-source-body">
   ${sources?`<div class="work-app-links" aria-label="源码与压缩包">${sources}</div>`:''}
   ${button('去任务广场公开招募','work-to-publish','','secondary-button')}
  </div>
 </details>`;
}

const commentsSection='<section class="work-comments" data-work-comments aria-label="作品评论"></section>';

export function renderWorkDetailBody(payload,{viewerId,admin=false,mode,privatePreview=false,previewUrl=null}={}){
 const {work,author,versions,otherWorks}=payload;
 const code=work.workCode||work.id;
 const builtin=work.id===easyWriteTool.id;
 const starred=work.viewerStarred===true;
 const config=savedPageTheme(work.pageTheme);
 const own=Boolean(viewerId&&author?.id===viewerId&&(!builtin||payload.canConfigure===true));
 const preview=Boolean(viewerId&&(admin||work.authorId===viewerId||own));
 const trial=mode==='try'&&!privatePreview&&!builtin&&trialTarget(work,{preview});
 const provenance=builtin?'':renderProvenanceDrawer(work,code,versions);
 const sidebar=authorSidebar(author,otherWorks,{code,following:(author?.viewerState||payload.viewerState)?.following===true,viewerId,provenanceHtml:provenance})||
  `<aside class="work-detail-sidebar${provenance?'':' work-empty-theme'}" data-theme-block="author_ip">${provenance}</aside>`;
 const external=publicExternalLink(workHttps(work.demoUrl),'外部在线体验 ↗',{event:'demo_click'});
 const sources=external+sourceLinks(work,code);
 const stage=introStage(work,{privatePreview,denied:mode==='try'&&!trial});
 const back=worksBackLink(trial?routeUrl(workRoute(work)):null);
 const comments=privatePreview?'':commentsSection;
 return `<div class="work-studio-host"${own?' data-studio-owner':''}${privatePreview?' data-studio-private':''}><div class="work-theme-surface"${config?` data-work-theme-config="${h(JSON.stringify(config))}"`:''}${previewUrl?` data-work-theme-preview="${h(previewUrl)}"`:''}><article class="work-detail work-detail-layout work-theme-grid" data-work-detail data-work-id="${h(work.id)}" data-work-code="${h(code)}" data-work-mode="${trial?'try':'intro'}"${builtin?' data-builtin-intro="easywrite"':''}>
   <div class="work-head-bar" data-work-toolbar>
     ${back}
     ${privatePreview||builtin?'':`<div class="work-detail-metrics">
      <button type="button" class="work-star-button${starred?' is-active':''}" data-action="work-toggle-star" aria-pressed="${starred}">★ <span data-work-star-label>${starred?'已打星':'Star'}</span> <strong data-work-stars>${h(workCount(work.starsCount))}</strong></button>
      ${Number.isFinite(work.points)?`<span class="work-uses-metric"><strong data-work-points>${h(workCount(work.points))}</strong> 积分</span>`:''}
      <span class="work-uses-metric">使用人数 <strong data-work-uses aria-live="polite">${h(workCount(work.usesCount))}</strong></span>
     </div>`}
   </div>
   ${sidebar}
   <section class="work-detail-main" data-theme-block="app_stage">
    <div data-work-card>
     <div class="work-direct-stage is-static" data-work-intro tabindex="-1"${trial?' hidden':''}>
      <header class="work-detail-head" data-theme-block="hero_header">
       <h1>${h(work.title)}</h1>
       <p class="work-detail-summary">${h(work.summary)}</p>
      </header>
      ${stage.html}
      ${demoSection(work,{primaryMediaKind:stage.primaryMediaKind,open:true})}
      ${work.description?`<details class="work-meta-drawer work-intro-drawer wt-theme-card" data-theme-block="intro_body" open><summary>详细介绍与适用场景</summary><div class="work-meta-drawer-body"><div class="work-description-body">${h(work.description)}</div></div></details>`:'<div class="work-empty-theme" data-theme-block="intro_body"></div>'}
      ${sourceDrawerSection(sources,true)}
     </div>
     <div data-work-trial tabindex="-1"${trial?'':' hidden'}>${trial?tryoutSection(work,trial):''}</div>
    </div>
    ${comments}
   </section>
 </article></div></div>`;
}

async function renderUnpublishedWork(id,c,viewerId){
 if(!viewerId)return null;
 const {items}=await c.get('/api/me/works');
 const own=items.find(work=>work.id===id||work.workCode===id);
 if(!own||own.authorId!==viewerId||own.status==='published')return null;
 const [profile,theme]=await Promise.all([
  c.get('/api/public/creators/'+encodeURIComponent(viewerId)),
  c.get('/api/me/works/'+encodeURIComponent(own.id)+'/page-theme')
 ]);
 const work={...own,pageTheme:theme.pageTheme,packageFile:null,demoVideo:null,coverImages:[],allowDemoEmbed:false};
 return renderWorkDetailBody({work,author:profile.creator,versions:own.versions},{viewerId,privatePreview:true,previewUrl:theme.previewUrl});
}

export async function renderWorkDetail(route,c){
 const id=String(route.id||'').trim();
 const viewerId=c.user?.isDemo?undefined:c.user?.id;
 const options={viewerId,admin:c.user?.isAdmin===true,mode:route.mode};
 if(id===easyWriteTool.id){
  let trial;
  try{trial=await c.get?.('/api/easywrite');}
  catch(error){if(error.name==='AbortError')throw error;}
  return renderWorkDetailBody({
   work:{...easyWriteTool,pageTheme:trial?.pageTheme,description:'在手写区写下一行公式，点击「识别公式」。核对结果后可复制 LaTeX，或下载裁去空白边缘的 PNG。'},
   author:trial?.author,canConfigure:trial?.canConfigure
  },options);
 }
 if(!id)return `<section class="rd-empty"><h1>缺少作品编号</h1>${link('返回应用案例',{view:'works'},'secondary-button')}</section>`;
 try{
  if(id.startsWith('app-')){
   const {item}=await c.get('/api/public/applications/'+encodeURIComponent(id));
   return renderApplicationIntroduction(item);
  }
  if(route.draft==='1'){
   const preview=await renderUnpublishedWork(id,c,viewerId);
   if(preview)return preview;
   if(!viewerId)return `<section class="rd-empty" role="status"><h1>作品不存在或尚未公开</h1>${link('返回应用案例',{view:'works'},'secondary-button')}</section>`;
  }
  const payload=await c.get('/api/public/works/'+encodeURIComponent(id));
  if(payload.author?.id&&!payload.author.viewerState){
   try{
    const profile=await c.get('/api/public/creators/'+encodeURIComponent(payload.author.id));
    return renderWorkDetailBody({...payload,author:{...payload.author,signature:profile.creator?.signature},viewerState:profile.viewerState},options);
   }catch(error){if(error.name==='AbortError')throw error;}
  }
  return renderWorkDetailBody(payload,options);
 }catch(error){
  if(error.name==='AbortError')throw error;
  return `<section class="rd-empty" role="status"><h1>${error.status===404?'作品不存在或尚未公开':'作品详情读取失败'}</h1>${link('返回应用案例',{view:'works'},'secondary-button')}</section>`;
 }
}

async function trackWork(root,event,{updateCounter=true}={}){
 if(root.dataset.workId===easyWriteTool.id||root.closest('[data-studio-private]'))return;
 try{
  const {stats,points,usesCount}=await request('/api/public/works/'+encodeURIComponent(root.dataset.workId)+'/track',{method:'POST',body:JSON.stringify({event})});
  const score=root.querySelector('[data-work-points]');
  if(score&&Number.isFinite(points))score.textContent=String(points);
  const counter=root.querySelector('[data-work-uses]');
  if(updateCounter&&counter&&stats)counter.textContent=String(Math.max(workCount(counter.textContent),usesCount??statsFields.reduce((sum,field)=>sum+workCount(stats[field]),0)));
 }catch{}
}

// Keep the iframe mounted so changing modes never resets the creator's app.
const stageControls=new WeakMap();
export function mountWorkFullscreen(stage,signal){
 const button=stage.querySelector('[data-action="work-fullscreen"]');
 const html=document.documentElement;
 let origin=null,pending=false;
 function update(active){
  const label=active?'退出全屏':'全屏试用';
  button.title=label;
  button.setAttribute('aria-label',label);
  button.setAttribute('aria-pressed',String(active));
  button.querySelector('span').textContent=label;
  button.querySelector('path').setAttribute('d',active?EXIT_FULLSCREEN_PATH:ENTER_FULLSCREEN_PATH);
  html.classList.toggle('work-stage-open',active);
 }
 function reset(restore=true){
  if(!origin)return;
  const previous=origin;
  origin=null;
  stage.classList.remove('is-pseudo-fullscreen');
  update(false);
  if(restore&&stage.isConnected){
   button.focus({preventScroll:true});
   window.scrollTo(previous);
  }
 }
 async function toggle(){
  if(pending)return;
  if(document.fullscreenElement===stage)return document.exitFullscreen();
  if(origin)return reset();
  origin={left:globalThis.scrollX,top:globalThis.scrollY,behavior:'instant'};
  if(document.fullscreenEnabled&&stage.requestFullscreen){
   pending=true;
   try{
    await stage.requestFullscreen();
    return;
   }catch{
    // Some WebViews advertise fullscreen support but reject the request.
   }finally{pending=false;}
  }
  if(!origin||!stage.isConnected)return;
  stage.classList.add('is-pseudo-fullscreen');
  update(true);
  button.focus({preventScroll:true});
 }
 stageControls.set(stage,toggle);
 document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement===stage)update(true);
  else if(!stage.classList.contains('is-pseudo-fullscreen'))reset();
 },{signal});
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  if(document.fullscreenElement===stage){
   void document.exitFullscreen().catch(()=>{});
  }else if(stage.classList.contains('is-pseudo-fullscreen')){
   event.preventDefault();
   reset();
  }
 },{signal});
 signal?.addEventListener('abort',()=>{
  stageControls.delete(stage);
  if(document.fullscreenElement===stage)void document.exitFullscreen().catch(()=>{});
  reset(false);
 },{once:true});
}

const mountedCards=new WeakMap();

function attachWorkCard(root,signal,{viewerId,admin,onModeChange,onCardReady}){
 const trial=root.querySelector('[data-work-trial]');
 if(!trial)return;
 const access=root.querySelector('[data-work-access]');
 const id=root.dataset.workId;
 const route={id:root.dataset.workCode};
 let fullscreen;
 function mountStage(){
  const stage=trial.querySelector('[data-work-tryout-stage]');
  if(!stage)return;
  fullscreen=new AbortController();
  mountWorkFullscreen(stage,fullscreen.signal);
 }
 function leave(){
  fullscreen?.abort();
  trial.replaceChildren();
 }
 mountStage();
 signal?.addEventListener('abort',leave,{once:true});
 const switchMode=mountWorkCard(root,{
  introUrl:routeUrl(workRoute(route)),trialUrl:routeUrl(workRoute(route,'try')),
  signal,onChange:onModeChange,leave,
  async prepare(){
   let payload;
   try{
    payload=await request('/api/public/works/'+encodeURIComponent(id),{signal});
   }catch(error){
    if(!signal?.aborted&&access){
     const status=access.querySelector('[data-work-rank]');
     if(status)status.textContent='暂时无法打开体验，请重试';
    }
    return null;
   }
   const {work,author}=payload;
   if(signal?.aborted||!root.isConnected||work?.id!==id)return null;
   const preview=Boolean(viewerId&&(admin||work.authorId===viewerId||author?.id===viewerId));
   const target=trialTarget(work,{preview});
   if(!target){
    if(access)access.innerHTML=accessActions(work,{denied:true});
    return null;
   }
   return ()=>{
    trial.innerHTML=tryoutSection(work,target);
    mountStage();
    void trackWork(root,'demo_click',{updateCounter:false});
   };
  }
 });
 mountedCards.set(root,switchMode);
 onCardReady?.(switchMode,[id,route.id]);
}

export function mountWorkDetail(container,signal,{setDockTheme,autoOpen,onOpenChange,...cardOptions}={}){
 const root=container.querySelector('[data-work-detail]');
 if(!root||signal?.aborted)return null;
 const surface=root.closest('.work-theme-surface');
 const config=surface.dataset.workThemeConfig ? JSON.parse(surface.dataset.workThemeConfig) : null;
 const host=surface.closest('.work-studio-host');
 const privateWork=host.hasAttribute('data-studio-private');
 const publishedImage=surface.dataset.workThemePreview;
 const runtime=mountWorkThemeRuntime(surface,{published:config,publishedImage,setDockTheme});
 const releaseBio=mountCreatorBio(root.querySelector('.work-creator-card'));
 const comments=root.querySelector('[data-work-comments]');
 const releaseComments=comments&&mountWorkComments(comments,root.dataset.workId);
 signal?.addEventListener('abort',()=>{releaseBio?.();releaseComments?.();},{once:true});
 void trackWork(root,'view');
 if(!privateWork&&root.querySelector('.work-sandbox-iframe'))void trackWork(root,'demo_click');
 root.addEventListener('error',event=>{
  if(event.target.matches?.('[data-work-media]'))(event.target.closest('.work-gallery-item')||event.target.closest('.work-stage-media')||event.target).hidden=true;
 },{signal,capture:true});
 if(!privateWork)attachWorkCard(root,signal,cardOptions);
 return mountWorkStudio({host,runtime,title:root.querySelector('h1').textContent,published:config,publishedImage,
  endpoint:root.dataset.workId===easyWriteTool.id?'/api/easywrite/page-theme':'/api/me/works/'+encodeURIComponent(root.dataset.workId)+'/page-theme',
  canEdit:host.hasAttribute('data-studio-owner'),privateWork,autoOpen,onOpenChange,signal});
}

async function toggleWorkReaction(control,root,c,kind){
 if(control.disabled)return;
 if(!c.user){c.workAuthenticate();return;}
 const star=kind==='star',active=control.getAttribute('aria-pressed')==='true';
 const path=star?'/api/me/works/'+encodeURIComponent(root.dataset.workId)+'/star':'/api/me/follows/'+encodeURIComponent(control.dataset.id);
 const controls=star?[...root.querySelectorAll('[data-action="work-toggle-star"]')]:[control];
 for(const item of controls)item.disabled=true;
 try{
  const result=await request(path,{method:active?'DELETE':'POST'});
  if(!root.isConnected)return;
  const selected=Boolean(star?result.starred:result.following);
  control.setAttribute('aria-pressed',String(selected));
  if(star){
   for(const item of controls){
    item.setAttribute('aria-pressed',String(selected));
    if(item.hasAttribute('data-work-support'))item.textContent=selected?'已打星支持':'打星支持';
    else{
     item.classList.toggle('is-active',selected);
     item.querySelector('[data-work-star-label]').textContent=selected?'已打星':'Star';
     item.querySelector('[data-work-stars]').textContent=String(workCount(result.starsCount));
    }
   }
   const {work}=await c.get('/api/public/works/'+encodeURIComponent(root.dataset.workId));
   if(!root.isConnected)return;
   const score=root.querySelector('[data-work-points]');
   if(score)score.textContent=String(workCount(work.points));
   const access=root.querySelector('[data-work-access]');
   if(access){
    access.innerHTML=accessActions(work);
    if(control.hasAttribute('data-work-support'))access.querySelector('button,a')?.focus({preventScroll:true});
    const badges=root.querySelector('.work-detail-badges');
    const old=badges?.querySelector('.work-hosted');
    if(!work.hostedEligible)old?.remove();
    else if(!old)badges?.insertAdjacentHTML('beforeend','<span class="works-hub-tag work-hosted">Top 10 托管资格</span>');
   }
   if(!work.canTryOnPlatform&&root.dataset.workMode==='try')await mountedCards.get(root)?.(false,{replace:true});
  }else{
   control.textContent=selected?'已关注':'关注';
   const followers=root.querySelector('[data-work-followers]');
   if(followers&&result.followersCount!==undefined)followers.textContent=String(workCount(result.followersCount));
  }
 }catch(error){
  if(root.isConnected){
   if(error.status===401)c.workAuthenticate();
   else c.toast?.(error.message,'error');
  }
 }finally{for(const item of controls)item.disabled=false;}
}

export async function handleWorkDetailAction(a,c){
 const root=a.closest('[data-work-detail]');
 if(!root)return false;
 switch(a.dataset.action){
  case 'work-toggle-star':await toggleWorkReaction(a,root,c,'star');return true;
  case 'work-toggle-follow':await toggleWorkReaction(a,root,c,'follow');return true;
  case 'work-copy-code':{
   const code=root.dataset.workCode;
   try{await navigator.clipboard.writeText(code);c.toast?.('存证编号已复制：'+code);}
   catch{c.showDialog?.('复制存证编号',`<label>存证编号<input readonly value="${h(code)}"></label>`);}
   return true;
  }
  case 'work-copy-prompt':{
   const text=root.querySelector('[data-work-install-prompt]')?.textContent||'';
   if(!text)return true;
   void trackWork(root,'copy_prompt');
   try{await navigator.clipboard.writeText(text);c.toast?.('安装提示词已复制，可直接粘贴使用');}
   catch{c.showDialog?.('复制安装提示词',`<textarea readonly rows="8">${h(text)}</textarea>`);}
   return true;
  }
  case 'work-track-link':void trackWork(root,a.dataset.trackEvent);return true;
  case 'work-lightbox':{
   const url=workImageUrl(a.dataset.url),alt=a.dataset.alt||'作品效果图';
   if(url)c.showDialog?.('效果图预览',`<figure class="work-lightbox-figure"><img src="${h(url)}" alt="${h(alt)}"></figure>`);
   return true;
  }
  case 'work-fullscreen':{
   const stage=a.closest('[data-work-tryout-stage]');
   try{await stageControls.get(stage)?.();}
   catch{c.toast?.('无法切换全屏','error');}
   return true;
  }
  case 'work-to-publish':{
   const code=root.dataset.workCode,title=root.querySelector('h1')?.textContent||'',summary=root.querySelector('.work-detail-summary')?.textContent||'';
   await c.publish({
    title:`参考作品：${title}（${code}）`.slice(0,80),
    description:`参考作品：${title}\n存证编号：${code}\n核心效果：${summary}\n\n我的具体定制需求：`
   });
   return true;
  }
  default:return false;
 }
}
