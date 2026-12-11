import {creatorIdentity} from '../modules/creator-link.js';
import {h,link} from '../modules/shared-ui.js';
import {routeUrl} from '../modules/router.js';
import {builtinTools,renderBuiltinToolExample} from '../modules/builtin-tools.js';
import {workCount,workCoverImages,workExternalEmbed,workHttps,workLocalSandbox,workUploadedDemo} from '../modules/work-public-media.js';
import {workCategories,workTypes,workSubcategories,isWorkCategory,isWorkSub,isWorkType,workCategoryName,workSubName,workTypeName,mapLegacyIndustryToCategory} from '../modules/work-categories.js';

const pill=(label,route,active,count)=>`<a data-route class="works-hub-pill${active?' is-active':''}" href="${h(routeUrl(route))}"${active?' aria-current="page"':''}>${h(label)}${Number.isFinite(count)?`<span class="works-hub-pill-count">${h(count)}</span>`:''}</a>`;

export function worksHubQuery(route={}){
 const category=isWorkCategory(route.category)?route.category:'';
 const sub=category&&isWorkSub(category,route.sub)?route.sub:'';
 const type=isWorkType(route.type)?route.type:'all';
 const q=String(route.q||'').trim();
 return {category,sub,type,q};
}

const summaryOf=item=>item.summary||item.practice?.summary||item.task||item.problem||item.outputExample||item.classificationNote||'';
const natureOf=item=>item.practice?.sourceName||item.sourceNature||item.source?.title||'';
const detailIndustry=item=>item.industryIds?.[0]||item.industryId||'';
const normalizeCode=q=>{const m=/^\s*mj\s*:?\s*(\d{4})\s*\.?\s*(\d{5})\s*$/i.exec(String(q||''));return m?`MJ:${m[1]}.${m[2]}`:null;};
const searchTextOf=(item,mapped)=>[item.id,item.workCode,item.title,summaryOf(item),natureOf(item),item.classificationNote,...(Array.isArray(item.tags)?item.tags:[]),workCategoryName(mapped.category),workSubName(mapped.category,mapped.sub),workTypeName(mapped.type)].filter(Boolean).join(' ').toLowerCase();

const workRoute=item=>({view:'work',id:item.workCode||item.id});

function workMetrics(item){
 return `<span class="works-metrics"><span>★ ${h(workCount(item.starsCount))}</span><span>使用人数 ${h(workCount(item.usesCount))}</span></span>`;
}

function showcaseMedia(item,context,index){
 const demo=workUploadedDemo(item);
 const cover=workCoverImages(item)[0];
 const cls=context==='banner'?'works-banner-media':'works-hub-card-cover';
 const poster=demo?.kind==='image'?{url:demo.url,alt:item.title}:cover;
 const image=poster?`<img class="${cls}" src="${h(poster.url)}" alt="${h(context==='banner'?'':poster.alt||'')}" loading="${context==='banner'&&index===0?'eager':'lazy'}" draggable="false" data-works-media>`:'';
 if(demo?.kind!=='video')return image;
 const autoplay=context==='banner'&&index===0?' autoplay':'';
 return image+`<video class="${cls}" src="${h(demo.url)}" muted loop playsinline${autoplay} preload="${context==='banner'?'metadata':'none'}"${cover?` poster="${h(cover.url)}"`:''} aria-hidden="true" data-works-media></video>`;
}

function capability(item,type){
 if(workLocalSandbox(item)||workExternalEmbed(item))return '沙箱在线试用';
 if(workHttps(item.demoUrl))return '在线体验';
 if(workHttps(item.repoUrl)||item.packageFile)return '可下载源码';
 if(type==='skill')return '一键 Skill';
 return '';
}

