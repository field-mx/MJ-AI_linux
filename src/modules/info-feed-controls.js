import {request,queryPath} from './api-client.js';
import {loadInfoFeed,infoFeedSignature,infoFeedRoute,infoItemKey} from './info-feed-data.js';
import {renderInfoFeedResults,infoFeedOptions} from '../pages/info-feed.js';
import {captureInfoFeed,restoreInfoFeed} from './info-feed-state.js';
import {newsRefreshMessage} from './news-feed-controls.js';

export function mountInfoFeed(root,route,c,{restore=false,preserveViewport=false,initialFocus}={}){
 const stream=root.querySelector('[data-info-feed]');if(!stream)return()=>{};
 const doc=root.ownerDocument,view=doc.defaultView,region=stream.querySelector('[data-info-results]'),notice=stream.querySelector('[data-info-notice]'),abort=new AbortController();
 let active=true,busy=false,sourceBusy=false,deferred=false,resumeTimer,signature=c.infoFeedSnapshot?.payload&&!c.infoFeedSnapshot.payload.readFailure?infoFeedSignature(c.infoFeedSnapshot.payload):null;
 const current=()=>active&&region.isConnected&&c.route===route,interacting=()=>Boolean(doc.activeElement?.matches('input,textarea,select')||doc.querySelector('dialog[open]')||stream.querySelector('.info-stream-filter[open]'));
 function message(text,quiet=false){notice.textContent=text;notice.classList.toggle('is-quiet',quiet);}
 function paint(payload){
  const focused=doc.activeElement,card=focused?.closest?.('[data-info-item]'),key=card?.dataset.infoItem,oldTop=card?.getBoundingClientRect().top,inside=region.contains(focused),href=focused?.getAttribute?.('href'),summary=focused?.matches?.('summary'),opened=[...region.querySelectorAll('[data-info-evidence]')].map(node=>[node.dataset.infoEvidence,node.open]),scroll=view.scrollY,anchor=[...region.querySelectorAll('[data-info-item]')].find(node=>node.getBoundingClientRect().bottom>0),anchorKey=anchor?.dataset.infoItem,anchorTop=anchor?.getBoundingClientRect().top;
  region.innerHTML=renderInfoFeedResults(payload,route);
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
    try{const data=await request('/api/public/'+(before.kind==='news'?'news/':'applications/')+encodeURIComponent(before.id),{signal:abort.signal});if(!data?.item||data.item.id!==before.id||before.kind==='news'&&typeof data.item.cardEligible!=='boolean')throw Error('Unverified public item');if(before.kind==='news'&&!data.item.cardEligible)denied=true;else item=before.kind==='news'?{...before,infoMedia:data.item}:before;}
    catch(error){if(error.status===404)denied=true;else if(error.name!=='AbortError')uncertain=true;}
   }
   if(!current())return;
   if(denied){const focused=card.contains(doc.activeElement);card.remove();changed=true;if(focused){message('原先阅读的资料已不可公开读取。');notice.focus({preventScroll:true});}return;}
   if(!item)return;
   const status=card.querySelector('[data-info-media-status]');
   if(item.infoMediaError){if(status){status.textContent='配图暂未重新核验，保留此前可靠内容。';status.hidden=false;}mediaUncertain=true;changed=true;return;}
   const cover=item.infoMedia?.cover,img=card.querySelector('.info-stream-cover img');
   if(img&&(!cover||cover.generated||!['source_image','project_image'].includes(cover.kind)||img.getAttribute('src')!==cover.src)){card.querySelector('.info-stream-cover')?.remove();changed=true;}
   if(status&&!status.hidden){status.hidden=true;changed=true;}
  }));
  return{changed,uncertain,mediaUncertain};
 }
 async function refresh(){
  if(!current()||busy||doc.hidden)return;busy=true;
  try{
   const payload=await loadInfoFeed(route,(path,query)=>request(queryPath(path,query),{signal:abort.signal}));if(!current())return;const next=infoFeedSignature(payload);
   if(interacting()){
    const checked=await pruneDuringInteraction(payload);if(!current())return;if(checked.changed)signature=null;
    deferred=next!==signature;if(deferred)message(checked.mediaUncertain?'部分配图暂未重新核验，保留此前可靠内容；输入保持。':checked.uncertain?'部分原入口暂未重新核验，保留此前内容；输入保持。':'内容有变化，当前输入保持；结束筛选后重新读取。');return;
   }
   for(const [name,key,label]of [['industry','industries','全部行业'],['task','taskTypes','全部任务']]){const select=stream.querySelector('#info-feed-filters [name="'+name+'"]'),rows=payload.facets?.[key]?.map(({id,name})=>({id,name}));if(select&&Array.isArray(rows)&&select.dataset.directory!==JSON.stringify(rows)){const value=select.value;select.innerHTML=infoFeedOptions(rows,value,label);select.dataset.directory=JSON.stringify(rows);}}
   if(next!==signature){paint(payload);signature=next;}deferred=false;c.infoFeedSnapshot={route,payload};message(payload.meta?.hasError?'部分来源尚未完成核对，保留当前公开资料。':'',!payload.meta?.hasError);
  }catch(error){if(current()&&error.name!=='AbortError')message('本次读取未完成，已保留当前内容。可在收录范围处重新读取。');}
  finally{busy=false;}
 }
 async function refreshSources(){
  if(!current()||sourceBusy)return;sourceBusy=true;const button=stream.querySelector('[data-info-source-refresh]');button.disabled=true;button.setAttribute('aria-busy','true');message('正在核对公开资讯来源…');
  try{let state=await request('/api/public/news/refresh',{method:'POST',body:'{}',signal:abort.signal});while(current()&&state.status==='running'){await new Promise(resolve=>{const done=()=>{clearTimeout(timer);abort.signal.removeEventListener('abort',done);resolve();},timer=setTimeout(done,1500);abort.signal.addEventListener('abort',done,{once:true});});if(!current())return;state=await request('/api/public/news/status',{signal:abort.signal});}if(!current())return;if(state.lastError)throw Error('Source refresh failed');await refresh();message(newsRefreshMessage(state));}catch(error){if(current()&&error.name!=='AbortError')message('来源核对暂未完成，已保留当前资料，可稍后重试。');}finally{sourceBusy=false;if(active){button.disabled=false;button.setAttribute('aria-busy','false');}}
 }
 const save=()=>captureInfoFeed(stream,route);
 function click(event){if(event.target.closest('[data-info-retry]')){event.preventDefault();refresh();}if(event.target.closest('[data-info-source-refresh]')){event.preventDefault();refreshSources();}if(event.target.closest('a[data-route]'))save();}
 function submit(event){if(event.target.id!=='info-feed-filters')return;event.preventDefault();const values=new FormData(event.target);save();c.navigate(infoFeedRoute(route,{q:String(values.get('q')||'').trim(),industry:String(values.get('industry')||''),task:String(values.get('task')||''),page:1}));}
 function resume(){if(!current()||!deferred||interacting())return;clearTimeout(resumeTimer);resumeTimer=setTimeout(refresh,0);}
 function toggle(event){if(!event.target.matches?.('.info-stream-filter,.info-stream-more'))return;if(event.target.open)for(const details of stream.querySelectorAll('.info-stream-tools>details'))if(details!==event.target)details.open=false;resume();}
 const visible=()=>{if(!doc.hidden)refresh();};
 stream.addEventListener('click',click);stream.addEventListener('submit',submit);stream.addEventListener('toggle',toggle,true);doc.addEventListener('focusout',resume);doc.addEventListener('visibilitychange',visible);view.addEventListener('focus',visible);
 const channels=stream.querySelector('.info-stream-channels'),selected=channels?.querySelector('[aria-current]');if(selected){const box=channels.getBoundingClientRect(),item=selected.getBoundingClientRect();channels.scrollLeft+=item.left<box.left?item.left-box.left:item.right>box.right?item.right-box.right:0;}
 if(restore)restoreInfoFeed(stream,route,{preserveViewport,initialFocus});
 const timer=setInterval(refresh,60000);
 return()=>{save();active=false;abort.abort();clearInterval(timer);clearTimeout(resumeTimer);stream.removeEventListener('click',click);stream.removeEventListener('submit',submit);stream.removeEventListener('toggle',toggle,true);doc.removeEventListener('focusout',resume);doc.removeEventListener('visibilitychange',visible);view.removeEventListener('focus',visible);};
}
