import {pointPanel,mountPoints} from './points.js';
import {h,link,button,external,date} from '../modules/shared-ui.js';
import {routeUrl} from '../modules/router.js';
import {request} from '../modules/api-client.js';
import {clientId} from '../modules/client-id.js';
import {communityAvatar} from '../modules/community-avatar.js';
import {prepareCommunityImage} from '../modules/community-images.js';
import {findSchool,listSchools,renderSchoolBadge} from '../modules/school-badge.js';
import {workTypeName} from '../modules/work-categories.js';
import {renderWorkModelLogos} from '../modules/work-models-ui.js';
import {easyWriteTool,renderBuiltinToolExample} from '../modules/builtin-tools.js';
import {renderWorkThemeEntry} from '../modules/work-theme-entry.js';
import {listArticleBookmarks} from '../modules/article-bookmarks.js';
import {renderFriendRequestsPanel} from './users.js';
import {renderFriendControls} from './users.js';

const bannerPresets=[['emerald','翡翠'],['midnight','午夜'],['sunset','落日'],['ink','墨色'],['ocean','深海']];
const mediaPath=/^\/api\/public\/community\/media\/([A-Za-z0-9_-]{1,80})$/;
const mediaId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
const messageIcon='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>';
const rows=value=>Array.isArray(value)?value:[];
const count=value=>Math.max(0,Number(value)||0);
const tags=values=>rows(values).map(value=>'<span class="creator-tag">'+h(value)+'</span>').join('');

function validHttps(value){
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}
 catch{return null;}
}

function bannerTheme(value){
 return bannerPresets.find(([id])=>value==='preset:'+id)?.[0]||'emerald';
}

function banner(value,{preview=false}={}){
 const id=mediaPath.exec(value||'')?.[1];
 const src=id&&(preview?'/api/me/community/media/'+id:value);
 return `<div class="creator-banner" data-theme="${h(bannerTheme(value))}" aria-hidden="true">${src?`<img src="${h(src)}" alt="">`:''}</div>`;
}

function renderWorkCard(item,own=false){
 if(item.builtinTool===true&&item.id===easyWriteTool.id){
  return `<article class="creator-work-card" data-creator-work-id="${h(easyWriteTool.id)}">
   <a data-route href="${h(routeUrl({view:'work',id:easyWriteTool.id}))}" aria-label="查看介绍 ${h(easyWriteTool.title)}">
    <div class="creator-work-cover creator-tool-cover">${renderBuiltinToolExample(easyWriteTool)}</div>
    <div class="creator-work-copy">
     <h3>${h(easyWriteTool.title)}</h3>
     <p>${h(easyWriteTool.summary)}</p>
     <span class="primary-button creator-tool-cta">查看介绍</span>
     ${renderWorkModelLogos(easyWriteTool.usedModels)}
    </div>
   </a>
   ${own?'':''}
  </article>`;
 }
 const title=item.title||item.name||'公开作品';
 const image=item.coverImages?.[0];
 const src=mediaPath.test(image?.url||'')?image.url:validHttps(image?.url);
 return `<article class="creator-work-card" data-creator-work-id="${h(item.id)}"><a data-route href="${h(routeUrl({view:'work',id:item.workCode||item.id}))}">
  <div class="creator-work-cover">
   ${src?`<img src="${h(src)}" alt="${h(image.alt||'')}" loading="lazy" decoding="async">`:`<div class="creator-work-placeholder"><span>${h(workTypeName(item.type)||'AI 作品')}</span>${item.workCode?`<small>${h(item.workCode)}</small>`:''}</div>`}
  </div>
  <div class="creator-work-copy">
   <h3>${h(title)}</h3>${item.summary?`<p>${h(item.summary)}</p>`:''}
   <div class="creator-work-stats"><span>${h(count(item.usesCount))} 人用过</span><span><span aria-label="Star">★</span> ${h(count(item.starsCount))}</span>${item.hostedEligible?'<span class="creator-top-work">Top 10</span>':''}</div>
   ${renderWorkModelLogos(item.usedModels)}
  </div>
 </a></article>`;
}

function contentCard(item,kind){
 const target=kind!=='case'||item.detailAvailable!==false?{view:kind,id:item.id}:null;
 const title=item.title||item.name||'未命名',summary=item.summary||item.excerpt||item.description||item.problem||'';
 const inlineDetails=kind==='case'&&!target?[item.approach,item.outcome].filter(Boolean).map(text=>'<p>'+h(text)+'</p>').join(''):'';
 const caseMeta=kind==='case'?`<p class="works-hub-card-tags"><span class="works-hub-tag ${item.source==='platform_task'?'works-hub-tag-category':'works-hub-tag-type'}">${item.source==='platform_task'?'站内实单交付':'代表案例'}</span>${item.relatedWorkCode?`<span class="works-hub-tag work-code-mini">${h(item.relatedWorkCode)}</span>`:''}</p>`:'';
 const time=item.publishedAt||item.createdAt||item.updatedAt;
 return `<article class="creator-content-card">${caseMeta}<h3>${target?link(title,target):h(title)}</h3>${summary?`<p>${h(summary)}</p>`:''}${inlineDetails}${time?`<time>${h(date(time))}</time>`:''}</article>`;
}