function worksHubBuiltinCard({item,category,sub,type}){
 return `<article class="works-hub-card is-builtin-tool" data-works-card data-builtin-tool="${h(item.id)}" data-works-category="${h(category)}" data-works-sub="${h(sub)}" data-works-type="${h(type)}">
  ${renderBuiltinToolExample(item)}
  <div class="works-hub-card-body">
   <p class="works-hub-card-tags"><span class="works-hub-tag works-hub-tag-category">${h(workCategoryName(category))}</span><span class="works-hub-tag">${h(workSubName(category,sub))}</span><span class="works-hub-tag works-hub-tag-type">${h(workTypeName(type))}</span></p>
   <h3>${h(item.title)}</h3>
   <p class="works-hub-card-summary">${h(item.summary)}</p>
   ${item.author?.id?`<div class="works-hub-card-author works-hub-tool-author">${creatorIdentity(item.author,{schoolBadge:true})}${item.author.schoolName?`<span>${h(item.author.schoolName)}</span>`:''}</div>`:''}
   <footer class="works-hub-card-footer"><a class="primary-button" href="${h(item.url)}">${h(item.cta)}</a></footer>
  </div>
 </article>`;
}

function worksHubCard(row){
 if(row.isBuiltinTool)return worksHubBuiltinCard(row);
 const {item,category,sub,type,isCreatorWork}=row,industry=detailIndustry(item),summary=summaryOf(item),nature=natureOf(item);
 const detail=isCreatorWork?workRoute(item):(industry?{view:'industry',id:industry,applicationId:item.id}:null);
 const author=item.author||item.authorUser;
 const title=item.title||'未命名应用资料';
 const media=isCreatorWork?showcaseMedia(item,'card'):'';
 const access=isCreatorWork?capability(item,type):'';
 return `<article class="works-hub-card${isCreatorWork?' is-creator-work':''}" data-works-card data-works-category="${h(category)}" data-works-sub="${h(sub)}" data-works-type="${h(type)}">
  ${isCreatorWork?`<a data-route class="works-hub-card-media" href="${h(routeUrl(detail))}" aria-label="${h(title)}" data-works-preview>${media||`<span aria-hidden="true">${h(workCategoryName(category))}</span>`}</a>`:''}
  <div class="works-hub-card-body">
   <p class="works-hub-card-tags">${item.workCode?`<span class="works-hub-tag work-code-mini">${h(item.workCode)}</span>`:''}<span class="works-hub-tag works-hub-tag-category">${h(workCategoryName(category))}</span><span class="works-hub-tag">${h(workSubName(category,sub))}</span><span class="works-hub-tag works-hub-tag-type">${h(workTypeName(type))}</span></p>
   <h3>${detail?link(title,detail,'works-hub-card-title'):h(title)}</h3>
   ${summary?`<p class="works-hub-card-summary">${h(summary)}</p>`:''}
   ${author?.id?`<p class="works-hub-card-author">${creatorIdentity(author)}</p>`:''}
   ${nature?`<p class="works-hub-card-nature">${h(nature)}</p>`:''}
   ${isCreatorWork?`<div class="works-hub-card-meta">${workMetrics(item)}${access?`<span class="works-hub-tag works-hub-capability">${h(access)}</span>`:''}</div>`:''}
   <footer class="works-hub-card-footer">${detail?link('查看详情',detail,'text-button'):''}${link('去任务广场招募同类开发',{view:'market',...(industry?{industry}:{})},'secondary-button')}</footer>
  </div>
 </article>`;
}

function bannerSlide(item,index){
 const video=workUploadedDemo(item)?.kind==='video';
 return `<article class="works-banner-slide" data-banner-slide="${h(index)}" aria-label="${h(index+1)} · ${h(item.title)}"${index?' inert':''}>
  ${showcaseMedia(item,'banner',index)}
  ${video?`<div class="works-banner-video-tools">
   <button type="button" data-banner-mute aria-pressed="false">取消静音</button>
   <button type="button" data-banner-play>暂停</button>
  </div>`:''}
  <div class="works-banner-copy">
   <div class="works-banner-labels"><span class="works-banner-rank">#${h(index+1)}</span><span>${h(workCategoryName(item.category))}</span></div>
   <h2>${h(item.title)}</h2>
   ${item.summary?`<p>${h(item.summary)}</p>`:''}
   <div class="works-banner-meta">${workMetrics(item)}${link('立即试用',workRoute(item),'primary-button works-banner-cta')}</div>
  </div>
 </article>`;
}

