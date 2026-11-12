import {mountCompanyAtlas} from './company-atlas-controls.js';
import {request,queryPath} from './api-client.js';
import {loadLearnExperience,learnExperienceSignature} from './learn-experience-data.js';
import {renderLearnExperience,renderEventDetail,renderCompanyDetail} from '../pages/learn-experience.js';
import {valuationDetails,renderValuationChart,renderValuationDetail,renderMarketMetric,renderValuationOverview} from './learn-valuation-chart.js';
export function mountLearnExperience(root,route,c,options={}){
 let element=root.querySelector('[data-learn-experience]');if(!element)return()=>{};
 const controller=new AbortController();let active=true,busy=false,hideTimer=null,snapshot=c.learnExperienceSnapshot,signature=learnExperienceSignature(snapshot),opener=null,dialogKey=null,curveFrame=null;
 const atlas=mountCompanyAtlas(root,()=>snapshot);
 const get=(path,query)=>request(queryPath(path,query),{signal:controller.signal});
 const dialog=()=>element.querySelector('[data-learn-dialog]');
 const notice=text=>{const node=element.querySelector('[data-learn-notice]');node.textContent=text;node.classList.toggle('is-quiet',!text);};
 const hidePreview=()=>{const preview=element.querySelector('[data-learn-preview]');if(preview){preview.hidden=true;delete preview.dataset.companyId;}};
 function companyContent(id){const company=snapshot.companies?.items.find(c=>c.id===id);return company?renderCompanyDetail(company,snapshot.landscape?.locations?.find(p=>p.companyId===id)):null;}
 function showPreview(button){
  if(button.closest('[data-atlas-list],[data-atlas-cluster-panel]'))return;
  clearTimeout(hideTimer);const preview=element.querySelector('[data-learn-preview]'),html=companyContent(button.dataset.learnCompany);if(!preview||!html||dialog()?.open)return;
  preview.innerHTML=html.replace('id="learn-dialog-title"','');preview.dataset.companyId=button.dataset.learnCompany;preview.hidden=false;const stage=preview.parentElement.getBoundingClientRect(),rect=button.getBoundingClientRect();
  preview.style.left=Math.max(8,Math.min(rect.left-stage.left,stage.width-Math.min(320,stage.width-16)-8))+'px';preview.style.top=Math.min(rect.bottom-stage.top+10,stage.height-130)+'px';
 }
 function open(html,button){if(!html)return;opener=button;dialogKey={kind:button.dataset.learnCompany?'company':button.dataset.learnValue?'valuation':'event',id:button.dataset.learnCompany||button.dataset.learnValue||button.dataset.learnEvent};hidePreview();const modal=dialog();element.querySelector('[data-learn-dialog-body]').innerHTML=html;const heading=modal.querySelector('[data-learn-dialog-body] h2');if(heading)heading.id=modal.getAttribute('aria-labelledby')||'learn-dialog-title';if(!modal.open)modal.showModal();}
 function close(){dialog()?.close();}
 const onClose=()=>{const key=dialogKey,scope=opener?.closest('[data-atlas-list]')?'[data-atlas-list] ':opener?.closest('[data-atlas-cluster-panel]')?'[data-atlas-cluster-panel] ':'';const attr=key&&({company:'data-learn-company',valuation:'data-learn-value',event:'data-learn-event'})[key.kind],selector=attr?'['+attr+'="'+CSS.escape(key.id)+'"]':null;const target=opener?.isConnected?opener:selector&&(element.querySelector(scope+selector)||element.querySelector(selector));opener=null;dialogKey=null;(target||element.querySelector('[data-atlas-stage],[data-learn-notice]'))?.focus({preventScroll:true});};
 const retrySelector='[data-learn-retry],[data-companies-retry],[data-directions-retry],[data-timeline-retry]';
 const interacting=()=>atlas.isInteracting()||document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')||element.contains(document.activeElement)&&document.activeElement!==document.body&&!document.activeElement.matches(retrySelector)||element.querySelector('[data-learn-preview]:not([hidden])');
 function paintCurves(force=false){const axis=element.querySelector('[data-learn-timeline]'),layer=element.querySelector('[data-learn-curves]'),track=element.querySelector('[data-learn-layout]');if(!axis||!layer||!track||!force&&dialog()?.open)return;const focused=document.activeElement?.dataset.learnValue,layout=JSON.parse(track.dataset.learnLayout);layer.innerHTML=renderValuationChart(snapshot,layout,{left:axis.scrollLeft,width:axis.clientWidth});if(focused)(layer.querySelector('[data-learn-value="'+CSS.escape(focused)+'"]')||axis).focus({preventScroll:true});}
 const scheduleCurves=()=>{if(curveFrame!=null)cancelAnimationFrame(curveFrame);curveFrame=requestAnimationFrame(()=>{curveFrame=null;if(active)paintCurves();});};
 function paintTimeline(){
  const axis=element.querySelector('[data-learn-timeline]');if(!axis)return;
  const left=axis.scrollLeft,top=window.scrollY,focused=document.activeElement,hadFocus=axis.contains(focused),attribute=focused?.hasAttribute('data-learn-event')?'data-learn-event':focused?.hasAttribute('data-learn-value')?'data-learn-value':null,value=attribute&&focused.getAttribute(attribute);
  const template=document.createElement('template');template.innerHTML=renderLearnExperience(snapshot,route,c);const next=template.content.querySelector('[data-learn-timeline]');if(!next)return;
  axis.replaceChildren(...next.childNodes);axis.scrollLeft=left;paintCurves(true);
  if(hadFocus)(attribute&&axis.querySelector('['+attribute+'="'+CSS.escape(value)+'"]')||axis).focus({preventScroll:true});window.scrollTo({top,behavior:'instant'});
 }
 async function pruneUnavailable(incoming){
  let removed=false;
  const discard=node=>{if(!node)return;const focused=node.contains(document.activeElement);node.remove();if(focused){const label=element.querySelector('[data-learn-notice]');label.tabIndex=-1;label.focus({preventScroll:true});}removed=true;};
  if(incoming.landscape&&!incoming.failed.includes('/api/public/landscape')&&!incoming.landscape.meta.hasError){
   const ids=new Set(valuationDetails(incoming).map(p=>p.id)),gone=valuationDetails(snapshot).filter(p=>!ids.has(p.id));
   if(gone.length){if(dialogKey?.kind==='valuation'&&gone.some(p=>p.id===dialogKey.id)){close();element.querySelector('[data-learn-dialog-body]').textContent='';}snapshot.landscape.valuations=incoming.landscape.valuations;const market=element.querySelector('[data-learn-market]');if(market)market.innerHTML=renderMarketMetric(incoming);const overview=element.querySelector('[data-learn-capital-overview]');if(overview)overview.innerHTML=renderValuationOverview(incoming);paintCurves(true);removed=true;}
  }
  if(incoming.companies&&!incoming.failed.includes('/api/public/companies')&&!incoming.companies.meta.hasError){
   const ids=new Set(incoming.companies.items.map(row=>row.id)),gone=(snapshot.companies?.items||[]).filter(row=>!ids.has(row.id));
   for(const row of gone){if(dialogKey?.kind==='company'&&dialogKey.id===row.id){close();element.querySelector('[data-learn-dialog-body]').textContent='';}if(element.querySelector('[data-learn-preview]')?.dataset.companyId===row.id)hidePreview();for(const node of element.querySelectorAll('[data-learn-company="'+CSS.escape(row.id)+'"],#company-'+CSS.escape(row.id)))discard(node);}
   if(gone.length)snapshot.companies.items=snapshot.companies.items.filter(row=>ids.has(row.id));
  }
  if(incoming.timeline&&!incoming.failed.includes('/api/public/timeline')&&!incoming.timeline.meta.hasError){
   const ids=new Set(incoming.timeline.items.map(row=>row.id)),gone=(snapshot.timeline?.items||[]).filter(row=>!ids.has(row.id));for(const row of gone){if(dialogKey?.kind==='event'&&dialogKey.id===row.id){close();element.querySelector('[data-learn-dialog-body]').textContent='';}discard(element.querySelector('[data-learn-event="'+CSS.escape(row.id)+'"]'));discard(element.querySelector('#timeline-'+CSS.escape(row.id)));}snapshot.timeline.items=snapshot.timeline.items.filter(row=>ids.has(row.id));if(gone.length){paintTimeline();removed=true;}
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
   const scroll=window.scrollY,axis=element.querySelector('[data-learn-timeline]'),axisLeft=axis?.scrollLeft||0,opened=[...element.querySelectorAll('[data-learn-details][open]')].map(node=>node.dataset.learnDetails),focus=document.activeElement,hadFocus=element.contains(focus),retry=focus?.matches(retrySelector),retryId=focus?.id;
   element.innerHTML=renderLearnExperience(incoming,route,c).replace(/^<section[^>]*>|<\/section>$/g,'');snapshot=incoming;signature=nextSignature;c.learnExperienceSnapshot=incoming;atlas.refresh();
   for(const key of opened){const node=element.querySelector('[data-learn-details="'+CSS.escape(key)+'"]');if(node)node.open=true;}
   const nextAxis=element.querySelector('[data-learn-timeline]');if(nextAxis)nextAxis.scrollLeft=axisLeft;
   scheduleCurves();
   if(hadFocus&&retry&&document.activeElement===document.body)(retryId?element.querySelector('#'+CSS.escape(retryId)):element.querySelector('[data-learn-retry]'))?.focus({preventScroll:true});
   if(document.activeElement===document.body||hadFocus)window.scrollTo({top:scroll,behavior:'instant'});
  }catch(error){if(active&&error.name!=='AbortError')notice('本次读取未完成，保留当前可靠内容。');}finally{busy=false;}
 }
 const click=event=>{
  const button=event.target.closest('button');if(!button)return;
  if(button.matches('[data-learn-close]'))return close();
  if(button.matches(retrySelector))return update();
  if(button.dataset.learnValue){const point=valuationDetails(snapshot).find(p=>p.id===button.dataset.learnValue);return open(point?renderValuationDetail(point):null,button);}
  if(button.dataset.learnEvent){const item=snapshot.timeline?.items.find(row=>row.id===button.dataset.learnEvent);return open(item?renderEventDetail(item):null,button);}
  if(button.dataset.learnCompany)return open(companyContent(button.dataset.learnCompany),button);
  if(button.dataset.learnScroll){const axis=element.querySelector('[data-learn-timeline]');axis?.scrollBy({left:Number(button.dataset.learnScroll)*axis.clientWidth*.75,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
 };
 const wheel=event=>{if(options.verticalJourney)return;const axis=event.target.closest('[data-learn-timeline]');if(!axis||event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;const before=axis.scrollLeft,scale=event.deltaMode===1?16:event.deltaMode===2?axis.clientWidth:1,next=Math.max(0,Math.min(axis.scrollWidth-axis.clientWidth,before+event.deltaY*scale));if(next!==before){event.preventDefault();axis.scrollLeft=next;}};
 const pointerOver=event=>{if(event.pointerType==='touch')return;const button=event.target.closest('[data-learn-company]');if(button&&!button.contains(event.relatedTarget))showPreview(button);if(event.target.closest('[data-learn-preview]'))clearTimeout(hideTimer);};
 const pointerOut=event=>{if(event.target.closest('[data-learn-company],[data-learn-preview]')&&!event.relatedTarget?.closest?.('[data-learn-company],[data-learn-preview]'))hideTimer=setTimeout(hidePreview,120);};
 const focusIn=event=>{const button=event.target.closest('[data-learn-company]');if(button)showPreview(button);},focusOut=event=>{if(!event.relatedTarget?.closest?.('[data-learn-company],[data-learn-preview]'))hidePreview();};
 const closed=event=>{if(event.target.matches('[data-learn-dialog]'))onClose();},visible=()=>{if(!document.hidden)update();};
 const curveScroll=event=>{if(event.target.matches?.('[data-learn-timeline]'))scheduleCurves();};
 root.addEventListener('scroll',curveScroll,true);window.addEventListener('resize',scheduleCurves);scheduleCurves();
 root.addEventListener('click',click);root.addEventListener('wheel',wheel,{passive:Boolean(options.verticalJourney)});root.addEventListener('pointerover',pointerOver);root.addEventListener('pointerout',pointerOut);root.addEventListener('focusin',focusIn);root.addEventListener('focusout',focusOut);root.addEventListener('close',closed,true);document.addEventListener('visibilitychange',visible);
 const timer=options.subscribe?options.subscribe(update):setInterval(update,60000);return()=>{atlas.destroy();active=false;controller.abort();if(typeof timer==='function')timer();else clearInterval(timer);clearTimeout(hideTimer);if(curveFrame!=null)cancelAnimationFrame(curveFrame);dialog()?.close();root.removeEventListener('scroll',curveScroll,true);window.removeEventListener('resize',scheduleCurves);root.removeEventListener('click',click);root.removeEventListener('wheel',wheel);root.removeEventListener('pointerover',pointerOver);root.removeEventListener('pointerout',pointerOut);root.removeEventListener('focusin',focusIn);root.removeEventListener('focusout',focusOut);root.removeEventListener('close',closed,true);document.removeEventListener('visibilitychange',visible);};
}
