import {request,queryPath} from './api-client.js';
import {renderApplicationSearchResults} from '../pages/application-search.js';
import {applicationSearchQuery} from './application-search-context.js';

export function mountApplicationSearch(root,route){
 let element=root.matches?.('[data-application-search]')?root:root.querySelector('[data-application-search]');if(!element)return()=>{};
 const eventRoot=element===root?root.parentElement:root;if(!eventRoot)return()=>{};
 const doc=root.ownerDocument||document,view=doc.defaultView||window,controller=new AbortController(),query=applicationSearchQuery(route);
 let active=true,busy=false,deferred=false,resumeTimer=null;
 const interacting=()=>Boolean(doc.activeElement?.matches('input,textarea,select')||doc.querySelector('dialog[open]'));
 const fields=()=>{const form=element.querySelector('#application-search-filters');return form?Object.fromEntries([...form.querySelectorAll('input[name],select[name]')].map(input=>[input.name,input.value])):{};};
 const normalize=(key,value)=>key==='q'?String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():value==='all'?'':String(value||'');
 function dirtyNotice(){let applied={};try{applied=JSON.parse(element.dataset.searchQuery||'{}');}catch{}const draft=fields(),notice=element.querySelector('[data-search-draft]');if(notice)notice.hidden=!Object.entries(draft).some(([key,value])=>normalize(key,value)!==normalize(key,applied[key]));}
 function captureFocus(){const focus=doc.activeElement;return{inside:element.contains(focus),id:focus?.id,summary:focus?.matches('summary')?focus.parentElement?.dataset.searchSource:null,href:focus?.matches('a')?focus.getAttribute('href'):null,card:focus?.closest('[data-search-result]')?.dataset.searchResult,notice:focus?.matches('[data-search-notice]')};}
 function restoreFocus(saved){
  if(!saved.inside||doc.activeElement!==doc.body)return;
  const card=saved.card?[...element.querySelectorAll('[data-search-result]')].find(node=>node.dataset.searchResult===saved.card)||element:element;
  const target=(saved.id?[...element.querySelectorAll('[id]')].find(node=>node.id===saved.id):null)||(saved.summary?[...element.querySelectorAll('[data-search-source]')].find(node=>node.dataset.searchSource===saved.summary)?.querySelector('summary'):null)||(saved.href?[...card.querySelectorAll('a')].find(node=>node.getAttribute('href')===saved.href):null)||element.querySelector('[data-search-notice]');
  if(target?.matches('[data-search-notice]')&&!target.textContent.trim())target.textContent='先前聚焦的资料入口已变化，请从当前结果继续浏览。';target?.focus({preventScroll:true});
 }
 async function refresh(manual=false){
  if(!active||busy||!element.isConnected||doc.hidden&&!manual)return;if(interacting()){deferred=true;return;}busy=true;
  try{
   const payload=await request(queryPath('/api/public/application-search',query),{signal:controller.signal});if(!active||!element.isConnected)return;if(interacting()){deferred=true;return;}
   if(!Array.isArray(payload.items)||typeof payload.meta?.searchRevision!=='string')throw Error('Invalid public search data');
   if(payload.meta.searchRevision===element.dataset.searchRevision&&!element.querySelector('[data-search-read-error]')){deferred=false;return;}
   const draft=fields(),opened=[...element.querySelectorAll('[data-search-source]')].map(node=>[node.dataset.searchSource,node.open]),focus=captureFocus(),scroll=view.scrollY;
   element.outerHTML=renderApplicationSearchResults(payload,route);element=eventRoot.querySelector('[data-application-search]');if(!element)return;
   for(const [key,open]of opened){const node=[...element.querySelectorAll('[data-search-source]')].find(node=>node.dataset.searchSource===key);if(node)node.open=open;}
   for(const input of element.querySelectorAll('#application-search-filters input[name],#application-search-filters select[name]'))if(Object.hasOwn(draft,input.name)&&(!input.options||[...input.options].some(option=>option.value===draft[input.name])))input.value=draft[input.name];
   dirtyNotice();restoreFocus(focus);view.scrollTo({top:scroll,behavior:'instant'});deferred=false;
  }catch(error){if(active&&error.name!=='AbortError'&&element?.isConnected){const notice=element.querySelector('[data-search-notice]');if(notice){notice.textContent='本次检索读取暂未完成，已保留当前结果和输入，可重新读取。';notice.dataset.searchReadError='true';}}}
  finally{busy=false;}
 }
 function resume(){if(!active||!deferred)return;if(resumeTimer!==null)clearTimeout(resumeTimer);resumeTimer=setTimeout(()=>{resumeTimer=null;if(active&&!interacting())refresh();},0);}
 const visible=()=>{if(!doc.hidden)refresh();},input=event=>{if(event.target.closest('#application-search-filters'))dirtyNotice();},click=event=>{if(event.target.closest('[data-search-retry]')){event.preventDefault();refresh(true);}};
 eventRoot.addEventListener('click',click);eventRoot.addEventListener('input',input);eventRoot.addEventListener('change',input);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);doc.addEventListener('visibilitychange',visible);const timer=setInterval(()=>refresh(),60000);dirtyNotice();
 return()=>{if(!active)return;active=false;controller.abort();clearInterval(timer);if(resumeTimer!==null)clearTimeout(resumeTimer);eventRoot.removeEventListener('click',click);eventRoot.removeEventListener('input',input);eventRoot.removeEventListener('change',input);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);doc.removeEventListener('visibilitychange',visible);};
}