function topWork(item,index){
 const demo=workUploadedDemo(item);
 const image=demo?.kind==='image'?demo:workCoverImages(item)[0];
 return `<li class="works-top5-item${index?'':' is-active'}" data-top5-item="${h(index)}">
  <button type="button" class="works-top5-select" data-banner-select="${h(index)}" aria-pressed="${index===0}">
   <span class="works-top5-rank">${h(index+1)}</span>
   ${image?`<img src="${h(image.url)}" alt="" loading="lazy" data-works-media>`:''}
   <span class="works-top5-copy"><strong>${h(item.title)}</strong>${item.summary?`<span class="works-top5-summary">${h(item.summary)}</span>`:''}${workMetrics(item)}</span>
  </button>
  ${link('试用',workRoute(item),'works-top5-link')}
 </li>`;
}

function renderTopWorks(top5){
 if(!top5.length)return '';
 return `<section class="works-featured" data-works-featured>
  <div class="works-hero-banner" role="region" aria-label="热门 AI 应用轮播" data-works-banner>
   <div class="works-banner-track">${top5.map(bannerSlide).join('')}</div>
   ${top5.length>1?`<button type="button" class="works-banner-arrow is-prev" data-banner-step="-1" aria-label="上一个作品">‹</button>
    <button type="button" class="works-banner-arrow is-next" data-banner-step="1" aria-label="下一个作品">›</button>
    <div class="works-banner-dots" aria-label="选择热门作品">${top5.map((item,index)=>`<button type="button" data-banner-select="${h(index)}" aria-label="第 ${h(index+1)} 名 · ${h(item.title)}" aria-pressed="${index===0}"></button>`).join('')}</div>`:''}
  </div>
  <div class="works-top5-strip">
   <header><h2>Star 实时排行</h2><p>冲进 Top 10 解锁平台免费在线托管</p></header>
   <ol>${top5.map(topWork).join('')}</ol>
  </div>
 </section>`;
}

export function mountWorksHub(root,signal){
 const hub=root.querySelector('[data-works-hub]');
 if(!hub||signal?.aborted)return;
 const options={signal};
 hub.addEventListener('error',event=>{
  if(event.target.matches?.('[data-works-media]'))event.target.hidden=true;
 },{...options,capture:true});
 for(const preview of hub.querySelectorAll('[data-works-preview]:has(video)')){
  const video=preview.querySelector('video');
  preview.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')video.play().catch(()=>{});},options);
  preview.addEventListener('pointerleave',()=>video.pause(),options);
  preview.addEventListener('focus',()=>video.play().catch(()=>{}),options);
  preview.addEventListener('blur',()=>video.pause(),options);
 }
 signal?.addEventListener('abort',()=>hub.querySelectorAll('video').forEach(video=>video.pause()),{once:true});

 const featured=hub.querySelector('[data-works-featured]');
 if(!featured)return;
 const banner=featured.querySelector('[data-works-banner]');
 const track=banner.querySelector('.works-banner-track');
 const slides=[...track.children];
 const selectors=featured.querySelectorAll('[data-banner-select]');
 const ranks=featured.querySelectorAll('[data-top5-item]');
 let active=0,gesture=null;

 function showSlide(index){
  index=(index+slides.length)%slides.length;
  if(index===active)return;
  const previous=slides[active];
  previous.querySelector('video')?.pause();
  previous.inert=true;
  slides[index].inert=false;
  if(previous.contains(document.activeElement))featured.querySelector('.works-banner-dots [data-banner-select="'+index+'"]')?.focus();
  track.style.transform='translateX(-'+index*100+'%)';
  selectors.forEach(control=>control.setAttribute('aria-pressed',String(Number(control.dataset.bannerSelect)===index)));
  ranks.forEach((row,i)=>row.classList.toggle('is-active',i===index));
  active=index;
  const video=slides[active].querySelector('video');
  if(video){
   video.muted=true;
   const mute=slides[active].querySelector('[data-banner-mute]');
   mute.textContent='取消静音';
   mute.setAttribute('aria-pressed','false');
   video.play().catch(()=>{});
  }
 }

 for(const control of featured.querySelectorAll('button')){
  control.addEventListener('click',()=>{
   if(control.hasAttribute('data-banner-select'))showSlide(Number(control.dataset.bannerSelect));
   if(control.hasAttribute('data-banner-step'))showSlide(active+Number(control.dataset.bannerStep));
   const video=control.closest('[data-banner-slide]')?.querySelector('video');
   if(!video)return;
   if(control.hasAttribute('data-banner-mute')){
    video.muted=!video.muted;
    control.textContent=video.muted?'取消静音':'静音';
    control.setAttribute('aria-pressed',String(!video.muted));
   }
   if(control.hasAttribute('data-banner-play')){
    if(video.paused)video.play().catch(()=>{});
    else video.pause();
   }
  },options);
 }
 for(const slide of slides){
  const video=slide.querySelector('video');
  if(!video)continue;
  const play=slide.querySelector('[data-banner-play]');
  const update=()=>{play.textContent=video.paused?'播放':'暂停';};
  video.addEventListener('play',update,options);
  video.addEventListener('pause',update,options);
  update();
 }
 if(slides.length<2)return;
 banner.addEventListener('keydown',event=>{
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
  event.preventDefault();
  showSlide(active+(event.key==='ArrowLeft'?-1:1));
 },options);
 banner.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0||event.target.closest('a,button'))return;
  gesture={id:event.pointerId,x:event.clientX,y:event.clientY};
  banner.setPointerCapture(event.pointerId);
 },options);
 banner.addEventListener('pointerup',event=>{
  if(event.pointerId!==gesture?.id)return;
  const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
  gesture=null;
  if(Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.3)showSlide(active+(dx<0?1:-1));
 },options);
 banner.addEventListener('pointercancel',()=>{gesture=null;},options);
}

