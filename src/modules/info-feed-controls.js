import {request,queryPath} from './api-client.js';
import {loadInfoFeed,infoFeedSignature,infoItemKey,infoSection} from './info-feed-data.js';
import {renderInfoFeedResults,renderInfoFeedCards,infoFeedOptions} from '../pages/info-feed.js';
import {createInfoFeedStream} from './info-feed-stream.js';
import {mountFeedMasonry} from './feed-masonry.js';
import {captureInfoFeed,restoreInfoFeed} from './info-feed-state.js';
import {newsRefreshMessage} from './news-feed-controls.js';
import {hasOriginalNewsImage} from './news-card.js';
import {loadInfoRankings,observeInfoRankingChart,renderInfoRankingPreview} from './info-ranking-preview.js';
import {mountInfoRankingInteraction} from './info-ranking-interaction.js';

export function mountInfoFeed(root,route,c,{restore=false,preserveViewport=false,initialFocus}={}){
 const stream=root.querySelector('[data-info-feed]');if(!stream)return()=>{};
 const section=infoSection(route);
 const doc=root.ownerDocument,view=doc.defaultView,region=stream.querySelector('[data-info-results]'),notice=stream.querySelector('[data-info-notice]'),preview=stream.querySelector('[data-info-ranking-preview]'),topButton=stream.querySelector('[data-info-top]'),abort=new AbortController();
 let rankingSignature=JSON.stringify(c.infoRankingDashboard),performanceGroup=preview?.querySelector('[data-info-model-group][aria-pressed="true"]')?.dataset.infoModelGroup;
 const resetRankingChart=mountInfoRankingInteraction(preview,c,abort.signal);
 let rankingChartObserver=observeInfoRankingChart(preview,c.infoRankingDashboard,resetRankingChart);
 let active=true,busy=false,sourceBusy=false,deferred=false,resumeTimer,signature=c.infoFeedSnapshot?.payload&&!c.infoFeedSnapshot.payload.readFailure?infoFeedSignature(c.infoFeedSnapshot.payload):null;
 let loadingMore=false,loadFailed=false,loadTimer,observer;
 const feed=createInfoFeedStream(c.infoFeedSnapshot.payload,page=>loadInfoFeed({...route,page},(path,query)=>request(queryPath(path,query),{signal:abort.signal,cache:busy?'reload':undefined})));
 let masonry=mountFeedMasonry(region,'info');
 const current=()=>active&&region.isConnected&&c.route===route,interacting=()=>Boolean(doc.activeElement?.matches('input,textarea,select')||doc.querySelector('dialog[open]')||stream.querySelector('.info-stream-filter[open]'));
 function message(text,quiet=false){notice.textContent=text;notice.classList.toggle('is-quiet',quiet);}
 function loadingState(text){
  const end=region.querySelector('[data-info-stream-end]');if(!end)return;
  const status=end.querySelector('[data-info-load-message]'),retry=end.querySelector('[data-info-load-retry]');
  status.textContent=text||(loadingMore?'正在加载更多资讯…':loadFailed?'暂时未能加载，已保留当前内容。':feed.hasMore?'继续向下浏览，自动加载更多':'暂时没有更多资讯了');
  retry.hidden=!loadFailed;end.setAttribute('aria-busy',String(loadingMore));
 }
 function watchEnd(){observer?.disconnect();const end=region.querySelector('[data-info-stream-end]');if(end)observer?.observe(end);}
 function queueMore(){clearTimeout(loadTimer);loadTimer=setTimeout(()=>{
  const end=region.querySelector('[data-info-stream-end]');if(current()&&end&&end.getBoundingClientRect().top<view.innerHeight+500)loadMore();
 },0);}
 async function loadMore(retry=false){
  if(!current()||busy||loadingMore||sourceBusy||deferred||doc.hidden||interacting()||!feed.hasMore||loadFailed&&!retry)return;
  loadingMore=true;loadFailed=false;loadingState();
  try{
   const result=await feed.more();if(!current())return;
   masonry.append(renderInfoFeedCards(result.added,route));
   stream.dataset.infoLoadedPages=String(result.payload.loadedPages);
   const total=region.querySelector('.info-practice-heading span');if(total)total.textContent=result.payload.total+' 份';
   c.infoFeedSnapshot={route,payload:result.payload};signature=infoFeedSignature(result.payload);
   save();
  }catch(error){if(current()&&error.name!=='AbortError')loadFailed=true;}
  finally{loadingMore=false;if(current()){loadingState();if(!loadFailed)queueMore();}}
 }
 function paint(payload){
  const focused=doc.activeElement,card=focused?.closest?.('[data-info-item]'),key=card?.dataset.infoItem,oldTop=card?.getBoundingClientRect().top,inside=region.contains(focused),href=focused?.getAttribute?.('href'),summary=focused?.matches?.('summary'),opened=[...region.querySelectorAll('[data-info-evidence]')].map(node=>[node.dataset.infoEvidence,node.open]),scroll=view.scrollY,anchor=[...region.querySelectorAll('[data-info-item]')].find(node=>node.getBoundingClientRect().bottom>0),anchorKey=anchor?.dataset.infoItem,anchorTop=anchor?.getBoundingClientRect().top;
  masonry.destroy();region.innerHTML=renderInfoFeedResults(payload,route);masonry=mountFeedMasonry(region,'info');stream.dataset.infoLoadedPages=String(payload.loadedPages||1);watchEnd();
  for(const [id,open]of opened){const node=[...region.querySelectorAll('[data-info-evidence]')].find(node=>node.dataset.infoEvidence===id);if(node)node.open=open;}
  if(inside){const target=[...region.querySelectorAll('[data-info-item]')].find(node=>node.dataset.infoItem===key);if(target){const focusTarget=summary?target.querySelector('summary'):href?[...target.querySelectorAll('a')].find(node=>node.getAttribute('href')===href):null;(focusTarget||target.querySelector('.info-stream-title'))?.focus({preventScroll:true});view.scrollTo({top:Math.max(0,view.scrollY+target.getBoundingClientRect().top-oldTop),behavior:'instant'});}else{message('原先阅读的资料已更新，请从当前内容继续。');notice.focus({preventScroll:true});notice.scrollIntoView({block:'nearest'});}return;}
  if(focused!==doc.body&&focused!==doc.documentElement)return;
  const retained=[...region.querySelectorAll('[data-info-item]')].find(node=>node.dataset.infoItem===anchorKey);view.scrollTo({top:Math.max(0,retained?view.scrollY+retained.getBoundingClientRect().top-anchorTop:scroll),behavior:'instant'});
 }
 async function pruneDuringInteraction(payload){
  const fresh=new Map(payload.items.map(item=>[infoItemKey(item),item])),previous=new Map((c.infoFeedSnapshot?.payload?.items||[]).map(item=>[infoItemKey(item),item]));let changed=false,uncertain=false,mediaUncertain=false;
  await Promise.all([...region.querySelectorAll('[data-info-item]')].map(async card=>{
   const key=card.dataset.infoItem,before=previous.get(key);let item=fresh.get(key),denied=payload.unavailableKeys?.includes(key);
   // A stable original-URL group does not establish that its old primary record is still public.
   if(item&&before&&(item.id!==before.id||item.kind!==before.kind))item=null;
   if(!item&&!denied){if(!before){uncertain=true;return;}
    try{const data=await request('/api/public/'+(before.kind==='news'?'news/':'applications/')+encodeURIComponent(before.id),{signal:abort.signal,cache:'no-store'});if(!data?.item||data.item.id!==before.id||before.kind==='news'&&typeof data.item.cardEligible!=='boolean')throw Error('Unverified public item');if(before.kind==='news'&&!data.item.cardEligible)denied=true;else if(before.kind==='news')item={...before,infoMedia:data.item};else if(section)item=before;else{const original=before.infoMedia?.id;if(!original){denied=true;}else{const media=await request('/api/public/news/'+encodeURIComponent(original),{signal:abort.signal,cache:'no-store'});if(!media.item?.cardEligible||!hasOriginalNewsImage(media.item))denied=true;else item={...before,infoMedia:media.item};}}}
    catch(error){if(error.status===404)denied=true;else if(error.name!=='AbortError')uncertain=true;}
   }
   if(!current())return;
   if(denied){const focused=card.contains(doc.activeElement);card.remove();changed=true;if(focused){message('原先阅读的资料已不可公开读取。');notice.focus({preventScroll:true});}return;}
   if(!item)return;
   const status=card.querySelector('[data-info-media-status]');
   if(item.infoMediaError){if(status){status.textContent='配图暂未重新核验，保留此前可靠内容。';status.hidden=false;}mediaUncertain=true;changed=true;return;}
   const cover=item.infoMedia?.cover,img=card.querySelector('.info-stream-cover img');
   if(img&&!hasOriginalNewsImage(item.infoMedia)){const focused=card.contains(doc.activeElement);card.remove();changed=true;if(focused){message('这条资料暂时没有可用原图，仍可通过检索阅读。');notice.focus({preventScroll:true});}return;}
   if(img&&cover&&img.getAttribute('src')!==cover.src){img.src=cover.src;changed=true;}
   if(status&&!status.hidden){status.hidden=true;changed=true;}
  }));
  return{changed,uncertain,mediaUncertain};
 }
 async function refresh(trigger){
  if(!current()||busy||loadingMore||doc.hidden)return;busy=true;
  trigger?.setAttribute('aria-busy','true');
  try{
   const get=(path,query)=>request(queryPath(path,query),{signal:abort.signal,cache:busy?'reload':undefined});
   const [payload,rankings]=await Promise.all([feed.refresh({commit:false}),loadInfoRankings(get)]);if(!current())return;const next=infoFeedSignature(payload);
   if(interacting()){
    const checked=await pruneDuringInteraction(payload);if(!current())return;if(checked.changed)signature=null;
    deferred=next!==signature;if(deferred)message(checked.mediaUncertain?'部分配图暂未重新核验，保留此前可靠内容；输入保持。':checked.uncertain?'部分原入口暂未重新核验，保留此前内容；输入保持。':'结束筛选后自动更新。');return;
   }
   for(const [name,key,label]of [['industry','industries','全部行业'],['task','taskTypes','全部任务']]){const select=stream.querySelector('#info-feed-filters [name="'+name+'"]'),rows=payload.facets?.[key]?.map(({id,name})=>({id,name}));if(select&&Array.isArray(rows)&&select.dataset.directory!==JSON.stringify(rows)){const value=select.value;select.innerHTML=infoFeedOptions(rows,value,label);select.dataset.directory=JSON.stringify(rows);}}
   feed.replace(payload);if(next!==signature){paint(payload);signature=next;}deferred=false;c.infoFeedSnapshot={route,payload};loadFailed=false;loadingState();message(payload.meta?.hasError?'部分来源尚未完成核对，保留当前公开资料。':'',!payload.meta?.hasError);
   const nextRanking=JSON.stringify(rankings);
   if(preview&&!rankings.unavailable&&nextRanking!==rankingSignature&&!preview.contains(doc.activeElement)){
    const readingBelow=view.scrollY>preview.getBoundingClientRect().bottom+view.scrollY,oldTop=region.getBoundingClientRect().top;
    rankingChartObserver?.disconnect();resetRankingChart();
    preview.innerHTML=renderInfoRankingPreview(rankings,route,performanceGroup);rankingSignature=nextRanking;c.infoRankingDashboard=rankings;
    rankingChartObserver=observeInfoRankingChart(preview,rankings,resetRankingChart);
    if(readingBelow)view.scrollBy({top:region.getBoundingClientRect().top-oldTop,behavior:'instant'});
   }
  }catch(error){if(current()&&error.name!=='AbortError')message('刷新失败，请稍后重试。');}
  finally{trigger?.setAttribute('aria-busy','false');busy=false;if(current())queueMore();}
 }
 async function refreshSources(){
  if(!current()||sourceBusy)return;sourceBusy=true;const button=stream.querySelector('[data-info-source-refresh]');button.disabled=true;button.setAttribute('aria-busy','true');message('正在核对公开资讯来源…');
  try{let state=await request('/api/public/news/refresh',{method:'POST',body:'{}',signal:abort.signal});while(current()&&state.status==='running'){await new Promise(resolve=>{const done=()=>{clearTimeout(timer);abort.signal.removeEventListener('abort',done);resolve();},timer=setTimeout(done,1500);abort.signal.addEventListener('abort',done,{once:true});});if(!current())return;state=await request('/api/public/news/status',{signal:abort.signal});}if(!current())return;if(state.lastError)throw Error('Source refresh failed');await refresh();message(newsRefreshMessage(state));}catch(error){if(current()&&error.name!=='AbortError')message('来源核对暂未完成，已保留当前资料，可稍后重试。');}finally{sourceBusy=false;if(active){button.disabled=false;button.setAttribute('aria-busy','false');}}
 }
 const save=()=>captureInfoFeed(stream,route);
 function click(event){
  const group=event.target.closest('[data-info-model-group]');
  if(group&&preview?.contains(group)){
   performanceGroup=group.dataset.infoModelGroup;
   for(const button of preview.querySelectorAll('[data-info-model-group]'))button.setAttribute('aria-pressed',String(button===group));
   for(const panel of preview.querySelectorAll('[data-info-model-panel]')){
    const active=panel.dataset.infoModelPanel===performanceGroup;
    panel.classList.toggle('is-active',active);
    panel.setAttribute('aria-hidden',String(!active));
    panel.inert=!active;
   }
   return;
  }
if(event.target.closest('[data-info-load-retry]')){event.preventDefault();loadMore(true);}if(event.target.closest('[data-info-top]')){event.preventDefault();stream.querySelector('h1')?.focus({preventScroll:true});view.scrollTo({top:0,behavior:view.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}const retry=event.target.closest('[data-info-retry]');if(retry){event.preventDefault();refresh(retry);}if(event.target.closest('[data-info-source-refresh]')){event.preventDefault();refreshSources();}if(event.target.closest('a[data-route]'))save();}

 function resume(){if(!current()||interacting())return;queueMore();if(!deferred)return;clearTimeout(resumeTimer);resumeTimer=setTimeout(refresh,0);}
 function toggle(event){if(!event.target.matches?.('.info-stream-filter'))return;if(event.target.open)for(const details of stream.querySelectorAll('.info-stream-tools>details'))if(details!==event.target)details.open=false;resume();}
 const visible=()=>{if(!doc.hidden)refresh();};
 const scroll=()=>{if(topButton&&topButton.hidden!==(view.scrollY<400))topButton.hidden=view.scrollY<400;if(!observer)queueMore();};
 if(typeof view.IntersectionObserver==='function'){observer=new view.IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))loadMore();},{rootMargin:'0px 0px 500px 0px'});watchEnd();}
 view.addEventListener('scroll',scroll,{passive:true});scroll();
 stream.addEventListener('click',click);stream.addEventListener('toggle',toggle,true);doc.addEventListener('focusout',resume);doc.addEventListener('visibilitychange',visible);view.addEventListener('focus',visible);
 const channels=stream.querySelector('.info-stream-channels'),selected=channels?.querySelector('[aria-current]');if(selected){const box=channels.getBoundingClientRect(),item=selected.getBoundingClientRect();channels.scrollLeft+=item.left<box.left?item.left-box.left:item.right>box.right?item.right-box.right:0;}
 if(restore)restoreInfoFeed(stream,route,{preserveViewport,initialFocus});
 loadingState();queueMore();
 const timer=setInterval(refresh,60000);
 return()=>{save();active=false;abort.abort();observer?.disconnect();rankingChartObserver?.disconnect();masonry.destroy();clearInterval(timer);clearTimeout(resumeTimer);clearTimeout(loadTimer);view.removeEventListener('scroll',scroll);stream.removeEventListener('click',click);stream.removeEventListener('toggle',toggle,true);doc.removeEventListener('focusout',resume);doc.removeEventListener('visibilitychange',visible);view.removeEventListener('focus',visible);};
}
