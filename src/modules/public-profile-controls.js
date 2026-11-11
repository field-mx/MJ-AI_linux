import {request} from './api-client.js';
import {publicProvider,publicCase,publicProfileList,publicProfileSignature} from './public-profile-data.js';
import {renderProviderBody,renderCaseBody,publicProfileUnavailable,updatePublicProfileContext} from '../pages/providers.js';

export function mountPublicProfiles(c){
 const doc=globalThis.document,root=doc?.querySelector('#redesign-content'),route=c.route;if(!root||!['expert','case'].includes(route?.view))return()=>{};
 const region=root.querySelector('[data-public-profile-content]'),notice=root.querySelector('[data-public-profile-status]');if(!region||!notice)return()=>{};
 const view=doc.defaultView,mode=route.view==='expert'?'provider':'case',resource=mode==='provider'?'providers':'cases',controller=new AbortController();
 let active=true,busy=false,deferred=false,resumeTimer=null,known=c.publicResourceSnapshot?.route===route?c.publicResourceSnapshot:{route,mode,item:null,cases:null,missing:false,error:true,casesError:false},signature=publicProfileSignature(known);
 const current=()=>active&&c.route===route&&root.isConnected&&region.isConnected;
 const held=()=>Boolean(doc.activeElement?.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||doc.activeElement?.isContentEditable||doc.querySelector('dialog[open]')||region.contains(doc.activeElement)&&doc.activeElement?.matches?.('a,button,summary'));
 const say=text=>{notice.textContent=text;}; // Retry is deliberately a sibling, never replaced here.
 const cardKey=node=>{const card=node?.closest?.('[data-public-case-id],[data-public-provider-id]');return card?.dataset.publicCaseId?'case:'+card.dataset.publicCaseId:card?.dataset.publicProviderId?'provider:'+card.dataset.publicProviderId:null;};
 const cardFor=key=>[...region.querySelectorAll('[data-public-case-id],[data-public-provider-id]')].find(node=>cardKey(node)===key);
 function fallback(){say('先前入口已变化，请从当前资料继续。');notice.focus({preventScroll:true});notice.scrollIntoView({block:'nearest'});}
 function paint(html){
  const focus=doc.activeElement,inside=region.contains(focus),external=!inside&&focus!==doc.body&&focus!==doc.documentElement,oldTop=inside?focus.getBoundingClientRect().top:null,oldScroll=view.scrollY,key=cardKey(focus),href=focus?.getAttribute?.('href'),id=focus?.id,action=focus?.getAttribute?.('data-action'),dataId=focus?.getAttribute?.('data-id');
  const expanded=[...region.querySelectorAll('details')].filter(n=>n.open).map(n=>n.id||n.querySelector('summary')?.textContent);
  const visible=[...region.querySelectorAll('h1,h2,p')].find(n=>{const b=n.getBoundingClientRect();return b.top>=0&&b.top<view.innerHeight;});const anchor=visible?{tag:visible.tagName,text:visible.textContent,top:visible.getBoundingClientRect().top}:null;
  region.innerHTML=html;
  for(const node of region.querySelectorAll('details'))if(expanded.includes(node.id||node.querySelector('summary')?.textContent))node.open=true;
  let target;
  if(inside&&(doc.activeElement===doc.body||doc.activeElement===doc.documentElement||doc.activeElement===focus)){
   const scope=key?cardFor(key):region;const candidates=scope?[...scope.querySelectorAll('a,button,summary,[tabindex]')]:[];
   target=candidates.find(n=>id&&n.id===id)||candidates.find(n=>href?n.getAttribute('href')===href:action&&n.getAttribute('data-action')===action&&n.getAttribute('data-id')===dataId);
   if(!target){fallback();return;}target.focus({preventScroll:true});
  }
  if(external||doc.activeElement!==doc.body&&doc.activeElement!==doc.documentElement&&!region.contains(doc.activeElement)&&doc.activeElement!==focus)return;
  const same=anchor&&[...region.querySelectorAll(anchor.tag)].find(n=>n.textContent===anchor.text);const top=target?view.scrollY+target.getBoundingClientRect().top-oldTop:same?view.scrollY+same.getBoundingClientRect().top-anchor.top:oldScroll;view.scrollTo({top:Math.max(0,top),behavior:'instant'});
 }
 function guardInvitation(missing){const form=mode==='provider'?doc.querySelector('#provider-invite-form'):null;if(form?.dataset.id!==route.id)return;for(const button of form.querySelectorAll('button[type="submit"]')){if(missing&&!button.disabled){button.dataset.publicProfileDisabled='1';button.disabled=true;}else if(!missing&&button.dataset.publicProfileDisabled){button.disabled=false;delete button.dataset.publicProfileDisabled;}}if(missing&&!form.querySelector('[data-public-profile-invite-error]')){const message=doc.createElement('p');message.dataset.publicProfileInviteError='';message.setAttribute('role','alert');message.textContent='该服务资料目前不可公开读取，请关闭并重新核对；任务选择保持。';form.append(message);}if(!missing)form.querySelector('[data-public-profile-invite-error]')?.remove();}
 function commit(next){known=next;c.publicResourceSnapshot=next;updatePublicProfileContext(c,next);guardInvitation(false);}
 async function redactCases(next){
  if(mode!=='provider'||!next.cases||next.casesError||!known.cases)return false;let uncertain=false;
  for(const previous of known.cases.items.filter(x=>x.providerProfileId===route.id)){
   const fresh=next.cases.items.find(x=>x.id===previous.id);let unavailable=fresh&&fresh.providerProfileId!==route.id;
   if(!fresh)try{const one=publicCase((await request('/api/public/cases/'+encodeURIComponent(previous.id),{signal:controller.signal})).item,previous.id);unavailable=one.providerProfileId!==route.id;}catch(error){if(error.name==='AbortError')throw error;if(error.status===404)unavailable=true;else uncertain=true;}
   if(!current())return uncertain;if(!unavailable)continue;
   const removed=[...region.querySelectorAll('[data-public-case-id]')].filter(n=>n.dataset.publicCaseId===previous.id),lost=removed.some(n=>n.contains(doc.activeElement));for(const node of removed)node.remove();known={...known,cases:{...known.cases,items:known.cases.items.filter(x=>x.id!==previous.id)}};c.publicResourceSnapshot=known;signature=null;if(lost)fallback();
  }return uncertain;
 }
 async function refresh(){
  if(!current()||doc.hidden)return;if(busy){deferred=true;return;}busy=true;deferred=false;
  try{
   const result=await request('/api/public/'+resource+'/'+encodeURIComponent(route.id),{signal:controller.signal});if(!current())return;
   const item=mode==='provider'?publicProvider(result.item,route.id):publicCase(result.item,route.id),next={route,mode,item,missing:false,error:false,cases:known.cases,casesError:false};
   if(mode==='provider')try{next.cases=publicProfileList(await request('/api/public/cases',{signal:controller.signal}),{cases:true});}catch(error){if(error.name==='AbortError')throw error;next.casesError=true;}
   if(!current())return;guardInvitation(false);
   if(held()){const uncertain=await redactCases(next);if(!current())return;deferred=publicProfileSignature(next)!==signature;say(uncertain?'部分旧项目材料尚未重新核验，当前输入保持。':next.casesError?'服务资料已核对，项目材料本次读取未完成，保留可靠内容。':deferred?'公开资料有变化，输入或操作结束后重新核对；已确认失效的项目入口已移除。':'已核对当前公开状态。');return;}
   const nextSignature=publicProfileSignature(next);if(nextSignature!==signature){paint(mode==='provider'?renderProviderBody(item,next.cases):renderCaseBody(item));signature=nextSignature;}commit(next);say(next.casesError?'服务资料可继续阅读；项目材料本次未能核对，已保留上次可靠内容。':'已核对当前公开状态；资料不等于能力认证或成交保证。');
  }catch(error){
   if(!current()||error.name==='AbortError')return;
   if(error.status===404){const next={route,mode,item:null,cases:null,missing:true,error:false,casesError:false};say('这份资料已不可公开读取，旧材料及邀请入口已移除。');if(publicProfileSignature(next)!==signature)paint(publicProfileUnavailable());known=next;c.publicResourceSnapshot=next;updatePublicProfileContext(c,next);guardInvitation(true);signature=publicProfileSignature(next);deferred=false;}
   else say('本次公开资料读取未完成，当前显示尚未重新核验；可靠内容保持，可重新读取。');
  }finally{busy=false;if(current()&&deferred&&!held())resume();}
 }
 function resume(){if(!current()||!deferred||held())return;clearTimeout(resumeTimer);resumeTimer=setTimeout(()=>{resumeTimer=null;if(current())refresh();},0);}
 const visible=()=>{if(!doc.hidden)refresh();};const retry=event=>{if(event.target.closest('[data-public-profile-retry]')){event.preventDefault();refresh();}};
 root.addEventListener('click',retry);doc.addEventListener('focusout',resume);doc.addEventListener('close',resume,true);doc.addEventListener('visibilitychange',visible);view.addEventListener('focus',visible);const timer=setInterval(refresh,60000);
 return()=>{if(!active)return;active=false;controller.abort();clearInterval(timer);clearTimeout(resumeTimer);root.removeEventListener('click',retry);doc.removeEventListener('focusout',resume);doc.removeEventListener('close',resume,true);doc.removeEventListener('visibilitychange',visible);view.removeEventListener('focus',visible);};
}
