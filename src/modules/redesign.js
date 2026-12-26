import {listArticleBookmarks,setArticleBookmark} from './article-bookmarks.js';
import {mountArticleReader} from './article-reader.js';
import {mobileReaderQuery} from './mobile-reader-shell.js';
import {communityKey,communityReturnRoute} from './community-data.js';
import {mountInfoFeed} from './info-feed-controls.js';
import {infoFeedRoute} from './info-feed-data.js';
import {mountLearnJourney} from './learn-journey-controls.js';
import {mobilePortalQuery,mountMobileHeader} from './mobile-header.js';
import {dockSearchRoute, mountGlobalDock} from './global-dock.js';
import {renderSchoolBadge} from './school-badge.js';
import {ownedEasyWrite, renderProfileThemeWorks} from './work-theme-entry.js';
import {renderLearn} from '../pages/learn.js';
import {mountTimelineControls} from './timeline-controls.js';
import {mountCompanyControls} from './company-controls.js';
import {mountDirectionControls} from './direction-controls.js';
import {mountApplicationControls} from './application-controls.js';
import {applicationSearchRoute,applicationSearchReturn} from './application-search-context.js';
import {createApplicationSearchState} from './application-search-state.js';
import {renderCommunity,renderPost} from '../pages/community.js';
import {mountCommunity} from './community-controls.js';
import {isComposeView,mountComposeFrame} from './compose-primitives.js';
import {createReplyDraftStore} from './community-reply-drafts.js';
import {captureReplyDraft,replyMayLeave,mountDiscussionPrivate,mountDiscussionBadge} from './community-discussion.js';
import {createCommunitySelectionStore,prepareCommunityQuestion,renderCommunitySelectionBanner,referencesFromContext} from './community-context.js';
import {createCommunityState} from './community-state.js';
import {createCommunityCardMotion} from './marker-card-motion.js';
import {mountCardReader,paintCardReader} from './card-reader.js';
import {createCommunityDraftStore} from './community-drafts.js';
import {sectionFor,routeTitle,renderSectionNavigation,sectionSlideDirection} from './section-navigation.js';
import {clientId} from './client-id.js';
import {easyWriteTool} from './builtin-tools.js';
import {parseRoute,routeUrl,isPublic} from './router.js';
import {request,queryPath,setReadOwner} from './api-client.js';
import {communityQuery} from './community-data.js';
import {loadInfoFeed} from './info-feed-data.js';
import {loadInfoRankings} from './info-ranking-preview.js';
import {readLocal,writeLocal,removeLocal} from './client-storage.js';
import {createDraftFromContext,validateTaskDraft,restoreTaskDraft,mergeLoginTaskDraft,removeDraftSource,draftSourceReferences} from './task-drafts.js';
import {h,link,button,empty,capabilityLabels} from './shared-ui.js';
import {renderInfo,renderArticle,renderIndustry} from '../pages/info.js';
import {mountNewsFeedControls} from './news-feed-controls.js';
import {rankingHasChanged,rankingVersion} from './ranking-version.js';
import {mergeJourneyContext,mergeJourneyContextPreservingNotes} from './journey-context.js';
import {runContentTransition} from './portal-interactions.js';
import {carryInfoRankingContext} from './info-ranking-context.js';
import {caseLoading} from './case-search-view.js';
import {renderWorksHub,mountWorksHub} from '../pages/works-hub.js';

// List sheets in cascade order, independent of route history and response order.
// Earlier legacy/reader rules precede the core's responsive overrides.
const css = {
  workspace: './styles/workspace.css?v=0.64.0',
  messenger: './styles/messenger.css?v=0.64.0',
  discussion: './styles/discussion.css?v=0.64.0',
  taskAuthoring: './styles/task-authoring.css?v=0.64.0',
  workBase: './styles/work-base.css?v=0.64.0',
  leaderboard: './styles/leaderboard.css?v=0.64.0',
  trades: './styles/trades.css?v=0.64.0',
  applications: './styles/applications.css?v=0.64.0',
  search: './styles/application-search.css?v=0.64.0',
  frames: './styles/work-theme-frames.css?v=0.64.0',
  auth: './styles/auth.css?v=0.64.0',
  postAuthoring: './styles/post-authoring.css?v=0.64.0',
  analysis: './styles/analysis-base.css?v=0.64.0',
  inbox: './styles/inbox.css?v=0.64.0',
  results: './styles/ranking-results.css?v=0.64.0',
  graph: './styles/agent-model-graph.css?v=0.64.0',
  admin: './styles/admin-console.css?v=0.64.0',
  creator: './styles/creator-profile.css?v=0.64.0',
  studio: './styles/work-studio.css?v=0.64.0',
  profile: './styles/profile-hub.css?v=0.64.0',
  workCreator: './styles/work-creator.css?v=0.64.0',
  comments: './styles/work-comments.css?v=0.64.0',
  users: './styles/users.css?v=0.64.0',
  compose: './styles/compose.css?v=0.64.0'
};
const cascade = Object.values(css);
const routeSheets = {
  rooms: [css.workspace, css.messenger, css.trades, css.workBase],
  profile: [css.workspace, css.profile, css.creator, css.studio, css.users],
  creator: [css.creator, css.studio, css.users],
  expert: [css.creator, css.studio, css.users],
  'provider-edit': [css.creator, css.workBase],
  case: [css.creator, css.workBase],
  work: [css.workBase, css.frames, css.studio, css.workCreator, css.comments],
  'work-edit': [css.workBase, css.workCreator, css.compose],
  'my-works': [css.workBase, css.workCreator, css.studio],
  'work-admin': [css.workBase],
  'direct-help': [css.workBase],
  'my-helps': [css.workBase],
  'admin-console': [css.admin],
  users: [css.users], friends: [css.users],
  orders: [css.trades], order: [css.trades], 'trade-admin': [css.trades],
  article: [css.discussion], post: [css.discussion],
  'community-notifications': [css.inbox, css.users, css.discussion],
  'my-replies': [css.discussion],
  'post-edit': [css.postAuthoring, css.compose],
  'my-posts': [css.postAuthoring],
  'community-admin': [css.postAuthoring, css.discussion],
  'community-report': [css.postAuthoring, css.discussion],
  publish: [css.taskAuthoring, css.compose],
  industry: [css.applications, css.workBase, css.workCreator],
  rankings: [css.analysis, css.leaderboard, css.results, css.graph],
  compare: [css.analysis], models: [css.analysis], model: [css.analysis],
  guide: [css.analysis], examples: [css.analysis],
  editorial: [css.applications]
};
export function routeStylePaths({view, mode}) {
  if (view === 'info' && mode === 'search') return [css.applications, css.search];
  return Object.hasOwn(routeSheets, view) ? routeSheets[view] : [];
}

const readyStyles = new Set();
const loadingStyles = new Map();
function loadStyle(path) {
  if (readyStyles.has(path)) return;
  if (loadingStyles.has(path)) return loadingStyles.get(path);
  const link = document.createElement('link');
  const rank = cascade.indexOf(path) - cascade.indexOf(css.auth);
  link.rel = 'stylesheet';
  link.href = path;
  link.dataset.routeStyle = String(rank);
  const pending = new Promise(resolve => {
    // A failed or stalled request must not strand the outlet. Remove it so
    // the next visit can retry, without a late stylesheet changing the page.
    function finish(loaded) {
      clearTimeout(timer);
      link.onload = link.onerror = null;
      loadingStyles.delete(path);
      if (loaded) readyStyles.add(path);
      else link.remove();
      resolve();
    }
    const timer = setTimeout(() => finish(false), 8000);
    link.onload = () => finish(true);
    link.onerror = () => finish(false);
  });
  loadingStyles.set(path, pending);
  const next = [...document.head.querySelectorAll('link[rel="stylesheet"]')]
    .find(sheet => Number(sheet.dataset.routeStyle || 0) > rank);
  document.head.insertBefore(link, next || null);
  return pending;
}
export const ensureRouteStyles = paths => Promise.all(paths.map(loadStyle));
export const ensureAuthStyles = () => ensureRouteStyles([css.auth]);

const moduleCache = new Map();
const loadedModules = new Map();
function lazy(specifier, loader) {
  if (!moduleCache.has(specifier)) {
    moduleCache.set(specifier, loader().then(mod => {
      loadedModules.set(specifier, mod);
      return mod;
    }));
  }
  return moduleCache.get(specifier);
}
const lazyAdminConsole = () => lazy('../pages/admin-console.js', () => import('../pages/admin-console.js'));
const lazyWorkDetail = () => lazy('../pages/work-detail.js', () => import('../pages/work-detail.js'));
const lazyWorkEditor = () => lazy('../pages/work-editor.js', () => import('../pages/work-editor.js'));
const lazyWorkAdmin = () => lazy('../pages/work-admin.js', () => import('../pages/work-admin.js'));
const lazyTrades = () => lazy('../pages/trades.js', () => import('../pages/trades.js'));
const lazyEditorial = () => lazy('../pages/editorial.js', () => import('../pages/editorial.js'));
const lazyCommunityAuthoringPage = () => lazy('../pages/community-authoring.js', () => import('../pages/community-authoring.js'));
const lazyCommunityAuthoringCtrl = () => lazy('./community-authoring.js', () => import('./community-authoring.js'));
const lazyDirectionEditor = () => lazy('../pages/direction-editor.js', () => import('../pages/direction-editor.js'));
const lazyCompare = () => lazy('../pages/compare.js', () => import('../pages/compare.js'));
const lazyRankingsPage = () => lazy('../pages/rankings.js', () => import('../pages/rankings.js'));
const lazyRankingControls = () => lazy('./ranking-controls.js', () => import('./ranking-controls.js'));
const lazyRankingCharts = () => lazy('./ranking-charts.js', () => import('./ranking-charts.js'));
const lazyRankingDetails = () => lazy('./ranking-point-details.js', () => import('./ranking-point-details.js'));
const lazyModels = () => lazy('../pages/models.js', () => import('../pages/models.js'));
const lazyPublish = () => lazy('../pages/publish.js', () => import('../pages/publish.js'));
const creatorControlViews = new Set(['profile','creator','expert','provider-edit']);
const lazyCreatorProfile = () => lazy('../pages/creator-profile.js', () => import('../pages/creator-profile.js'));
const lazyProviders = () => lazy('../pages/providers.js', () => import('../pages/providers.js'));
const lazyCaseEditor = () => lazy('../pages/case-editor.js', () => import('../pages/case-editor.js'));
const lazyUsers = () => lazy('../pages/users.js', () => import('../pages/users.js'));
const lazyGuide = () => lazy('../pages/guide.js', () => import('../pages/guide.js'));
const lazyExamples = () => lazy('../pages/examples.js', () => import('../pages/examples.js'));
const lazyDirectRequest = () => lazy('../pages/direct-request.js', () => import('../pages/direct-request.js'));
const lazyAppSearch = () => lazy('./application-search-controls.js', () => import('./application-search-controls.js'));
const lazyMarket = () => lazy('../pages/market.js', () => import('../pages/market.js'));
const lazyTaskMarketCtrl = () => lazy('./task-market-controls.js', () => import('./task-market-controls.js'));
const lazyCommunityDiscussionPage = () => lazy('../pages/community-discussion.js', () => import('../pages/community-discussion.js'));
const lazyPublicProfiles = () => lazy('./public-profile-controls.js', () => import('./public-profile-controls.js'));

