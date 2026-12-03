import {mountEventTimeline} from './event-timeline-controls.js';
import {mountMajorEvents} from './major-events.js';
import {mountPresentStories} from './learn-present-stories.js';
import {mountCompanyAtlas} from './company-atlas-controls.js';
import {createMarkerCardMotion} from './marker-card-motion.js';
import {mountLearnCapital} from './learn-market.js';
import {request,queryPath} from './api-client.js';
import {loadLearnExperience,learnExperienceSignature} from './learn-experience-data.js';
import {renderLearnExperience,renderEventDetail,renderCompanyDetail} from '../pages/learn-experience.js';
import {valuationDetails,renderValuationDetail,renderValuationOverview} from './learn-valuation-chart.js';
export function mountLearnExperience(root,route,c,options={}){
 let element=root.querySelector('[data-learn-experience]');if(!element)return()=>{};
 const controller=new AbortController();let active=true,busy=false,snapshot=c.learnExperienceSnapshot,signature=learnExperienceSignature(snapshot),opener=null,dialogKey=null,modalPosition=null;
 const atlas=mountCompanyAtlas(root,()=>snapshot),markerCard=createMarkerCardMotion();
 const capital=element.querySelector('[data-learn-capital]');
 const stopCapital=mountLearnCapital(capital,{isMapBusy:()=>atlas.isInteracting()||Boolean(document.querySelector('dialog[open]'))});
 const timeline=route.section==='past'?mountEventTimeline(root,()=>snapshot.timeline,controller.signal):null;
 const stopPresentStories=route.section==='present'||!route.section?mountPresentStories(element):()=>{};
 if(route.section==='past')mountMajorEvents(element,{signal:controller.signal,openDialog:(html)=>{fillDialog(html);const m=dialog();if(m&&!m.open)m.showModal();}});
 const get=(path,query)=>request(queryPath(path,query),{signal:controller.signal});
 const findEvent=id=>['chartItems','dailyItems','items'].map(key=>snapshot.timeline?.[key]?.find(row=>row.id===id)).find(Boolean);
 const eventContext=()=>[...(snapshot.timeline?.items||[]),...(snapshot.timeline?.dailyItems||[])];
 const dialog=()=>element.querySelector('[data-learn-dialog]');
 const notice=text=>{const node=element.querySelector('[data-learn-notice]');node.textContent=text;node.classList.toggle('is-quiet',!text);};
 function companyContent(id){const company=snapshot.companies?.items.find(c=>c.id===id);return company?renderCompanyDetail(company,snapshot.landscape?.locations?.find(p=>p.companyId===id)):null;}
 function fillDialog(html){const modal=dialog();element.querySelector('[data-learn-dialog-body]').innerHTML=html;const heading=modal.querySelector('[data-learn-dialog-body] h2');if(heading)heading.id=modal.getAttribute('aria-labelledby')||'learn-dialog-title';}
 function open(html,button){
  const modal=dialog();
  if(!html||modal.open)return;
  opener=button;
  dialogKey={kind:button.dataset.learnCompany?'company':button.dataset.learnValue?'valuation':'event',id:button.dataset.learnCompany||button.dataset.learnValue||button.dataset.learnEvent};
  modalPosition=route.section==='past'?window.scrollY:null;
  fillDialog(html);
  if(dialogKey.kind!=='valuation'){
   markerCard.open(modal,button);
   if(button.closest('[data-atlas-markers]'))atlas.selectCompany(dialogKey.id);
  }else{
   modal.showModal();
   modal.scrollTop=0;
  }
 }
 function close({animate=false}={}){
  if(animate&&dialog()?.classList.contains('is-marker-card'))markerCard.close();
  else{
   markerCard.reset();
   dialog()?.close();
  }
 }
 function cardBackdrop(event){
  const modal=dialog();
  if(event.target!==modal||!modal?.classList.contains('is-marker-card'))return false;
  const rect=modal.getBoundingClientRect();
  return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom;
 }
 let startedOnBackdrop=false;
 const pointerDown=event=>{startedOnBackdrop=cardBackdrop(event);};
 const cancel=event=>{
  if(event.target===dialog()&&dialog().classList.contains('is-marker-card')){
   event.preventDefault();
   close({animate:true});
  }
 };
 const resize=()=>markerCard.reposition();
 const onClose=()=>{markerCard.reset();atlas.selectCompany('');if(!active)return;if(modalPosition!==null){window.scrollTo({top:modalPosition,behavior:'instant'});modalPosition=null;}const key=dialogKey,scope=opener?.closest('[data-atlas-list]')?'[data-atlas-list] ':'';const attr=key&&({company:'data-learn-company',valuation:'data-learn-value',event:'data-learn-event'})[key.kind],selector=attr?'['+attr+'="'+CSS.escape(key.id)+'"]':null;const target=opener?.isConnected?opener:selector&&(element.querySelector(scope+selector)||element.querySelector(selector));opener=null;dialogKey=null;(target||element.querySelector(route.section==='past'?'[data-history-range]':'[data-atlas-stage],[data-learn-notice]'))?.focus({preventScroll:true});};
 const retrySelector='[data-learn-retry],[data-companies-retry],[data-directions-retry],[data-timeline-retry]';
 const interacting=()=>timeline?.isInteracting()||atlas.isInteracting()||document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')||element.contains(document.activeElement)&&document.activeElement!==document.body&&!document.activeElement.matches(retrySelector)||element.querySelector('[data-learn-chart]:hover');
 function paintTimeline(){
  const chart=element.querySelector('[data-learn-chart]');if(!chart)return;
  const top=window.scrollY,focused=document.activeElement,hadFocus=chart.contains(focused),id=focused?.dataset.learnEvent;
  const opened=[...chart.querySelectorAll('[data-learn-details][open]')].map(node=>node.dataset.learnDetails);
  const template=document.createElement('template');template.innerHTML=renderLearnExperience(snapshot,route,c);const next=template.content.querySelector('[data-learn-chart]');if(!next)return;
  chart.replaceWith(next);timeline?.refresh();
  for(const key of opened){const details=next.querySelector('[data-learn-details="'+CSS.escape(key)+'"]');if(details)details.open=true;}
  const nextAxis=next.querySelector('[data-history-range]');
  if(hadFocus)(id&&next.querySelector('[data-learn-event="'+CSS.escape(id)+'"]')||nextAxis)?.focus({preventScroll:true});window.scrollTo({top,behavior:'instant'});
 }
 async function pruneUnavailable(incoming){
  let removed=false;
  const discard=node=>{if(!node)return;const focused=node.contains(document.activeElement);node.remove();if(focused){const label=element.querySelector('[data-learn-notice]');label.tabIndex=-1;label.focus({preventScroll:true});}removed=true;};
  if(incoming.landscape&&!incoming.failed.includes('/api/public/landscape')&&!incoming.landscape.meta.hasError){
   const ids=new Set(valuationDetails(incoming).map(p=>p.id)),gone=valuationDetails(snapshot).filter(p=>!ids.has(p.id));
   if(gone.length){if(dialogKey?.kind==='valuation'&&gone.some(p=>p.id===dialogKey.id)){close();element.querySelector('[data-learn-dialog-body]').textContent='';}snapshot.landscape.valuations=incoming.landscape.valuations;const overview=element.querySelector('[data-learn-capital-overview]');if(overview)overview.innerHTML=renderValuationOverview(incoming,{interactive:true});removed=true;}
  }
  if(incoming.companies&&!incoming.failed.includes('/api/public/companies')&&!incoming.companies.meta.hasError){
   const ids=new Set(incoming.companies.items.map(row=>row.id)),gone=(snapshot.companies?.items||[]).filter(row=>!ids.has(row.id));
   for(const row of gone){if(dialogKey?.kind==='company'&&dialogKey.id===row.id){close();element.querySelector('[data-learn-dialog-body]').textContent='';}for(const node of element.querySelectorAll('[data-learn-company="'+CSS.escape(row.id)+'"],#company-'+CSS.escape(row.id)))discard(node);}
   if(gone.length)snapshot.companies.items=snapshot.companies.items.filter(row=>ids.has(row.id));
  }
  if(incoming.timeline&&!incoming.failed.includes('/api/public/timeline')&&snapshot.timeline){
   const gone=new Set(incoming.timeline.dailyWithdrawnIds||[]);
   if(!incoming.timeline.meta.hasError){
    const ids=new Set(incoming.timeline.items.filter(row=>row.published!==false).map(row=>row.id));
    for(const row of snapshot.timeline.items||[])if(!ids.has(row.id))gone.add(row.id);
   }
   const unavailable=eventContext().some(row=>gone.has(row.id));
   if(unavailable){
    if(dialogKey?.kind==='event'&&gone.has(dialogKey.id)){
     close();
     element.querySelector('[data-learn-dialog-body]').textContent='';
    }
    for(const key of ['items','chartItems','dailyItems'])if(snapshot.timeline[key]){
     snapshot.timeline[key]=snapshot.timeline[key].filter(row=>!gone.has(row.id));
    }
    paintTimeline();
    removed=true;
   }
  }
  if(incoming.directions&&!incoming.failed.includes('/api/public/companies/directions')&&!incoming.directions.meta.hasError){
   const rows=incoming.directions.items,ids=new Set(rows.map(row=>row.id));
   for(const row of snapshot.directions?.items||[])if(!ids.has(row.id))discard(element.querySelector('#direction-'+CSS.escape(row.id)));
   for(const row of rows)for(const field of row.fields||[])if(field.status!=='supported'){
    const section=element.querySelector('[data-direction-source="'+CSS.escape(row.id+'-'+field.key)+'"]')?.closest('.direction-field');if(section){for(const child of [...section.children])if(child.tagName!=='H4')discard(child);const text=document.createElement('p');text.textContent=field.status==='withdrawn'?'该字段已撤回，暂无可公开资料。':'暂无已核实资料，保留未知。';section.append(text);}
   }
   snapshot.directions=incoming.directions;
  }
  if(incoming.landscape&&!incoming.failed.includes('/api/public/landscape'))for(const slot of snapshot.landscape?.stories||[]){
   if(!slot.item||incoming.landscape.stories.some(next=>next.item?.id===slot.item.id))continue;
   const id=slot.item.id;try{const current=await get('/api/public/news/'+encodeURIComponent(id));if(!active)return;if(current.item?.publicationTimeStatus==='future'||current.item?.published===false){discard(element.querySelector('[data-learn-news="'+CSS.escape(id)+'"]'));slot.item=null;}}catch(error){if(error.name==='AbortError')throw error;if(!active)return;if(error.status===404){const node=element.querySelector('[data-learn-news="'+CSS.escape(id)+'"]');discard(node);slot.item=null;}else notice('部分资讯尚未重新核实，保留已读资料。');}
  }
  if(removed){atlas.refresh();signature=null;notice('部分资料已不可公开，原入口已移除。');}
 }
 async function update(){
  if(!active||busy||document.hidden||options.canUpdate&&!options.canUpdate())return;busy=true;
  try{
   const incoming=await loadLearnExperience(route,get);if(!active||!element.isConnected)return;await pruneUnavailable(incoming);if(!active||interacting())return;
   for(const [key,path]of [['timeline','/api/public/timeline'],['companies','/api/public/companies'],['landscape','/api/public/landscape'],['directions','/api/public/companies/directions']])if(incoming.failed.includes(path)&&snapshot[key])incoming[key]=snapshot[key];
   const nextSignature=learnExperienceSignature(incoming);if(nextSignature===signature)return;
   const scroll=window.scrollY,opened=[...element.querySelectorAll('[data-learn-details][open]')].map(node=>node.dataset.learnDetails),focus=document.activeElement,hadFocus=element.contains(focus),retry=focus?.matches(retrySelector),retryId=focus?.id;
   const html=renderLearnExperience(incoming,route,c).replace(/^<section[^>]*>|<\/section>$/g,'');
   if(capital){
    const next=document.createElement('template');next.innerHTML=html;
    const nodes=[...next.content.childNodes],separator=nodes.indexOf(next.content.querySelector('[data-learn-capital]'));
    if(separator>=0){for(const node of [...element.childNodes])if(node!==capital)node.remove();capital.before(...nodes.slice(0,separator));capital.after(...nodes.slice(separator+1));}
   }else element.innerHTML=html;
   snapshot=incoming;signature=nextSignature;c.learnExperienceSnapshot=incoming;atlas.refresh();
   timeline?.refresh();
   for(const key of opened){const node=element.querySelector('[data-learn-details="'+CSS.escape(key)+'"]');if(node)node.open=true;}
   if(hadFocus&&retry&&document.activeElement===document.body)(retryId?element.querySelector('#'+CSS.escape(retryId)):element.querySelector('[data-learn-retry]'))?.focus({preventScroll:true});
   if(document.activeElement===document.body||hadFocus)window.scrollTo({top:scroll,behavior:'instant'});
  }catch(error){if(active&&error.name!=='AbortError')notice('本次读取未完成，保留当前可靠内容。');}finally{busy=false;}
 }
 const click=event=>{
  if(startedOnBackdrop&&cardBackdrop(event))return close({animate:true});
  const button=event.target.closest('button');if(!button)return;
  if(button.matches('[data-learn-close]'))return close({animate:true});
  if(button.matches(retrySelector))return update();
  if(button.dataset.learnValue){const point=valuationDetails(snapshot).find(p=>p.id===button.dataset.learnValue);return open(point?renderValuationDetail(point):null,button);}
  if(button.dataset.learnEvent){const item=findEvent(button.dataset.learnEvent);return open(item?renderEventDetail(item,eventContext()):null,button);}
  if(button.dataset.learnCompany)return open(companyContent(button.dataset.learnCompany),button);
 };
 const imageError=event=>{if(!event.target.matches?.('[data-event-image]'))return;event.target.hidden=true;event.target.closest('figure')?.querySelector('[data-event-image-error]')?.removeAttribute('hidden');};
 const closed=event=>{if(event.target.matches('[data-learn-dialog]'))onClose();},visible=()=>{if(!document.hidden)update();};
 const {signal}=controller;
 root.addEventListener('pointerdown',pointerDown,{signal});
 root.addEventListener('cancel',cancel,{signal,capture:true});
 root.addEventListener('click',click,{signal});
 root.addEventListener('error',imageError,{signal,capture:true});
 root.addEventListener('close',closed,{signal,capture:true});
 window.addEventListener('resize',resize,{signal});
 document.addEventListener('visibilitychange',visible,{signal});
 const timer=options.subscribe?options.subscribe(update):setInterval(update,60000);
 return()=>{
  active=false;controller.abort();
  stopCapital();
  stopPresentStories();
  if(typeof timer==='function')timer();else clearInterval(timer);
  timeline?.destroy();
  atlas.destroy();
  close();
 };
}
