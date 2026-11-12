export function timelineX(date,{first,last,width}){const year=Number(date.slice(0,4)),start=Date.UTC(year,0,1),end=Date.UTC(year+1,0,1),fraction=(Date.parse(date)-start)/(end-start);return 105+(year-first+fraction)/(last-first+1)*(width-210);}
export function timelineDisplayEvents(events,expandedYears=[]){
 const years=new Map();for(const event of [...events].sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id))){const year=event.eventDate.slice(0,4);if(!years.has(year))years.set(year,[]);years.get(year).push(event);}
 return [...years].flatMap(([year,items])=>items.length<=3?items:[...(expandedYears.includes(year)?items:items.slice(0,2)),{id:'more-'+year,eventDate:year+'-07-01',kind:'year-group',year,count:items.length,expanded:expandedYears.includes(year)}]);
}
export function timelineLayout(events,dates=[]){
 const ordered=[...events].sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id)),first=2009,last=Math.max(first+1,...[...ordered.map(e=>e.eventDate),...dates].map(d=>Number(d.slice(0,4)))),width=Math.max(1300,(last-first+1)*210),ends=[];
 const positions=ordered.map(event=>{
  const x=timelineX(event.eventDate,{first,last,width});
  let lane=ends.findIndex(end=>end<x-105);if(lane<0)lane=ends.length;ends[lane]=x+105;return {event,x,lane};
 });
 const axis=Math.max(260,ends.length*140+20),height=axis+75;
 const step=Math.max(1,Math.ceil((last-first+1)*85/(width-210))),ticks=[];for(let year=first;year<=last;year+=step)ticks.push({year,x:105+(year-first)/(last-first+1)*(width-210)});
 return {first,last,width,positions,axis,height,ticks};
}
