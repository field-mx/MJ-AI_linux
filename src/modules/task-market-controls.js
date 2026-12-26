import {request,queryPath} from './api-client.js';
import {marketQuery,renderTaskResults,renderTaskBody} from '../pages/market.js';
import {h,link} from './shared-ui.js';
import {taskMarketSignature} from './task-market-data.js';
import {readPublicTaskReferences} from './task-source-references.js';
export {taskMarketSignature} from './task-market-data.js';

const cards='.task-card[data-task-id],.demo-task-card[data-demo-task-id]';
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const encode=value=>JSON.stringify(stable(value));
// Only applied options belong in history. The search term and industry have their own controls.
export function taskOptionsRoute(route,values={}){
 const {category='all',sort='newest',minBudget,maxBudget}=values;
 return {view:'market',industry:route.industry,q:route.q,category,sort:sort==='newest'?undefined:sort,
  minBudget:minBudget||undefined,maxBudget:maxBudget||undefined,page:1};
}
function mountTaskOptions(root,route,c){
 const trigger=root.querySelector('.plaza-filter-toggle'),panel=root.querySelector('#plaza-options');
 if(!trigger||!panel)return()=>{};
 const form=panel.querySelector('form'),view=root.ownerDocument.defaultView;
 const {minBudget,maxBudget}=form.elements;
 const controller=new AbortController(),{signal}=controller;
 const selected=root.querySelector('[data-industry][aria-current="true"]');
 if(selected){
  const strip=selected.parentElement;
  if(selected.offsetLeft+selected.offsetWidth>strip.clientWidth)strip.scrollLeft=selected.offsetLeft-(strip.clientWidth-selected.offsetWidth)/2;
 }
 function position(){
  const rect=trigger.getBoundingClientRect();
  panel.style.setProperty('--options-right',Math.max(12,root.ownerDocument.documentElement.clientWidth-rect.right)+'px');
  panel.style.setProperty('--options-top',Math.max(12,rect.bottom+8)+'px');
 }
 trigger.addEventListener('click',()=>{
  form.reset();
  maxBudget.setCustomValidity('');
  position();
  panel.showModal();
  root.ownerDocument.documentElement.dataset.taskOptions='1';
  trigger.setAttribute('aria-expanded','true');
 },{signal});
 view.addEventListener('resize',()=>{if(panel.open)position();},{signal});
 function resetPanel(){
  if(panel.open)return;
  delete root.ownerDocument.documentElement.dataset.taskOptions;
  trigger.setAttribute('aria-expanded','false');
 }
 panel.addEventListener('close',resetPanel,{signal});
 panel.addEventListener('click',event=>{
  if(event.target===panel||event.target.closest('[data-close-options]'))panel.close();
 },{signal});
 function apply(values){
  panel.close();
  c.navigate(taskOptionsRoute(route,values));
 }
 form.querySelector('[data-reset-options]').addEventListener('click',()=>apply(),{signal});
 form.addEventListener('input',()=>maxBudget.setCustomValidity(''),{signal});
 form.addEventListener('submit',event=>{
  event.preventDefault();
  if(minBudget.valueAsNumber>maxBudget.valueAsNumber){
   maxBudget.setCustomValidity('最高预算不能低于最低预算。');
   maxBudget.reportValidity();
   return;
  }
  apply(Object.fromEntries(new FormData(form)));
 },{signal});
 return()=>{controller.abort();if(panel.open)panel.close();resetPanel();};
}
export function mountTaskMarket(c,{dialog,revalidate=false}={}){
 const doc=globalThis.document,root=dialog||doc?.querySelector('#redesign-content'),route=c.route;
 if(!root||!['market','task'].includes(route?.view))return()=>{};
 const unmountOptions=route.view==='market'?mountTaskOptions(root,route,c):()=>{};
 if(route.view==='market'&&c.marketSnapshot?.validationError)return unmountOptions;
 const detail=route.view==='task',region=root.querySelector(detail?'[data-task-detail]':'[data-task-results]'),notice=root.querySelector('[data-task-refresh-notice]');
 if(!region||!notice)return unmountOptions; // Platform demonstration tasks have no live region.
 const view=doc.defaultView||globalThis.window,controller=new AbortController(),query=marketQuery(route);
 let active=true,busy=false,deferred=false,resumeTimer=null,signature=null,noticeKey=null,referenceSignature=encode(detail&&c.taskReferences?.taskId===route.id?c.taskReferences?.items||[]:[]);
 try{signature=taskMarketSignature(detail?{item:c.task}:c.marketSnapshot?.payload,{detail});}catch{/* First valid read can repair an incomplete initial snapshot. */}
 const current=()=>active&&c.route===route&&root.isConnected&&region.isConnected;
 const interacting=()=>Boolean(doc.activeElement?.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||doc.activeElement?.isContentEditable||[...doc.querySelectorAll('dialog[open]')].some(open=>open!==dialog));
 const blocked=()=>doc.hidden||interacting();
 const cardKey=node=>node?.dataset?.taskId?'task:'+node.dataset.taskId:node?.dataset?.demoTaskId?'demo:'+node.dataset.demoTaskId:null;
 const cardFor=key=>[...region.querySelectorAll(cards)].find(node=>cardKey(node)===key);
 const detailsKey=node=>encode({card:cardKey(node.closest(cards)),key:node.id||node.getAttribute('name')||node.getAttribute('data-source-card')||node.querySelector('summary')?.textContent.trim()||null});
 function setNotice(text,state='ready'){
  const key=encode([state,text]);
  if(noticeKey===key&&notice.dataset.taskRefreshState===state)return;
  noticeKey=key;
  const focused=doc.activeElement,wasInside=notice.contains(focused);
  notice.dataset.taskRefreshState=state;
  notice.innerHTML=h(text)+(state==='error'||state==='missing'?' <button type="button" class="secondary-button" data-task-market-retry>重新读取</button>':'');
  if(wasInside&&focused!==notice&&(doc.activeElement===doc.body||doc.activeElement===focused))notice.focus({preventScroll:true});
 }
 function focusState(){
  const node=doc.activeElement;
  if(!region.contains(node))return {inside:false,node,external:node!==doc.body&&node!==doc.documentElement};
  const attributes=['href','data-action','data-id','data-kind','data-task-id','data-page','name'];
  return {inside:true,node,top:node.getBoundingClientRect().top,id:node.id,card:cardKey(node.closest(cards)),tag:node.tagName,summary:node.matches('summary')?detailsKey(node.parentElement):null,attributes:attributes.filter(key=>node.hasAttribute(key)).map(key=>[key,node.getAttribute(key)]),text:node.textContent.trim()};
 }
 function focusTarget(saved){
  if(saved.id){const found=[...region.querySelectorAll('[id]')].find(node=>node.id===saved.id);if(found&&!found.disabled)return found;}
  if(saved.summary){const matches=[...region.querySelectorAll('details')].filter(node=>detailsKey(node)===saved.summary);if(matches.length===1)return matches[0].querySelector('summary');}
  const scope=saved.card?cardFor(saved.card):region;
  if(!scope)return null;
  const matches=[...scope.querySelectorAll('a,button,summary,[tabindex]')].filter(node=>!node.disabled&&node.tagName===saved.tag&&saved.attributes.every(([key,value])=>node.getAttribute(key)===value)&&(saved.attributes.length||node.textContent.trim()===saved.text));
  return matches.length===1?matches[0]:null;
 }
 function paint(html){
  // Capture at commit time, after the request: a new outside focus always wins.
  const focus=focusState(),scroller=dialog?.querySelector('[data-community-reader-content]'),scroll=scroller?.scrollTop??view.scrollY;
  const expanded=[...region.querySelectorAll('details')].map(node=>[detailsKey(node),node.open]);
  const visible=[...region.querySelectorAll(cards)].find(node=>{const box=node.getBoundingClientRect();return box.bottom>0&&box.top<view.innerHeight;});
  const anchor=visible?{key:cardKey(visible),top:visible.getBoundingClientRect().top}:null;
  region.innerHTML=html;
  for(const [key,open]of expanded){const matches=[...region.querySelectorAll('details')].filter(node=>detailsKey(node)===key);if(matches.length===1)matches[0].open=open;}
  let focusedTarget=null;
  if(focus.inside&&(doc.activeElement===doc.body||doc.activeElement===focus.node)){
   const target=focusTarget(focus);
   if(target){target.focus({preventScroll:true});focusedTarget=target;}
   else {
    setNotice('先前聚焦的任务入口已变化，请从当前内容继续浏览。',notice.dataset.taskRefreshState==='missing'?'missing':'ready');
    notice.focus({preventScroll:true});
    if(doc.activeElement===notice)notice.scrollIntoView({block:'nearest'});
    return; // A visible fallback takes precedence over the deleted target's old scroll.
   }
  }
  // Do not move the page away from a header or other newly focused control.
  const now=doc.activeElement;
  if(focus.external||now!==doc.body&&now!==doc.documentElement&&now!==focus.node&&!region.contains(now)&&now!==notice)return;
  const remaining=anchor&&cardFor(anchor.key),currentScroll=scroller?.scrollTop??view.scrollY,top=focusedTarget&&Number.isFinite(focus.top)?currentScroll+focusedTarget.getBoundingClientRect().top-focus.top:remaining?currentScroll+remaining.getBoundingClientRect().top-anchor.top:scroll;
  // Native scrolling clamps a shortened page to its actual maximum scroll.
  (scroller||view).scrollTo({top:Math.max(0,top),behavior:'instant'});
 }
 async function refresh(){
  if(!current())return;
  if(blocked()||busy){deferred=true;return;}
  deferred=false;busy=true;
  try{
   const payload=await request(detail?'/api/public/tasks/'+encodeURIComponent(route.id):queryPath('/api/public/tasks',query),{signal:controller.signal});
   if(!current())return;
   if(blocked()){deferred=true;return;}
   const next=taskMarketSignature(payload,{detail});
   if(detail&&payload.item.id!==route.id)throw Error('Mismatched public task');
   const references=detail?await readPublicTaskReferences(payload.item,{get:(path,query)=>request(queryPath(path,query),{signal:controller.signal})},c.taskReferences?.taskId===route.id?c.taskReferences.items:[]):null;
   if(!current())return;if(blocked()){
    if(detail){const unavailable=new Map(references.filter(ref=>ref.status==='unavailable').map(ref=>[ref.kind+':'+ref.id,ref]));for(const node of region.querySelectorAll('[data-task-public-reference]'))if(unavailable.has(node.dataset.taskPublicReference)){const label=node.querySelector('[data-task-reference-label]');if(label)label.textContent='当前无法打开这份公开资料';let state=node.querySelector('[data-task-reference-state]');if(!state){state=doc.createElement('p');state.dataset.taskReferenceState='';node.append(state);}state.textContent='该公开资料现已撤回或不可访问，可与发布者确认其他背景。';}if(unavailable.size&&c.taskReferences?.taskId===route.id)c.taskReferences={taskId:route.id,items:c.taskReferences.items.map(ref=>unavailable.get(ref.kind+':'+ref.id)||ref)};}
    deferred=true;return;
   }
   const referenceKey=detail?encode(references):referenceSignature;
   if(next!==signature||referenceKey!==referenceSignature){
    const html=detail?renderTaskBody(payload.item,c,references):renderTaskResults(payload,route,c,c.marketIndustries||[]);
    setNotice('任务内容、公开背景或招募状态已更新，未提交筛选保持不变。');
    paint(html);signature=next;
   }else if(notice.dataset.taskRefreshState==='error'||notice.dataset.taskRefreshState==='missing')setNotice('已重新核对任务，当前内容可继续浏览。');
   referenceSignature=referenceKey;if(detail){c.task=payload.item;c.taskReferences={taskId:route.id,items:references};}else c.marketSnapshot={query,payload};
  }catch(error){
   if(!current()||error.name==='AbortError')return;
   if(blocked()){deferred=true;return;}
   if(detail&&error.status===404){
    setNotice('任务已不可用，原任务操作已移除；已有会话可在消息中心继续。','missing');
    if(signature!=='missing'){
     signature='missing';
     paint(`<div class="rd-empty"><strong>任务已不可用</strong><p>这条任务目前无法继续查看或建立新联系。已有会话不会因此删除。</p>${link('返回任务广场',{view:'market'})}${link('查看已有消息',{view:'rooms'})}</div>`);
    }
    c.task=null;c.taskReferences=null;referenceSignature=encode([]);
   }else setNotice('本次任务读取暂未完成，已保留当前内容和未提交筛选，可重新读取。','error');
  }finally{
   busy=false;
   if(current()&&deferred&&!blocked())resume();
  }
 }
 function resume(){
  if(!current()||!deferred||blocked())return;
  if(resumeTimer!==null)clearTimeout(resumeTimer);
  // Never apply a queued response: after interaction ends, obtain a new snapshot.
  resumeTimer=setTimeout(()=>{resumeTimer=null;if(current())refresh();},0);
 }
 const visible=()=>{if(!doc.hidden)refresh();};
 const retry=event=>{if(event.target.closest('[data-task-market-retry]')){event.preventDefault();refresh();}};
 root.addEventListener('click',retry);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);doc.addEventListener('visibilitychange',visible);view.addEventListener('focus',visible);
 const timer=setInterval(()=>refresh(),60000);
 if(revalidate)refresh();
 return()=>{
  if(!active)return;active=false;unmountOptions();controller.abort();clearInterval(timer);if(resumeTimer!==null)clearTimeout(resumeTimer);
  root.removeEventListener('click',retry);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);doc.removeEventListener('visibilitychange',visible);view.removeEventListener('focus',visible);
 };
}