export function createRedesign(bridge){
 const $=s=>document.querySelector(s);
 const readerViewport=window.matchMedia(mobileReaderQuery);
 const composeViewport=window.matchMedia(mobilePortalQuery);
 function syncComposeViewport(){
  if(composeViewport.matches&&isComposeView(c.route.view))document.body.dataset.mobileCompose='1';
  else delete document.body.dataset.mobileCompose;
 }
 function mountComposer(content,route){
  if(!isComposeView(route.view))return;
  mountComposeFrame(content,route.view,{
   signal:c.abort.signal,
   cancel:()=>navigate(route.view==='publish'?{view:'market',mode:'publish'}:{view:route.view==='work-edit'?'my-works':'community'})
  });
 }
 const readerView=route=>route.view==='post'||route.view==='article';
 const renderers={
  learn:renderLearn,
  works:renderWorksHub,
  work:(r,ctx)=>lazyWorkDetail().then(m=>m.renderWorkDetail(r,ctx)),
  'work-edit':(r,ctx)=>lazyWorkEditor().then(m=>m.renderWorkEditor(r,ctx)),
  'my-works':(r,ctx)=>lazyWorkEditor().then(m=>m.renderMyWorks(r,ctx)),
  'admin-console':(r,ctx)=>lazyAdminConsole().then(m=>m.renderAdminConsole(r,ctx)),
  'work-admin':(r,ctx)=>lazyWorkAdmin().then(m=>m.renderWorkAdmin(r,ctx)),
  'direct-help':(r,ctx)=>lazyDirectRequest().then(m=>m.renderDirectHelpForm(r,ctx)),
  'my-helps':(r,ctx)=>lazyDirectRequest().then(m=>m.renderMyHelps(r,ctx)),
  community:renderCommunity,
  post:renderPost,
  'my-replies':(r,ctx)=>lazyCommunityDiscussionPage().then(m=>m.renderMyReplies(r,ctx)),
  'community-notifications':(r,ctx)=>lazyCommunityDiscussionPage().then(m=>m.renderCommunityNotifications(r,ctx)),
  'post-edit':(r,ctx,freshPostId)=>lazyCommunityAuthoringPage().then(m=>m.renderPostEditor(r,ctx,freshPostId)),
  'my-posts':(r,ctx)=>lazyCommunityAuthoringPage().then(m=>m.renderMyPosts(r,ctx)),
  'community-report':(r,ctx)=>lazyCommunityAuthoringPage().then(m=>m.renderCommunityReport(r,ctx)),
  'community-admin':(r,ctx)=>lazyCommunityAuthoringPage().then(m=>m.renderCommunityAdmin(r,ctx)),
  users:(r,ctx)=>lazyUsers().then(m=>m.renderUsersPage(r,ctx)),
  friends:(r,ctx)=>lazyUsers().then(m=>m.renderFriendsHub(r,ctx)),
  orders:(r,ctx)=>lazyTrades().then(m=>m.renderTradeCentre(r,ctx)),
  order:(r,ctx)=>lazyTrades().then(m=>m.renderTradeWorkspace(r,ctx)),
  'trade-admin':(r,ctx)=>lazyTrades().then(m=>m.renderTradeAdmin(r,ctx)),
  info:renderInfo,
  article:renderArticle,
  industry:renderIndustry,
  rankings:(r,ctx)=>lazyRankingsPage().then(m=>m.renderRankings(r,ctx)),
  models:(r,ctx)=>lazyModels().then(m=>m.renderModels(r,ctx)),
  model:(r,ctx)=>lazyModels().then(m=>m.renderModel(r,ctx)),
  compare:(r,ctx)=>lazyCompare().then(m=>m.renderCompare(r,ctx)),
  market:(r,ctx)=>Promise.all([lazyMarket(),lazyTaskMarketCtrl()]).then(([m])=>m.renderMarket(r,ctx)),
  task:(r,ctx)=>lazyMarket().then(m=>m.renderTask(r,ctx)),
  publish:(r,ctx)=>lazyPublish().then(m=>m.renderPublish(r,ctx)),
  editorial:(r,ctx)=>lazyEditorial().then(m=>m.renderEditorial(r,ctx)),
  guide:(r,ctx)=>lazyGuide().then(m=>m.renderGuide(r,ctx)),
  examples:(r,ctx)=>lazyExamples().then(m=>m.renderExamples(r,ctx)),
  creator:(r,ctx)=>lazyCreatorProfile().then(m=>m.renderCreatorProfile(r,ctx)),
  expert:(r,ctx)=>lazyCreatorProfile().then(m=>m.renderCreatorProfile(r,ctx)),
  profile:(r,ctx)=>lazyCreatorProfile().then(m=>m.renderUnifiedProfile(r,ctx)),
  case:(r,ctx)=>lazyProviders().then(m=>m.renderCase(r,ctx)),
  'provider-edit':(r,ctx)=>lazyCreatorProfile().then(m=>m.renderCreatorEdit(r,ctx))
 };
 const c={user:bridge.getUser(),route:parseRoute(location.search),comparison:readLocal('mijie.compare.v1',[],true),draft:null,context:null,task:null,industry:null,dirty:false,sequence:0,abort:null};
 let pending=readLocal('mijie.pendingIntent.v1',null,true),leaveTarget=null,favoriteType='task',favoriteRender=0,ordersRoute={view:'orders'},rankingTimer=null,unmountRankings=null,unmountNews=null,unmountInfoFeed=null,unmountTimeline=null,unmountCompanies=null,unmountDirections=null,unmountApplications=null,unmountSearch=null,unmountTasks=null,unmountCommunity=null,unmountCommunityAuthor=null,unmountDiscussionPrivate=null,unmountPublicProfile=null;
 let profileBookmarksAbort=null,profileThemeAbort=null,workStudio=null,workCard=null;
 let renderedRoute=null,mobileHeader,globalDock,communityNavigation=0,cardReader=null,parkedCardReader=null,cardNavigation=0;
 const searchState=createApplicationSearchState();
 const communityState=createCommunityState();
 c.communityDrafts=createCommunityDraftStore();c.communityFormDrafts=new Map();c.replyDrafts=createReplyDraftStore();c.communitySelections=createCommunitySelectionStore();
 c.get=(path,query,options)=>request(query?queryPath(path,query):path,{...options,signal:c.abort?.signal});
 let warmTimer,warmTarget;
 const prefetch=(event)=>{
  const target=event.target.closest?.('#global-nav a[data-view],.info-stream-card[data-card-reader],.community-card[data-post-id],.section-tabs a[data-route]');
  if(!target||event.type==='pointerenter'&&target!==event.target||navigator.connection?.saveData)return;
  if(target===warmTarget&&warmTimer)return;
  clearTimeout(warmTimer);
  warmTarget=target;
  warmTimer=setTimeout(()=>{
   warmTimer=null;
   if(!target.isConnected)return;
   setReadOwner(bridge.getUser());
   const get=(path,query)=>request(query?queryPath(path,query):path);
   const {cardReader,postId}=target.dataset;
   if(cardReader){void get('/api/public/news/'+encodeURIComponent(cardReader)).catch(()=>{});return;}
   if(postId){void get('/api/public/community/posts/'+encodeURIComponent(postId)+'/discussion',{limit:12,threaded:'1'}).catch(()=>{});return;}
   const route=parseRoute(new URL(target.href,location.href).search);
   const requests={
    info:()=>[loadInfoFeed(route,get),loadInfoRankings(get)],
    learn:()=>[get('/api/public/timeline'),get('/api/public/landscape'),get('/api/public/companies',{scope:'global'})],
    community:()=>[get('/api/public/community/posts',communityQuery(route))],
    works:()=>[get('/api/public/works?pageSize=50'),get('/api/public/applications'),get('/api/public/works/leaderboard?limit=10'),request('/api/easywrite',{publicAuthorOnly:true})]
   };
   if(Object.hasOwn(requests,route.view))void Promise.allSettled(requests[route.view]());
  },100);
 };
 document.addEventListener('pointerenter',prefetch,{capture:true,passive:true});
 document.addEventListener('pointerdown',prefetch,{capture:true,passive:true});
 c.workAuthenticate=()=>{setPending({kind:'navigate',route:c.route});bridge.showAuth();};
 c.communityAuthenticate=(route,ownerId)=>{setPending({kind:'community-auth',route,ownerId});bridge.showAuth();};
 c.mobileReaderAuthenticate=(input,ownerId)=>{
  setPending({kind:'mobile-reader',input,ownerId});bridge.showAuth();
 };
 c.mobileReaderBack=route=>{
  if(history.state?.mobileReaderBack){history.back();return;}
  if(route.view==='post')return navigate(communityReturnRoute(route),{replace:true,resumeCommunity:true});
  const search=applicationSearchReturn(route);
  const target=search||(c.articleSnapshot?.selection?{view:'learn',section:'present'}:infoFeedRoute({}));
  return navigate(target,{replace:true,resumeSearch:Boolean(search)});
 };

 c.composeCommunityQuestion=composeCommunityQuestion;
 c.creatorAuthenticate=(id,help=false,action='message')=>{
  setPending(action==='follow'?{kind:'navigate',route:c.route}:{kind:'creator-message',id,help:Boolean(help)});
  bridge.showAuth();
 };
 c.creatorEditAuthenticate=()=>{setPending({kind:'navigate',route:{view:'provider-edit'}});bridge.showAuth();};
 c.navigate=navigate;c.publish=publish;c.toast=bridge.toast;c.storeDraft=storeDraft;c.showDialog=showDialog;
 c.getState=bridge.getState;c.getAcceptedDemands=bridge.getAcceptedDemands;c.loadData=bridge.loadData;
 c.openAccountModal=bridge.openAccountModal;c.logout=bridge.logout;
 c.favoritesList=kind=>readLocal(favKey(kind),[]);
 c.removeFavorite=(kind,id)=>favorite(kind,id,false);
 c.isFavorite=(kind,id)=>c.user&&readLocal(favKey(kind),[]).includes(id);
 const favKey=kind=>kind==='task'?`mijie.favorites.${c.user?.id}`:`mijie.${kind}Favorites.${c.user?.id}.v1`;
 function setPending(value){pending=value;value?writeLocal('mijie.pendingIntent.v1',value,true):removeLocal('mijie.pendingIntent.v1',true);}
 function requireLogin(intent,action){c.user=bridge.getUser();if(c.user)return action();setPending(intent);bridge.showAuth();return false;}
 function globalSearchScope(route){if(route.view==='market')return'tasks';if(route.view==='users')return'users';if(route.mode==='search'&&route.view==='info'||route.returnTo==='application-search')return'applications';if(['works','work','work-edit','my-works','industry'].includes(route.view))return'works';return ['community','post','post-edit','my-posts','my-replies','community-notifications','community-report','community-admin'].includes(route.view)?'community':route.view==='rankings'?'rankings':['models','model','compare'].includes(route.view)?'models':sectionFor(route)==='works'?'tasks':'news';}
 const globalSearchText=route=>route.view==='market'?(route.q??''):applicationSearchReturn(route)?.q??route.q??'';
 function showDialog(title,html){$('#rd-dialog').innerHTML=`<header><h2>${h(title)}</h2>${button('关闭','close-dialog','','text-button')}</header><div class="modal-body">${html}</div>`;if(!$('#rd-dialog').open)$('#rd-dialog').showModal();}
 function shell(){
  syncComposeViewport();
  c.user=bridge.getUser();setReadOwner(c.user);c.refreshDiscussionBadge?.();bridge.syncUnreadIndicator?.();document.body.classList.add('redesign-active');
  globalDock.update(c.user);
  document.querySelectorAll('#global-nav [data-view]').forEach(a=>{const active=a.dataset.view===sectionFor(c.route);a.classList.toggle('is-active',active);active?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');});
  const section=sectionFor(c.route);
  document.body.dataset.portalSection=section||'';
  document.documentElement.toggleAttribute('data-portal-section',Boolean(section));
  mobileHeader.setSection(section);
  const sectionNav=$('#section-navigation'),markup=renderSectionNavigation(c.route);
  if(sectionNav.innerHTML!==markup){
   const focusHref=sectionNav.contains(document.activeElement)?document.activeElement.getAttribute('href'):null;
   sectionNav.innerHTML=markup;
   if(focusHref)[...sectionNav.querySelectorAll('a')].find(link=>link.getAttribute('href')===focusHref)?.focus({preventScroll:true});
  }
  sectionNav.hidden=!markup;
  document.title=routeTitle(c.route)+' · 觅解 AI';
  const admin=$('#profile-admin');
  const canReviewWorks=c.route.view==='profile'&&c.user?.isAdmin===true&&!c.user.isDemo;
  const verified=String(Boolean(c.user?.emailVerified));
  const consoleAccess=c.user?.canAccessAdminConsole===true;
  if(canReviewWorks&&(admin?.dataset.emailVerified!==verified||Boolean(admin?.querySelector('[data-console-entry]'))!==consoleAccess)){
   admin?.remove();
   $('#profile-view .profile-hub-groups').insertAdjacentHTML('beforeend',`<section id="profile-admin" class="profile-panel profile-hub-group" aria-labelledby="profile-admin-heading" data-email-verified="${h(verified)}">
    <h2 id="profile-admin-heading">管理后台</h2>
    <div class="profile-hub-actions">
     ${consoleAccess?'<a class="profile-hub-pill profile-hub-primary" data-console-entry data-route href="?view=admin-console">站长控制台（数据 / API / 部署）</a>':''}
     <a class="profile-hub-pill" data-route href="?view=work-admin">作品审核</a>
     ${c.user.emailVerified?`<a class="profile-hub-pill" data-route href="?view=editorial">内容管理</a>
     <a class="profile-hub-pill" data-route href="?view=trade-admin">交易协调</a>
     <a class="profile-hub-pill" data-route href="?view=community-admin">社区举报管理</a>`:''}
    </div>
   </section>`);
  }else if(!canReviewWorks)admin?.remove();
  $('#search-scope').value=globalSearchScope(c.route);$('#site-search').value=globalSearchText(c.route);globalDock.syncSearchPlaceholder?.($('#search-scope').value);
  $('#comparison-bar').innerHTML=c.comparison.length?`<span>已选 ${c.comparison.length}/4 个模型</span>${button('去对比','compare-open',c.comparison.length<2?'disabled':'','primary-button')}${button('清空','compare-clear')}`:'';
  $('#comparison-bar').classList.toggle('is-hidden',!c.comparison.length||!['rankings','models','model','compare'].includes(c.route.view));
 }
 function storeDraft(){
  if(!c.draft)return false;
  c.draft.updatedAt=new Date().toISOString();
  if(c.user)c.draft.ownerId=c.user.id;
  const saved=writeLocal(c.user?`mijie.taskDrafts.${c.user.id}.v1`:'mijie.guestDraft.v1',c.draft,!c.user);
  c.draftSaveFailed=!saved;
  const badge=$('#draft-save-status');
  if(badge)badge.textContent=saved?'已保存':'未保存';
  if(!saved&&!c.warnedStorage)bridge.toast('草稿未能保存到设备，请先备份正文。','warning');
  c.warnedStorage=!saved;
  return saved;
 }
 function currentTaskDraft(ownerId=c.user?.id||null){const key=ownerId?`mijie.taskDrafts.${ownerId}.v1`:'mijie.guestDraft.v1',stored=readLocal(key,null,!ownerId),anonymous=ownerId?restoreTaskDraft(c.draft):null;if(anonymous){if(restoreTaskDraft(stored,{ownerId}))c.draftNotice='已保留账号草稿文字，并合并本次选择的资料背景。';return mergeLoginTaskDraft(stored,anonymous,ownerId);}const current=!ownerId||c.draft?.ownerId===ownerId?restoreTaskDraft(c.draft,{ownerId}):null,valid=current||restoreTaskDraft(stored,{ownerId});if(valid)return valid;if(stored){removeLocal(key,!ownerId);c.draftNotice='原草稿已过期或无法恢复，已新建草稿。不会自动发布。';}return createDraftFromContext();}
 function draftFromForm(){const form=$('#publish-form');if(!form||!c.draft)return;const f=new FormData(form);Object.assign(c.draft,{title:String(f.get('title')||''),description:String(f.get('description')||''),budget:f.get('budget'),category:f.get('category'),industryId:f.get('industryId')||null,deadline:f.get('deadline'),tags:String(f.get('tags')||'').split(/[,，、]/).map(s=>s.trim()).filter(Boolean)});if(c.draft.journeyContext){c.draft.journeyContext.goal=String(f.get('journeyGoal')||'');c.draft.journeyContext.deliverables=String(f.get('journeyDeliverables')||'').split('\n').map(s=>s.trim()).filter(Boolean);c.draft.journeyContext.constraints={...c.draft.journeyContext.constraints,budgetNote:String(f.get('journeyBudgetNote')||'')};}c.dirty=true;storeDraft();}
 async function publish(context=c.context){
  c.user=bridge.getUser();
  const existing=currentTaskDraft();
  if(context)context={...context,journeyContext:mergeJourneyContext(c.journey||{},context.journeyContext||{})};
  c.draft=context?createDraftFromContext({...context,existingDraft:existing}):existing;
  if(context&&existing.title)c.draftNotice='已保留已有草稿文字，并加入本次选择的资料背景。请逐项核对，可修改文字或移除引用。';
  storeDraft();return requireLogin({kind:'publish'},()=>navigate({view:'publish',draft:c.draft.id}));
 }
 async function composeCommunityQuestion(options={}){
  c.user=bridge.getUser();if(!c.user){setPending({kind:'community-compose',ownerId:null,options});bridge.showAuth();return;}
  const prepared=prepareCommunityQuestion(c,options),owner=c.user.id;
  c.communityComposeNotice={ownerId:owner,id:prepared.draft.id,text:prepared.usedExisting?'已加入所选公开资料，原问题稿文字与配图保持，请逐项核对。':'问题稿尚未发布。仅明确带入的资料或目标在此稿中，仍需确认公开范围。'};
  await navigate(prepared.route);if(c.route.view==='post-edit'&&c.route.id===prepared.draft.id)c.communitySelections.clear(owner);
 }
 async function contact(id){return requireLogin({kind:'contact',id},()=>bridge.contact(id));}
 async function favorite(kind,id,selected){
  if(kind==='article'){
   const user=bridge.getUser(),fromProfile=c.route.view==='profile';
   const active=fromProfile||c.articleSnapshot?.route===c.route&&c.articleSnapshot.bookmarked;
   const next=selected??!active;
   if(!user){setPending({kind:'favorite',favoriteKind:kind,id,selected:next});bridge.showAuth();return;}
   if(!user.isDemo){
    const signal=c.abort?.signal;
    try{
     const result=await setArticleBookmark(user,id,next,signal);
     if(signal?.aborted||user.id!==bridge.getUser()?.id)return;
     bridge.toast(result.bookmarked?'已收藏':'已取消收藏');
     return navigate(c.route,{replace:true,force:true});
    }catch(error){
     if(signal?.aborted||error.name==='AbortError'||user.id!==bridge.getUser()?.id)return;
     if(error.status===401){setPending({kind:'favorite',favoriteKind:kind,id,selected:next,ownerId:user.id});bridge.showAuth();return;}
     throw error;
    }
   }
  }
  return requireLogin({kind:'favorite',favoriteKind:kind,id},async()=>{
   const list=readLocal(favKey(kind),[]),has=list.includes(id);
   writeLocal(favKey(kind),has?list.filter(x=>x!==id):[...list,id]);
   bridge.toast(has?'已取消收藏':'已收藏到当前账号、本设备');
   if(kind==='task')bridge.refreshFavorites();
   await navigate(c.route,{replace:true,force:true});
  });
 }
 function newsInputSnapshot(preserveApplicationDraft=true,preserveGlobalInputs=true){return ['news-q','news-industry',...(preserveGlobalInputs?['site-search','search-scope']:[]),...(preserveApplicationDraft?['application-industry','application-task']:[]),'application-search-q','application-search-industry','application-search-task','application-search-source-type','application-search-topic','application-search-sort'].map(id=>{const el=document.getElementById(id);return el?{id,value:el.value}:null;}).filter(Boolean);}
 const expandedSourceSnapshot=()=>[...document.querySelectorAll('[data-source-card],[data-application-source]')].map(e=>[e.hasAttribute('data-source-card')?'data-source-card':'data-application-source',e.dataset.sourceCard??e.dataset.applicationSource,e.open]);
 function restoreNewsInputs(fields){for(const field of fields){const el=document.getElementById(field.id);if(el)el.value=field.value;}}
 function applicationFocusSnapshot(focused){
  if(!focused?.closest?.('[data-applications]'))return null;
  if(focused.matches('[data-applications-notice]'))return{notice:true};
  if(focused.matches('summary'))return{summary:focused.parentElement?.dataset.applicationSource};
  return focused.matches('a')?{href:focused.getAttribute('href'),card:focused.closest('[data-application-id]')?.dataset.applicationId}:null;
 }
 function applicationFocusTarget(saved,content){
  const region=content.querySelector('[data-applications]');if(!saved||!region)return null;
  const fallback=()=>{const notice=region.querySelector('[data-applications-notice]');if(notice&&!notice.textContent.trim())notice.textContent='先前聚焦的入口已变化，请从当前资料继续浏览。';return notice;};
  if(saved.summary)return [...region.querySelectorAll('[data-application-source]')].find(node=>node.dataset.applicationSource===saved.summary)?.querySelector('summary')||fallback();
  const card=saved.card?[...region.querySelectorAll('[data-application-id]')].find(node=>node.dataset.applicationId===saved.card):region;
  return [...card?.querySelectorAll('a')||[]].find(node=>node.getAttribute('href')===saved.href)||fallback();
 }
 function preserveApplicationsOnReadFailure(html,route,content){
  const current=content.querySelector('[data-applications]');
  if(!current||current.dataset.applicationsIndustry!==(route.industry==='all'?'':route.industry||'')||current.dataset.applicationsTask!==(route.task==='all'?'':route.task||''))return html;
  const template=document.createElement('template');template.innerHTML=html;
  const incoming=template.content.querySelector('[data-applications]');
  if(incoming?.dataset.applicationsError!=='true')return html;
  const retained=current.cloneNode(true);retained.dataset.applicationsError='true';
  const notice=retained.querySelector('[data-applications-notice]');if(notice){notice.textContent='应用资料暂未同步，保留上次可读内容，可重新读取。';notice.dataset.applicationsReadError='true';}
  incoming.replaceWith(retained);return template.innerHTML;
 }
 const newsInteractionActive=()=>document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]');

 function closeCommunityPost(overlay,route){
  if(c.communityOverlay!==overlay||overlay.leaving||overlay.requestedClose||!replyMayLeave(c,$('#redesign-content')))return;
  overlay.requestedClose=true;
  if(overlay.canGoBack&&history.state?.communityOverlay){overlay.confirmedClose=true;history.back();}
  else navigate(communityReturnRoute(route),{replace:true,resumeCommunity:true,communityCloseConfirmed:true});
 }
 function mountCommunityOverlay(overlay,content){
  Object.assign(overlay,mountCardReader({
   content,background:overlay.background,motion:overlay.motion,label:'社区帖子',closeLabel:'帖子',
   getCard:()=>overlay.background.querySelector('[data-post-id="'+CSS.escape(overlay.sourcePostId)+'"]'),
   close:()=>closeCommunityPost(overlay,c.route)
  }));
  overlay.dialog.dataset.communityDialog='';
  return overlay.dialog;
 }
 const cardSourceView={task:'market',article:'info'};
 const cardReaderLinks=(card,target)=>[...card.querySelectorAll('a[data-route]')].filter(a=>{
  const params=new URL(a.href).searchParams;
  return params.get('view')===target.view&&params.get('id')===target.id;
 });
 function openCardLink(nav,target){
  const card=nav.closest('[data-card-reader]');
  if(!card||c.route.view!==cardSourceView[target.view])return false;
  if(readerViewport.matches){nav.focus({preventScroll:true});return navigate(target);}
  const index=cardReaderLinks(card,target).indexOf(nav);
  return index<0?false:navigate(target,{cardTriggerIndex:index});
 }
 function closeCardReader(overlay){
  if(cardReader!==overlay||overlay.leaving||overlay.requestedClose)return;
  overlay.requestedClose=true;
  if(history.state?.cardReader?.listUrl===overlay.listUrl)history.back();
  else navigate(parseRoute(overlay.listUrl),{replace:true});
 }
 function paintRankingView(section,selected){
  const panel=section?.querySelector(`[data-ranking-results-view="${selected}"]`);
  if(!panel)return false;
  const template=panel.querySelector('[data-ranking-chart-template]');
  if(template)template.replaceWith(template.content);
  for(const current of section.querySelectorAll('[data-ranking-results-view]'))current.hidden=current!==panel;
  for(const tab of section.querySelectorAll('[data-ranking-view]')){
   if(tab.dataset.rankingView===selected)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
  }
  return true;
 }
 async function navigate(route,{replace=false,fromHistory=false,force=false,preserveScroll=false,deferForInput=true,preserveApplicationDraft=true,resumeSearch=false,resumeCommunity=false,syncAppliedGlobal=false,communityCloseConfirmed=false,cardTriggerIndex=null}={}){
  if(fromHistory&&workCard&&route.view==='work'&&workCard.ids.includes(route.id)&&route.customize===c.route.customize&&route.draft===c.route.draft){
   return workCard.switchMode(route.mode==='try',{fromHistory:true});
  }
  if(workStudio&&!workStudio.mayLeave()){
   if(fromHistory)history.replaceState(history.state,'',routeUrl(c.route));
   return;
  }
  const confirmedClose=communityCloseConfirmed||fromHistory&&route.view==='community'&&c.communityOverlay?.confirmedClose;
  if(c.communityOverlay)c.communityOverlay.confirmedClose=false;
  const communityAuth=loadedModules.get('./community-authoring.js');
  if((communityAuth&&!communityAuth.communityMayLeave(c,$('#redesign-content')))||!confirmedClose&&!replyMayLeave(c,$('#redesign-content'))){
   if(c.communityOverlay)c.communityOverlay.requestedClose=false;
   if(fromHistory)history.replaceState({...history.state,...(c.communityOverlay?{communityOverlay:false}:{})},'',routeUrl(c.route));
   return;
  }
  communityAuth?.captureCommunityEditor(c,$('#redesign-content'));
  searchState.capture($('#redesign-content'),c.route);
  communityState.capture($('#redesign-content'),c.route);
  const preserveGlobalInputs=!syncAppliedGlobal||$('#site-search')?.value!==globalSearchText(c.route)||$('#search-scope')?.value!==globalSearchScope(c.route);
  let focused=document.activeElement,focusName=focused?.name,focusId=focused?.id,selection=typeof focused?.selectionStart==='number'?focused.selectionStart:null;
  let applicationFocus=applicationFocusSnapshot(focused);
  let scrollBefore=window.scrollY,openBefore=preserveScroll?expandedSourceSnapshot():[];
  if(!fromHistory)route=carryInfoRankingContext(route,c.route);
  route=parseRoute(routeUrl(route));
  if(route.view==='work'&&route.id===easyWriteTool.id){
   const url=easyWriteTool.url+(route.mode==='try'?'?from=intro':'?mode=intro')+(route.customize==='1'?'&customize=1':'');
   if(replace||fromHistory)location.replace(url);else location.assign(url);
   return;
  }
  const preservingNews=preserveScroll&&c.route.view==='info'&&route.view==='info';
  const preservingRankingDraft=preserveScroll&&route.view==='rankings'&&routeUrl(c.route)===routeUrl(route);
  const keepTaskDraft=!fromHistory&&route.view==='market'&&renderedRoute?.view==='market'&&route.q===c.route.q;
  const preservingGlobal=(preserveScroll||keepTaskDraft)&&c.route.view===route.view&&preserveGlobalInputs,globalInputs=preservingGlobal?['site-search','search-scope'].map(id=>{const node=document.getElementById(id);return node?{id,value:node.value}:null;}).filter(Boolean):[];
  let newsInputs=preservingNews?newsInputSnapshot(preserveApplicationDraft,preserveGlobalInputs):[],contentReplaced=false;
  if(route.view==='compare'){c.comparison=[...new Set(String(route.ids||'').split(',').filter(Boolean))].slice(0,4);writeLocal('mijie.compare.v1',c.comparison,true);}
  if(route.view==='orders')ordersRoute={...route};
  if(c.route.view==='publish'&&c.dirty&&route.view!=='publish'&&!force){leaveTarget={route,replace,fromHistory};showDialog('离开编辑？',`<p>${c.draftSaveFailed?'设备未能保存草稿，离开后可能丢失内容。':'草稿已保存在当前设备。'}</p>${button('继续编辑','close-dialog')}${button(c.draftSaveFailed?'仍要离开':'保存并离开','leave-publish','','primary-button')}`);return;}
  if((!isPublic(route)||route.view==='creator'&&!route.id)&&!bridge.getUser()){if(route.view==='publish'){c.draft=currentTaskDraft(null);}setPending({kind:'navigate',route});if(!$('#redesign-content').dataset.ready)await navigate({view:'learn'},{replace:true,force:true});bridge.showAuth();return;}
  // Only this navigation knows which ID it allocated. URL parameters cannot supply this signal.
  const freshPostId=route.view==='post-edit'&&!route.id?clientId():undefined;
  if(freshPostId){route.id=freshPostId;route.new='1';}
  const outlet=$('#redesign-content');
  const outgoingCard=cardReader,targetUrl=routeUrl(route),currentUrl=routeUrl(c.route);
  const isMobileViewport=readerViewport.matches;
  const isMobileReader=isMobileViewport&&readerView(route);
  const sameReader=readerView(c.route)&&c.route.view===route.view&&c.route.id===route.id;
  const allowCardReader=!isMobileViewport;
  const restoreCardList=outgoingCard&&targetUrl===outgoingCard.listUrl;
  const keepCard=allowCardReader&&outgoingCard&&!outgoingCard.leaving&&targetUrl===outgoingCard.detailUrl;
  const cardHistory=fromHistory&&allowCardReader?history.state?.cardReader:null;
  if(keepCard||isMobileReader&&sameReader&&!fromHistory)replace=true;
  if(outgoingCard&&!keepCard){
   if(!outgoingCard.leaving){
    ++c.sequence;c.abort?.abort();
    if(restoreCardList)outgoingCard.leaving=outgoingCard.motion.close();
    else{
     outgoingCard.dialog.close();outgoingCard.motion.reset();
     outgoingCard.leaving=Promise.resolve();
    }
   }
   const intent=++cardNavigation;
   await outgoingCard.leaving;
   if(intent!==cardNavigation)return;
   outgoingCard.resize.abort();outgoingCard.dialog.remove();cardReader=null;
   // Forward can interrupt the return animation while the original list is still mounted.
   if(cardHistory?.listUrl===outgoingCard.listUrl&&targetUrl===outgoingCard.detailUrl){
    cardReader={...outgoingCard,dialog:null,leaving:null,requestedClose:false};
   }else if(!restoreCardList){
    parkedCardReader={...outgoingCard,dialog:null,leaving:null,requestedClose:false};
   }
  }
  const triggerIndex=cardHistory?.listUrl===currentUrl?cardHistory.triggerIndex:cardTriggerIndex;
  if(allowCardReader&&!outgoingCard&&Number.isInteger(triggerIndex)&&renderedRoute===c.route&&c.route.view===cardSourceView[route.view]){
   const card=outlet.querySelector('[data-card-reader="'+CSS.escape(route.id||'')+'"]');
   const trigger=card&&cardReaderLinks(card,route)[triggerIndex];
   if(trigger){
    // Cancel any section slide before reading the source card's on-screen geometry.
    runContentTransition(()=>{},{root:outlet,animate:false});
    const background=document.createElement('div');
    const motion=createCommunityCardMotion(source=>{
     const cover=source.querySelector('[data-card-reader-cover]');
     if(!cover?.querySelector('img:not([hidden])'))return null;
     const box=cover.getBoundingClientRect();
     return box.bottom>0&&box.top<innerHeight?cover:null;
    });
    const listState=c.route.view==='info'
     ?{infoFeedSnapshot:c.infoFeedSnapshot,infoRankingDashboard:c.infoRankingDashboard}
     :{marketSnapshot:c.marketSnapshot,marketIndustries:c.marketIndustries};
    cardReader={background,card,trigger,triggerIndex,motion,listState,detailUrl:targetUrl,listUrl:currentUrl,scrollY:scrollBefore};
    parkedCardReader=null;
   }
  }
  if(!cardReader&&parkedCardReader&&cardHistory?.listUrl===parkedCardReader.listUrl&&targetUrl===parkedCardReader.detailUrl){
   // Returning from a link in the reader should reopen it over the same list.
   cardReader=parkedCardReader;parkedCardReader=null;
  }
  const leaving=c.communityOverlay;
  const communityReturn=Boolean(leaving&&route.view==='community');
  const restoreCommunity=communityReturn&&leaving.feedKey===communityKey(route);
  if(leaving&&(isMobileViewport||route.view!=='post'||leaving.leaving)){
   if(!leaving.leaving){
    ++c.sequence;c.abort?.abort();
    if(communityReturn)leaving.leaving=leaving.motion.close();
    else{
     leaving.dialog?.close();leaving.motion.reset();
     leaving.leaving=Promise.resolve();
    }
   }
   const intent=++communityNavigation;
   await leaving.leaving;
   if(intent!==communityNavigation)return;
   leaving.resize?.abort();leaving.dialog?.remove();leaving.dialog=null;
   leaving.leaving=null;leaving.requestedClose=false;
  }
  const openingCommunityPost=!isMobileViewport&&route.view==='post'&&c.route.view==='community'&&renderedRoute?.view==='community'&&!replace&&Boolean(outlet.querySelector('.community-stream'));
  if(openingCommunityPost){
   // A route slide left over from opening the feed must not affect the source rectangle.
   runContentTransition(()=>{},{root:outlet,animate:false});
   const background=document.createElement('div');background.dataset.communityBackground='';background.append(...outlet.childNodes);outlet.append(background);
   c.communityOverlay={background,feedKey:communityKey(c.route),feedSnapshot:c.communitySnapshot,sourcePostId:route.id,canGoBack:!fromHistory||Boolean(history.state?.communityOverlay),motion:createCommunityCardMotion()};
  }else if(isMobileViewport||route.view!=='post')c.communityOverlay=null;
  const communityOverlay=route.view==='post'?c.communityOverlay:null;
  if(!fromHistory){
   history.replaceState({...history.state,scrollY:window.scrollY},'',location.href);
   const previous=history.state;
   const trackBack=Boolean(isMobileReader&&(!replace&&renderedRoute||sameReader&&(previous?.mobileReaderBack||previous?.cardReader||previous?.communityOverlay)));
   const state=cardReader?{cardReader:{listUrl:cardReader.listUrl,triggerIndex:cardReader.triggerIndex}}
    :communityOverlay?{communityOverlay:communityOverlay.canGoBack}
    :trackBack?{mobileReaderBack:true}:{};
   history[replace?'replaceState':'pushState'](state,'',targetUrl);
  }
  const readerSource=communityOverlay?'community':cardReader?(cardSourceView[route.view]||''):'';
  const readerLocked=Boolean(communityOverlay||cardReader);
  if(readerLocked){
   if(!document.documentElement.classList.contains('reader-scroll-lock')){
    const scrollbarGap=Math.max(0,window.innerWidth-document.documentElement.clientWidth);
    document.documentElement.style.setProperty('--reader-scrollbar-gap',scrollbarGap+'px');
    document.documentElement.classList.add('reader-scroll-lock');
   }
  }else{
   document.documentElement.classList.remove('reader-scroll-lock');
   document.documentElement.style.removeProperty('--reader-scrollbar-gap');
  }
  document.body.classList.toggle('community-reader-open',Boolean(communityOverlay));
  const direction=sectionSlideDirection(renderedRoute||c.route,route);
  c.mobileReaderEnabled=isMobileReader;
  const sameWork=c.route.view==='work'&&route.view==='work'&&c.route.id===route.id;
  globalDock.setCollapsible(route.view==='work',!sameWork);
  if(!sameWork){
   globalDock.setTheme(null);
   if(route.view==='work'||isMobileReader)mobileHeader.resetPosition();
  }
  c.route=route;c.context=null;c.task=null;c.industry=null;c.abort?.abort();workStudio=null;workCard=null;profileThemeAbort?.abort();c.abort=new AbortController();const seq=++c.sequence;
  bridge.cancelPendingAuth?.();
  const stylesReady=ensureRouteStyles(routeStylePaths(route));
  if(!sameWork)globalDock.setTheme(null);
  clearInterval(rankingTimer);unmountInfoFeed?.();unmountInfoFeed=null;unmountPublicProfile?.();unmountPublicProfile=null;unmountDiscussionPrivate?.();unmountDiscussionPrivate=null;unmountCommunityAuthor?.();unmountCommunityAuthor=null;unmountCommunity?.();unmountCommunity=null;unmountTasks?.();unmountTasks=null;unmountRankings?.();unmountRankings=null;unmountTimeline?.();unmountTimeline=null;unmountCompanies?.();unmountCompanies=null;unmountDirections?.();unmountDirections=null;if(!preservingNews){unmountNews?.();unmountNews=null;unmountApplications?.();unmountApplications=null;unmountSearch?.();unmountSearch=null;}
  if(route.view==='compare'){const ids=[...new Set(String(route.ids||'').split(',').filter(Boolean))];if(ids.length<=4){c.comparison=ids;writeLocal('mijie.compare.v1',ids,true);}}
  bridge.stopPolling();document.body.classList.remove('auth-pending');shell();if(preservingNews)restoreNewsInputs(newsInputs);else if(preservingGlobal)restoreNewsInputs(globalInputs);
  for(const attr of ['data-mobile-reading','data-community-reading','data-info-stream'])document.body.removeAttribute(attr);
  if(isMobileReader)document.body.dataset.mobileReading='1';
  document.documentElement.toggleAttribute('data-mobile-post',isMobileReader&&route.view==='post');
  delete document.body.dataset.workHost;
  const activeRenderer=renderers[route.view];
  if(!activeRenderer){if(c.user){$('#redesign-content').classList.add('is-hidden');try{await stylesReady;if(seq!==c.sequence)return;await bridge.renderLegacy(route,()=>seq===c.sequence);if(seq===c.sequence){renderedRoute=route;shell();}}catch(error){if(seq!==c.sequence)return;$('#workspace').classList.add('is-hidden');$('#profile-view').classList.add('is-hidden');$('#redesign-content').classList.remove('is-hidden');$('#redesign-content').innerHTML=empty(error.message);$('#redesign-content').dataset.ready='true';if(error.status===401){setPending({kind:'navigate',route});bridge.showAuth();}}}return;}
  $('#workspace').classList.add('is-hidden');$('#profile-view').classList.add('is-hidden');$('.topbar').classList.add('is-hidden');$('#market-summary').classList.add('is-hidden');$('#mobile-pipeline').classList.add('is-hidden');
  const content=$('#redesign-content'),animate=!isMobileReader&&!cardReader&&!restoreCardList&&!communityOverlay&&!communityReturn&&!preserveScroll&&!fromHistory&&Boolean(renderedRoute)&&(direction!==0||document.body.dataset.view!==route.view);content.classList.remove('is-hidden');content.dataset.ready='false';content.setAttribute('aria-busy','true');if(!content.innerHTML.trim())content.innerHTML='<div class="rd-loading rd-skeleton" role="status" aria-label="正在加载"><span class="rd-skel-line is-title"></span><span class="rd-skel-line"></span><span class="rd-skel-line is-short"></span></div>';document.body.dataset.view=route.view;if(readerSource)document.body.dataset.readerSource=readerSource;else delete document.body.dataset.readerSource;
  if(route.view==='works'&&route.q&&!route.category&&!route.type)content.innerHTML=caseLoading(route.q);
  const restoringInfoFeed=!restoreCardList&&route.view==='info'&&route.mode!=='search'&&(fromHistory||route.feedResume==='1');let infoFeedReadInterrupted=false;
  if(restoringInfoFeed){
   // Native history/layout scroll changes are not an instruction to discard the saved position.
   // A real pointer, wheel, touch or key action while loading still takes precedence.
   for(const type of ['wheel','touchmove','pointerdown','keydown'])document.addEventListener(type,event=>{if(event.isTrusted)infoFeedReadInterrupted=true;},{capture:true,passive:true,once:true,signal:c.abort.signal});
  }
  if(route.view==='publish'){c.draft=currentTaskDraft();c.dirty=false;}
  const postDialog=communityOverlay?(communityOverlay.dialog||mountCommunityOverlay(communityOverlay,content)):null;
  const activeCard=cardReader;
  if(activeCard&&!activeCard.dialog){
   if(!activeCard.background.contains(activeCard.card)){
    // Moving the list can adjust the native scroll anchor. Save its history entry first.
    const nodes=[...content.childNodes];
    content.append(activeCard.background);activeCard.background.append(...nodes);
   }
   Object.assign(activeCard,mountCardReader({
    content,background:activeCard.background,motion:activeCard.motion,variant:'card-reader-dialog',
    label:route.view==='task'?'任务详情':'资讯详情',getCard:()=>activeCard.card,close:()=>closeCardReader(activeCard),
    beforeMeasure:()=>window.scrollTo({top:activeCard.scrollY,behavior:'instant'})
   }));
  }
  try{
   let html;
   if(restoreCommunity)c.communitySnapshot={...leaving.feedSnapshot,route};
   else if(restoreCardList)Object.assign(c,outgoingCard.listState);
   else{[html]=await Promise.all([activeRenderer(route,c,freshPostId),stylesReady]);if(seq!==c.sequence)return;html=renderCommunitySelectionBanner(c)+html;}
   let deferred=false,infoFeedPendingInteraction=false;
   await runContentTransition(()=>{
    if(seq!==c.sequence)return;
    if(restoringInfoFeed)infoFeedPendingInteraction=Boolean(document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')||document.activeElement!==document.body&&document.activeElement!==focused||infoFeedReadInterrupted);
    const infoFeedPendingScroll=infoFeedPendingInteraction?window.scrollY:null;
    if(preservingNews&&deferForInput&&newsInteractionActive()){deferred=true;return;}
    if(preservingNews){
     newsInputs=newsInputSnapshot(preserveApplicationDraft,preserveGlobalInputs);scrollBefore=window.scrollY;
     openBefore=expandedSourceSnapshot();
     focused=document.activeElement;focusName=focused?.name;focusId=focused?.id;
     applicationFocus=applicationFocusSnapshot(focused);
     selection=typeof focused?.selectionStart==='number'?focused.selectionStart:null;
     unmountNews?.();unmountNews=null;unmountApplications?.();unmountApplications=null;unmountSearch?.();unmountSearch=null;
     html=preserveApplicationsOnReadFailure(html,route,content);
     html=searchState.retainFailure(html,route,content);
    }
    const rankingDraft=preservingRankingDraft?[...content.querySelectorAll('#leaderboard-filters input[name],#leaderboard-filters select[name],#ranking-filters input[name],#ranking-filters select[name],#purpose-ranking-filters select[name],#ranking-compare-search input[name]')].map(node=>({form:node.form?.id,name:node.name,type:node.type,value:node.value,checked:node.checked})):[],rankingOpen=preservingRankingDraft?['ranking-methodology-archive','ranking-options','ranking-sync-note'].map(name=>({name,open:content.querySelector('details.'+name)?.open})):[];
    const readerDialog=postDialog||activeCard?.dialog;
    if(readerDialog){
     const reader=readerDialog.querySelector('[data-community-reader-content]');
     if(activeCard)paintCardReader(reader,html);
     else{reader.innerHTML=html;reader.setAttribute('aria-busy','false');}
    }else if(restoreCardList){
     if(route.view==='market')loadedModules.get('../pages/market.js')?.syncTaskCardActions?.(outgoingCard.background,c);
     outgoingCard.background.replaceWith(...outgoingCard.background.childNodes);
    }else if(restoreCommunity)content.replaceChildren(...leaving.background.childNodes);
    else content.innerHTML=html;
    if(route.view==='rankings')paintRankingView(content.querySelector('[data-overview-source]'),c.route.rankingView==='table'?'table':'chart');

    document.body.toggleAttribute('data-mobile-reading',Boolean(isMobileReader||content.querySelector(':scope > .mobile-reader, :scope > [data-mobile-reader]')));
    document.body.toggleAttribute('data-work-host',route.view==='work'&&Boolean(content.querySelector('.work-studio-host')));
    document.body.toggleAttribute('data-community-reading',Boolean(content.querySelector(':scope > .community-reading-layout')));
    document.body.toggleAttribute('data-info-stream',Boolean(content.querySelector('.info-stream')));
    contentReplaced=true;renderedRoute=route;
    if(infoFeedPendingScroll!==null){content.getBoundingClientRect();if(window.scrollY!==infoFeedPendingScroll)window.scrollTo({top:infoFeedPendingScroll,behavior:'instant'});}
    if(preservingRankingDraft)for(const saved of rankingOpen){const node=content.querySelector('details.'+saved.name);if(node&&typeof saved.open==='boolean')node.open=saved.open;}
    if(preservingRankingDraft)for(const saved of rankingDraft){const form=document.getElementById(saved.form);for(const node of form?.querySelectorAll('[name]')||[]){if(node.name!==saved.name||node.type!==saved.type)continue;if(['checkbox','radio'].includes(saved.type)){if(node.value===saved.value)node.checked=saved.checked;}else if(node.tagName!=='SELECT'||[...node.options].some(option=>option.value===saved.value))node.value=saved.value;}}
    if(preservingNews)restoreNewsInputs(newsInputs);
   },{root:content,animate,direction});
   if(seq!==c.sequence)return;
   content.dataset.ready='true';content.setAttribute('aria-busy','false');
   if(deferred)return;
   mountComposer(content,route);
   if(preserveScroll&&(focusName||focusId||applicationFocus)&&(document.activeElement===document.body||document.activeElement===focused)){
    const el=(focusId?document.getElementById(focusId):null)||(focusName?content.querySelector('[name="'+CSS.escape(focusName)+'"]'):null)||applicationFocusTarget(applicationFocus,content);
    el?.focus({preventScroll:true});if(selection!==null&&el?.setSelectionRange)try{el.setSelectionRange(selection,selection);}catch{}
   }
   for(const [attribute,id,open]of openBefore){const card=document.querySelector('['+attribute+'="'+CSS.escape(id)+'"]');if(card)card.open=open;}
   const postInteraction=route.view==='post'&&(document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')||document.activeElement!==document.body&&document.activeElement!==focused||!isMobileReader&&Math.abs(window.scrollY-scrollBefore)>2);
   c.discussionLocateAllowed=Boolean(postDialog)||!postInteraction;
   const infoFeedInteraction=restoringInfoFeed&&(infoFeedPendingInteraction||document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')||document.activeElement!==document.body&&document.activeElement!==focused);
   const newSearchInteraction=postInteraction||infoFeedInteraction||((resumeSearch||fromHistory)&&route.view==='info'&&route.mode==='search'||(resumeCommunity||fromHistory)&&route.view==='community')&&(document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')||document.activeElement!==document.body&&document.activeElement!==focused);
   if(!activeCard&&!restoreCardList&&!communityOverlay&&!newSearchInteraction)window.scrollTo({top:preserveScroll?scrollBefore:fromHistory?(history.state?.scrollY||0):0,behavior:'instant'});
   if(resumeSearch||fromHistory)searchState.restore(content,route,{initialFocus:focused});
   if(creatorControlViews.has(route.view))void lazyCreatorProfile().then(m=>seq===c.sequence&&m.mountCreatorControls(content,c));
   if(route.view==='admin-console')void lazyAdminConsole().then(m=>seq===c.sequence&&m.mountAdminConsole(content,c.abort.signal));
   if(route.view==='works')mountWorksHub(content,c.abort.signal);
   if(route.view==='work'){
    if(route.mode==='try'&&content.querySelector('[data-work-mode="intro"]')){
     delete route.mode;
     history.replaceState(history.state,'',routeUrl(route));
    }
    const workMod=await lazyWorkDetail();
    if(seq!==c.sequence)return;
    workStudio=workMod.mountWorkDetail(content,c.abort.signal,{setDockTheme:theme=>globalDock.setTheme(theme),autoOpen:route.customize==='1',
     viewerId:c.user?.isDemo?undefined:c.user?.id,admin:c.user?.isAdmin===true,
     onCardReady:(switchMode,ids)=>{workCard={switchMode,ids};},
     onModeChange:trying=>{if(trying)route.mode='try';else delete route.mode;},
     onOpenChange:enabled=>{
      if(enabled)route.customize='1';else delete route.customize;
      history.replaceState(history.state,'',routeUrl(route));
     }});
    if(route.customize&&(!workStudio||route.customize!=='1')){delete route.customize;history.replaceState(history.state,'',routeUrl(route));}
   }
   if(route.view==='publish')void lazyPublish().then(m=>{if(seq===c.sequence)m.mountPublish(content,c);});
   if(route.view==='work-edit')void lazyWorkEditor().then(m=>seq===c.sequence&&m.mountWorkEditor(content,c));
   if(route.view==='info'&&route.mode!=='search')unmountInfoFeed=mountInfoFeed(content,route,c,{restore:restoringInfoFeed,preserveViewport:Boolean(infoFeedInteraction),initialFocus:focused});
   if(route.view==='info')unmountNews=mountNewsFeedControls(content,{onNotice:text=>c.newsNotice=text,onUpdated:()=>navigate(c.route,{replace:true,preserveScroll:true,force:true})});
   if(route.view==='learn')unmountTimeline=mountLearnJourney(content,route,c,{restore:fromHistory||preserveScroll});
   if(['info','industry'].includes(route.view))unmountApplications=mountApplicationControls(content,route);
   if(route.view==='info'&&route.mode==='search')void lazyAppSearch().then(m=>{if(seq===c.sequence)unmountSearch=m.mountApplicationSearch(content,route);});
   if(['market','task'].includes(route.view))void lazyTaskMarketCtrl().then(m=>{if(seq===c.sequence)unmountTasks=m.mountTaskMarket(c,{dialog:activeCard?.dialog,revalidate:Boolean(restoreCardList)});});
   if(route.view==='case')void lazyPublicProfiles().then(m=>{if(seq===c.sequence)unmountPublicProfile=m.mountPublicProfiles(c);});
   if(['my-replies','community-notifications'].includes(route.view))unmountDiscussionPrivate=mountDiscussionPrivate(c);
   if(['community','post'].includes(route.view))unmountCommunity=mountCommunity(c,{revalidate:restoreCommunity});
   if(route.view==='article')mountArticleReader(content,c,route,c.abort.signal);
   if(['post-edit','my-posts','community-report','community-admin'].includes(route.view))void lazyCommunityAuthoringCtrl().then(m=>{if(seq===c.sequence)unmountCommunityAuthor=m.mountCommunityAuthoring(c);});
   if(fromHistory||resumeCommunity)communityState.restore(content,route,{initialFocus:focused});
   if(restoreCardList){
    window.scrollTo({top:outgoingCard.scrollY,behavior:'instant'});
    const trigger=outgoingCard.trigger.isConnected?outgoingCard.trigger:outgoingCard.card.querySelector('h3 a[data-route]');
    trigger?.focus({preventScroll:true});
   }else if(!preserveScroll&&!activeCard&&!communityOverlay&&!newSearchInteraction)mobileHeader.resetPosition();
   if(route.view==='rankings'){
    void lazyRankingControls().then(m=>{if(seq===c.sequence)unmountRankings=m.mountRankingControls(content);});let checking=false;const signal=c.abort.signal;
    let matrixRevision=c.rankingVersion,matrixHour=Math.floor(Date.now()/3600000);
    const rankingCheck=async()=>{if(checking||document.hidden||c.route.view!=='rankings'||seq!==c.sequence)return;checking=true;const state=$('[data-ranking-sync-status]');
     try{const status=await request('/api/public/rankings/status',{signal});if(seq!==c.sequence)return;const revision=rankingVersion(status);if(revision===null)throw Error('Invalid ranking status');
     const hour=Math.floor(Date.now()/3600000);
     if(revision!==matrixRevision||hour!==matrixHour){
      matrixRevision=revision;matrixHour=hour;
      content.querySelector('[data-agent-model-graph]')?.dispatchEvent(new Event('amg-ranking-sync'));
     }
     const changed=rankingHasChanged(status,c.rankingVersion,c.rankingPurposeVersion),notice=$('#ranking-revision-notice'),focused=notice?.contains(document.activeElement);if(notice)notice.hidden=!changed;const text=changed?'已核对：榜单数据或来源状态有变化，可确认后应用。':'已核对榜单自身的数据和来源状态，当前没有新变化。';if(state&&state.textContent!==text)state.textContent=text;if(focused&&!changed)state?.focus({preventScroll:true});}
     catch(error){if(seq===c.sequence&&error.name!=='AbortError'&&state)state.textContent='本次榜单状态读取未完成，保留当前资料，尚未重新核验。';}finally{checking=false;}};
    c.rankingStatusRefresh=rankingCheck;rankingTimer=setInterval(rankingCheck,60000);
   }
  }
  catch(error){
   if(error.name==='AbortError'||seq!==c.sequence)return;
   await stylesReady;if(seq!==c.sequence)return;
   content.dataset.ready='true';content.setAttribute('aria-busy','false');
   if(preservingNews&&!contentReplaced){
    c.newsNotice='页面暂未同步，已保留当前内容和输入，请稍后重试。';
    const label=content.querySelector('[data-news-refresh-status]');if(label)label.textContent=c.newsNotice;
    return;
   }
   if(error.status===401){setPending({kind:'navigate',route});bridge.showAuth();}
   if(activeCard){
    paintCardReader(activeCard.dialog.querySelector('[data-community-reader-content]'),empty(error.message));
    renderedRoute=route;
    return;
   }
   if(communityOverlay){communityOverlay.resize?.abort();postDialog?.close();communityOverlay.motion.reset();c.communityOverlay=null;document.body.classList.remove('community-reader-open');delete document.body.dataset.readerSource;document.documentElement.classList.remove('reader-scroll-lock');document.documentElement.style.removeProperty('--reader-scrollbar-gap');}
   content.innerHTML=empty(error.message)+(route.view==='post'?link('返回社区内容流',communityReturnRoute(route),'secondary-button community-return'):'');
   mountComposer(content,route);
  }
 }
 function syncLegacy(method='replaceState'){
  const s=bridge.getState();if(!['rooms','orders','profile'].includes(s.view))return;
  const route=s.view==='rooms'?{view:'rooms',...(s.selectedRoomId?{room:s.selectedRoomId}:{})}:s.view==='profile'?{view:'profile',section:s.profileSection}:c.route.view==='order'&&s.selectedOrderId?{view:'order',id:s.selectedOrderId}:{view:'orders',status:s.orderStatus||'all',role:s.orderRole||'all',page:s.orderPage||1};
  c.route=route;history[method]({...history.state},'',routeUrl(route));shell();
 }
 function afterLegacyRender(){if(['rooms','orders','profile'].includes(bridge.getState().view)&&!$('#workspace').classList.contains('is-hidden')||bridge.getState().view==='profile'){syncLegacy();$('.topbar').classList.toggle('is-hidden',bridge.getState().view==='profile');$('#redesign-content').classList.add('is-hidden');} }
 async function enhanceProfile(){
  profileBookmarksAbort?.abort();
  const state=bridge.getState(),version=++favoriteRender;c.user=bridge.getUser();
  const owned=$('#profile-theme-works'),school=$('#profile-school-badge');
  profileThemeAbort?.abort();
  owned.hidden=true;owned.replaceChildren();school.replaceChildren();
  $('#provider-profile-entry').hidden=Boolean(c.user?.isDemo);
  $('#profile-school-edit').hidden=Boolean(c.user?.isDemo);
  const friendsEntry=$('#profile-friends-entry');
  const friendsCount=$('#profile-friends-count');
  if(friendsEntry)friendsEntry.hidden=Boolean(c.user?.isDemo);
  if(friendsCount)friendsCount.textContent='';
  if(!c.user)return;
  if(!c.user.isDemo){
   profileThemeAbort=new AbortController();
   const signal=profileThemeAbort.signal,viewerId=c.user.id;
   const sameProfile=()=>!signal.aborted&&bridge.getUser()?.id===viewerId&&bridge.getState().view==='profile';
   void request('/api/me/friends',{signal}).then(data=>{
    if(sameProfile()&&friendsCount){
     const total=Array.isArray(data?.friends)?data.friends.length:0;
     friendsCount.textContent=total?String(total):'';
    }
   }).catch(()=>{});
   void request('/api/me/creator-profile',{signal}).then(({profile})=>{
    if(sameProfile())school.innerHTML=renderSchoolBadge(profile,{size:'sm',overlay:true});
   }).catch(()=>{});
   void Promise.allSettled([request('/api/me/works',{signal}),request('/api/easywrite',{signal})]).then(([works,trial])=>{
    if(!sameProfile())return;
    const items=works.status==='fulfilled'?works.value.items.slice():[];
    const easy=ownedEasyWrite(trial.status==='fulfilled'?trial.value:null,viewerId);
    if(easy)items.unshift(easy);
    if(items.length){owned.innerHTML=renderProfileThemeWorks(items);owned.hidden=false;}
   });
  }
  let tabs=$('#favorite-types');
  if(!tabs){tabs=document.createElement('div');tabs.id='favorite-types';tabs.className='rd-chip-row';$('#profile-section-subtitle').after(tabs);}
  tabs.classList.toggle('is-hidden',state.profileSection!=='favorites');if(state.profileSection!=='favorites')return;
  tabs.innerHTML=[['task','任务'],['article','资讯'],['model','模型']].map(([kind,label])=>button(label,'favorite-type',`data-kind="${kind}" aria-pressed="${kind===favoriteType}"`,kind===favoriteType?'primary-button':'secondary-button')).join('');
  const kind=favoriteType,user=c.user,expanded=state.profileExpanded;
  profileBookmarksAbort=new AbortController();
  const profileSignal=profileBookmarksAbort.signal;
  const signal=c.abort?AbortSignal.any([profileSignal,c.abort.signal]):profileSignal;
  const current=()=>!signal.aborted&&version===favoriteRender&&bridge.getState().profileSection==='favorites'&&favoriteType===kind&&user.id===bridge.getUser()?.id;
  const list=$('#profile-content-list');
  if(kind==='article')list.innerHTML='<p role="status">正在读取收藏…</p>';
  let articles;
  try{articles=await listArticleBookmarks(user,{all:kind==='article'&&expanded,signal});}
  catch(error){if(signal.aborted||error.name==='AbortError')return;throw error;}
  if(!current())return;
  const localTotal=['task','model'].reduce((n,k)=>n+readLocal(favKey(k),[]).length,0);
  $('#profile-favorites-count').textContent=localTotal+articles.total;
  if(kind==='task')return;
  const ids=kind==='article'?articles.ids:readLocal(favKey(kind),[]),total=kind==='article'?articles.total:ids.length;
  $('#profile-view-all').classList.toggle('is-hidden',total<=6);$('#profile-view-all').firstChild.textContent=expanded?'收起列表':'查看全部';$('#profile-view-all').setAttribute('aria-expanded',String(expanded));$('#profile-section-subtitle').textContent=kind==='article'?'当前账号收藏的资讯；条目下架后可移除收藏':'仅保存在当前账号、本设备；条目下架后可移除收藏';
  const notice=kind==='article'&&(articles.migrationPending||articles.readFailed)
    ?`<p role="status">${articles.readFailed?'账号收藏暂时无法读取。':''}${articles.migrationPending?'本设备的旧收藏暂未同步，记录已保留。':''}${button('重新读取','retry','','text-button')}</p>`:'';
  if(!ids.length){
   list.innerHTML=notice||empty('暂未收藏'+(kind==='article'?'资讯':'模型'),'');
   return;
  }
  const items=await Promise.all((expanded?ids:ids.slice(0,6)).map(async id=>{
   try{const result=await request('/api/public/'+(kind==='article'?'news':'models')+'/'+encodeURIComponent(id),{signal});return {id,item:result.item};}
   catch{return {id,item:null};}
  }));
  if(current())list.innerHTML=notice+items.map(({id,item})=>`<div class="rd-card">${item?link(item.displayTitle||item.displayName,{view:kind==='article'?'article':'model',id}):'<b>条目已下架或暂时不可用</b>'}${button('移除收藏','favorite',`data-kind="${h(kind)}" data-id="${h(id)}"`,'text-button')}</div>`).join('');
 }
 function absorbLoginDraft(){
  const before=c.draft,guestStored=readLocal('mijie.guestDraft.v1',null,true),saved=readLocal(`mijie.taskDrafts.${c.user.id}.v1`,null),anonymous=restoreTaskDraft(before),backup=restoreTaskDraft(guestStored),backupTime=Date.parse(guestStored?.updatedAt||guestStored?.createdAt),ownedTime=Date.parse(saved?.updatedAt||saved?.createdAt),staleBackup=Boolean(restoreTaskDraft(saved,{ownerId:c.user.id}))&&Number.isFinite(backupTime)&&Number.isFinite(ownedTime)&&backupTime<=ownedTime,guest=anonymous||(!before?.ownerId&&!staleBackup?backup:null);c.draftNotice=null;
  if(!before&&!guest&&!saved)return;
  const current=before?.ownerId===c.user.id?restoreTaskDraft(before,{ownerId:c.user.id}):null,own=current||restoreTaskDraft(saved,{ownerId:c.user.id});c.draft=mergeLoginTaskDraft(saved,guest,c.user.id,Date.now(),before);
  if(current)c.draftNotice='已保留当前页面的最新草稿，尚未发布。';else if(own&&guest&&draftSourceReferences(guest).length)c.draftNotice='已保留账号草稿的手工文字，并合并登录前选择的资料。请核对具体引用和需求后再发布。';else if(saved&&!own)c.draftNotice='原账号草稿已过期或无法恢复，已使用有效草稿或新建草稿。不会自动发布。';
  storeDraft();if(guestStored||guest)removeLocal('mijie.guestDraft.v1',true);
 }
 async function resumeMobileReader(input){
  await navigate(input.route,{replace:true,force:true,preserveScroll:true});
  if(c.route.view!==input.route.view||c.route.id!==input.route.id)return;
  const root=$('#redesign-content');
  if(input.route.view==='article'){
   root.querySelector('[data-article-reader]')?.dispatchEvent(new CustomEvent('mobile-reader-resume',{detail:input}));
   return;
  }
  if(input.action==='post-focus'){root.querySelector('#community-reply-form textarea')?.focus({preventScroll:true});return;}
  const selectors={'post-follow':'.mobile-reader-header-content [data-community-follow]','post-like':'[data-community-like]',
   'post-bookmark':'[data-community-bookmark]','post-reply':'[data-reply-to]','post-comment-like':'[data-reply-like]'};
  const selector=selectors[input.action];
  const button=selector&&[...root.querySelectorAll(selector)].find(node=>Object.values(node.dataset).includes(input.id));
  if(button&&(input.selected===undefined||(button.getAttribute('aria-pressed')==='true')!==input.selected))button.click();
 }
 async function authenticated(){c.user=bridge.getUser();shell();const intent=pending;setPending(null);absorbLoginDraft();if(intent?.kind==='community-compose'){if(intent.ownerId&&intent.ownerId!==c.user.id){bridge.toast('新登录账号不继承原账号的问题稿');return navigate({view:'my-posts'},{replace:true,force:true});}return composeCommunityQuestion(intent.options);}if(intent?.kind==='community-auth'){if(intent.ownerId&&intent.ownerId!==c.user.id){loadedModules.get('./community-authoring.js')?.stopCommunityWriter(c);return navigate({view:'my-posts'},{replace:true,force:true});}return navigate(intent.route,{replace:true,force:true});}if(intent?.kind==='mobile-reader'){
   if(intent.ownerId&&intent.ownerId!==c.user.id)return navigate(intent.input.route,{replace:true,force:true});
   return resumeMobileReader(intent.input);
  }if(intent?.kind==='creator-message')return (await lazyCreatorProfile()).openCreatorMessage(intent.id,c,{help:Boolean(intent.help)});if(intent?.kind==='contact')return contact(intent.id);if(intent?.kind==='publish'||intent?.kind==='navigate'&&intent.route?.view==='publish'){
  return publish(null);
 }if(intent?.kind==='favorite'){
   if(intent.ownerId&&intent.ownerId!==c.user.id)return navigate(c.route,{replace:true,force:true});
   return favorite(intent.favoriteKind,intent.id,intent.selected);
  }if(intent?.kind==='navigate')return navigate(intent.route,{replace:true,force:true});return navigate(c.route,{replace:true,force:true});}
 async function closeAuth(){bridge.dismissAuth();setPending(null);await navigate(isPublic(c.route)?c.route:{view:'learn'},{replace:true,force:true});}
 async function actions(event){
  const modified=event.metaKey||event.ctrlKey||event.shiftKey||event.altKey;
  const globalPublish=event.target.closest('a.dock-publish');
  if(globalPublish){
   if(modified||event.button!==0)return;
   event.preventDefault();
  }
  const a=event.target.closest('[data-action]'),nav=event.target.closest('a[data-route],#global-nav [data-view]');
  if(nav){if(event.button!==0||modified||nav.target&&nav.target!=='_self'||nav.hasAttribute('download'))return;event.preventDefault();const target=parseRoute(new URL(nav.getAttribute('href')||nav.href,location.href).search);
  if(cardReader?.dialog.contains(nav)&&(c.route.view==='article'&&target.view==='info'||routeUrl(target)===cardReader.listUrl)){
   closeCardReader(cardReader);return;
  }
  const reader=openCardLink(nav,target);
  if(reader)return reader;
  if(nav.dataset.rankingView&&c.route.view==='rankings'){
   const selected=nav.dataset.rankingView;
   if(paintRankingView(nav.closest('[data-overview-source]'),selected)){
    // Keep the chosen view on the same route object even while a source read is pending.
    // The newly committed markup reapplies it, so no visible tab click is lost.
    if(selected==='table')c.route.rankingView='table';else delete c.route.rankingView;
    history.replaceState(history.state,'',routeUrl(c.route));return;
   }
  }
  if(nav.dataset.rankingAxis&&c.route.view==='rankings')return navigate({...c.route,plot:nav.dataset.rankingAxis},{preserveScroll:true});
  if(c.route.view==='rankings'&&target.view==='rankings'&&!nav.dataset.rankingView){
   if(c.route.rankingView==='table')target.rankingView='table';else delete target.rankingView;
  }
  if(c.route.view==='community'&&target.view==='post')nav.closest('[data-post-id]')?.querySelector('.community-card-title')?.focus({preventScroll:true});
  if(c.route.view==='post'&&target.view==='post'&&c.communityOverlay)return navigate(target,{replace:true,force:true});
  if(nav.classList.contains('community-return')&&c.communityOverlay){closeCommunityPost(c.communityOverlay,c.route);return;}
  if(nav.closest('#rd-dialog'))$('#rd-dialog').close();if(['models','compare','guide'].includes(target.view)&&c.context?.journeyContext)c.journey=mergeJourneyContextPreservingNotes(c.journey||{},c.context.journeyContext);
  const nextSection=sectionFor(target);
  if(nextSection){
   document.querySelectorAll('#global-nav [data-view]').forEach(link=>{
    const active=link.dataset.view===nextSection;
    link.classList.toggle('is-active',active);
    active?link.setAttribute('aria-current','page'):link.removeAttribute('aria-current');
   });
  }
  const tabWrap=nav.closest('.section-tabs');
  if(tabWrap){tabWrap.querySelectorAll('a').forEach(link=>link.classList.toggle('is-active',link===nav));}
  return navigate(target,nav.classList.contains('community-return')?{resumeCommunity:true}:c.route.returnTo==='application-search'&&target.view==='info'&&target.mode==='search'?{resumeSearch:true}:target.view==='rankings'&&nav.closest('[data-purpose-section],[data-ranking-compare],[data-ranking-primary-chart]')?{preserveScroll:true}:{});}
  if(!a&&c.route.view==='community'&&!event.target.closest('a,button,input,select,textarea,summary')){
   const card=event.target.closest('.community-card');
   const post=card?.querySelector('.community-card-title');
   if(post){post.focus({preventScroll:true});return navigate(parseRoute(new URL(post.href,location.href).search));}
  }
  if(!a){
   if(event.button!==0||modified||event.target.closest('a,button,input,select,textarea,summary,details,label,[contenteditable]'))return;
   const card=event.target.closest('[data-card-reader]');
   const title=card?.querySelector('h2 a[data-route],h3 a[data-route]');
   if(title)return openCardLink(title,parseRoute(new URL(title.href).search));
   return;
  }
  const id=a.dataset.modelId||a.dataset.id,v=c.route.view;
  if(v==='work'&&await (await lazyWorkDetail()).handleWorkDetailAction(a,c))return;
  if(['work-edit','my-works'].includes(v)&&await (await lazyWorkEditor()).handleWorkEditorAction(a,c))return;
  if(v==='work-admin'&&await (await lazyWorkAdmin()).handleWorkAdminAction(a,c))return;
  if(['direct-help','my-helps'].includes(v)&&await (await lazyDirectRequest()).handleDirectRequestAction(a,c))return;
  if(['users','friends'].includes(v)&&await (await lazyUsers()).handleUsersAction(a,c))return;
  if(creatorControlViews.has(v)&&await (await lazyCreatorProfile()).handleCreatorAction(a,c))return;
  if(['orders','order','trade-admin'].includes(v)&&await (await lazyTrades()).handleTradeAction(a,c))return;
  if(v==='examples'&&await (await lazyExamples()).handleExampleAction(a,c))return;
  if(v==='case'&&await (await lazyProviders()).handleProviderAction(a,c))return;
  if(['creator','expert','provider-edit','case'].includes(v)&&await (await lazyCaseEditor()).handleCaseEditorAction(a,c))return;
  if(v==='editorial'&&await (await lazyEditorial()).handleEditorialAction(a,c))return;
  if(v==='guide'&&await (await lazyGuide()).handleGuideAction(a,c))return;
  if(v==='compare'&&await (await lazyCompare()).handleComparisonAction(a,c))return;
  switch(a.dataset.action){
   case 'back':if(cardReader)closeCardReader(cardReader);else if(history.state&&history.length>1)history.back();else await navigate({view:c.route.view==='task'?'market':c.route.view==='model'?'models':'info'});break;
   case 'retry':await navigate(c.route,{replace:true,force:true});break;
   case 'ranking-point-details':void lazyRankingDetails().then(m=>m.showRankingPointDetails(a,c));break;
   case 'leaderboard-scope':await navigate({...c.route,scope:a.dataset.scope},{replace:true,preserveScroll:true});break;
   case 'reset':await navigate({view:c.route.view,mode:c.route.mode},{replace:c.route.view!=='market'});break;
   case 'applications-clear':{const next={view:'works'};await navigate(next,{replace:true,preserveScroll:false,deferForInput:false,preserveApplicationDraft:false});break;}
   case 'page':await navigate({...c.route,page:a.dataset.page},{replace:c.route.view!=='market'});break;
   case 'community-compose':{const references=a.dataset.kind&&a.dataset.id?[{kind:a.dataset.kind,id:a.dataset.id}]:['compare','rankings'].includes(c.route.view)?c.comparison.map(id=>({kind:'model',id})):referencesFromContext(c.context);await composeCommunityQuestion({references});break;}
   case 'community-discuss-goal':await composeCommunityQuestion({goal:String(c.journey?.goal||'').trim(),references:[],forceNew:true});break;
   case 'community-select-source':{const writer=c.communityWriter;if(!writer||writer.ownerId!==c.user?.id)break;loadedModules.get('./community-authoring.js')?.captureCommunityEditor(c,$('#redesign-content'));const oldRoute=c.route;c.communitySelections.set(c.user.id,writer.id);await navigate({view:['info','market','models'].includes(a.dataset.view)?a.dataset.view:'info'});if(c.route===oldRoute)c.communitySelections.clear(c.user.id);break;}
   case 'community-return-to-draft':{const owner=c.user?.id,target=owner&&c.communitySelections.get(owner),draft=target&&c.communityDrafts.get(owner,target.postId);if(!draft){bridge.toast('原问题稿已不在当前账号本设备');break;}await navigate({view:'post-edit',id:draft.id,...(draft.baseVersion===0?{new:'1'}:{})});c.communitySelections.clear(owner);break;}
   case 'community-cancel-source':if(c.user){const saved=c.communitySelections.clear(c.user.id);$('.community-source-selection')?.remove();bridge.toast(saved?'已取消选择，原问题稿保留':'本页已取消，选择状态未能保存，刷新后请重新核对');}break;
   case 'community-post-task':{const id=c.route.view==='post'?c.route.id:null;if(!id)break;const {item}=await c.get('/api/public/references',{kind:'post',id});await publish({title:'根据社区讨论整理我的需求',description:'请按照我的实际情况填写问题、输入资料、期望交付与验收方式。',journeyContext:{postIds:[id]}});break;}
   case 'publish':if(c.route.view==='market'&&c.route.industry&&c.route.industry!=='all')await publish({industryId:c.route.industry});else await publish();break;
   case 'messages':await navigate({view:'rooms'});break;
   case 'ranking-reload':await navigate(c.route,{replace:true,force:true,preserveScroll:true});break;
   case 'ranking-check':await c.rankingStatusRefresh?.();break;
   case 'ranking-export':{const s=c.rankingDashboard?.boards.find(b=>b.source.id===a.dataset.sourceId)?.visibleSnapshot;if(!s)break;const {rankingsCsv}=await lazyRankingCharts();const url=URL.createObjectURL(new Blob([rankingsCsv(s)],{type:'text/csv;charset=utf-8'})),anchor=document.createElement('a');anchor.href=url;anchor.download='ai-ranking-'+a.dataset.sourceId+'.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;}
   case 'order-page':await navigate({...ordersRoute,page:a.dataset.page},{replace:true});break;
   case 'order-conversation':await navigate({view:'rooms',room:a.dataset.roomIdLink});break;
   case 'orders-return':await navigate(ordersRoute);break;
   case 'app':{const config=await request('/api/public/config');showDialog('APP 下载',config.appAvailable?Object.entries(config.downloads).map(([platform,d])=>`<p><a href="${h(d.url)}" target="_blank" rel="noopener noreferrer">下载 ${h(platform)}</a></p>`).join(''):'<p>APP 暂未上线，请继续使用网页版。</p>');break;}
   case 'close-dialog':$('#rd-dialog').close();leaveTarget=null;break;
   case 'leave-publish':{const next=leaveTarget;$('#rd-dialog').close();leaveTarget=null;c.dirty=false;if(next)await navigate(next.route,{...next,force:true});break;}
   case 'contact':await contact(a.dataset.taskId);break;
   case 'favorite':await favorite(a.dataset.kind,a.dataset.id);break;
   case 'favorite-type':favoriteType=a.dataset.kind;bridge.getState().profileExpanded=false;await bridge.renderLegacy({view:'profile',section:'favorites'});break;
   case 'compare-toggle':case 'compare-remove':{const present=c.comparison.includes(id);if(!present&&c.comparison.length>=4){bridge.toast('最多比较4个模型');break;}c.comparison=present?c.comparison.filter(x=>x!==id):[...c.comparison,id];writeLocal('mijie.compare.v1',c.comparison,true);if(c.route.view==='rankings')await navigate(c.route,{replace:true,preserveScroll:true});else if(c.route.view==='compare')await navigate({view:'compare',ids:c.comparison.join(',')},{replace:true});else {document.querySelectorAll('[data-action="compare-toggle"]').forEach(b=>{const selected=c.comparison.includes(b.dataset.modelId);b.textContent=selected?'移出对比':'加入对比';b.setAttribute('aria-pressed',String(selected));});shell();}break;}
   case 'compare-open':if(c.comparison.length>=2)await navigate({view:'compare',ids:c.comparison.join(',')});break;
   case 'compare-clear':c.comparison=[];writeLocal('mijie.compare.v1',[],true);await navigate(c.route.view==='rankings'?c.route:{view:'models'},{replace:true,preserveScroll:c.route.view==='rankings'});break;
   case 'compare-publish':await publish({kind:'compare',ids:String(c.route.ids||'').split(','),title:'请帮我选择并落地合适的 AI',description:'我在比较几款 AI，请根据实际业务、预算和交付要求提供方案。'});break;
   case 'industry-publish':{if(!c.industry)break;const {item:app}=await c.get('/api/public/applications/'+encodeURIComponent(a.dataset.id));await publish({kind:'industry',industryId:c.industry.id,applicationId:app.id,title:app.taskTemplate?.title||'参考应用资料整理我的需求',description:app.taskTemplate?.description||'请填写你要解决的问题、已有资料与期望交付。应用材料仅作背景'});break;}
   case 'use-task-example':if(c.task?.isDemo){const t=c.task;c.draft=createDraftFromContext({industryId:t.industryId,title:t.title,description:t.description,existingDraft:{category:t.category,budget:t.budget,deadline:t.deadline,tags:[...t.tags]}});await publish(null);}break;
   case 'duplicate-task':c.draft=createDraftFromContext({existingDraft:{...c.task,id:undefined,requestId:undefined}});c.draft.requestId=clientId();c.draft.context=null;await publish(null);break;
   case 'task-rooms':await requireLogin({kind:'navigate',route:{view:'rooms'}},()=>bridge.taskRooms(a.dataset.taskId));break;
   case 'close-task':if(confirm('关闭招募后不再建立新的任务会话，已有会话和订单仍会保留。确定关闭？')){await request(`/api/demands/${encodeURIComponent(a.dataset.taskId)}/status`,{method:'PATCH',body:JSON.stringify({status:'closed'})});await navigate(c.route,{replace:true});}break;
   case 'save-draft':{
    const warned=c.warnedStorage;draftFromForm();
    if(!c.draftSaveFailed){c.dirty=false;bridge.toast('草稿已保存');}
    else if(warned)bridge.toast('草稿未能保存到设备，请先备份正文。','warning');
    break;
   }
   case 'remove-journey-refs':case 'remove-context':case 'remove-draft-source':draftFromForm();c.draft=removeDraftSource(c.draft,a.dataset.action==='remove-draft-source'?a.dataset.sourceKind:undefined,a.dataset.sourceId);c.draftNotice='已移除所选引用，手工需求文字和任务分类保持。';storeDraft();await navigate(c.route,{replace:true,force:true});break;
   case 'recheck-draft-sources':draftFromForm();await navigate(c.route,{replace:true,force:true});break;
   case 'cancel-publish':await navigate({view:'market',mode:'publish'});break;
   case 'case-search-publish':{
    const query=String(c.route.q||'').trim();
    if(!query||c.route.view!=='works')break;
    c.user=bridge.getUser();
    const existing=currentTaskDraft();
    if(existing.description&&!existing.description.includes(query)){
     const combined=existing.description+'\n\n'+query;
     if(combined.length>2000){bridge.toast('现有需求说明空间不足，请先整理草稿。');break;}
     existing.description=combined;
     c.draft=existing;
    }
    await publish({title:query.slice(0,80),description:query});
    break;
   }
   case 'works-publish-intent':bridge.toast('作品上架即将开放，现在可以先到任务广场公开招募。');break;
  }
 }
 function mount(){
  globalDock=mountGlobalDock($('.app-shell'),{
   onLogin:()=>bridge.showAuth(),
   onSearch(scope,q){
    const target=dockSearchRoute(scope,q);
    if(target.view==='work')return navigate(target);
    if(scope==='applications')return navigate(applicationSearchRoute(c.route.view==='info'&&c.route.mode==='search'?c.route:{industry:c.route.industry,task:c.route.task},{q,page:1}));
    if(scope==='works'||scope==='users')return navigate(target);
    return navigate({...(target.view===c.route.view&&c.route.mode!=='search'?c.route:{}),...target,q,page:1});
   }
  });
  const sectionNav=document.createElement('div');sectionNav.id='section-navigation';$('.main').prepend(sectionNav);
  const content=document.createElement('section');content.id='redesign-content';$('.main').append(content);
  request('/api/public/config').then(cfg=>{const appBtn=document.querySelector('[data-app-download-button]');if(appBtn)appBtn.hidden=!cfg?.appAvailable;}).catch(()=>{});
  const mobile=composeViewport;
  mobileHeader=mountMobileHeader(globalDock.header,mobile);
  mobile.addEventListener('change',syncComposeViewport);
  const bar=document.createElement('div');bar.id='comparison-bar';bar.className='comparison-bar is-hidden';document.body.append(bar);
  const dialog=document.createElement('dialog');dialog.id='rd-dialog';dialog.className='modal rules-modal';document.body.append(dialog);
  const close=document.createElement('button');close.id='auth-dismiss';close.className='auth-dismiss';close.type='button';close.textContent='返回浏览 ×';close.addEventListener('click',closeAuth);$('#auth-modal').append(close);
  document.addEventListener('error',event=>{const image=event.target;if(image.matches?.('[data-news-image],[data-news-cover]')&&!image.dataset.fallback){image.dataset.fallback='1';image.hidden=true;const container=image.closest('.news-cover');if(container){container.classList.add('image-unavailable');const note=document.createElement('span');note.className='image-unavailable-note';note.textContent=container.dataset.newsCoverKind==='editorial'?'封面暂时无法加载，文字仍可阅读':'原文图片暂时无法加载，点击阅读报道';container.append(note);}const label=container?.querySelector('.cover-credit,figcaption');if(label)label.textContent=container?.dataset.newsCoverKind==='editorial'?'栏目封面暂不可用':'原文配图暂不可用';}else if(image.matches?.('[data-ai-logo]'))image.hidden=true;},true);
  document.addEventListener('click',event=>{Promise.resolve(actions(event)).catch(error=>bridge.toast(error.message,'error'));});
  document.addEventListener('submit',async event=>{const form=event.target;
   if(form.id==='works-hub-filters'){
    event.preventDefault();
    const f=new FormData(form);
    await navigate(dockSearchRoute('works',String(f.get('q')||'').trim()));
    return;
   }
   if(form.id==='info-feed-filters'){
    if(event.defaultPrevented)return;event.preventDefault();
    if(c.route.view!=='info'||c.route.mode==='search')return;
    const fields=Object.fromEntries(new FormData(form)),next=infoFeedRoute(c.route,{q:fields.q?.trim(),industry:fields.industry,task:fields.task,page:1});
    await navigate(next,{deferForInput:false});return;
   }
   if(form.id==='work-editor-form'){event.preventDefault();await (await lazyWorkEditor()).handleWorkEditorSubmit(form,c,event.submitter);return;}
   if(form.id==='direct-help-form'||form.id==='direct-help-consent-form'){event.preventDefault();await (await lazyDirectRequest()).handleDirectRequestSubmit(form,c);return;}
   if(form.id==='friend-request-form'){event.preventDefault();await (await lazyUsers()).handleUsersSubmit(form,c);return;}
   if(form.id==='creator-case-form'){event.preventDefault();await (await lazyCreatorProfile()).handleCreatorSubmit(form,c);return;}
   if(form.id.startsWith('trade-')){event.preventDefault();await (await lazyTrades()).handleTradeSubmit(form,c);return;}if(form.matches('.direction-review-form')){event.preventDefault();await (await lazyDirectionEditor()).handleDirectionReview(form,c,event.submitter);return;}if(!['model-filters','publish-form','news-filters','order-filters','ranking-filters','leaderboard-filters','purpose-ranking-filters','ranking-compare-search','editorial-form','guide-form','api-cost-form','creator-profile-form','provider-form','provider-invite-form','case-editor-form','application-filters','application-search-filters'].includes(form.id))return;event.preventDefault();try{
    if((['creator','expert','provider-edit'].includes(c.route.view)&&await (await lazyCreatorProfile()).handleCreatorSubmit(form,c))||(c.route.view==='case'&&await (await lazyProviders()).handleProviderSubmit(form,c))||(['creator','expert','provider-edit','case'].includes(c.route.view)&&await (await lazyCaseEditor()).handleCaseEditorSubmit(form,c))||(c.route.view==='editorial'&&await (await lazyEditorial()).handleEditorialSubmit(form,c))||(c.route.view==='guide'&&await (await lazyGuide()).handleGuideSubmit(form,c))||(c.route.view==='compare'&&(await lazyCompare()).handleComparisonSubmit(form,c)))return;
    if(form.id==='ranking-compare-search'){const f=new FormData(form);await navigate({...c.route,compareQ:f.get('compareQ'),comparePage:1},{replace:true,preserveScroll:true});return;}
    if(form.id==='purpose-ranking-filters'){await updatePurposeRankingFilters(form);return;}
    if(form.id==='leaderboard-filters'){await updateLeaderboardFilters(form);return;}
    if(form.id==='ranking-filters'){await updateRankingFilters(form);return;}
    if(form.id==='publish-form'){
     const submit=form.querySelector('#publish-submit');
     if(submit.disabled||!c.draft||!c.user)return;
     draftFromForm();
     const check=validateTaskDraft(c.draft);
     if(!check.valid){
      const page=await lazyPublish();
      if(form.isConnected)page.showPublishError(form,check.fieldErrors);
      return;
     }
     const sent=c.draft,ownerId=c.user.id;
     submit.disabled=true;form.inert=true;
     try{
      const task=await request('/api/demands',{method:'POST',body:JSON.stringify(sent)});
      if(c.draft!==sent||c.user?.id!==ownerId||!form.isConnected)return;
      removeLocal(`mijie.taskDrafts.${ownerId}.v1`);removeLocal('mijie.guestDraft.v1',true);
      c.inviteAfterPublish={taskId:task.id,profileId:sent.journeyContext?.preferredExpertId};
      c.dirty=false;c.draft=null;
      await navigate({view:'task',id:task.id},{force:true});
      bridge.toast('任务已发布');
     }catch(e){
      if(!form.isConnected||c.user?.id!==ownerId)return;
      bridge.toast(e.message||'任务发布失败，请重试','warning');
      if(e.status===401){setPending({kind:'publish'});bridge.showAuth();}
     }finally{submit.disabled=false;form.inert=false;}
     return;
    }
    if(form.id==='community-filters'){const fields=new FormData(form);await navigate({view:'community',q:fields.get('q').trim(),topic:c.route.topic,format:c.route.format,sort:c.route.sort,tag:c.route.tag,limit:c.route.limit,page:1},{replace:true});return;}
    if(form.id==='application-search-filters'){const f=new FormData(form),query=Object.fromEntries(f);query.q=String(f.get('q')||'').trim();query.sort=form.querySelector('[name=sort]').value;await navigate(applicationSearchRoute({}, {...query,page:1,...(c.route.limit?{limit:c.route.limit}:{})}),{replace:true,preserveScroll:true,deferForInput:false,syncAppliedGlobal:true});return;}
    if(form.id==='application-filters'){const f=new FormData(form);await navigate({view:'works'},{replace:true,preserveScroll:false,deferForInput:false});return;}const f=new FormData(form),query=Object.fromEntries(f);if(form.id==='model-filters'){query.capability=f.getAll('capability').join(',');query.currency=query.currency||'USD';}await navigate({view:form.id==='order-filters'?'orders':c.route.view,...(c.route.mode?{mode:c.route.mode,category:c.route.category}:{}),...(form.id==='news-filters'?{scope:c.route.scope,category:c.route.category,task:c.route.task}:{}),...query,page:1},{replace:true});
   }catch(e){bridge.toast(e.message,'error');}});
  document.addEventListener('input',event=>{if(event.target.closest('#publish-form'))draftFromForm();});
  document.addEventListener('change',event=>{
   const target=event.target,form=target.closest('#ranking-filters');
   if(['work-edit','my-works'].includes(c.route.view))void lazyWorkEditor().then(m=>m.handleWorkEditorChange(target,c)).catch(e=>bridge.toast(e.message,'error'));
   if(target.matches('#purpose-ranking-filters [name=purposeSource]'))updatePurposeRankingFilters(target.form).catch(e=>bridge.toast(e.message,'error'));
   if(target.matches('#leaderboard-filters [name=source]'))updateLeaderboardFilters(target.form,true).catch(e=>bridge.toast(e.message,'error'));
   if(form)updateRankingFilters(form,target.name).catch(e=>bridge.toast(e.message,'error'));
   if(target.matches('[name^="metric."]'))navigate({...c.route,[target.name]:target.value},{replace:true,preserveScroll:true});
   if(target.matches('[data-ranking-model]')){const sid=target.dataset.sourceId,id=target.dataset.rankingModel,selection=c.rankingSelections[sid]||[];if(target.checked&&!selection.includes(id)&&selection.length>=4){target.checked=false;bridge.toast('同源能力对比最多4个模型');return;}c.rankingSelections[sid]=target.checked?[...new Set([...selection,id])]:selection.filter(x=>x!==id);for(const peer of target.closest('[data-source-card]')?.querySelectorAll('[data-ranking-model]')||[]){if(peer.dataset.rankingModel===id)peer.checked=target.checked;}const s=c.rankingDashboard.boards.find(b=>b.source.id===sid)?.visibleSnapshot,panel=document.querySelector(`[data-chart-for="${CSS.escape(sid)}"]`);if(s&&panel)void lazyRankingCharts().then(({renderRankingChart})=>{panel.innerHTML=renderRankingChart(s,{chart:c.route.chart||'ranking',top:c.route.top||10,selected:c.rankingSelections[sid],sort:s.effectiveSort||c.route.sort||'performance'});});}
   if(target.matches('#model-filters [name=pricingMode]')){const fields=new FormData(target.form),query=Object.fromEntries(fields);query.capability=fields.getAll('capability').join(',');delete query.maxInput;delete query.maxOutput;delete query.maxMonthly;delete query.maxPerImage;query.sort='best_match';navigate({view:'models',...query},{replace:true});}
  });
  readerViewport.addEventListener('change',()=>{
   if(readerView(c.route)||c.route.view==='task'&&cardReader)navigate(c.route,{replace:true,force:true,preserveScroll:true});
  });
  window.addEventListener('popstate',()=>{
   navigate(parseRoute(location.search),{fromHistory:true,force:true});
  });
 }
 async function updatePurposeRankingFilters(form){const value=new FormData(form).get('purposeSource');await navigate({...c.route,view:'rankings',purposeSource:value,purposePlot:undefined},{replace:true,preserveScroll:true});}
 async function updateLeaderboardFilters(form,sourceChanged=false){const f=new FormData(form),query={...c.route,...Object.fromEntries(f),view:'rankings'};delete query.sources;if(sourceChanged){delete query.plot;delete query.dimension;for(const k of Object.keys(query))if(k.startsWith('metric.'))delete query[k];}await navigate(query,{replace:true,preserveScroll:true});}
 async function updateRankingFilters(form,changed){const fields=new FormData(form),query={...c.route,...Object.fromEntries(fields),sources:fields.getAll('sources').join(',')||'none'};delete query.source;if(['dimension','scenario'].includes(changed))for(const k of Object.keys(query))if(k.startsWith('metric.'))delete query[k];await navigate({...query,view:'rankings'},{replace:true,preserveScroll:true});}
 mount();mountDiscussionBadge(c,bridge);
 return {start:()=>navigate(parseRoute(location.search),{replace:true}),navigate,publish,authenticated,closeAuth,syncLegacy,afterLegacyRender,enhanceProfile,syncDockAccount:()=>globalDock.update(bridge.getUser()),loggedOut:()=>{if(workStudio){c.abort?.abort();workStudio=null;}captureReplyDraft(c,$('#redesign-content'));const ca=loadedModules.get('./community-authoring.js');if(ca){ca.captureCommunityEditor(c,$('#redesign-content'));ca.stopCommunityWriter(c);}if(c.route.view==='publish')draftFromForm();setPending(null);c.replyWriter=null;c.user=null;c.draft=null;c.draftNotice=null;c.journey=null;c.dirty=false;favoriteType='task';return navigate({view:'learn'},{replace:true,force:true});},get route(){return c.route;}};
}
