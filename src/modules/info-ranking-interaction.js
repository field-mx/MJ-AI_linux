import {showRankingPointDetails} from './ranking-point-details.js';

const chartSelector='.info-preview-scatter-svg';
const targetSelector='[data-scatter-dot],[data-point-label-wrap]';
const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));

function pointAt(svg,event){
 const direct=event.target.closest(targetSelector);
 if(event.type==='focusin'||event.type==='click'&&!event.detail&&direct)return direct;
 // Hit circles overlap in dense clusters. Resolve them in screen pixels, even on a direct hit.
 const matrix=svg.getScreenCTM();if(!matrix)return direct;
 let nearest=null,distance=event.pointerType==='touch'?24:22;
 for(const dot of svg.querySelectorAll('[data-scatter-dot]')){
  const x=+dot.dataset.pointX,y=+dot.dataset.pointY;
  const delta=Math.hypot(event.clientX-(matrix.a*x+matrix.c*y+matrix.e),event.clientY-(matrix.b*x+matrix.d*y+matrix.f));
  if(delta<=distance){nearest=dot;distance=delta;}
 }
 if(direct?.hasAttribute('data-point-label-wrap')&&distance>5)return direct;
 return nearest||direct;
}

function locate(svg,point){
 const {pointX:x,pointY:y,xLabel,yLabel}=point.dataset;
 const crosshair=svg.querySelector('[data-crosshair]'),horizontal=crosshair.querySelector('[data-crosshair-y]'),vertical=crosshair.querySelector('[data-crosshair-x]');
 horizontal.setAttribute('y1',y);horizontal.setAttribute('y2',y);horizontal.setAttribute('x2',x);
 vertical.setAttribute('x1',x);vertical.setAttribute('x2',x);vertical.setAttribute('y2',y);
 function badge(selector,label,cx,cy){
  const text=crosshair.querySelector(selector),rect=text.previousElementSibling;
  const width=label.length*7+12;
  text.textContent=label;
  const center=clamp(cx,width/2+1,svg.viewBox.baseVal.width-width/2-1);
  text.parentNode.setAttribute('transform',`translate(${center} ${cy})`);
  rect.setAttribute('x',-width/2);rect.setAttribute('y',-10);rect.setAttribute('width',width);
  return {center,width};
 }
 badge('[data-y-badge]',yLabel,(+svg.dataset.plotLeft-2)/2,y);
 const bottom=badge('[data-x-badge]',xLabel,+x,+svg.dataset.plotBottom+19);
 for(const tick of svg.querySelectorAll('.info-preview-tick')){
  const near=tick.getAttribute('text-anchor')==='middle'
   ? Math.abs(tick.getAttribute('x')-bottom.center)<bottom.width/2+tick.textContent.length*4+3
   : Math.abs(tick.getAttribute('y')-4-y)<20;
  if(near)tick.classList.add('is-covered');
 }
 crosshair.removeAttribute('hidden');
}

export function mountInfoRankingInteraction(preview,c,signal){
 if(!preview)return;
 const doc=preview.ownerDocument,view=doc.defaultView;
 const tooltip=doc.createElement('div');
 tooltip.className='ranking-tooltip info-preview-tooltip';tooltip.hidden=true;
 tooltip.setAttribute('role','status');doc.body.append(tooltip);
 let active=null,badges=[],touch;
 function reset(){
  if(!active)return;
  const svg=active.closest(chartSelector);
  svg.classList.remove('has-active-point');
  for(const node of svg.querySelectorAll('.is-highlighted'))node.classList.remove('is-highlighted');
  for(const tick of svg.querySelectorAll('.is-covered'))tick.classList.remove('is-covered');
  svg.querySelector('[data-crosshair]').setAttribute('hidden','');
  active=null;tooltip.hidden=true;
 }
 function highlight(svg,point){
  if(active===point)return;
  reset();active=point;
  const ids=new Set(JSON.parse(point.dataset.pointIds));
  svg.classList.add('has-active-point');
  for(const node of svg.querySelectorAll('[data-model-highlight]')){
   if(ids.has(node.dataset.modelHighlight))node.classList.add('is-highlighted');
  }
  for(const line of svg.querySelectorAll('[data-company-line]')){
   if(line.dataset.lineMaker===point.dataset.maker)line.classList.add('is-highlighted');
  }
  locate(svg,point);
  badges=[...svg.querySelectorAll('[data-crosshair] rect')].map(rect=>rect.getBoundingClientRect());
  tooltip.textContent=point.dataset.chartTooltip;
 }
 function track(event){
  if(event.pointerType==='touch')return;
  const svg=event.target.closest(chartSelector);
  const point=svg&&pointAt(svg,event);
  if(!point){reset();return;}
  highlight(svg,point);
  tooltip.hidden=false;
  const box=event.type==='focusin'?point.getBoundingClientRect():null;
  const x=box?box.left+box.width/2:event.clientX,y=box?box.bottom:event.clientY;
  const width=tooltip.offsetWidth,height=tooltip.offsetHeight;
  const flip=x+width+26>view.innerWidth;
  const left=clamp(flip?x-width-14:x+14,12,view.innerWidth-width-12);
  // Flip above the pointer when a card would obscure a coordinate. Displaced labels
  // can sit far from their dot, so also try the space beyond the two badges.
  const candidates=[y+14,y-height-14,badges[0].top-height-6,badges[1].bottom+6];
  const top=candidates.find(t=>t>=12&&t+height<=view.innerHeight-12&&
   badges.every(rect=>left>=rect.right||left+width<=rect.left||t>=rect.bottom||t+height<=rect.top));
  tooltip.style.transform=`translate3d(${left}px,${top??clamp(y+14,12,view.innerHeight-height-12)}px,0)`;
 }
 function leave(event){
  if(!event.relatedTarget?.closest?.(chartSelector))reset();
 }
 function open(event){
  const svg=event.target.closest(chartSelector);if(!svg)return;
  // Chrome can retarget a tap to a neighbouring actionable SVG node and move its click.
  // Retain the finger's release position, but only open on click so a pan never activates.
  const input=event.pointerType==='touch'&&touch?touch:event;
  touch=null;
  const point=event.type==='click'?pointAt(svg,input):event.target.closest(targetSelector);
  event.stopPropagation();
  if(!point)return;
  event.preventDefault();
  point.focus({preventScroll:true});highlight(svg,point);tooltip.hidden=true;
  showRankingPointDetails(point,c);
 }
 // Chrome fires pointerover on SVG replacement even when the pointer hasn't moved.
 preview.addEventListener('pointermove',track,{signal});
 preview.addEventListener('pointerout',leave,{signal});
 preview.addEventListener('pointerup',event=>{
  touch=null;
  if(event.pointerType!=='touch'||!event.target.closest(chartSelector))return;
  const {clientX,clientY,pointerType}=event;
  touch={clientX,clientY,pointerType,target:doc.elementFromPoint(clientX,clientY)||event.target};
 },{signal});
 preview.addEventListener('pointercancel',()=>{touch=null;reset();},{signal});
 preview.addEventListener('focusin',track,{signal});
 preview.addEventListener('focusout',leave,{signal});
 preview.addEventListener('click',open,{signal});
 preview.addEventListener('keydown',event=>{
  if(!event.repeat&&(event.key==='Enter'||event.key===' '))open(event);
 },{signal});
 doc.addEventListener('keydown',event=>{if(event.key==='Escape')reset();},{signal});
 view.addEventListener('resize',reset,{signal});
 view.addEventListener('scroll',reset,{signal,passive:true});
 signal.addEventListener('abort',()=>{reset();tooltip.remove();},{once:true});
 return reset;
}
