import {request,queryPath} from './api-client.js';
import {renderApplications} from '../pages/applications.js';

export function mountApplicationControls(root,route){
 let element=root.matches?.('[data-applications]')?root:root.querySelector('[data-applications]');if(!element)return()=>{};
 const eventRoot=element===root?root.parentElement:root;if(!eventRoot)return()=>{};
 const doc=root.ownerDocument||document,view=doc.defaultView||window,controller=new AbortController();
 let active=true,busy=false,deferred=false,focusTimer=null;
 const interacting=()=>Boolean(doc.activeElement?.matches('input,textarea,select')||doc.querySelector('dialog[open]'));
 const query={industry:route.view==='industry'?route.id:route.industry,task:route.task,id:route.applicationId};
 const formValues=()=>{const form=element.querySelector('#application-filters');return form?Object.fromEntries([...form.querySelectorAll('select[name]')].map(input=>[input.name,input.value])):{};};
 function dirtyNotice(){const values=formValues(),dirty=(values.industry||'')!==(element.dataset.applicationsIndustry||'')||(values.task||'')!==(element.dataset.applicationsTask||''),notice=element.querySelector('[data-applications-filter-draft]');if(notice)notice.hidden=!dirty;}
 function focusState(){const focused=doc.activeElement,details=focused?.matches('summary')?focused.parentElement:null;return{inside:element.contains(focused),id:focused?.id,summary:details?.dataset.applicationSource,href:focused?.matches('a')?focused.getAttribute('href'):null,card:focused?.closest('[data-application-id]')?.dataset.applicationId};}
 function restoreFocus(saved){
  if(!saved.inside||doc.activeElement!==doc.body)return;
  const within=saved.card?[...element.querySelectorAll('[data-application-id]')].find(node=>node.dataset.applicationId===saved.card)||element:element;
  const target=(saved.id?[...element.querySelectorAll('[id]')].find(node=>node.id===saved.id):null)||(saved.summary?[...element.querySelectorAll('details[data-application-source]')].find(node=>node.dataset.applicationSource===saved.summary)?.querySelector('summary'):null)||(saved.href?[...within.querySelectorAll('a')].find(node=>node.getAttribute('href')===saved.href):null)||element.querySelector('[data-applications-notice]');
  if(target?.matches?.('[data-applications-notice]')&&!target.textContent.trim())target.textContent='先前聚焦的入口已变化，请从当前资料继续浏览。';
  target?.focus({preventScroll:true});
 }
 async function update(manual=false){
  if(!active||busy||!element.isConnected||doc.hidden&&!manual)return;
  if(interacting()){deferred=true;return;}busy=true;
  try{
   const payload=await request(queryPath('/api/public/applications',query),{signal:controller.signal});
   if(!active||!element.isConnected)return;if(interacting()){deferred=true;return;}
   if(!Array.isArray(payload.items)||!payload.meta||typeof payload.meta.applicationRevision!=='string')throw Error('Invalid public application data');
   if(payload.meta.applicationRevision===element.dataset.applicationsRevision&&!element.querySelector('[data-applications-read-error]')){deferred=false;return;}
   const draft=formValues(),opened=[...element.querySelectorAll('details[data-application-source]')].map(node=>[node.dataset.applicationSource,node.open]),focus=focusState(),scroll=view.scrollY,options={detailed:element.dataset.applicationsDetailed==='true',heading:element.dataset.applicationsHeading!=='false'};
   element.outerHTML=renderApplications(payload,route,options);element=eventRoot.querySelector('[data-applications]');if(!element)return;
   for(const [key,open]of opened){const node=[...element.querySelectorAll('details[data-application-source]')].find(node=>node.dataset.applicationSource===key);if(node)node.open=open;}
   const form=element.querySelector('#application-filters');for(const input of form?.querySelectorAll('select[name]')||[])if(Object.hasOwn(draft,input.name)&&[...input.options].some(option=>option.value===draft[input.name]))input.value=draft[input.name];
   dirtyNotice();restoreFocus(focus);view.scrollTo({top:scroll,behavior:'instant'});deferred=false;
  }catch(error){if(active&&error.name!=='AbortError'&&element?.isConnected){const notice=element.querySelector('[data-applications-notice]');if(notice){notice.textContent='应用资料更新暂未完成，保留当前内容，可重新读取。';notice.dataset.applicationsReadError='true';}}}
  finally{busy=false;}
 }
 function resume(){if(!active||!deferred)return;if(focusTimer!==null)clearTimeout(focusTimer);focusTimer=setTimeout(()=>{focusTimer=null;if(active&&!interacting())update();},0);}
 const visible=()=>{if(!doc.hidden)update();},click=event=>{if(event.target.closest('[data-applications-retry]')){event.preventDefault();update(true);}},input=event=>{if(event.target.closest('#application-filters'))dirtyNotice();};
 eventRoot.addEventListener('click',click);eventRoot.addEventListener('input',input);eventRoot.addEventListener('change',input);doc.addEventListener('visibilitychange',visible);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);const timer=setInterval(()=>update(),60000);
 dirtyNotice();
 return()=>{if(!active)return;active=false;controller.abort();clearInterval(timer);if(focusTimer!==null)clearTimeout(focusTimer);eventRoot.removeEventListener('click',click);eventRoot.removeEventListener('input',input);eventRoot.removeEventListener('change',input);doc.removeEventListener('visibilitychange',visible);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);};
}
