import {historyTimeline,nearestTimelineYear,renderTimelineSelection,timelinePosition} from './learn-event-curve.js';

export function mountEventTimeline(root,getTimeline,signal){
 let chart,model,year,month='',frame=null,requestedYear,touch=null;
 const viewer=()=>chart?.querySelector('[data-history-selection]');
 const range=()=>chart?.querySelector('[data-history-range]');

 function sync(){
  const slider=range();
  if(!slider)return;
  const index=model.years.indexOf(year);
  slider.value=String(year);
  const count=model.milestoneCounts.get(year)||0;
  slider.setAttribute('aria-valuetext',year+'年，里程碑'+count+'件');
  chart.querySelector('[data-history-count]').textContent=count+' 件';
  slider.parentElement.style.setProperty('--history-position',timelinePosition(year,model.first,model.last));
  chart.querySelector('[data-history-year]').value=String(year);
  chart.querySelector('[data-history-step="-1"]').disabled=index<=0;
  chart.querySelector('[data-history-step="1"]').disabled=index===model.years.length-1;
  chart.querySelector('[data-history-latest]').disabled=year===model.last&&!month;
  chart.querySelector('[data-history-bar].is-current')?.classList.remove('is-current');
  chart.querySelector('[data-history-bar="'+year+'"]')?.classList.add('is-current');
 }

 function paint(){
  const panel=viewer();
  if(!panel)return;
  const focusMonth=document.activeElement?.matches('[data-history-month]');
  panel.innerHTML=renderTimelineSelection(model,year,month);
  if(focusMonth)panel.querySelector('[data-history-month]').focus({preventScroll:true});
 }

 function stop(){
  if(frame!==null)cancelAnimationFrame(frame);
  frame=null;
 }

 function select(next,selectedMonth=''){
  stop();
  if(next===undefined||!model.years.includes(next))return;
  const changed=year!==next||month!==selectedMonth;
  year=next;
  month=selectedMonth;
  sync();
  if(changed)paint();
 }

 function refresh(){
  stop();
  touch=null;
  chart=root.querySelector('[data-learn-chart]');
  if(!chart)return;
  const data=getTimeline();
  model=historyTimeline(data);
  if(model.last===undefined)return;
  const available=model.years.includes(year);
  year=available?year:year===undefined?model.last:nearestTimelineYear(model.years,year);
  if(!available)month='';
  sync();
  paint();
 }

 function step(direction){
  const index=model.years.indexOf(year);
  select(model.years[index+direction]);
 }

 root.addEventListener('click',event=>{
  const button=event.target.closest('[data-history-step],[data-history-latest]');
  if(!chart?.contains(button))return;
  if(button.hasAttribute('data-history-latest'))select(model.last);
  else step(Number(button.dataset.historyStep));
 },{signal});

 root.addEventListener('change',event=>{
  if(!chart?.contains(event.target))return;
  if(event.target.matches('[data-history-year]'))select(Number(event.target.value));
  if(event.target.matches('[data-history-month]'))select(year,event.target.value);
 },{signal});

 function queueYear(value){
  requestedYear=nearestTimelineYear(model.years,value);
  if(frame!==null)return;
  frame=requestAnimationFrame(()=>{frame=null;select(requestedYear);});
 }

 root.addEventListener('input',event=>{
  if(event.target===range())queueYear(event.target.valueAsNumber);
 },{signal});

 function yearAt(clientX){
  const fraction=Math.max(0,Math.min(1,(clientX-touch.left)/touch.width));
  return model.first+(model.last-model.first)*fraction;
 }

 root.addEventListener('pointerdown',event=>{
  const plot=event.target.closest('[data-history-plot]');
  if(event.pointerType!=='touch'||!event.isPrimary||!plot||!chart?.contains(plot)||range()?.disabled)return;
  const rect=plot.getBoundingClientRect();
  touch={id:event.pointerId,plot,left:rect.left+12,width:Math.max(1,rect.width-24),x:event.clientX,y:event.clientY,dragging:false};
 },{signal});
 root.addEventListener('pointermove',event=>{
  if(touch?.id!==event.pointerId)return;
  const dx=Math.abs(event.clientX-touch.x),dy=Math.abs(event.clientY-touch.y);
  if(!touch.dragging){
   if(Math.max(dx,dy)<7)return;
   if(dy>=dx){touch=null;return;}
   touch.dragging=true;
   touch.plot.setPointerCapture(event.pointerId);
  }
  queueYear(yearAt(event.clientX));
 },{signal,passive:true});
 root.addEventListener('pointerup',event=>{
  if(touch?.id!==event.pointerId)return;
  const value=yearAt(event.clientX);
  touch=null;
  select(nearestTimelineYear(model.years,value));
 },{signal});
 const cancelTouch=event=>{if(touch?.id===event.pointerId)touch=null;};
 root.addEventListener('pointercancel',cancelTouch,{signal});
 root.addEventListener('lostpointercapture',cancelTouch,{signal});

 root.addEventListener('keydown',event=>{
  if(event.target!==range()||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
  event.preventDefault();
  if(event.key==='Home')select(model.first);
  else if(event.key==='End')select(model.last);
  else step(['ArrowLeft','ArrowDown'].includes(event.key)?-1:1);
 },{signal});

 refresh();
 return {refresh,isInteracting:()=>frame!==null||Boolean(touch),destroy:stop};
}