function renderDemandRow(item){
 const title=item.title||'未命名任务',summary=item.description||item.summary||'';
 const status=item.status==='matching'?'匹配中':'已关闭';
 return `<article class="creator-content-card"><p class="works-hub-card-tags"><span class="works-hub-tag works-hub-tag-type">${h(status)}</span>${item.deadline?`<span class="works-hub-tag">${h(item.deadline)}</span>`:''}</p><h3>${link(title,{view:'task',id:item.id})}</h3>${summary?`<p>${h(summary)}</p>`:''}</article>`;
}

function renderFavoriteRow(item){
 const target=item.kind==='article'?{view:'article',id:item.id}:item.kind==='model'?{view:'model',id:item.id}:{view:'task',id:item.id};
 const label=item.kind==='article'?'资讯':item.kind==='model'?'模型':'任务';
 return `<article class="creator-content-card"><p class="works-hub-card-tags"><span class="works-hub-tag works-hub-tag-category">${h(label)}</span></p><h3>${link(item.title||item.id,target)}</h3></article>`;
}

const profileDataTabs=['published','accepted','favorites'];
function profilePanel(tab,items){
 const render=item=>{
  if(tab==='favorites')return renderFavoriteRow(item);
  return tab==='published'&&!item.buyerId?contentCard(item,'task'):renderDemandRow(item);
 };
 const empty={published:'还没有发布的任务。',accepted:'还没有接单的任务。',favorites:'还没有收藏内容。'};
 return items.length?'<div class="creator-content-grid">'+items.map(render).join('')+'</div>':'<p class="creator-empty">'+empty[tab]+'</p>';
}

function renderTabs(payload,own,{activeTab='works',ownData={}}={}){
 const {works,posts,tasks}=payload;
 const showMore=rows(works).length>0&&count(payload.creator.stats?.worksCount)>works.length;
 const uploadCount=rows(works).filter(item=>item.builtinTool!==true).length;
 const more=showMore?`<div class="creator-work-pagination">
  ${button('加载更多作品','creator-load-works',`data-page="2" data-page-size="${h(uploadCount)}"`,'secondary-button')}
  <p data-creator-work-status role="status"></p>
 </div>`:'';
 const worksHtml=rows(works).length?`<div class="creator-work-grid">${works.map(item=>renderWorkCard(item,own)).join('')}</div>${more}`:`<p class="creator-empty">${own?link('立即上架你的第一个 AI 作品',{view:'work-edit'},'text-button'):'还没有公开作品。'}</p>`;
 const postsHtml=rows(posts).length?`<div class="creator-content-grid">${posts.map(item=>contentCard(item,'post')).join('')}</div>`:'<p class="creator-empty">还没有公开帖子。</p>';
 const groups=[['works','作品',worksHtml],['posts','帖子',postsHtml]];
 if(own){
  const published=ownData.published?.length?ownData.published:rows(tasks);
  groups.push(['published','发布的任务',profilePanel('published',published)]);
  groups.push(['accepted','接单的任务',profilePanel('accepted',rows(ownData.accepted))]);
  groups.push(['favorites','收藏',profilePanel('favorites',rows(ownData.favorites))]);
 }else{
  groups.push(['tasks','发布的任务',rows(tasks).length?`<div class="creator-content-grid">${tasks.map(item=>contentCard(item,'task')).join('')}</div>`:'<p class="creator-empty">还没有公开任务。</p>']);
 }
 const selectedId=groups.some(([id])=>id===activeTab)?activeTab:'works';
 return `<div class="creator-tabs">
  <div class="creator-tablist" role="tablist" aria-label="个人主页内容">
   ${groups.map(([id,title])=>button(title,'creator-tab',`role="tab" id="creator-tab-${h(id)}" aria-controls="creator-${h(id)}" aria-selected="${id===selectedId}" tabindex="${id===selectedId?0:-1}"`,'creator-tab')).join('')}
  </div>
  ${groups.map(([id,,html])=>`<section class="creator-section" id="creator-${h(id)}" role="tabpanel" tabindex="0" aria-labelledby="creator-tab-${h(id)}"${ownData.profile&&profileDataTabs.includes(id)&&id!==selectedId?' data-profile-lazy="'+id+'"':''}${id===selectedId?'':' hidden'}>${html}</section>`).join('')}
 </div>`;
}

function followLabel(following){return following?'已关注':'+ 关注';}

const settingsIcon='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>';

function renderAdminLinks(user){
 if(!(user?.isAdmin===true&&!user.isDemo))return '';
 return (user.canAccessAdminConsole?link('站长控制台',{view:'admin-console'},'creator-menu-item'):'')+
  link('作品审核',{view:'work-admin'},'creator-menu-item')+
  (user.emailVerified?link('内容管理',{view:'editorial'},'creator-menu-item')+link('交易协调',{view:'trade-admin'},'creator-menu-item')+link('社区举报管理',{view:'community-admin'},'creator-menu-item'):'');
}

