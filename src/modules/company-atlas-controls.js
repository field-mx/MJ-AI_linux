import {atlasEntries,filterAtlas,atlasGroups,atlasLogo,atlasList,hasAtlasPoint} from './company-atlas.js';
import {h} from './shared-ui.js';

export function mountCompanyAtlas(root,getData){
 const state={zoom:1,x:0,y:0,country:'',query:''};let stage=null,observer=null,clickTimer=null,drag=null,pinching=null,openedIds=[],suppressClick=false;const pointers=new Map();
 const entries=()=>filterAtlas(atlasEntries(getData()),state);
 const dimensions=()=>({width:stage?.clientWidth||1000,height:stage?.clientHeight||460});
 const clamp=()=>{const {width,height}=dimensions(),mapHeight=width*.46;state.x=Math.max(width-width*state.zoom,Math.min(0,state.x));const top=(height-mapHeight)/2;state.y=Math.max(height-(top+mapHeight)*state.zoom,Math.min(-top*state.zoom,state.y));if(mapHeight*state.zoom<height)state.y=(height-mapHeight*state.zoom)/2-top*state.zoom;};
 function paint(){
  if(!stage?.isConnected)return;clamp();const {width,height}=dimensions(),land=stage.querySelector('[data-atlas-land]');
  const top=(height-width*.46)/2;
  land.style.transform=`translate(${state.x}px,${state.y+top*state.zoom}px) scale(${state.zoom})`;
  const focused=document.activeElement?.dataset.atlasGroup,companyFocus=document.activeElement?.dataset.learnCompany,markers=stage.querySelector('[data-atlas-markers]');
  const groups=atlasGroups(entries(),{...state,y:state.y+top*state.zoom,width,height});
  markers.innerHTML=groups.map(group=>{const ids=group.items.map(row=>row.company.id),names=group.items.map(row=>row.company.name).join('、'),style=`left:${Math.max(24,Math.min(width-24,group.x))}px;top:${Math.max(24,Math.min(height-24,group.y))}px`;
   if(ids.length===1){const row=group.items[0];return `<button type="button" class="atlas-marker atlas-company" data-learn-company="${h(ids[0])}" style="${style}" aria-label="查看公司 ${h(row.company.name)}" title="${h(row.company.name)}" aria-haspopup="dialog">${atlasLogo(row.location,row.company.name)}</button>`;}
   return `<button type="button" class="atlas-marker atlas-cluster" data-atlas-group="${h(ids.join(','))}" style="${style}" aria-label="展开 ${ids.length} 家公司：${h(names)}" title="${h(names)}"><span class="atlas-cluster-logos">${group.items.slice(0,2).map(row=>atlasLogo(row.location,row.company.name)).join('')}</span><strong>${ids.length}</strong></button>`;
  }).join('');
  if(focused)markers.querySelector('[data-atlas-group="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});else if(companyFocus&&document.activeElement===document.body)markers.querySelector('[data-learn-company="'+CSS.escape(companyFocus)+'"]')?.focus({preventScroll:true});
  stage.querySelector('[data-atlas-scale]').textContent=state.zoom.toFixed(1).replace('.0','')+'×';
  stage.querySelector('[data-atlas-zoom="out"]').disabled=state.zoom<=1;stage.querySelector('[data-atlas-zoom="in"]').disabled=state.zoom>=10;
 }
 function showGroup(ids){openedIds=ids;const panel=stage.querySelector('[data-atlas-cluster-panel]'),rows=entries().filter(row=>ids.includes(row.company.id));panel.hidden=!rows.length;panel.innerHTML=`<header><strong>${rows.length} 家公司</strong><button type="button" data-atlas-dismiss aria-label="关闭公司分组">×</button></header>${atlasList(rows)}`;}
 const dismiss=()=>{openedIds=[];stage?.querySelector('[data-atlas-cluster-panel]')?.setAttribute('hidden','');};
 function zoomTo(zoom,anchor){const {width,height}=dimensions(),p=anchor||{x:width/2,y:height/2},next=Math.max(1,Math.min(10,zoom)),factor=next/state.zoom;state.x=p.x-(p.x-state.x)*factor;state.y=p.y-(p.y-state.y)*factor;state.zoom=next;paint();}
 function results(){const rows=entries(),list=root.querySelector('[data-atlas-list]');if(!list)return;list.innerHTML=atlasList(rows);root.querySelector('[data-atlas-empty]').hidden=rows.length>0;root.querySelector('[data-atlas-count]').textContent=`${rows.length} 家公司 · ${rows.filter(row=>hasAtlasPoint(row.location)).length} 家有位置`;}
 function refresh(){
  const next=root.querySelector('[data-atlas-stage]');if(next!==stage){observer?.disconnect();stage=next;if(stage){observer=new ResizeObserver(paint);observer.observe(stage);}}
  if(!stage)return;root.querySelector('[data-atlas-search]').value=state.query;root.querySelector('[data-atlas-country]').value=state.country;
  const land=stage.querySelector('[data-atlas-land]');if(land.complete)stage.querySelector('[data-atlas-error]').hidden=land.naturalWidth>0;
  if(state.country&&root.querySelector('[data-atlas-country]').value!==state.country)state.country='';results();paint();if(openedIds.length)showGroup(openedIds);
 }
 const click=event=>{
  if(suppressClick&&event.target.closest('[data-atlas-stage]')){event.preventDefault();event.stopImmediatePropagation();suppressClick=false;return;}
  const button=event.target.closest('button');if(!button||!stage)return;
  if(button.hasAttribute('data-atlas-dismiss')){dismiss();stage.focus({preventScroll:true});return;}
  if(button.dataset.atlasZoom){dismiss();if(button.dataset.atlasZoom==='reset'){Object.assign(state,{zoom:1,x:0,y:0});paint();}else zoomTo(state.zoom*(button.dataset.atlasZoom==='in'?1.7:1/1.7));return;}
  if(button.dataset.atlasGroup){const ids=button.dataset.atlasGroup.split(','),rect=stage.getBoundingClientRect(),b=button.getBoundingClientRect();zoomTo(state.zoom*1.8,{x:b.left+b.width/2-rect.left,y:b.top+b.height/2-rect.top});showGroup(ids);stage.querySelector('[data-atlas-dismiss]')?.focus({preventScroll:true});}
 };
 const change=event=>{if(event.target.matches('[data-atlas-country],[data-atlas-search]')){state.country=root.querySelector('[data-atlas-country]').value;state.query=root.querySelector('[data-atlas-search]').value;Object.assign(state,{zoom:1,x:0,y:0});dismiss();results();paint();}};
 const down=event=>{if(!event.target.closest('[data-atlas-stage]')||event.target.closest('button,a,input,select,aside,[data-atlas-cluster-panel]')||event.button>0)return;clearTimeout(clickTimer);pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});stage.setPointerCapture(event.pointerId);if(pointers.size===2){const [a,b]=[...pointers.values()];pinching={distance:Math.hypot(a.x-b.x,a.y-b.y),zoom:state.zoom};drag=null;}else {suppressClick=false;drag={id:event.pointerId,startX:event.clientX,startY:event.clientY,x:state.x,y:state.y};}stage.classList.add('is-panning');dismiss();};
 const move=event=>{if(!pointers.has(event.pointerId))return;pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(pointers.size===2&&pinching){const [a,b]=[...pointers.values()],rect=stage.getBoundingClientRect();zoomTo(pinching.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinching.distance),{x:(a.x+b.x)/2-rect.left,y:(a.y+b.y)/2-rect.top});suppressClick=true;}else if(drag?.id===event.pointerId){const dx=event.clientX-drag.startX,dy=event.clientY-drag.startY;if(Math.hypot(dx,dy)>4)suppressClick=true;state.x=drag.x+dx;state.y=drag.y+dy;paint();}};
 const up=event=>{pointers.delete(event.pointerId);if(pointers.size<2)pinching=null;drag=null;stage?.classList.remove('is-panning');clickTimer=setTimeout(()=>{suppressClick=false;},0);};
 const wheel=event=>{if(!event.ctrlKey||!event.target.closest('[data-atlas-stage]')||!stage)return;event.preventDefault();dismiss();const rect=stage.getBoundingClientRect();zoomTo(state.zoom*Math.exp(-event.deltaY*.004),{x:event.clientX-rect.left,y:event.clientY-rect.top});};
 const key=event=>{if(event.target!==stage)return;const moves={ArrowLeft:[70,0],ArrowRight:[-70,0],ArrowUp:[0,70],ArrowDown:[0,-70]};if(moves[event.key]){event.preventDefault();state.x+=moves[event.key][0];state.y+=moves[event.key][1];paint();}else if(['+','=','-','0'].includes(event.key)){event.preventDefault();if(event.key==='0'){Object.assign(state,{zoom:1,x:0,y:0});paint();}else zoomTo(state.zoom*(event.key==='-'?1/1.5:1.5));}else if(event.key==='Escape')dismiss();};
 const double=event=>{if(event.target.closest('[data-atlas-stage]')&&!event.target.closest('button,aside')){event.preventDefault();const rect=stage.getBoundingClientRect();zoomTo(state.zoom*1.7,{x:event.clientX-rect.left,y:event.clientY-rect.top});}};
 const error=event=>{if(event.target.matches('[data-atlas-land]'))stage.querySelector('[data-atlas-error]').hidden=false;};
 root.addEventListener('click',click,true);root.addEventListener('input',change);root.addEventListener('change',change);root.addEventListener('pointerdown',down);root.addEventListener('pointermove',move);root.addEventListener('pointerup',up);root.addEventListener('pointercancel',up);root.addEventListener('wheel',wheel,{passive:false});root.addEventListener('keydown',key);root.addEventListener('dblclick',double);root.addEventListener('error',error,true);refresh();
 return {refresh,isInteracting:()=>pointers.size>0,destroy(){clearTimeout(clickTimer);observer?.disconnect();root.removeEventListener('click',click,true);root.removeEventListener('input',change);root.removeEventListener('change',change);root.removeEventListener('pointerdown',down);root.removeEventListener('pointermove',move);root.removeEventListener('pointerup',up);root.removeEventListener('pointercancel',up);root.removeEventListener('wheel',wheel);root.removeEventListener('keydown',key);root.removeEventListener('dblclick',double);root.removeEventListener('error',error,true);}};
}
