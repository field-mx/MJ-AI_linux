import {mobilePortalQuery} from './mobile-header.js';
import {atlasEntries,filterAtlas,wrapAtlasX,atlasWheelZoom,limitAtlasZoom,atlasRadius,stretchAtlasPoint,stretchAtlasBubbles,atlasAnchors,placeAtlasBubbles,atlasLogo,atlasList,hasAtlasPoint} from './company-atlas.js';

export function mountCompanyAtlas(root,getData){
 const mobile=matchMedia(mobilePortalQuery),reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 const state={zoom:1,x:0,y:0,country:'',query:''};
 const controller=new AbortController(),pointers=new Map(),markers=new Map();
 let stage,land,layer,leaders,observer,frame,drag,pinching,clickTimer;
 let rows=[],points=[],base=new Map(),hovered='',focused='',selected='',suppressClick=false;
 let size={width:0,height:0},radius=14;
 let wheel,wheelTimer;

 function cancelWheel(){
  clearTimeout(wheelTimer);
  wheel=null;
 }
 function releaseWheel(){
  if(!wheel.stretch){cancelWheel();return;}
  wheel.release=performance.now();
  wheel.from=wheel.stretch;
  schedule();
 }

 function clamp(){
  const {width,height}=size,mapHeight=width*.46,top=(height-mapHeight)/2;
  const phase=wrapAtlasX(state.x,width*state.zoom);
  state.x=phase?phase-width*state.zoom:0;
  // Preserve the cursor's latitude while allowing at most the initial blank margins.
  const inset=Math.max(0,top);
  state.y=Math.max(height-inset-(top+mapHeight)*state.zoom,Math.min(inset-top*state.zoom,state.y));
 }

 function syncMarkers(){
  const visible=new Set(points.map(point=>point.company.id));
  if(hovered&&!visible.has(hovered))hovered='';
  for(const [id,button]of markers){
   if(visible.has(id))continue;
   if(button===document.activeElement)stage.focus({preventScroll:true});
   button.remove();
   markers.delete(id);
  }
  for(const {company,location}of points){
   if(markers.has(company.id))continue;
   const button=document.createElement('button');
   button.type='button';
   button.className='atlas-marker';
   button.dataset.learnCompany=company.id;
   button.title=company.name;
   button.setAttribute('aria-label','查看公司 '+company.name);
   button.setAttribute('aria-haspopup','dialog');
   button.setAttribute('aria-expanded','false');
   button.innerHTML=`<span class="atlas-bubble">${atlasLogo(location,company.name)}</span>`;
   layer.append(button);
   markers.set(company.id,button);
  }
 }

 function positionMarkers(animate=false){
  if(!stage?.isConnected||!size.width)return;
  const activeId=selected||hovered||focused;
  const placed=activeId?placeAtlasBubbles(points,{...size,radius,activeId,base}):[...base.values()];
  const anchors=new Map(points.map(point=>[point.company.id,point]));
  const lines=[];
  for(const {company,x,y}of stretchAtlasBubbles(placed,size,wheel||{})){
   const button=markers.get(company.id);
   const active=company.id===activeId,anchor=stretchAtlasPoint(anchors.get(company.id),wheel?.pivot,wheel?.stretch);
   button.classList.toggle('is-reacting',animate);
   button.classList.toggle('is-expanded',active);
   button.style.setProperty('--atlas-x',x.toFixed(1)+'px');
   button.style.setProperty('--atlas-y',y.toFixed(1)+'px');
   if(Math.hypot(x-anchor.x,y-anchor.y)>9)lines.push(
    `<line x1="${anchor.x.toFixed(1)}" y1="${anchor.y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`
   );
  }
  leaders.innerHTML=lines.join('');
 }

 function paint(now){
  frame=null;
  if(!stage?.isConnected)return;
  const controls=[...stage.querySelectorAll('.atlas-zoom,.atlas-scale')].filter(el=>el.offsetWidth).map(el=>({
   left:el.offsetLeft,right:el.offsetLeft+el.offsetWidth,top:el.offsetTop,bottom:el.offsetTop+el.offsetHeight
  }));
  size={width:stage.clientWidth,height:stage.clientHeight,controls};
  if(!size.width||!size.height)return;
  clamp();
  // The camera stays in bounds. Only fresh wheel input can increase the stretch.
  if(wheel?.release!=null){
   const t=Math.max(0,Math.min(1,(now-wheel.release)/230));
   if(reducedMotion.matches||t===1)cancelWheel();
   else{wheel.stretch=wheel.from*(1-t)**3;schedule();}
  }
  const {pivot,stretch=0}=wheel||{};
  const top=(size.height-size.width*.46)/2;
  const mapY=state.y+top*state.zoom;
  const period=size.width*state.zoom*(1+stretch);
  const left=-wrapAtlasX((pivot?.x??0)*stretch-state.x*(1+stretch),period);
  const y=mapY+(mapY-(pivot?.y??0))*stretch;
  stage.style.setProperty('--atlas-world-width',period+'px');
  for(let i=0;i<land.length;i++){
   land[i].style.transform=`translate(${left+i*period}px,${y}px)`;
  }
  radius=atlasRadius(size.width);
  stage.style.setProperty('--atlas-bubble-size',radius*2+'px');
  stage.style.setProperty('--atlas-bubble-scale',String(20/radius));
  stage.classList.toggle('is-zoomed',state.zoom>1);
  points=atlasAnchors(rows,{...state,...size,y:mapY});
  base=new Map(placeAtlasBubbles(points,{...size,radius}).map(point=>[point.company.id,point]));
  syncMarkers();
  positionMarkers();
  stage.querySelector('[data-atlas-scale]').textContent=Number((state.zoom*(1+stretch)).toFixed(stretch?2:1))+'×';
  stage.querySelector('[data-atlas-zoom="out"]').disabled=state.zoom<=1;
  stage.querySelector('[data-atlas-zoom="in"]').disabled=state.zoom>=10;
 }
 function schedule(){if(frame==null)frame=requestAnimationFrame(paint);}
 function results(){
  rows=filterAtlas(atlasEntries(getData()),state);
  root.querySelector('[data-atlas-list]').innerHTML=atlasList(rows);
  root.querySelector('[data-atlas-empty]').hidden=rows.length>0;
  root.querySelector('[data-atlas-count]').textContent=`${rows.length} 家公司 · ${rows.filter(row=>hasAtlasPoint(row.location)).length} 家有位置`;
  schedule();
 }
 function refresh(){
  const next=root.querySelector('[data-atlas-stage]');
  if(next!==stage){
   cancelWheel();
   observer?.disconnect();
   markers.clear();
   hovered=focused=selected='';
   stage=next;
   if(!stage)return;
   land=stage.querySelectorAll('[data-atlas-land]');
   layer=stage.querySelector('[data-atlas-markers]');
   leaders=stage.querySelector('[data-atlas-leaders]');
   observer=new ResizeObserver(schedule);
   observer.observe(stage);
  }
  if(!stage)return;
  root.querySelector('[data-atlas-search]').value=state.query;
  const country=root.querySelector('[data-atlas-country]');
  country.value=state.country;
  state.country=country.value;
  if(land[0]?.complete)stage.querySelector('[data-atlas-error]').hidden=land[0].naturalWidth>0;
  results();
 }
 function clearHover(){
  if(!hovered)return;
  hovered='';
  positionMarkers(true);
 }
 function zoomTo(zoom,anchor={x:size.width/2,y:size.height/2}){
  cancelWheel();
  const next=limitAtlasZoom(zoom),factor=next/state.zoom;
  state.x=anchor.x-(anchor.x-state.x)*factor;
  state.y=anchor.y-(anchor.y-state.y)*factor;
  state.zoom=next;
  schedule();
 }
 const reset=()=>{cancelWheel();Object.assign(state,{zoom:1,x:0,y:0});schedule();};
 const point=event=>{const box=stage.getBoundingClientRect();return {x:event.clientX-box.left,y:event.clientY-box.top};};
 const on=(type,listener,options)=>root.addEventListener(type,listener,{...options,signal:controller.signal});
 const marker=target=>target?.closest?.('[data-atlas-markers] .atlas-marker');

 const hover=event=>{
  if(event.pointerType==='touch'||pointers.size||wheel)return;
  const button=marker(event.target);
  if(button&&hovered!==button.dataset.learnCompany){hovered=button.dataset.learnCompany;positionMarkers(true);}
 };
 on('pointerover',hover);
 on('pointerout',event=>{
  const from=marker(event.target),to=marker(event.relatedTarget);
  // A wheel gesture keeps the current highlight but ignores new ones until idle.
  if(from&&from!==to&&(!to||wheel))clearHover();
 });
 on('focusin',event=>{focused=marker(event.target)?.dataset.learnCompany||'';positionMarkers(true);});
 on('focusout',event=>{if(marker(event.target)){focused=marker(event.relatedTarget)?.dataset.learnCompany||'';positionMarkers(true);}});
 on('click',event=>{
  if(suppressClick&&event.target.closest('[data-atlas-stage]')){
   event.preventDefault();event.stopImmediatePropagation();suppressClick=false;return;
  }
  const action=event.target.closest('[data-atlas-zoom]')?.dataset.atlasZoom;
  if(action==='reset')reset();
  else if(action)zoomTo(state.zoom*(action==='in'?1.7:1/1.7));
 },{capture:true});
 const change=event=>{
  if(!event.target.matches('[data-atlas-country],[data-atlas-search]'))return;
  const country=root.querySelector('[data-atlas-country]').value,query=root.querySelector('[data-atlas-search]').value;
  if(country===state.country&&query===state.query)return;
  Object.assign(state,{country,query});
  hovered=focused='';
  reset();results();
 };
 on('input',change);
 on('change',change);
 on('pointerdown',event=>{
  if(!event.target.closest('[data-atlas-stage]')||event.button>0)return;
  if(wheel){cancelWheel();schedule();}
  if(event.target.closest('button,a,input,select'))return;
  if(mobile.matches&&event.pointerType==='touch'&&state.zoom<=1&&pointers.size===0)return;
  clearTimeout(clickTimer);
  clearHover();
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  stage.setPointerCapture(event.pointerId);
  if(pointers.size===2){
   const [a,b]=[...pointers.values()];
   pinching={distance:Math.hypot(a.x-b.x,a.y-b.y),zoom:state.zoom};
   drag=null;
  }else if(pointers.size===1){
   suppressClick=false;
   drag={id:event.pointerId,startX:event.clientX,startY:event.clientY,x:state.x,y:state.y};
  }
  stage.classList.add('is-panning');
 });
 on('pointermove',event=>{
  if(!pointers.has(event.pointerId)){if(!hovered)hover(event);return;}
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if(pointers.size===2&&pinching){
   const [a,b]=[...pointers.values()],rect=stage.getBoundingClientRect();
   zoomTo(pinching.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinching.distance),{x:(a.x+b.x)/2-rect.left,y:(a.y+b.y)/2-rect.top});
   suppressClick=true;
  }else if(drag?.id===event.pointerId){
   const dx=event.clientX-drag.startX,dy=event.clientY-drag.startY;
   if(Math.hypot(dx,dy)>4)suppressClick=true;
   state.x=drag.x+dx;state.y=drag.y+dy;schedule();
  }
 });
 const up=event=>{
  if(!pointers.delete(event.pointerId))return;
  pinching=null;drag=null;
  stage?.classList.remove('is-panning');
  clearTimeout(clickTimer);
  clickTimer=setTimeout(()=>{suppressClick=false;},0);
 };
 on('pointerup',up);
 on('pointercancel',up);
 on('lostpointercapture',up);
 on('wheel',event=>{
  if(!stage||!event.deltaY||event.target.closest('[data-atlas-stage]')!==stage)return;
  event.preventDefault();
  if(pointers.size)return;
  const unit=event.deltaMode===1?16:event.deltaMode===2?stage.clientHeight:1;
  const pivot=point(event);
  const zoom=atlasWheelZoom(state.zoom*(1+(wheel?.stretch||0)),event.deltaY*unit);
  zoomTo(zoom,pivot);
  wheel={pivot,stretch:reducedMotion.matches?0:zoom/state.zoom-1};
  wheelTimer=setTimeout(releaseWheel,95);
 },{passive:false});
 on('keydown',event=>{
  if(event.target!==stage)return;
  const moves={ArrowLeft:[70,0],ArrowRight:[-70,0],ArrowUp:[0,70],ArrowDown:[0,-70]};
  if(moves[event.key]){
   event.preventDefault();cancelWheel();state.x+=moves[event.key][0];state.y+=moves[event.key][1];schedule();
  }else if(['+','=','-','0'].includes(event.key)){
   event.preventDefault();
   if(event.key==='0')reset();
   else zoomTo(state.zoom*(event.key==='-'?1/1.5:1.5));
  }
 });
 on('dblclick',event=>{
  if(!mobile.matches&&event.target.closest('[data-atlas-stage]')&&!event.target.closest('button')){
   event.preventDefault();zoomTo(state.zoom*1.7,point(event));
  }
 });
 on('error',event=>{if(event.target===land?.[0])stage.querySelector('[data-atlas-error]').hidden=false;},{capture:true});
 refresh();
 return {refresh,selectCompany(id){
  selected=id||'';
  positionMarkers(true);
 },isInteracting:()=>pointers.size>0||Boolean(hovered||focused||wheel),destroy(){
  controller.abort();
  cancelWheel();
  clearTimeout(clickTimer);
  if(frame!=null)cancelAnimationFrame(frame);
  observer?.disconnect();
 }};
}