function renderProfileActions(p,own,following,fromWork,viewerState={},user=null){
 const attrs='data-id="'+h(p.id)+'"';
 if(own)return link('编辑资料',{view:'provider-edit'},'secondary-button creator-edit-btn')+
  `<details class="creator-settings-menu">
   <summary class="secondary-button creator-settings-btn" aria-label="设置与管理" title="设置与管理">${settingsIcon}</summary>
   <div class="creator-settings-popover" role="menu">
    ${link('账号与安全设置',{view:'profile',section:'settings'},'creator-menu-item')}
    ${link('上架作品',{view:'work-edit'},'creator-menu-item')}
    ${link('发布帖子',{view:'post-edit'},'creator-menu-item')}
    ${link('好友与关注',{view:'friends'},'creator-menu-item')}
    <button type="button" class="creator-menu-item" data-action="creator-copy" ${attrs}>复制主页链接</button>
    ${renderAdminLinks(user)}
    <button type="button" class="creator-menu-item creator-menu-danger" data-action="creator-logout">退出登录</button>
   </div>
  </details>`;
 return button(followLabel(following),'creator-follow',attrs+` data-following="${following}" aria-pressed="${following}"`,'primary-button creator-follow')+
  renderFriendControls({userId:p.id,userName:p.name||'',friendStatus:viewerState?.friendStatus||'none',friendRequestId:viewerState?.friendRequestId||null})+
  `<button type="button" class="secondary-button creator-message" data-action="creator-message" ${attrs} aria-label="私信" title="私信">${messageIcon}</button>`+
  link('约单',{view:'direct-help',target:p.id,...(fromWork?{work:fromWork}:{})},'secondary-button').replace('<a ','<a data-help="true" ');
}

export function renderCreatorProfileBody(payload,{viewerId,fromWork,tab='works',ownData={},user=null}={}){
 const p=payload.creator,own=p.id===viewerId,following=Boolean(payload.viewerState?.following);
 const handle=p.handle||p.id;
 const school=[findSchool(p.schoolId)?.name||p.schoolName,p.major].filter(Boolean).join(' · ');
 const labels=tags([...new Set([...rows(p.skills),...rows(p.domains)])].slice(0,8));
 const links=rows(p.links).flatMap(row=>{const url=validHttps(row?.url);return url?[external(url,row.label||'个人网站')]:[];}).join('');
 const bio=p.bio&&(p.bio.length>220||p.bio.split('\n').length>4?
  `<details class="creator-bio-details"><summary>个人简介</summary><p class="creator-bio">${h(p.bio)}</p></details>`:
  `<p class="creator-bio">${h(p.bio)}</p>`);
 return `<section class="creator-profile" data-creator-profile data-creator-id="${h(p.id)}">
  <header class="creator-profile-header">
   ${banner(p.bannerImageUrl)}
   <div class="creator-profile-summary">
    <div class="creator-profile-avatar">${communityAvatar({...p,name:p.name||'用户'})}${renderSchoolBadge(p,{size:'md',overlay:true})}</div>
    <div class="creator-profile-actions">${renderProfileActions(p,own,following,fromWork,payload.viewerState,user)}</div>
    <div class="creator-profile-intro">
     <h1>${h(p.name||'用户')}</h1>
     <p class="creator-handle">@${h(handle)}</p>
     ${p.company?`<p class="creator-company">${h(p.company)}</p>`:''}
     ${p.headline?`<p class="creator-headline">${h(p.headline)}</p>`:''}
     ${p.signature?`<p class="creator-signature">${h(p.signature)}</p>`:''}
     ${school?`<p class="creator-school">${h(school)}</p>`:''}
     ${labels?`<div class="creator-tags">${labels}</div>`:''}
     ${bio||''}${links?`<div class="creator-links">${links}</div>`:''}
     ${own&&!user?.isDemo?`<a class="pt-profile-link" data-route href="?view=profile&amp;section=points">
      <span>积分与兑换</span><strong>积分余额 ${h(ownData.balance ?? '—')}</strong></a>`:''}
     <div class="creator-social" aria-label="社交数据">
      <span><strong>${h(count(p.stats?.followingCount))}</strong> 关注</span>
      <span><strong data-creator-followers aria-live="polite">${h(count(p.stats?.followersCount))}</strong> 粉丝</span>
      <span><strong>${h(count(p.stats?.likesAndFavoritesCount))}</strong> 获赞与收藏</span>
     </div>
    </div>
   </div>
  </header>
  ${renderTabs(payload,own,{activeTab:tab,ownData})}
 </section>`;
}

function renderProfileSettings(user){
 const admin=renderAdminLinks(user);
 return `<section class="creator-editor creator-settings-page">
  <header>
   <p class="creator-eyebrow">账号与安全</p>
   <h1>账号与设置</h1>
  </header>
  <div class="creator-settings-group">
   <h2>个人资料与账号安全</h2>
   <p class="muted">${h(user.name||'用户')} · ${h(user.isDemo?'体验账号':user.emailVerified?'电子邮箱已验证':'电子邮箱待验证')}</p>
   <div class="creator-profile-actions">
    ${button('编辑账号与修改密码','creator-account-modal','','primary-button')}
    ${link('编辑个人主页资料',{view:'provider-edit'},'secondary-button')}
    ${link('返回个人主页',{view:'profile'},'secondary-button')}
    ${button('退出登录','creator-logout','','text-button')}
   </div>
  </div>
  ${admin?`<div class="creator-settings-group" id="profile-admin"><h2>管理后台</h2><div class="creator-settings-links">${admin}</div></div>`:''}
 </section>`;
}

