import {request} from './api-client.js';
import {renderTimeline} from '../pages/timeline.js';
export function mountTimelineControls(root){
 let element=root.querySelector('[data-timeline]');if(!element)return()=>{};
 const controller=new AbortController();let busy=false,active=true;
 async function update(){
  if(busy||document.hidden||document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]'))return;
  busy=true;
  try{
   const payload=await request('/api/public/timeline',{signal:controller.signal});
   if(!active||!element.isConnected)return;
   if(document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]'))return;
   if(String(payload.meta.revision)===element.dataset.timelineRevision&&String(Boolean(payload.meta.hasError))===element.dataset.timelineHasError&&!element.querySelector('[data-timeline-error]'))return;
   const activeElement=document.activeElement,opened=[...element.querySelectorAll('details[open]')].map(e=>e.dataset.sourceCard),scroll=window.scrollY,focused=activeElement?.id;
   const focusedSummary=activeElement?.matches('summary')?activeElement.parentElement.dataset.sourceCard:null;
   const focusedEvent=activeElement?.closest('.ai-timeline>li')?.id,focusedHref=activeElement?.matches('a')?activeElement.getAttribute('href'):null;
   element.outerHTML=renderTimeline(payload);element=root.querySelector('[data-timeline]');
   for(const id of opened){const detail=[...element.querySelectorAll('details')].find(e=>e.dataset.sourceCard===id);if(detail)detail.open=true;}
   if(focused&&document.activeElement===document.body)document.getElementById(focused)?.focus({preventScroll:true});
   else if(document.activeElement===document.body&&focusedSummary)[...element.querySelectorAll('details')].find(e=>e.dataset.sourceCard===focusedSummary)?.querySelector('summary')?.focus({preventScroll:true});
   else if(document.activeElement===document.body&&focusedEvent&&focusedHref)[...document.getElementById(focusedEvent)?.querySelectorAll('a')||[]].find(e=>e.getAttribute('href')===focusedHref)?.focus({preventScroll:true});
   window.scrollTo({top:scroll,behavior:'instant'});
  }catch(error){if(active&&error.name!=='AbortError'){const label=element.querySelector('[data-timeline-notice]');if(label){label.textContent='暂时无法读取更新，已保留当前时间线。可稍后重试。';label.dataset.timelineError='true';}}}
  finally{busy=false;}
 }
 const click=e=>{if(e.target.closest('[data-timeline-retry]')){e.preventDefault();update();}};
 const visible=()=>{if(!document.hidden)update();};
 root.addEventListener('click',click);document.addEventListener('visibilitychange',visible);const timer=setInterval(update,60000);
 return()=>{active=false;controller.abort();clearInterval(timer);root.removeEventListener('click',click);document.removeEventListener('visibilitychange',visible);};
}
