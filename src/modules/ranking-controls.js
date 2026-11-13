export function mountRankingControls(root,{onCompare=()=>{},onRouteChange=()=>{}}={}){
 const tabs=root.querySelector('.lb-purpose-tabs'),activeTab=tabs?.querySelector('.is-active');if(tabs&&activeTab){const r=activeTab.getBoundingClientRect(),box=tabs.getBoundingClientRect();if(r.left<box.left||r.right>box.right)tabs.scrollLeft+=r.left-box.left-8;}
 const tooltip=document.createElement('div');tooltip.className='ranking-tooltip';tooltip.setAttribute('role','status');tooltip.hidden=true;root.append(tooltip);
 const position=event=>{if(tooltip.hidden)return;const box=event.target.closest?.('[data-chart-tooltip]')?.getBoundingClientRect(),x=event.clientX??box?.x??20,y=event.clientY??box?.y??20;tooltip.style.left=Math.max(12,Math.min(x+14,innerWidth-tooltip.offsetWidth-12))+'px';tooltip.style.top=Math.max(12,Math.min(y+14,innerHeight-tooltip.offsetHeight-12))+'px';};
 const highlight=event=>{const point=event.target.closest?.('[data-model-highlight]');if(!point)return;const panel=point.closest('[data-source-card]')||root;panel.querySelectorAll('[data-model-highlight]').forEach(el=>el.classList.toggle('is-highlighted',el.dataset.modelHighlight===point.dataset.modelHighlight));if(point.dataset.chartTooltip){tooltip.textContent=point.dataset.chartTooltip;tooltip.hidden=false;position(event);}else tooltip.hidden=true;};
 const clear=event=>{if(event.type==='pointerout'&&event.relatedTarget&&event.target.closest?.('[data-model-highlight]')===event.relatedTarget.closest?.('[data-model-highlight]'))return;tooltip.hidden=true;root.querySelectorAll('.is-highlighted').forEach(el=>el.classList.remove('is-highlighted'));};
 const change=event=>{if(event.target.matches('[data-comparison-model]'))onCompare(event.target.dataset.comparisonModel);if(event.target.matches('[data-ranking-route]'))onRouteChange(event.target);};
 const activate=event=>{const point=event.target.closest?.('[data-action=ranking-point-details]');if(point&&['Enter',' '].includes(event.key)){event.preventDefault();point.dispatchEvent(new MouseEvent('click',{bubbles:true}));}if(event.key==='Escape')tooltip.hidden=true;};
 const click=event=>{
  tooltip.hidden=true;if(!event.target.closest?.('[data-action=ranking-comparison-locate]'))return;
  event.preventDefault();const target=root.querySelector('#ranking-comparison-table');if(!target)return;
  const doc=root.ownerDocument,view=doc.defaultView,header=doc.querySelector('.global-header')?.getBoundingClientRect();
  target.style.scrollMarginTop=Math.max(16,(header?.bottom||0)+16)+'px';target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:view.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===false?'smooth':'instant'});
 };
 root.addEventListener('keydown',activate);root.addEventListener('click',click);
 root.addEventListener('pointerover',highlight);root.addEventListener('pointermove',position);root.addEventListener('focusin',highlight);root.addEventListener('pointerout',clear);root.addEventListener('focusout',clear);root.addEventListener('change',change);
 return()=>{root.removeEventListener('keydown',activate);root.removeEventListener('click',click);root.removeEventListener('pointerover',highlight);root.removeEventListener('pointermove',position);root.removeEventListener('focusin',highlight);root.removeEventListener('pointerout',clear);root.removeEventListener('focusout',clear);root.removeEventListener('change',change);tooltip.remove();};
}
