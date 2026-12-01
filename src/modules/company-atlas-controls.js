import {mobilePortalQuery} from './mobile-header.js';
import {atlasEntries,filterAtlas,wrapAtlasX,atlasAnchors,placeAtlasBubbles,atlasLogo,atlasList,hasAtlasPoint} from './company-atlas.js';

export function mountCompanyAtlas(root,getData){
 const mobile=matchMedia(mobilePortalQuery);
 const state={zoom:1,x:0,y:0,country:'',query:''};
 const controller=new AbortController(),pointers=new Map(),markers=new Map();
 let stage,land,layer,leaders,observer,frame,drag,pinching,clickTimer;
 let rows=[],points=[],base=new Map(),hovered='',focused='',selected='',suppressClick=false;
 let size={width:0,height:0},radius=8;

 function clamp(){
  const {width,height}=size,mapHeight=width*.46,top=(height-mapHeight)/2;
  const phase=wrapAtlasX(state.x,width*state.zoom);
  state.x=phase?phase-width*state.zoom:0;
  state.y=mapHeight*state.zoom<height
   ? (height-mapHeight*state.zoom)/2-top*state.zoom
   : Math.max(height-(top+mapHeight)*state.zoom,Math.min(-top*state.zoom,state.y));
 }

 function syncMarkers(){
  const visible=new Set(points.map(point=>point.company.id));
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
   button.className='atlas-marker'+(location.logo?'':' is-placeholder');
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
  for(const {company,x,y}of placed){
   const button=markers.get(company.id);
   const active=company.id===activeId,anchor=anchors.get(company.id);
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

 function paint(){
  frame=null;
  if(!stage?.isConnected)return;
  size={width:stage.clientWidth,height:stage.clientHeight};
  if(!size.width||!size.height)return;
  clamp();
  const top=(size.height-size.width*.46)/2;
  const mapY=state.y+top*state.zoom;
  const period=size.width*state.zoom;
  stage.style.setProperty('--atlas-world-width',period+'px');
  for(let i=0;i<land.length;i++){
   land[i].style.transform=`translate(${state.x+i*period}px,${mapY}px)`;
  }
  radius=state.zoom>=1.7?12:size.width<540?7:9;
  stage.style.setProperty('--atlas-bubble-size',radius*2+'px');
  stage.style.setProperty('--atlas-bubble-scale',String(20/radius));
  stage.classList.toggle('is-zoomed',state.zoom>1);
  points=atlasAnchors(rows,{...state,...size,y:mapY});
  base=new Map(placeAtlasBubbles(points,{...size,radius}).map(point=>[point.company.id,point]));
  syncMarkers();
  positionMarkers();
  stage.querySelector('[data-atlas-scale]').textContent=state.zoom.toFixed(1).replace(/\.0$/,'')+'×';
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
  const next=Math.max(1,Math.min(10,zoom)),factor=next/state.zoom;
  state.x=anchor.x-(anchor.x-state.x)*factor;
  state.y=anchor.y-(anchor.y-state.y)*factor;
  state.zoom=next;
  schedule();
 }
 const reset=()=>{Object.assign(state,{zoom:1,x:0,y:0});schedule();};
 const point=event=>{const box=stage.getBoundingClientRect();return {x:event.clientX-box.left,y:event.clientY-box.top};};
 const on=(type,listener,options)=>root.addEventListener(type,listener,{...options,signal:controller.signal});
 const marker=target=>target?.closest?.('[data-atlas-markers] .atlas-marker');

 on('pointerover',event=>{
  if(event.pointerType==='touch'||pointers.size)return;
  const button=marker(event.target);
  if(button&&hovered!==button.dataset.learnCompany){hovered=button.dataset.learnCompany;positionMarkers(true);}
 });
 on('pointerout',event=>{if(marker(event.target)&&!marker(event.relatedTarget))clearHover();});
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
  if(!event.target.closest('[data-atlas-stage]')||event.target.closest('button,a,input,select')||event.button>0)return;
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
  if(!pointers.has(event.pointerId))return;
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
  if(mobile.matches||!event.ctrlKey||!event.target.closest('[data-atlas-stage]'))return;
  event.preventDefault();
  zoomTo(state.zoom*Math.exp(-event.deltaY*.004),point(event));
 },{passive:false});
 on('keydown',event=>{
  if(mobile.matches||event.target!==stage)return;
  const moves={ArrowLeft:[70,0],ArrowRight:[-70,0],ArrowUp:[0,70],ArrowDown:[0,-70]};
  if(moves[event.key]){
   event.preventDefault();state.x+=moves[event.key][0];state.y+=moves[event.key][1];schedule();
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
 const setMapInput=()=>{
  if(!stage)return;
  stage.setAttribute('aria-label',mobile.matches?'AI 公司地图，可点按加减按钮缩放并拖动浏览，点按标记查看公司。':'可循环横向拖动的 AI 公司地图，方向键平移，加减键缩放，0 复位');
 };
 mobile.addEventListener('change',setMapInput,{signal:controller.signal});
 refresh();
 setMapInput();
 return {refresh(){refresh();setMapInput();},selectCompany(id){
  selected=id||'';
  positionMarkers(true);
 },isInteracting:()=>pointers.size>0||Boolean(hovered||focused),destroy(){
  controller.abort();
  clearTimeout(clickTimer);
  if(frame!=null)cancelAnimationFrame(frame);
  observer?.disconnect();
 }};
}