// Each navigation owns one bootstrap read. The public creator view never registers a private loader.
const profileLoaders=new WeakMap();
function profileLoader(c,user,publicTasks,signal){
 const current=()=>!signal?.aborted&&c.user?.id===user.id;
 let bootstrap;
 return async tab=>{
  if(!current())return;
  bootstrap??=Promise.resolve(c.loadData?.(current)).catch(error=>{bootstrap=null;throw error;});
  await bootstrap;
  if(!current())return;
  const state=c.getState?.(),demands=state?.data?.demands||[];
  if(tab==='published'){
   const published=demands.filter(item=>item.buyerId===user.id);
   return published.length?published:rows(publicTasks);
  }
  if(tab==='accepted')return c.getAcceptedDemands?.()||[];
  const tasks=[...(state?.favorites||[])].map(id=>({kind:'task',id,title:demands.find(item=>item.id===id)?.title||id}));
  const models=(c.favoritesList?.('model')||[]).map(id=>({kind:'model',id,title:id}));
  const articles=await listArticleBookmarks(user,{all:false,signal});
  if(!current())return;
  if(articles.readFailed&&!tasks.length&&!models.length)throw Error('收藏读取失败');
  return [...tasks,...articles.ids.map(id=>({kind:'article',id,title:id})),...models];
 };
}

export async function renderUnifiedProfile(route,c){
 const user=c.user,signal=c.abort?.signal;
 if(!user)return '<section class="rd-empty"><h1>请先登录</h1>'+link('返回首页',{view:'learn'},'secondary-button')+'</section>';
 if(route.section==='settings')return renderProfileSettings(user);
 if(route.section==='points')return pointPanel(await c.get('/api/me/points',{page:route.page||1}));
 const tab=route.tab||route.section||'works';
 try{
  const payload=await c.get('/api/public/creators/'+encodeURIComponent(user.id));
  const ownData={profile:true};
  const load=profileLoader(c,user,payload.tasks,signal);
  if(signal)profileLoaders.set(signal,load);
  if(!user.isDemo)ownData.balance=await c.get('/api/me/points',{summary:'1'}).then(data=>data.balance).catch(()=>null);
  if(profileDataTabs.includes(tab))ownData[tab]=await load(tab);
  return renderCreatorProfileBody(payload,{viewerId:user.id,fromWork:route.fromWork,tab,ownData,user});
 }catch(error){
  if(error.name==='AbortError')throw error;
  return '<section class="rd-empty" role="status"><h1>个人主页读取失败</h1>'+link('账号与设置',{view:'profile',section:'settings'},'secondary-button')+button('重新读取','retry','','text-button')+'</section>';
 }
}

export async function renderCreatorProfile(route,c){
 const id=route.id||c.user?.id;
 if(!id)return '<section class="rd-empty"><h1>个人主页地址缺少用户编号</h1>'+link('返回社区',{view:'community'},'secondary-button')+'</section>';
 try{
  const payload=await c.get('/api/public/creators/'+encodeURIComponent(id));
  const ownData={};
  if(payload.creator.id===c.user?.id&&!c.user.isDemo)ownData.balance=await c.get('/api/me/points',{summary:'1'}).then(data=>data.balance).catch(()=>null);
  return renderCreatorProfileBody(payload,{viewerId:c.user?.id,fromWork:route.fromWork,tab:route.tab||'works',user:c.user,ownData});
 }
 catch(error){if(error.name==='AbortError')throw error;return '<section class="rd-empty" role="status"><h1>'+(error.status===404?'个人主页暂不可用':'个人主页读取失败')+'</h1>'+link('返回社区',{view:'community'},'secondary-button')+(error.status===404?'':button('重新读取','retry','','text-button'))+'</section>';}
}
function renderBannerEditor(value){
 return `<fieldset class="creator-banner-editor">
  <legend>顶部背景图</legend>
  <div data-creator-banner-preview>${banner(value,{preview:true})}</div>
  <div class="creator-banner-presets">
   ${bannerPresets.map(([id,name])=>`<label class="creator-preset">
    <input type="radio" name="creatorBannerPreset" value="preset:${h(id)}"${value==='preset:'+id?' checked':''}>
    <span class="creator-swatch" data-theme="${h(id)}"></span><span>${h(name)}</span>
   </label>`).join('')}
  </div>
  <input type="hidden" name="bannerImageUrl" value="${h(value||'')}">
  <div class="creator-banner-drop" data-creator-banner-drop>
   <button type="button" class="secondary-button" data-creator-banner-select>上传背景图</button>
   <input type="file" data-creator-banner-file accept="image/jpeg,image/png,image/webp" hidden>
   <span>或拖入 JPEG、PNG、WebP 图片</span>
   <button type="button" class="text-button" data-creator-banner-clear${value?'':' disabled'}>清除背景图</button>
  </div>
  <p data-creator-banner-status role="status"></p>
 </fieldset>`;
}

