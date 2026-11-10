import {request,queryPath} from './api-client.js';
import {renderCompanyDirections} from '../pages/company-directions.js';
export function mountDirectionControls(root,route){
 let element=root.querySelector('[data-directions]');if(!element)return()=>{};
 const controller=new AbortController();let active=true,busy=false;
 const interacting=()=>document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]');
 async function update(){
  if(!active||busy||document.hidden||interacting())return;busy=true;
  try{
   const payload=await request(queryPath('/api/public/companies/directions',{scope:route.scope==='domestic'?'domestic':'global',company:route.company}),{signal:controller.signal});
   if(!active||!element.isConnected||interacting())return;
   if(String(payload.meta.revision)===element.dataset.directionsRevision&&String(Boolean(payload.meta.hasError))===element.dataset.directionsError&&!element.querySelector('[data-directions-error-notice]'))return;
   const focused=document.activeElement,hadFocus=element.contains(focused),scroll=window.scrollY,open=[...element.querySelectorAll('details[open]')].map(e=>e.dataset.directionSource),summary=focused?.matches('summary')?focused.parentElement.dataset.directionSource:null,card=focused?.closest('article[id]')?.id,href=focused?.matches('a')?focused.getAttribute('href'):null,id=focused?.id;
   element.outerHTML=renderCompanyDirections(payload,route);element=root.querySelector('[data-directions]');
   for(const key of open){const d=[...element.querySelectorAll('details')].find(e=>e.dataset.directionSource===key);if(d)d.open=true;}
   if(hadFocus&&document.activeElement===document.body){const target=id?document.getElementById(id):summary?[...element.querySelectorAll('details')].find(e=>e.dataset.directionSource===summary)?.querySelector('summary'):href?[...(card?document.getElementById(card):element)?.querySelectorAll('a')||[]].find(e=>e.getAttribute('href')===href):null;(target||element.querySelector('.company-scopes a'))?.focus({preventScroll:true});}
   window.scrollTo({top:scroll,behavior:'instant'});
  }catch(error){if(active&&error.name!=='AbortError'){const notice=element.querySelector('[data-directions-notice]');if(notice){notice.textContent='读取公司方向暂未完成，保留当前内容，可稍后重试。';notice.dataset.directionsErrorNotice='true';}}}finally{busy=false;}
 }
 const click=e=>{if(e.target.closest('[data-directions-retry]')){e.preventDefault();update();}},visible=()=>{if(!document.hidden)update();};
 root.addEventListener('click',click);document.addEventListener('visibilitychange',visible);const timer=setInterval(update,60000);
 return()=>{active=false;controller.abort();clearInterval(timer);root.removeEventListener('click',click);document.removeEventListener('visibilitychange',visible);};
}
