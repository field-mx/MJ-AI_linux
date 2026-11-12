export function timelineLayout(events){
 const ordered=[...events].sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id)),first=2009,last=Math.max(first+1,...ordered.map(e=>Number(e.eventDate.slice(0,4)))),width=Math.max(1300,(last-first+1)*135),ends=[];
 const positions=ordered.map(event=>{
  const year=Number(event.eventDate.slice(0,4))+(Number(event.eventDate.slice(5,7)||1)-1)/12,x=105+(year-first)/(last-first+1)*(width-210);
  let lane=ends.findIndex(end=>end<x-105);if(lane<0)lane=ends.length;ends[lane]=x+105;return {event,x,lane};
 });
 const axis=Math.max(260,ends.length*140+20),height=axis+75;
 const step=Math.max(1,Math.ceil((last-first+1)*85/(width-210))),ticks=[];for(let year=first;year<=last;year+=step)ticks.push({year,x:105+(year-first)/(last-first+1)*(width-210)});
 return {first,last,width,positions,axis,height,ticks};
}