const schoolGroups=[['985','985 高校'],['211','211 高校'],['香港高校','香港高校']];

function schoolOption(school,selected,{hidden=false}={}){
 return `<option value="${h(school.id)}"${selected?' selected':''}${hidden?' hidden':''}>${h(school.name)}</option>`;
}

function schoolOptions(selected,query=''){
 const needle=query.normalize('NFKC').trim().toLowerCase();
 const matches=listSchools().filter(school=>[school.name,school.shortName,school.abbr,school.pinyin,school.id]
  .some(term=>term.toLowerCase().includes(needle)));
 const chosen=findSchool(selected);
 const retained=chosen&&!matches.includes(chosen)?schoolOption(chosen,true,{hidden:true}):'';
 const groups=schoolGroups.map(([tier,label])=>{
  const options=matches.filter(school=>school.tier===tier).map(school=>schoolOption(school,school.id===selected)).join('');
  return options?`<optgroup label="${h(label)}">${options}</optgroup>`:'';
 }).join('');
 return {html:`<option value="" disabled${selected?'':' selected'}>请选择学校</option>${retained}${groups}`,count:matches.length};
}

function renderSchoolEditor(p){
 const school=findSchool(p.schoolId),id=school?.id||'';
 const legacy=!school&&(p.schoolId||p.schoolName);
 return `<fieldset class="creator-school-editor"${legacy?' data-creator-school-legacy':''}>
  <legend>教育背景</legend>
  <div class="creator-school-fields">
   <label>搜索高校<input type="search" data-creator-school-filter placeholder="校名、简称、英文缩写或拼音首字母" aria-controls="creator-school-id" aria-describedby="creator-school-results"></label>
   <label>学校<select id="creator-school-id" name="schoolId">${schoolOptions(id).html}</select></label>
  </div>
  <p id="creator-school-results" class="creator-school-note" role="status"></p>
  ${legacy?`<p class="creator-school-note" data-creator-school-legacy-note>${p.schoolName?`原学校为${h(p.schoolName)}，`:''}请重新选择学校。</p>`:''}
  <div class="creator-school-choice">
   <output class="creator-school-preview" for="creator-school-id" data-creator-school-preview${id?'':' hidden'}>
    <span data-creator-school-badge>${renderSchoolBadge({schoolId:id},{size:'lg',overlay:false})}</span>
    <span data-creator-school-selected>${h(school?.name||'')}</span>
   </output>
   <button type="button" class="text-button" data-creator-school-clear${id||legacy?'':' disabled'}>暂不选择学校</button>
  </div>
  <label>专业<input name="major" maxlength="60" value="${h(p.major||'')}" placeholder="例如：计算机科学 / 金融科技 / 工业设计"></label>
 </fieldset>`;
}

export function mountCreatorControls(root,c){
 if(root.querySelector('[data-point-center]'))return mountPoints(root,c.abort.signal);
 const list=root.querySelector('.creator-tablist');
 list?.addEventListener('keydown',event=>{
  const tabs=[...list.querySelectorAll('[role="tab"]')];
  const index=tabs.indexOf(event.target);
  const targets={ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1};
  if(index<0||!Object.hasOwn(targets,event.key))return;
  event.preventDefault();
  const tab=tabs[targets[event.key]];
  void activateTab(tab,c);
  tab.focus();
 });
 const form=root.querySelector('#creator-profile-form');
 if(form){mountBannerEditor(form,c);mountSchoolEditor(form);}
}

async function activateTab(active,c){
 const list=active.closest('.creator-tablist'),panels=list.parentElement;
 list.querySelectorAll('[role="tab"]').forEach(tab=>{
  const selected=tab===active;
  tab.tabIndex=selected?0:-1;
  tab.setAttribute('aria-selected',String(selected));
  panels.querySelector('#'+tab.getAttribute('aria-controls')).hidden=!selected;
 });
 const panel=panels.querySelector('#'+active.getAttribute('aria-controls'));
 const tab=panel.dataset?.profileLazy;
 const signal=c?.abort?.signal,load=profileLoaders.get(signal);
 if(!tab||!load||signal.aborted||panel.getAttribute('aria-busy')==='true')return;
 panel.setAttribute('aria-busy','true');
 panel.innerHTML='<p role="status">正在读取…</p>';
 try{
  const items=await load(tab);
  if(!items||signal.aborted||!panel.isConnected)return;
  panel.innerHTML=profilePanel(tab,items);
  delete panel.dataset.profileLazy;
 }catch{
  if(!signal.aborted&&panel.isConnected)panel.innerHTML='<p role="status">读取失败，请重新选择此标签重试。</p>';
 }finally{panel.removeAttribute('aria-busy');}
}

