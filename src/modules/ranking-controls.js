import {mountAgentModelGraph} from './agent-model-graph.js';
export function mountRankingControls(root,{onCompare=()=>{},onRouteChange=()=>{}}={}){
 const unmountGraph=mountAgentModelGraph(root);
 const tabs=root.querySelector('.lb-purpose-tabs'),activeTab=tabs?.querySelector('.is-active');if(tabs&&activeTab){const r=activeTab.getBoundingClientRect(),box=tabs.getBoundingClientRect();if(r.left<box.left||r.right>box.right)tabs.scrollLeft+=r.left-box.left-8;}
 const tooltip=document.createElement('div');tooltip.className='ranking-tooltip';tooltip.setAttribute('role','status');tooltip.hidden=true;root.append(tooltip);
 let lastPoint=null;
 let activeEls=[];
 function clearActive(){
  for(const el of activeEls)el.classList.remove('is-highlighted');
  activeEls=[];
  for(const svg of root.querySelectorAll('[data-ranking-scatter].has-active-point'))svg.classList.remove('has-active-point');
 }
 function closestDot(event,maxDistance=20){
  const svg=event.target.closest?.('[data-ranking-scatter]');
  if(!svg||event.target.closest('.lb-scatter-index')||!Number.isFinite(event.clientX)||!Number.isFinite(event.clientY))return null;
  const matrix=svg.getScreenCTM();if(!matrix)return null;
  let nearest=null,distance=maxDistance;
  for(const point of svg.querySelectorAll('[data-scatter-dot]')){
   const x=+point.dataset.pointX,y=+point.dataset.pointY;
   const next=Math.hypot(event.clientX-(matrix.a*x+matrix.c*y+matrix.e),event.clientY-(matrix.b*x+matrix.d*y+matrix.f));
   if(next<distance){nearest=point;distance=next;}
  }
  return nearest;
 }
 const position=event=>{if(tooltip.hidden)return;const box=event.target.closest?.('[data-chart-tooltip]')?.getBoundingClientRect(),x=event.clientX??box?.x??20,y=event.clientY??box?.y??20;tooltip.style.left=Math.max(12,Math.min(x+14,innerWidth-tooltip.offsetWidth-12))+'px';tooltip.style.top=Math.max(12,Math.min(y+14,innerHeight-tooltip.offsetHeight-12))+'px';};
 function showPoint(point,event){
  if(point!==lastPoint){
   clearActive();lastPoint=point;
   const svg=point.closest?.('[data-ranking-scatter]');
   if(svg){
    svg.classList.add('has-active-point');
    const id=point.dataset.modelHighlight;
    let ids=[];
    try{ids=point.dataset.pointIds?JSON.parse(point.dataset.pointIds):[];}catch{}
    const idSet=new Set(ids.length?ids:(id?[id]:[]));
    for(const el of svg.querySelectorAll('[data-model-highlight]')){
     if(idSet.has(el.dataset.modelHighlight)){el.classList.add('is-highlighted');activeEls.push(el);}
    }
    for(const dot of svg.querySelectorAll('[data-scatter-dot]')){
     let dotIds=[];
     try{dotIds=dot.dataset.pointIds?JSON.parse(dot.dataset.pointIds):[];}catch{}
     if(idSet.has(dot.dataset.modelHighlight)||dotIds.some(d=>idSet.has(d))){dot.classList.add('is-highlighted');activeEls.push(dot);}
    }
   }
   point.classList.add('is-highlighted');
   if(!activeEls.includes(point))activeEls.push(point);
   if(point.dataset.chartTooltip){tooltip.textContent=point.dataset.chartTooltip;tooltip.hidden=false;}else tooltip.hidden=true;
  }
  if(!tooltip.hidden)position(event);
 }
 const highlight=event=>{
  if(event.type==='pointerover'&&event.pointerType==='touch')return;
  const direct=event.target.closest?.('[data-model-highlight]');
  const point=direct||(event.target.closest?.('[data-ranking-scatter]')&&event.type==='pointerover'?closestDot(event,16):null);
  if(point)showPoint(point,event);
 };
 function track(event){
  if(event.pointerType==='touch')return;
  const direct=event.target.closest?.('[data-point-label-wrap],[data-scatter-dot]');
  if(direct){showPoint(direct,event);return;}
  if(event.target.closest?.('[data-ranking-scatter]')){
   const point=closestDot(event,16);
   if(point)showPoint(point,event);else if(lastPoint){clearActive();lastPoint=null;tooltip.hidden=true;}
  } else position(event);
 }
 function tapDot(event){
  if(!event.isTrusted||event.detail===0)return;
  if(event.target.closest?.('[data-action="ranking-point-details"]'))return;
  const selected=closestDot(event,event.pointerType==='touch'?24:16);
  if(!selected)return;
  event.stopPropagation();event.preventDefault();selected.focus({preventScroll:true});selected.dispatchEvent(new MouseEvent('click',{bubbles:true}));
 }
 const clear=event=>{if(event.type==='pointerout'&&event.relatedTarget&&event.target.closest?.('[data-model-highlight]')===event.relatedTarget.closest?.('[data-model-highlight]'))return;tooltip.hidden=true;clearActive();lastPoint=null;};
 const change=event=>{if(event.target.matches('[data-comparison-model]'))onCompare(event.target.dataset.comparisonModel);if(event.target.matches('[data-ranking-route]'))onRouteChange(event.target);};
 const activate=event=>{const point=event.target.closest?.('[data-action=ranking-point-details]');if(point&&['Enter',' '].includes(event.key)){event.preventDefault();point.dispatchEvent(new MouseEvent('click',{bubbles:true}));}if(event.key==='Escape')tooltip.hidden=true;};
 const click=event=>{
  tooltip.hidden=true;if(!event.target.closest?.('[data-action=ranking-comparison-locate]'))return;
  event.preventDefault();const target=root.querySelector('#ranking-comparison-table');if(!target)return;
  const doc=root.ownerDocument,view=doc.defaultView,header=doc.querySelector('.global-header')?.getBoundingClientRect();
  target.style.scrollMarginTop=Math.max(16,(header?.bottom||0)+16)+'px';target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:view.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===false?'smooth':'instant'});
 };
 root.addEventListener('keydown',activate);root.addEventListener('click',click);root.addEventListener('click',tapDot,true);
 root.addEventListener('pointerover',highlight);root.addEventListener('pointermove',track);root.addEventListener('focusin',highlight);root.addEventListener('pointerout',clear);root.addEventListener('focusout',clear);root.addEventListener('change',change);
 return()=>{unmountGraph();root.removeEventListener('keydown',activate);root.removeEventListener('click',click);root.removeEventListener('click',tapDot,true);root.removeEventListener('pointerover',highlight);root.removeEventListener('pointermove',track);root.removeEventListener('focusin',highlight);root.removeEventListener('pointerout',clear);root.removeEventListener('focusout',clear);root.removeEventListener('change',change);tooltip.remove();};
}