export function renderWorksHubCards(rows){
 if(!rows.length)return '<p class="works-hub-empty" role="status">当前筛选条件下暂无已收录的案例。</p>';
 return `<div class="works-hub-grid">${rows.map(worksHubCard).join('')}</div>`;
}

export async function renderWorksHub(route={},c={}){
 const query=worksHubQuery(route);
 let appItems=[],workItems=[],readFailure=false;
 const [worksRes,appsRes,leaderboardRes,easyWriteRes]=await Promise.allSettled([
  c.get('/api/public/works?pageSize=50'),
  c.get('/api/public/applications'),
  c.get('/api/public/works/leaderboard?limit=10'),
  c.get('/api/easywrite')
 ]);
 if(worksRes.status==='rejected'&&worksRes.reason?.name==='AbortError')throw worksRes.reason;
 if(appsRes.status==='rejected'&&appsRes.reason?.name==='AbortError')throw appsRes.reason;
 if(worksRes.status==='fulfilled'&&Array.isArray(worksRes.value?.items))workItems=worksRes.value.items;
 if(appsRes.status==='fulfilled'&&Array.isArray(appsRes.value?.items))appItems=appsRes.value.items;
 if(worksRes.status==='rejected'&&appsRes.status==='rejected')readFailure=true;
 const top5=leaderboardRes.status==='fulfilled'&&Array.isArray(leaderboardRes.value?.top5)?leaderboardRes.value.top5.slice(0,5):[];
 const workRows=workItems.map(item=>{
  const mapped={category:isWorkCategory(item.category)?item.category:'office',sub:isWorkSub(item.category,item.subCategory)?item.subCategory:(workSubcategories(item.category)[0]?.id||'doc'),type:isWorkType(item.type)&&item.type!=='all'?item.type:'case'};
  return {item,isCreatorWork:true,...mapped,searchText:searchTextOf(item,mapped)};
 });
 const appRows=appItems.map(item=>{const mapped=mapLegacyIndustryToCategory(item);return {item,isCreatorWork:false,...mapped,searchText:searchTextOf(item,mapped)};});
 const easyWriteAuthor=easyWriteRes.status==='fulfilled'?easyWriteRes.value?.author:null;
 const builtinRows=builtinTools.map(tool=>{
  const item=tool.id==='easywrite'&&easyWriteAuthor?{...tool,author:easyWriteAuthor}:tool;
  return {item,isBuiltinTool:true,category:item.category,sub:item.sub,type:item.type,searchText:searchTextOf(item,item)};
 });
 const rows=[...builtinRows,...workRows,...appRows];
 const codeQuery=normalizeCode(query.q);
 const searched=codeQuery
  ?rows.filter(row=>row.item.workCode===codeQuery||row.searchText.includes(query.q.toLowerCase()))
  :(query.q?rows.filter(row=>row.searchText.includes(query.q.toLowerCase())):rows);
 const categoryCounts=new Map(workCategories.map(category=>[category.id,0]));
 const typeCounts=new Map(workTypes.map(type=>[type.id,0]));
 for(const row of searched){
  categoryCounts.set(row.category,(categoryCounts.get(row.category)||0)+1);
  if((!query.category||row.category===query.category)&&(!query.sub||row.sub===query.sub))typeCounts.set(row.type,(typeCounts.get(row.type)||0)+1);
 }
 const visible=searched.filter(row=>(!query.category||row.category===query.category)&&(!query.sub||row.sub===query.sub)&&(query.type==='all'||row.type===query.type));
 const base={view:'works',...(query.q?{q:query.q}:{})};
 const withType={...base,...(query.type!=='all'?{type:query.type}:{})};
 const clearSearch={view:'works',...(query.category?{category:query.category}:{}),...(query.sub?{sub:query.sub}:{}),...(query.type!=='all'?{type:query.type}:{})};
 const categoryPills=[pill('全部',withType,!query.category,searched.length),...workCategories.map(category=>pill(category.name,{...withType,category:category.id},query.category===category.id,categoryCounts.get(category.id)||0))].join('');
 const subs=query.category?workSubcategories(query.category):[];
 const subPills=subs.length?[pill('全部',{...withType,category:query.category},!query.sub,searched.filter(row=>row.category===query.category).length),...subs.map(sub=>pill(sub.name,{...withType,category:query.category,sub:sub.id},query.sub===sub.id,searched.filter(row=>row.category===query.category&&row.sub===sub.id).length))].join(''):'';
 const typeBase={...base,...(query.category?{category:query.category}:{}),...(query.sub?{sub:query.sub}:{})};
 const typePills=workTypes.map(type=>pill(type.name,{...typeBase,type:type.id},query.type===type.id,type.id==='all'?searched.filter(row=>(!query.category||row.category===query.category)&&(!query.sub||row.sub===query.sub)).length:typeCounts.get(type.id)||0)).join('');
 const scope=[query.category?workCategoryName(query.category):'',query.sub?workSubName(query.category,query.sub):'',query.type!=='all'?workTypeName(query.type):''].filter(Boolean).join(' · ');
 return `<section class="works-hub" data-works-hub>
  <header class="works-hub-head">
   <div class="works-hub-head-copy"><h1>AI 应用案例</h1></div>
   <div class="works-hub-actions">${link('去任务广场公开招募',{view:'market'},'primary-button')}${link('上架我的 AI 作品',{view:'work-edit'},'secondary-button')}${c.user?link('我的作品',{view:'my-works'},'text-button'):''}</div>
  </header>
  ${renderTopWorks(top5)}
  <form id="works-hub-filters" class="works-hub-search" method="get" action="/">
   <input type="hidden" name="view" value="works">${query.category?`<input type="hidden" name="category" value="${h(query.category)}">`:''}${query.sub?`<input type="hidden" name="sub" value="${h(query.sub)}">`:''}${query.type!=='all'?`<input type="hidden" name="type" value="${h(query.type)}">`:''}
   <label class="works-hub-search-label" for="works-hub-q">搜索应用案例</label>
   <input id="works-hub-q" name="q" type="search" maxlength="100" autocomplete="off" value="${h(query.q)}" placeholder="搜索案例名称、场景或 MJ: 编号">
   <button type="submit" class="secondary-button">搜索</button>
   ${query.q?link('清除搜索',clearSearch,'text-button'):''}
  </form>
  <nav class="works-hub-categories" aria-label="AI 应用场景">${categoryPills}</nav>
  ${subPills?`<nav class="works-hub-subs" aria-label="${h(workCategoryName(query.category))}细分场景">${subPills}</nav>`:''}
  <nav class="works-hub-types" aria-label="作品类型">${typePills}</nav>
  <p class="works-hub-status" role="status">${readFailure?'本次读取未完成，请重新读取。':`${scope?scope+' · ':''}共 ${visible.length} 个案例`}</p>
  <div data-works-results>${readFailure?'<div class="works-hub-empty"><strong>应用案例暂时读取失败</strong><p>请稍后重新读取。</p><button type="button" class="secondary-button" data-action="retry">重新读取</button></div>':''}${visible.length||!readFailure?renderWorksHubCards(visible):''}</div>
 </section>`;
}