function mountBannerEditor(form,c){
 const input=form.elements.bannerImageUrl;
 const file=form.querySelector('[data-creator-banner-file]');
 const picker=form.querySelector('[data-creator-banner-select]');
 const clear=form.querySelector('[data-creator-banner-clear]');
 const drop=form.querySelector('[data-creator-banner-drop]');
 const preview=form.querySelector('[data-creator-banner-preview]');
 const status=form.querySelector('[data-creator-banner-status]');
 const presets=[...form.querySelectorAll('[name=creatorBannerPreset]')];
 const submit=form.querySelector('[type=submit]');
 function select(value){
  input.value=value;
  preview.innerHTML=banner(value,{preview:true});
  presets.forEach(preset=>{preset.checked=preset.value===value;});
  clear.disabled=!value;
 }
 async function upload(image){
  if(!image||submit.disabled)return;
  const actorId=c.user?.id;
  if(!actorId){c.creatorEditAuthenticate?.();return;}
  form.dataset.bannerUploading='true';
  submit.disabled=file.disabled=picker.disabled=clear.disabled=true;
  presets.forEach(preset=>{preset.disabled=true;});
  status.textContent='正在上传背景图…';
  try{
   const prepared=await prepareCommunityImage(image);
   const {image:uploaded}=await request('/api/me/community/media',{method:'POST',
    body:JSON.stringify({actorId,requestId:clientId(),...prepared,alt:'个人背景图'})});
   if(!mediaId(uploaded?.id))throw Error('未能读取上传结果，请重试');
   select('/api/public/community/media/'+uploaded.id);
   status.textContent='背景图已上传，保存后在主页展示。';
  }catch(error){
   status.textContent=error.message;
   if(error.status===401&&form.isConnected)c.creatorEditAuthenticate?.();
  }finally{
   delete form.dataset.bannerUploading;
   submit.disabled=file.disabled=picker.disabled=false;
   clear.disabled=!input.value;
   presets.forEach(preset=>{preset.disabled=false;});
   file.value='';
  }
 }
 picker.addEventListener('click',()=>file.click());
 file.addEventListener('change',()=>upload(file.files[0]));
 clear.addEventListener('click',()=>{select('');status.textContent='';});
 presets.forEach(preset=>preset.addEventListener('change',()=>{select(preset.value);status.textContent='';}));
 drop.addEventListener('dragover',event=>{
  if(!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();
  drop.classList.add('is-dragover');
 });
 drop.addEventListener('dragleave',event=>{if(!drop.contains(event.relatedTarget))drop.classList.remove('is-dragover');});
 drop.addEventListener('drop',event=>{
  event.preventDefault();
  drop.classList.remove('is-dragover');
  upload(event.dataTransfer.files[0]);
 });
}

function mountSchoolEditor(form){
 const select=form.elements.schoolId;
 const editor=select.closest('.creator-school-editor');
 const preview=editor.querySelector('[data-creator-school-preview]');
 const badge=editor.querySelector('[data-creator-school-badge]');
 const selected=editor.querySelector('[data-creator-school-selected]');
 const filter=editor.querySelector('[data-creator-school-filter]');
 const matches=editor.querySelector('#creator-school-results');
 const clear=editor.querySelector('[data-creator-school-clear]');
 const legacyNote=editor.querySelector('[data-creator-school-legacy-note]');
 function filterSchools(){
  const options=schoolOptions(select.value,filter.value);
  select.innerHTML=options.html;
  matches.textContent=options.count?'':'没有找到符合条件的学校。';
 }
 function showSelection(){
  editor.removeAttribute('data-creator-school-legacy');
  if(legacyNote)legacyNote.hidden=true;
  const school=findSchool(select.value);
  badge.innerHTML=renderSchoolBadge({schoolId:select.value},{size:'lg',overlay:false});
  selected.textContent=school?.name||'';
  preview.hidden=!school;
  clear.disabled=!school;
 }
 select.addEventListener('change',showSelection);
 filter.addEventListener('input',filterSchools);
 clear.addEventListener('click',()=>{
  select.value='';
  filter.value='';
  filterSchools();
  filter.focus();
  showSelection();
 });
}

function paintFollow(button,followers,following,total){
 button.dataset.following=String(following);
 button.setAttribute('aria-pressed',String(following));
 button.textContent=followLabel(following);
 followers.textContent=String(total);
}

async function loadCreatorWorks(control,c){
 if(control.disabled)return;
 const profile=control.closest('[data-creator-profile]');
 const grid=profile.querySelector('.creator-work-grid');
 const status=profile.querySelector('[data-creator-work-status]');
 const page=Number(control.dataset.page),pageSize=Number(control.dataset.pageSize);
 control.disabled=true;
 status.textContent='正在加载作品…';
 try{
  const {items,total}=await c.get('/api/public/works',{authorId:profile.dataset.creatorId,page,pageSize});
  if(!control.isConnected)return;
  const seen=new Set([...grid.children].map(card=>card.dataset.creatorWorkId));
  const incoming=items.filter(item=>{
   if(seen.has(item.id))return false;
   seen.add(item.id);
   return true;
  });
  grid.insertAdjacentHTML('beforeend',incoming.map(item=>renderWorkCard(item,profile.dataset.creatorId===c.user?.id&&!c.user?.isDemo)).join(''));
  control.dataset.page=String(page+1);
  control.hidden=page*pageSize>=total;
  status.textContent=incoming.length?`已加载 ${incoming.length} 件作品`:'';
  if(control.hidden&&incoming.length)grid.children[grid.children.length-incoming.length]?.querySelector('a')?.focus();
 }catch(error){
  if(error.name!=='AbortError'&&control.isConnected)status.textContent='作品加载失败，请重试。';
 }finally{control.disabled=false;}
}

async function toggleFollow(button,c){
 if(button.disabled)return;
 const id=button.dataset.id;
 if(!c.user){c.creatorAuthenticate(id,false,'follow');return;}
 const followers=button.closest('[data-creator-profile]').querySelector('[data-creator-followers]');
 const following=button.dataset.following==='true',total=count(followers.textContent);
 button.disabled=true;
 paintFollow(button,followers,!following,count(total+(following?-1:1)));
 try{
  const result=await request('/api/me/follows/'+encodeURIComponent(id),{method:following?'DELETE':'POST'});
  paintFollow(button,followers,result.following,count(result.followersCount));
 }catch(error){
  paintFollow(button,followers,following,total);
  if(button.isConnected){
   if(error.status===401)c.creatorAuthenticate(id,false,'follow');
   else c.toast(error.message,'error');
  }
 }finally{button.disabled=false;}
}


export async function renderCreatorEdit(route,c){
 const [{profile:p={}},casesRes]=await Promise.all([c.get('/api/me/creator-profile'),c.get('/api/me/creator-cases').catch(()=>({items:[]}))]);
 const cases=Array.isArray(casesRes?.items)?casesRes.items:[];
 const editCase=route.caseId?cases.find(item=>item.id===route.caseId):null;
 return '<section class="creator-editor"><header><p class="creator-eyebrow">个人 IP 主页</p><h1>编辑个人 IP 资料</h1></header>'+
  '<form id="creator-profile-form" class="portal-form">'+renderBannerEditor(p.bannerImageUrl)+
  '<label>一句话定位<input name="headline" maxlength="80" value="'+h(p?.headline||'')+'" placeholder="你擅长解决什么问题"></label>'+
  '<label>个人签名<input name="signature" maxlength="120" value="'+h(p.signature||'')+'" placeholder="写一句代表你 AI 态度的话"></label>'+
  renderSchoolEditor(p)+
  '<label>个人简介<textarea name="bio" maxlength="1000" rows="6">'+h(p?.bio||'')+'</textarea></label>'+
  '<label>技能标签<input name="skills" value="'+h(p?.skills?.join('，')||'')+'" placeholder="逗号分隔，最多 12 个"></label>'+
  '<label>擅长方向<input name="domains" value="'+h(p?.domains?.join('，')||'')+'" placeholder="逗号分隔，最多 8 个"></label>'+
  '<fieldset class="creator-editor-links"><legend>个人外链</legend>'+Array.from({length:4},(_,index)=>'<div><label>链接名称 '+(index+1)+'<input name="linkLabel'+index+'" maxlength="60" value="'+h(p?.links?.[index]?.label||'')+'"></label><label>HTTPS 地址<input name="linkUrl'+index+'" type="url" placeholder="https://" value="'+h(p?.links?.[index]?.url||'')+'"></label></div>').join('')+'</fieldset>'+
  '<p data-creator-save-status role="status"></p><div class="creator-profile-actions"><button class="primary-button" type="submit">保存个人 IP 资料</button>'+link('查看我的主页',{view:'creator'},'secondary-button')+'</div></form>'+
  '<section class="creator-cases-manager" aria-label="管理我的解决案例"><h2>管理我的解决案例</h2><p class="creator-cases-hint">可手动录入代表性实战案例，也会在站内完成任务且双方同意后自动沉淀展示。</p>'+
  '<form id="creator-case-form" class="portal-form" data-case-id="'+h(editCase?.id||'')+'">'+
  '<label>案例标题（≤100字）<input name="title" required maxlength="100" value="'+h(editCase?.title||'')+'" placeholder="例如：制造业质检报告自动抽取与异常归因"></label>'+
  '<label>遇到的问题（≤1500字）<textarea name="problem" required rows="3" maxlength="1500" placeholder="描述客户或业务原本面临的痛点">'+h(editCase?.problem||'')+'</textarea></label>'+
  '<label>解决思路与方案（≤1500字）<textarea name="approach" required rows="3" maxlength="1500" placeholder="说明技术选型、Prompt/Workflow 设计或工程实现">'+h(editCase?.approach||'')+'</textarea></label>'+
  '<label>最终效果与交付结果（≤1500字）<textarea name="outcome" required rows="2" maxlength="1500" placeholder="量化或定性说明落地效果">'+h(editCase?.outcome||'')+'</textarea></label>'+
  '<label>关联作品编号（可选，如 MJ:2612.00001）<input name="relatedWorkCode" maxlength="40" value="'+h(editCase?.relatedWorkCode||'')+'" placeholder="MJ:2612.00001"></label>'+
  '<p data-creator-case-status role="status"></p><div class="creator-profile-actions"><button class="primary-button" type="submit">'+(editCase?'保存案例修改':'新增解决案例')+'</button>'+(editCase?link('取消编辑',{view:'provider-edit'},'secondary-button'):'')+'</div></form>'+
  (cases.length?'<div class="creator-cases-list">'+cases.map(item=>'<article class="creator-content-card"><p class="works-hub-card-tags"><span class="works-hub-tag '+(item.source==='platform_task'?'works-hub-tag-category':'works-hub-tag-type')+'">'+(item.source==='platform_task'?'站内实单交付':'代表案例')+'</span>'+(item.relatedWorkCode?'<span class="works-hub-tag work-code-mini">'+h(item.relatedWorkCode)+'</span>':'')+'</p><h3>'+h(item.title)+'</h3><p>'+h(item.problem)+'</p><div class="creator-profile-actions">'+link('编辑',{view:'provider-edit',caseId:item.id},'secondary-button')+button('删除','creator-case-delete','data-id="'+h(item.id)+'"','text-button')+'</div></article>').join('')+'</div>':'<p class="creator-empty">暂未添加解决案例。</p>')+'</section></section>';
}
export async function openCreatorMessage(id,c,{help=false}={}){
 if(!c.user){c.creatorAuthenticate(id,help);return;}
 const body={targetUserId:id,...(help?{initialMessage:'你好，我看了你的个人主页，想向你求助一个问题，方便沟通一下吗？'}:{})};
 const {room}=await request('/api/me/direct-messages',{method:'POST',body:JSON.stringify(body)});
 await c.navigate({view:'rooms',room:room.id});
}
export async function handleCreatorAction(a,c){
 if(a.dataset.action==='creator-tab'){await activateTab(a,c);return true;}
 if(a.dataset.action==='creator-account-modal'){c.openAccountModal?.();return true;}
 if(a.dataset.action==='creator-logout'){c.logout?.();return true;}
 if(a.dataset.action==='creator-follow'){await toggleFollow(a,c);return true;}
 if(a.dataset.action==='creator-load-works'){await loadCreatorWorks(a,c);return true;}
 if(a.dataset.action==='creator-message'){if(a.disabled)return true;const help=a.dataset.help==='true';a.disabled=true;try{await openCreatorMessage(a.dataset.id,c,{help});}catch(error){if(error.status===401)c.creatorAuthenticate(a.dataset.id,help);else throw error;}finally{a.disabled=false;}return true;}
 if(a.dataset.action==='creator-copy'){
  const url=new URL(location.href);url.search='?view=creator&id='+encodeURIComponent(a.dataset.id);url.hash='';
  try{await navigator.clipboard.writeText(url.href);c.toast('主页链接已复制');}
  catch{c.showDialog('分享个人主页','<label>主页链接<input readonly value="'+h(url.href)+'"></label>');}
  return true;
 }
 if(a.dataset.action==='creator-case-delete'){
  const id=a.dataset.id;if(!id||a.disabled)return true;
  a.disabled=true;
  try{await request('/api/me/creator-cases/'+encodeURIComponent(id),{method:'DELETE'});c.toast('解决案例已删除');await c.navigate({view:'provider-edit'},{replace:true,force:true});}
  finally{a.disabled=false;}
  return true;
 }
 return false;
}
export async function handleCreatorSubmit(form,c){
 if(form.id==='creator-case-form'){
  const f=new FormData(form),id=form.dataset.caseId||'';
  const submit=form.querySelector('[type=submit]'),status=form.querySelector('[data-creator-case-status]');
  const body={title:f.get('title'),problem:f.get('problem'),approach:f.get('approach'),outcome:f.get('outcome'),relatedWorkCode:String(f.get('relatedWorkCode')||'').trim()||null};
  submit.disabled=true;
  try{
   await request('/api/me/creator-cases'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:JSON.stringify(body)});
   c.toast(id?'解决案例已更新':'解决案例已添加');
   await c.navigate({view:'provider-edit'},{replace:true,force:true});
  }catch(error){if(status)status.textContent=error.message;if(error.status===401)c.creatorEditAuthenticate?.();else c.toast(error.message,'error');}
  finally{submit.disabled=false;}
  return true;
 }
 if(form.id!=='creator-profile-form')return false;
 if(form.dataset.bannerUploading||form.querySelector('[type=submit]').disabled)return true;
 const fields=new FormData(form),split=name=>String(fields.get(name)||'').split(/[,，、]/).map(value=>value.trim()).filter(Boolean);
 const body={headline:fields.get('headline'),bio:fields.get('bio'),skills:split('skills'),domains:split('domains'),links:[],
  major:fields.get('major'),signature:fields.get('signature'),bannerImageUrl:fields.get('bannerImageUrl')};
 if(!form.querySelector('[data-creator-school-legacy]'))body.schoolId=fields.get('schoolId')||'';
 for(let index=0;index<4;index++){const label=String(fields.get('linkLabel'+index)||'').trim(),url=String(fields.get('linkUrl'+index)||'').trim();if(label||url)body.links.push({label:label||'个人网站',url});}
 const submit=form.querySelector('[type=submit]'),status=form.querySelector('[data-creator-save-status]');submit.disabled=true;
 try{await request('/api/me/creator-profile',{method:'PUT',body:JSON.stringify(body)});status.textContent='个人 IP 资料已保存';c.toast('个人 IP 资料已保存');}
 catch(error){status.textContent=error.message;if(error.status===401)c.creatorEditAuthenticate?.();else throw error;}
 finally{submit.disabled=false;}
 return true;
}
