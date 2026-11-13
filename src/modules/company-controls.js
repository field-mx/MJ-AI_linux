import {request,queryPath} from './api-client.js';import {renderCompanies} from '../pages/companies.js';
export function mountCompanyControls(root,route){
 let element=root.querySelector('[data-companies]');if(!element)return()=>{};
 const controller=new AbortController();let active=true,busy=false;
 const interacting=()=>document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]');
 async function update(){
  if(!active||busy||document.hidden||interacting())return;busy=true;
  try{
   const payload=await request(queryPath('/api/public/companies',{scope:route.scope==='domestic'?'domestic':'global',company:route.company}),{signal:controller.signal});
   if(!active||!element.isConnected||interacting())return;
   if(String(payload.meta.revision)===element.dataset.companiesRevision&&String(Boolean(payload.meta.hasError))===element.dataset.companiesError&&!element.querySelector('[data-companies-error-notice]'))return;
   const focused=document.activeElement,hadFocus=element.contains(focused),scroll=window.scrollY,open=[...element.querySelectorAll('details[open]')].map(e=>e.dataset.companySource),summary=focused?.matches('summary')?focused.parentElement.dataset.companySource:null,card=focused?.closest('article[id]')?.id,href=focused?.matches('a')?focused.getAttribute('href'):null,id=focused?.id;
   element.outerHTML=renderCompanies(payload,route);element=root.querySelector('[data-companies]');
   for(const key of open){const d=[...element.querySelectorAll('details')].find(e=>e.dataset.companySource===key);if(d)d.open=true;}
   if(document.activeElement===document.body&&hadFocus){
    const target=id?document.getElementById(id):summary?[...element.querySelectorAll('details')].find(e=>e.dataset.companySource===summary)?.querySelector('summary'):href?[...(card?document.getElementById(card):element)?.querySelectorAll('a')||[]].find(e=>e.getAttribute('href')===href):null;
    (target||element.querySelector('.company-scopes [aria-current]'))?.focus({preventScroll:true});
   }
   window.scrollTo({top:scroll,behavior:'instant'});
  }catch(error){if(active&&error.name!=='AbortError'){const label=element.querySelector('[data-companies-notice]');if(label){label.textContent='读取公司资料暂未完成，保留当前内容，可稍后重试。';label.dataset.companiesErrorNotice='true';}}}
  finally{busy=false;}
 }
 const click=e=>{if(e.target.closest('[data-companies-retry]')){e.preventDefault();update();}},visible=()=>{if(!document.hidden)update();};
 root.addEventListener('click',click);document.addEventListener('visibilitychange',visible);const timer=setInterval(update,60000);
 return()=>{active=false;controller.abort();clearInterval(timer);root.removeEventListener('click',click);document.removeEventListener('visibilitychange',visible);};
}
