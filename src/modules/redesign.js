import {renderCommunity,renderPost,renderMyPosts,renderPostEditor,renderCommunityAdmin,renderNotifications,handleCommunitySubmit,handleCommunityAction,stashPostDraft} from '../pages/community.js';
import {mountRelated} from './related-content.js';
import {renderTimeline} from '../pages/timeline.js';
import {mountComments} from './comments.js';
import {renderModeration,handleModerationSubmit} from '../pages/moderation.js';
import {renderSearch} from '../pages/search.js';
import {renderMetrics} from '../pages/metrics.js';
import {mountDiscoveryEvents} from './discovery-events.js';
import {renderHome} from '../pages/home.js';
import {renderLearn} from '../pages/learn.js';
import {renderApplications} from '../pages/applications.js';
import {renderUseAI} from '../pages/use-ai.js';
import {renderClassifications,handleClassificationSubmit} from '../pages/classification-editor.js';
import{renderTradeCentre,renderTradeWorkspace,renderTradeAdmin,handleTradeAction,handleTradeSubmit}from'../pages/trades.js';
import {showRankingPointDetails} from './ranking-point-details.js';
import {clientId} from './client-id.js';
import {renderExamples,handleExampleAction} from '../pages/examples.js';
import {parseRoute,routeUrl,isPublic,routeSection} from './router.js';
import {request,queryPath} from './api-client.js';
import {readLocal,writeLocal,removeLocal} from './client-storage.js';
import {createDraftFromContext,validateTaskDraft} from './task-drafts.js';
import {h,link,button,empty,capabilityLabels} from './shared-ui.js';
import {renderInfo,renderArticle,renderIndustry} from '../pages/info.js';
import {mountNewsFeedControls} from './news-feed-controls.js';
import {mountRankingControls} from './ranking-controls.js';
import {renderRankings} from '../pages/rankings.js';
import {renderModels,renderModel} from '../pages/models.js';
import {renderCompare,handleComparisonAction,handleComparisonSubmit} from '../pages/compare.js';
import {renderMarket,renderTask} from '../pages/market.js';
import {renderProvider,renderProviderEdit,renderCase,handleProviderAction,handleProviderSubmit} from '../pages/providers.js';
import {handleCaseEditorAction,handleCaseEditorSubmit} from '../pages/case-editor.js';
import {renderPublish} from '../pages/publish.js';
import {renderRankingChart,rankingsCsv} from './ranking-charts.js';
import {renderGuide,handleGuideAction,handleGuideSubmit} from '../pages/guide.js';
import {mergeJourneyContext} from './journey-context.js';
import {runContentTransition} from './portal-interactions.js';
import {renderEditorial,handleEditorialAction,handleEditorialSubmit} from '../pages/editorial.js';
export function createRedesign(bridge){
 const $=s=>document.querySelector(s);
 const renderers={community:renderCommunity,post:renderPost,'my-posts':renderMyPosts,'post-editor':renderPostEditor,'community-admin':renderCommunityAdmin,notifications:renderNotifications,timeline:renderTimeline,moderation:renderModeration,search:renderSearch,metrics:renderMetrics,home:renderHome,learn:renderLearn,applications:renderApplications,'use-ai':renderUseAI,classifications:renderClassifications,orders:renderTradeCentre,order:renderTradeWorkspace,'trade-admin':renderTradeAdmin,info:renderInfo,article:renderArticle,industry:renderIndustry,rankings:renderRankings,models:renderModels,model:renderModel,compare:renderCompare,market:renderMarket,task:renderTask,publish:renderPublish,editorial:renderEditorial,guide:renderGuide,examples:renderExamples,expert:renderProvider,case:renderCase,'provider-edit':renderProviderEdit};
 const c={user:bridge.getUser(),route:parseRoute(location.search),comparison:readLocal('mijie.compare.v1',[],true),draft:null,context:null,task:null,industry:null,dirty:false,sequence:0,abort:null};
 let pending=readLocal('mijie.pendingIntent.v1',null,true),leaveTarget=null,favoriteType='task',favoriteRender=0,ordersRoute={view:'orders'},rankingTimer=null,unmountRankings=null,unmountNews=null,unmountDiscovery=null,unmountComments=null,unmountRelated=null;
 c.get=(path,query)=>request(queryPath(path,query),{signal:c.abort?.signal});
 c.loginForDiscussion=(expired=false)=>{if(expired){bridge.getState().data=null;c.user=null;}return requireLogin({kind:'navigate',route:c.route},()=>navigate(c.route,{replace:true,force:true}));};
 c.navigate=navigate;c.publish=publish;c.toast=bridge.toast;c.storeDraft=storeDraft;c.showDialog=showDialog;
 c.isFavorite=(kind,id)=>c.user&&readLocal(favKey(kind),[]).includes(id);
 const favKey=kind=>kind==='task'?`mijie.favorites.${c.user?.id}`:`mijie.${kind}Favorites.${c.user?.id}.v1`;
 function setPending(value){pending=value;value?writeLocal('mijie.pendingIntent.v1',value,true):removeLocal('mijie.pendingIntent.v1',true);}
 function requireLogin(intent,action){c.user=bridge.getUser();if(c.user)return action();setPending(intent);bridge.showAuth();return false;}
 function showDialog(title,html){$('#rd-dialog').innerHTML=`<header><h2>${h(title)}</h2>${button('关闭','close-dialog','','text-button')}</header><div class="modal-body">${html}</div>`;if(!$('#rd-dialog').open)$('#rd-dialog').showModal();}
 function shell(){
  c.user=bridge.getUser();document.body.classList.add('redesign-active');
  const info=['home','learn','applications','info','article','industry','rankings','models','model','compare'].includes(c.route.view);
  document.querySelectorAll('#global-nav [data-view]').forEach(a=>{const active=a.dataset.view===routeSection(c.route,c.contentType);a.classList.toggle('is-active',active);active?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');});
  $('#identity-name').textContent=c.user?.name||'登录 / 注册';$('#identity-role').textContent=c.user?.company||'登录后发布、接单与沟通';
  if(!c.user){$('#identity-avatar').textContent='觅';$('#identity-avatar').classList.remove('has-img');}
  if(c.user?.isAdmin&&c.user.emailVerified&&!c.user.isDemo){if(!$('#operator-entry'))$('.global-account').insertAdjacentHTML('afterbegin','<a id="operator-entry" data-route href="?view=editorial">内容管理</a><a id="community-admin-entry" data-route href="?view=community-admin">社区管理</a>');}else {$('#operator-entry')?.remove();$('#community-admin-entry')?.remove();}
  if(c.user?.isAdmin&&c.user.emailVerified&&!c.user.isDemo){if(!$('#classification-entry'))$('.global-account').insertAdjacentHTML('afterbegin','<a id="classification-entry" data-route href="?view=classifications">分类维护</a><a id="metrics-entry" data-route href="?view=metrics">效果统计</a><a id="moderation-entry" data-route href="?view=moderation">评论管理</a>');}else {$('#classification-entry')?.remove();$('#metrics-entry')?.remove();$('#moderation-entry')?.remove();}
  if(c.user?.isAdmin&&!c.user.isDemo){if(!$('#trade-operator-entry'))$('.global-account').insertAdjacentHTML('afterbegin','<a id="trade-operator-entry" data-route href="?view=trade-admin">交易协调</a>');}else $('#trade-operator-entry')?.remove();
  const float=['info','article','industry','rankings','models','model','compare','market','task','publish'].includes(c.route.view);
  $('#floating-actions').classList.toggle('is-hidden',!float);$('.main').classList.toggle('has-floating-actions',float);
  $('#search-scope').value=['home','search','community','post'].includes(c.route.view)?'all':info?(c.route.view==='rankings'?'rankings':['models','model','compare'].includes(c.route.view)?'models':'news'):'tasks';$('#site-search').value=c.route.q||'';
  $('#comparison-bar').innerHTML=c.comparison.length?`<span>已选 ${c.comparison.length}/4 个模型</span>${button('去对比','compare-open',c.comparison.length<2?'disabled':'','primary-button')}${button('清空','compare-clear')}`:'';
  $('#comparison-bar').classList.toggle('is-hidden',!c.comparison.length||!['rankings','models','model','compare'].includes(c.route.view));
 }
 function storeDraft(){if(!c.draft)return;c.draft.updatedAt=new Date().toISOString();if(c.user)c.draft.ownerId=c.user.id;const saved=writeLocal(c.user?`mijie.taskDrafts.${c.user.id}.v1`:'mijie.guestDraft.v1',c.draft,!c.user);if(!saved){if(!c.warnedStorage)bridge.toast('浏览器不允许保存草稿，当前内容仅在本次页面中保留，请先复制备份');c.warnedStorage=true;if($('#draft-save-status'))$('#draft-save-status').textContent='浏览器未能保存草稿，刷新可能丢失，请复制备份。';}}
 function draftFromForm(){const form=$('#publish-form');if(!form||!c.draft)return;const f=new FormData(form);Object.assign(c.draft,{title:String(f.get('title')||''),description:String(f.get('description')||''),budget:f.get('budget'),category:f.get('category'),industryId:f.get('industryId')||null,deadline:f.get('deadline'),tags:String(f.get('tags')||'').split(/[,，、]/).map(s=>s.trim()).filter(Boolean)});if(c.draft.journeyContext){c.draft.journeyContext.goal=String(f.get('journeyGoal')||'');c.draft.journeyContext.deliverables=String(f.get('journeyDeliverables')||'').split('\n').map(s=>s.trim()).filter(Boolean);c.draft.journeyContext.constraints={...c.draft.journeyContext.constraints,budgetNote:String(f.get('journeyBudgetNote')||'')};}c.dirty=true;storeDraft();}
 async function publish(context=c.context){
  c.user=bridge.getUser();
  const stored=readLocal(c.user?`mijie.taskDrafts.${c.user.id}.v1`:'mijie.guestDraft.v1',null,!c.user);
  const existing=c.draft||stored;
  if(context)context={...context,journeyContext:mergeJourneyContext(c.journey||{},context.journeyContext||{})};
  c.draft=context?createDraftFromContext({...context,existingDraft:existing&&Date.parse(existing.expiresAt)>Date.now()?existing:{}}):existing||createDraftFromContext();
  if(Date.parse(c.draft.expiresAt)<Date.now()){c.draft=createDraftFromContext();bridge.toast('原草稿已过期，已新建草稿');}
  storeDraft();return requireLogin({kind:'publish'},()=>navigate({view:'publish',draft:c.draft.id}));
 }
 async function contact(id){return requireLogin({kind:'contact',id},()=>bridge.contact(id));}
 async function favorite(kind,id){return requireLogin({kind:'favorite',favoriteKind:kind,id},async()=>{const list=readLocal(favKey(kind),[]),has=list.includes(id);writeLocal(favKey(kind),has?list.filter(x=>x!==id):[...list,id]);bridge.toast(has?'已取消收藏':'已收藏到当前账号、本设备');if(kind==='task')bridge.refreshFavorites();await navigate(c.route,{replace:true,force:true});});}
 async function navigate(route,{replace=false,fromHistory=false,force=false,preserveScroll=false}={}){
  const focused=document.activeElement,focusName=focused?.name,selection=typeof focused?.selectionStart==='number'?focused.selectionStart:null;
  const scrollBefore=window.scrollY,openBefore=preserveScroll?[...document.querySelectorAll('[data-source-card]')].map(e=>[e.dataset.sourceCard,e.open]):[];
  route=parseRoute(routeUrl(route));
  if(route.view==='compare'){c.comparison=[...new Set(String(route.ids||'').split(',').filter(Boolean))].slice(0,4);writeLocal('mijie.compare.v1',c.comparison,true);}
  if(route.view==='orders')ordersRoute={...route};
  if(c.route.view==='publish'&&c.dirty&&route.view!=='publish'&&!force){leaveTarget={route,replace,fromHistory};showDialog('离开编辑？',`<p>草稿已保存在当前设备。你可以继续编辑，或保存草稿并离开。</p>${button('继续编辑','close-dialog')}${button('保存并离开','leave-publish','','primary-button')}`);return;}
  if(!isPublic(route)&&!bridge.getUser()){if(route.view==='publish'){c.draft=c.draft||readLocal('mijie.guestDraft.v1',null,true)||createDraftFromContext();}setPending({kind:'navigate',route});if(!$('#redesign-content').dataset.ready)await navigate({view:'info'},{replace:true,force:true});bridge.showAuth();return;}
  if(!fromHistory){history.replaceState({...history.state,scrollY:window.scrollY},'',location.href);history[replace?'replaceState':'pushState']({},'',routeUrl(route));}
  c.route=route;c.contentType=null;c.context=null;c.task=null;c.industry=null;c.abort?.abort();c.abort=new AbortController();const seq=++c.sequence;
  unmountRelated?.();unmountRelated=null;unmountComments?.();unmountComments=null;unmountDiscovery?.();unmountDiscovery=null;clearInterval(rankingTimer);unmountRankings?.();unmountRankings=null;unmountNews?.();unmountNews=null;
  if(route.view==='compare'){const ids=[...new Set(String(route.ids||'').split(',').filter(Boolean))];if(ids.length<=4){c.comparison=ids;writeLocal('mijie.compare.v1',ids,true);}}
  bridge.stopPolling();document.body.classList.remove('auth-pending');shell();
  if(!renderers[route.view]){if(c.user){$('#redesign-content').classList.add('is-hidden');try{await bridge.renderLegacy(route,()=>seq===c.sequence);if(seq===c.sequence)shell();}catch(error){if(seq!==c.sequence)return;$('#workspace').classList.add('is-hidden');$('#profile-view').classList.add('is-hidden');$('#redesign-content').classList.remove('is-hidden');$('#redesign-content').innerHTML=empty(error.message);$('#redesign-content').dataset.ready='true';if(error.status===401){setPending({kind:'navigate',route});bridge.showAuth();}}}return;}
  $('#workspace').classList.add('is-hidden');$('#profile-view').classList.add('is-hidden');$('.topbar').classList.add('is-hidden');$('#market-summary').classList.add('is-hidden');$('#mobile-pipeline').classList.add('is-hidden');
  const content=$('#redesign-content');content.classList.remove('is-hidden');content.dataset.ready='false';content.setAttribute('aria-busy','true');if(!content.innerHTML.trim())content.innerHTML='<div class="rd-loading" role="status">正在加载…</div>';document.body.dataset.view=route.view;
  if(route.view==='publish'){c.draft=c.draft||readLocal(`mijie.taskDrafts.${c.user.id}.v1`,null)||createDraftFromContext();c.dirty=false;}
  try{const html=await renderers[route.view](route,c);if(seq!==c.sequence)return;shell();await runContentTransition(()=>{if(seq===c.sequence)content.innerHTML=html;});if(seq!==c.sequence)return;content.dataset.ready='true';content.setAttribute('aria-busy','false');unmountDiscovery=mountDiscoveryEvents(content,c);unmountComments=mountComments(content,c);unmountRelated=mountRelated(content);if(preserveScroll&&focusName){const el=content.querySelector('[name="'+CSS.escape(focusName)+'"]');el?.focus({preventScroll:true});if(selection!==null&&el?.setSelectionRange)try{el.setSelectionRange(selection,selection);}catch{}}for(const [id,open] of openBefore){const card=document.querySelector(`[data-source-card="${CSS.escape(id)}"]`);if(card)card.open=open;}window.scrollTo({top:preserveScroll?scrollBefore:fromHistory?(history.state?.scrollY||0):0,behavior:'instant'});if(route.view==='info'){unmountNews=mountNewsFeedControls(content,{onNotice:text=>c.newsNotice=text,onUpdated:()=>navigate(c.route,{replace:true,preserveScroll:true,force:true})});}if(route.view==='rankings'){unmountRankings=mountRankingControls(content);rankingTimer=setInterval(async()=>{if(document.hidden||c.route.view!=='rankings')return;try{const status=await request('/api/public/rankings/status');if(seq===c.sequence&&status.revision!==c.rankingVersion){const notice=$('#ranking-revision-notice');if(notice)notice.hidden=false;}}catch{/* Keep the current visible data on transient network failures. */}},60000);}}
  catch(error){if(error.name==='AbortError'||seq!==c.sequence)return;if(error.status===401){setPending({kind:'navigate',route});bridge.showAuth();}content.innerHTML=empty(error.message);content.dataset.ready='true';}
 }
 function syncLegacy(method='replaceState'){
  const s=bridge.getState();if(!['rooms','orders','profile'].includes(s.view))return;
  const route=s.view==='rooms'?{view:'rooms',...(s.selectedRoomId?{room:s.selectedRoomId}:{})}:s.view==='profile'?{view:'profile',section:s.profileSection}:c.route.view==='order'&&s.selectedOrderId?{view:'order',id:s.selectedOrderId}:{view:'orders',status:s.orderStatus||'all',role:s.orderRole||'all',page:s.orderPage||1};
  c.route=route;history[method]({...history.state},'',routeUrl(route));shell();
 }
 function afterLegacyRender(){if(['rooms','orders','profile'].includes(bridge.getState().view)&&!$('#workspace').classList.contains('is-hidden')||bridge.getState().view==='profile'){syncLegacy();$('.topbar').classList.remove('is-hidden');$('#redesign-content').classList.add('is-hidden');} }
 async function enhanceProfile(){if(!$('#provider-profile-entry')){const el=document.createElement('a');el.id='provider-profile-entry';el.dataset.route='';el.href='?view=provider-edit';el.className='secondary-button';el.textContent='我的公开服务资料';$('#profile-section-subtitle')?.after(el);}
  const state=bridge.getState(),version=++favoriteRender;c.user=bridge.getUser();if(!c.user)return;
  let tabs=$('#favorite-types');
  if(!tabs){tabs=document.createElement('div');tabs.id='favorite-types';tabs.className='rd-chip-row';$('#profile-section-subtitle').after(tabs);}
  tabs.classList.toggle('is-hidden',state.profileSection!=='favorites');if(state.profileSection!=='favorites')return;
  tabs.innerHTML=[['task','任务'],['article','资讯'],['model','模型']].map(([kind,label])=>button(label,'favorite-type',`data-kind="${kind}" aria-pressed="${kind===favoriteType}"`,kind===favoriteType?'primary-button':'secondary-button')).join('');
  const total=['task','article','model'].reduce((n,k)=>n+readLocal(favKey(k),[]).length,0);$('#profile-favorites-count').textContent=total;
  if(favoriteType==='task')return;
  const ids=readLocal(favKey(favoriteType),[]),kind=favoriteType;
  $('#profile-view-all').classList.toggle('is-hidden',ids.length<=6);$('#profile-view-all').firstChild.textContent=state.profileExpanded?'收起列表':'查看全部';$('#profile-view-all').setAttribute('aria-expanded',String(state.profileExpanded));$('#profile-section-subtitle').textContent='仅保存在当前账号、本设备；条目下架后可移除收藏';
  $('#profile-content-list').innerHTML=ids.length?'<p role="status">正在读取收藏…</p>':empty('暂未收藏'+(kind==='article'?'资讯':'模型'),'');
  const items=await Promise.all((state.profileExpanded?ids:ids.slice(0,6)).map(async id=>{try{const result=await request('/api/public/'+(kind==='article'?'news':'models')+'/'+encodeURIComponent(id));return {id,item:result.item};}catch{return {id,item:null};}}));
  if(version!==favoriteRender||bridge.getState().profileSection!=='favorites'||favoriteType!==kind)return;
  if(items.length)$('#profile-content-list').innerHTML=items.map(({id,item})=>`<div class="rd-card">${item?link(item.displayTitle||item.displayName,{view:kind==='article'?'article':'model',id}):'<b>条目已下架或暂时不可用</b>'}${button('移除收藏','favorite',`data-kind="${kind}" data-id="${h(id)}"`,'text-button')}</div>`).join('');
 }
 async function authenticated(){c.user=bridge.getUser();const intent=pending;setPending(null);if(intent?.kind==='contact')return contact(intent.id);if(intent?.kind==='publish'){
  const guest=c.draft||readLocal('mijie.guestDraft.v1',null,true),saved=readLocal(`mijie.taskDrafts.${c.user.id}.v1`,null);
  c.draft=saved&&Date.parse(saved.expiresAt)>Date.now()?{...saved,...(guest?.context?{context:guest.context}:{})}:guest;
  return publish(null);
 }if(intent?.kind==='favorite')return favorite(intent.favoriteKind,intent.id);if(intent?.kind==='navigate')return navigate(intent.route,{replace:true,force:true});return navigate(c.route,{replace:true,force:true});}
 async function closeAuth(){bridge.dismissAuth();setPending(null);await navigate(isPublic(c.route)?c.route:{view:'info'},{replace:true,force:true});}
 async function actions(event){
  const a=event.target.closest('[data-action]'),nav=event.target.closest('a[data-route],#global-nav [data-view],#global-orders');
  if(nav){event.preventDefault();const target=parseRoute(new URL(nav.getAttribute('href')||nav.href,location.href).search);if(nav.closest('#rd-dialog'))$('#rd-dialog').close();if(['models','compare','guide'].includes(target.view)&&c.context?.journeyContext)c.journey=mergeJourneyContext(c.journey||{},c.context.journeyContext);return navigate(target,target.view==='rankings'&&nav.closest('[data-purpose-section],[data-ranking-compare]')?{preserveScroll:true}:{});}
  if(!a){const card=event.target.closest('.task-card[data-task-id],.demo-task-card[data-demo-task-id]');if(card&&!event.target.closest('a,button'))return navigate({view:'task',id:card.dataset.taskId||card.dataset.demoTaskId});return;}
  const id=a.dataset.modelId||a.dataset.id;
  if(await handleCommunityAction(a,c)||await handleTradeAction(a,c)||await handleExampleAction(a,c)||await handleProviderAction(a,c)||await handleCaseEditorAction(a,c)||await handleEditorialAction(a,c)||await handleGuideAction(a,c)||await handleComparisonAction(a,c))return;
  switch(a.dataset.action){
   case 'back':if(history.state&&history.length>1)history.back();else await navigate({view:c.route.view==='task'?'market':c.route.view==='model'?'models':'info'});break;
   case 'retry':await navigate(c.route,{replace:true,force:true});break;
   case 'ranking-point-details':showRankingPointDetails(a,c);break;
   case 'leaderboard-scope':await navigate({...c.route,scope:a.dataset.scope},{replace:true,preserveScroll:true});break;
   case 'reset':await navigate({view:c.route.view,mode:c.route.mode,...(c.route.view==='market'?{industry:c.route.industry}:{})},{replace:true});break;
   case 'page':await navigate({...c.route,page:a.dataset.page},{replace:true});break;
   case 'category':await navigate({...c.route,category:a.dataset.category,page:1},{replace:true});break;
   case 'publish':if(c.route.view==='market'&&c.route.industry&&c.route.industry!=='all')await publish({industryId:c.route.industry});else await publish();break;
   case 'messages':await navigate({view:'rooms'});break;
   case 'quick-toggle':{const open=$('#floating-actions').classList.toggle('is-open');document.querySelectorAll('[data-action=quick-toggle]').forEach(e=>e.setAttribute('aria-expanded',String(open)));break;}
   case 'ranking-reload':await navigate(c.route,{replace:true,force:true,preserveScroll:true});break;
   case 'ranking-export':{const s=c.rankingDashboard?.boards.find(b=>b.source.id===a.dataset.sourceId)?.visibleSnapshot;if(!s)break;const url=URL.createObjectURL(new Blob([rankingsCsv(s)],{type:'text/csv;charset=utf-8'})),anchor=document.createElement('a');anchor.href=url;anchor.download='ai-ranking-'+a.dataset.sourceId+'.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;}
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
   case 'industry-publish':{const app=c.industry.applications.find(x=>x.id===a.dataset.id);await publish({kind:'industry',industryId:c.industry.id,applicationId:app.id,title:app.taskTemplate.title,description:app.taskTemplate.description});break;}
   case 'use-task-example':if(c.task?.isDemo){const t=c.task;c.draft=createDraftFromContext({industryId:t.industryId,title:t.title,description:t.description,existingDraft:{category:t.category,budget:t.budget,deadline:t.deadline,tags:[...t.tags]}});await publish(null);}break;
   case 'duplicate-task':c.draft=createDraftFromContext({existingDraft:{...c.task,id:undefined,requestId:undefined}});c.draft.requestId=clientId();c.draft.context=null;await publish(null);break;
   case 'task-rooms':await requireLogin({kind:'navigate',route:{view:'rooms'}},()=>bridge.taskRooms(a.dataset.taskId));break;
   case 'close-task':if(confirm('关闭招募后不再建立新的任务会话，已有会话和订单仍会保留。确定关闭？')){await request(`/api/demands/${encodeURIComponent(a.dataset.taskId)}/status`,{method:'PATCH',body:JSON.stringify({status:'closed'})});await navigate(c.route,{replace:true});}break;
   case 'save-draft':draftFromForm();bridge.toast('草稿已保存到当前设备');break;
   case 'remove-journey-refs':draftFromForm();c.draft.context=null;if(c.draft.journeyContext)Object.assign(c.draft.journeyContext,{articleIds:[],modelIds:[],industryId:null,applicationId:null,preferredExpertId:null});storeDraft();await navigate(c.route,{replace:true,force:true});break;
   case 'remove-context':draftFromForm();c.draft.context=null;storeDraft();await navigate(c.route,{replace:true,force:true});break;
   case 'cancel-publish':await navigate({view:'market',mode:'publish'});break;
  }
 }
 function mount(){
  const header=document.createElement('header');header.className='global-header';header.innerHTML=`<div class="global-primary-navigation"><div class="global-brand-slot"></div><nav id="global-nav" class="global-nav" aria-label="主导航">${link('AI是什么？',{view:'learn'},'nav-item')}${link('AI能做什么？',{view:'applications'},'nav-item')}${link('我想使用AI',{view:'use-ai'},'nav-item')}</nav></div><form id="global-search"><label class="sr-only" for="search-scope">搜索范围</label><select id="search-scope"><option value="all">全部</option><option value="news">资讯</option><option value="tasks">任务</option><option value="models">模型</option><option value="rankings">榜单</option></select><label class="sr-only" for="site-search">搜索</label><input id="site-search" type="search" placeholder="搜索资讯、模型或任务"/><button type="submit" aria-label="搜索">搜索</button></form><div class="global-account"><a data-route href="?view=community">交流社区</a><a data-route href="?view=notifications">回复通知</a><a data-route data-view="profile" href="?view=profile">个人中心</a><a data-route href="?view=rooms" aria-label="消息中心">消息</a><a id="global-orders" href="?view=orders">我的订单</a><div id="global-account-slot"></div></div>`;
  $('.app-shell').prepend(header);$('.global-brand-slot').append($('.brand'));$('#global-account-slot').append($('#identity-button'));
  document.querySelectorAll('#global-nav a').forEach(a => { a.dataset.view = parseRoute(new URL(a.href,location.href).search).view; });
  $('.global-account a[href="?view=rooms"]').append($('#message-unread-dot'));
  $('.brand').href='?view=home';$('.brand').setAttribute('data-route','');
  const content=document.createElement('section');content.id='redesign-content';$('.main').append(content);
  const dock=document.createElement('aside');dock.id='floating-actions';dock.setAttribute('aria-label','常用操作');dock.innerHTML=button('发布任务','publish','','floating-action')+button('消息中心','messages','','floating-action')+button('APP下载','app','','floating-action');document.body.append(dock);const quick=document.createElement('button');quick.className='quick-toggle';quick.dataset.action='quick-toggle';quick.setAttribute('aria-expanded','false');quick.setAttribute('aria-controls','floating-actions');quick.textContent='快捷操作';document.body.append(quick);
  const bar=document.createElement('div');bar.id='comparison-bar';bar.className='comparison-bar is-hidden';document.body.append(bar);
  const dialog=document.createElement('dialog');dialog.id='rd-dialog';dialog.className='modal rules-modal';document.body.append(dialog);
  const close=document.createElement('button');close.id='auth-dismiss';close.className='auth-dismiss';close.type='button';close.textContent='返回浏览 ×';close.addEventListener('click',closeAuth);$('#auth-modal').append(close);
  document.addEventListener('error',event=>{const image=event.target;if(image.matches?.('[data-news-image],[data-news-cover]')&&!image.dataset.fallback){image.dataset.fallback='1';image.hidden=true;const container=image.closest('.news-cover');if(container){container.classList.add('image-unavailable');const note=document.createElement('span');note.className='image-unavailable-note';note.textContent='原文图片暂时无法加载，点击阅读报道';container.append(note);}const label=container?.querySelector('.cover-credit,figcaption');if(label)label.textContent='原文配图暂不可用';}else if(image.matches?.('[data-ai-logo]'))image.hidden=true;},true);
  document.addEventListener('click',event=>{Promise.resolve(actions(event)).catch(error=>bridge.toast(error.message,'error'));});
  $('#global-search').addEventListener('submit',event=>{event.preventDefault();const view={all:'search',news:'info',tasks:'market',models:'models',rankings:'rankings'}[$('#search-scope').value];navigate({...(view===c.route.view?c.route:{}),view,q:$('#site-search').value.trim(),page:1});});
  document.addEventListener('submit',async event=>{const form=event.target;if(['community-filters','post-editor-form','community-invite','post-report'].includes(form.id)||form.matches('.community-moderation')){event.preventDefault();try{await handleCommunitySubmit(form,c);}catch(e){if(e.status===401)c.loginForDiscussion(true);c.toast(e.message,'error');}return;}if(form.id==='classification-search'||form.matches('.classification-form'))event.preventDefault();if(form.id.startsWith('trade-')){event.preventDefault();await handleTradeSubmit(form,c);return;}if(form.id==='classification-search'||form.matches('.classification-form')){event.preventDefault();try{await handleClassificationSubmit(form,c);}catch(e){bridge.toast(e.message,'error');}return;}if(form.matches('.comment-moderation-form')){event.preventDefault();try{await handleModerationSubmit(form,c);}catch(e){bridge.toast(e.message,'error');}return;}if(form.id==='timeline-filters'){event.preventDefault();await navigate({view:'timeline',...Object.fromEntries(new FormData(form))});return;}if(form.id==='discovery-search'){event.preventDefault();await navigate({view:'search',q:new FormData(form).get('q')});return;}if(!['model-filters','task-filters','publish-form','news-filters','order-filters','ranking-filters','leaderboard-filters','purpose-ranking-filters','ranking-compare-search','editorial-form','guide-form','api-cost-form','provider-form','provider-invite-form','case-editor-form'].includes(form.id))return;event.preventDefault();try{
    if(await handleProviderSubmit(form,c)||await handleCaseEditorSubmit(form,c)||await handleEditorialSubmit(form,c)||await handleGuideSubmit(form,c)||handleComparisonSubmit(form,c))return;
    if(form.id==='ranking-compare-search'){const f=new FormData(form);await navigate({...c.route,compareQ:f.get('compareQ'),comparePage:1},{replace:true,preserveScroll:true});return;}
    if(form.id==='purpose-ranking-filters'){await updatePurposeRankingFilters(form);return;}
    if(form.id==='leaderboard-filters'){await updateLeaderboardFilters(form);return;}
    if(form.id==='ranking-filters'){await updateRankingFilters(form);return;}
    if(form.id==='publish-form'){draftFromForm();const check=validateTaskDraft(c.draft);if(!check.valid){$('#publish-errors').textContent=Object.values(check.fieldErrors).join('；');return;}const submit=$('#publish-submit');submit.disabled=true;try{const task=await request('/api/demands',{method:'POST',body:JSON.stringify(c.draft)});removeLocal(`mijie.taskDrafts.${c.user.id}.v1`);removeLocal('mijie.guestDraft.v1',true);c.inviteAfterPublish={taskId:task.id,profileId:c.draft?.journeyContext?.preferredExpertId};c.dirty=false;c.draft=null;await navigate({view:'task',id:task.id},{force:true});bridge.toast('任务已发布');}catch(e){$('#publish-errors').textContent=e.message;submit.disabled=false;}return;}
    const f=new FormData(form),query=Object.fromEntries(f);if(form.id==='model-filters'){query.capability=f.getAll('capability').join(',');query.currency=query.currency||'USD';}await navigate({view:form.id==='order-filters'?'orders':c.route.view,...(c.route.mode?{mode:c.route.mode,category:c.route.category}:{}),...(form.id==='news-filters'?{scope:c.route.scope,category:c.route.category}:{}),...query,page:1},{replace:true});
   }catch(e){bridge.toast(e.message,'error');}});
  document.addEventListener('input',event=>{const post=event.target.closest('#post-editor-form');if(post)stashPostDraft(post,c);if(event.target.closest('#publish-form'))draftFromForm();});
  document.addEventListener('change',event=>{
   const target=event.target,form=target.closest('#ranking-filters');
   if(target.matches('#purpose-ranking-filters [name=purposeSource]'))updatePurposeRankingFilters(target.form).catch(e=>bridge.toast(e.message,'error'));
   if(target.matches('#leaderboard-filters [name=source]'))updateLeaderboardFilters(target.form,true).catch(e=>bridge.toast(e.message,'error'));
   if(form)updateRankingFilters(form,target.name).catch(e=>bridge.toast(e.message,'error'));
   if(target.matches('[name^="metric."]'))navigate({...c.route,[target.name]:target.value},{replace:true,preserveScroll:true});
   if(target.matches('[data-ranking-model]')){const sid=target.dataset.sourceId,id=target.dataset.rankingModel,selection=c.rankingSelections[sid]||[];if(target.checked&&!selection.includes(id)&&selection.length>=4){target.checked=false;bridge.toast('同源能力对比最多4个模型');return;}c.rankingSelections[sid]=target.checked?[...new Set([...selection,id])]:selection.filter(x=>x!==id);const s=c.rankingDashboard.boards.find(b=>b.source.id===sid)?.visibleSnapshot,panel=document.querySelector(`[data-chart-for="${CSS.escape(sid)}"]`);if(s&&panel)panel.innerHTML=renderRankingChart(s,{chart:c.route.chart||'ranking',top:c.route.top||10,selected:c.rankingSelections[sid],sort:s.effectiveSort||c.route.sort||'performance'});}
   if(target.matches('#model-filters [name=pricingMode]')){const fields=new FormData(target.form),query=Object.fromEntries(fields);query.capability=fields.getAll('capability').join(',');delete query.maxInput;delete query.maxOutput;delete query.maxMonthly;delete query.maxPerImage;query.sort='best_match';navigate({view:'models',...query},{replace:true});}
  });
  window.addEventListener('popstate',()=>navigate(parseRoute(location.search),{fromHistory:true,force:true}));
 }
 async function updatePurposeRankingFilters(form){const value=new FormData(form).get('purposeSource');await navigate({...c.route,view:'rankings',purposeSource:value,purposePlot:undefined},{replace:true,preserveScroll:true});}
 async function updateLeaderboardFilters(form,sourceChanged=false){const f=new FormData(form),query={...c.route,...Object.fromEntries(f),view:'rankings'};delete query.sources;if(sourceChanged){delete query.plot;delete query.dimension;for(const k of Object.keys(query))if(k.startsWith('metric.'))delete query[k];}await navigate(query,{replace:true,preserveScroll:true});}
 async function updateRankingFilters(form,changed){const fields=new FormData(form),query={...c.route,...Object.fromEntries(fields),sources:fields.getAll('sources').join(',')||'none'};delete query.source;if(['dimension','scenario'].includes(changed))for(const k of Object.keys(query))if(k.startsWith('metric.'))delete query[k];await navigate({...query,view:'rankings'},{replace:true,preserveScroll:true});}
 mount();
 return {start:()=>navigate(parseRoute(location.search),{replace:true}),navigate,publish,authenticated,closeAuth,syncLegacy,afterLegacyRender,enhanceProfile,loggedOut:()=>{setPending(null);c.user=null;c.draft=null;c.journey=null;c.dirty=false;favoriteType='task';return navigate({view:'info'},{replace:true,force:true});},get route(){return c.route;}};
}
