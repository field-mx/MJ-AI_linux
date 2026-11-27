const dateFormat = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
export const shanghaiDay = time => dateFormat.format(new Date(time));
const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day||'')&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;

export function timelineUrl(value){
 try {
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password)return null;
  url.hash='';
  for(const param of [...url.searchParams.keys()])if(/^utm_|^(from|tracking_id)$/i.test(param))url.searchParams.delete(param);
  url.searchParams.sort();
  return url.href;
 }catch{return null;}
}

export function reviewedNews(snapshot,now=Date.now()){
 const approved=new Set(snapshot.sources.filter(source=>source.permissionStatus==='approved'&&source.enabled!==false&&source.status!=='disabled').map(source=>source.id));
 const news=new Map(snapshot.news.map(item=>[item.id,item]));
 return Object.entries(snapshot.timelineEditorial?.reviews||{}).flatMap(([id,review])=>{
  const item=news.get(id);
  if(!item||item.published===false||item.publicationTimeStatus==='future'||Date.parse(item.publishedAt)>now||!approved.has(item.sourceId)||!validDay(review.eventDate))return [];
  const url=timelineUrl(item.canonicalUrl);
  if(!url)return [];
  const source=new URL(url);
  return [{id:'review_'+id,kind:'reviewed-news',published:true,eventDate:review.eventDate,dateLabel:review.eventDate,title:review.title,
   meaning:review.summary,canonicalUrl:item.canonicalUrl,sourceId:item.sourceId,sourceName:source.hostname,
   sourceTitle:item.originalTitle||item.displayTitle,eventKey:review.eventKey,evidenceUrl:review.evidenceUrl,
   impact:review.impact,milestone:review.milestone,selectionReason:review.reason}];
 });
}

function candidate(row,today){
 if(row.eligible===false||row.needsCheck||!validDay(row.eventDate)||row.eventDate>today)return null;
 const url=timelineUrl(row.canonicalUrl);
 if(!url)return null;
 const curated=row.kind==='history',reviewed=row.kind==='reviewed-news';
 if(!curated&&!reviewed&&row.kind!=='official-release')return null;
 const impact=curated?3:row.impact??2;
 const milestone=curated?3:row.milestone??2;
 const reason=row.selectionReason||(curated?'既有史料已核对，记录了模型、研究或产业的阶段性里程碑。':'发布原文可核对具名模型及日期。影响范围 '+impact+'/3，里程碑 '+milestone+'/3。');
 return {row,url,score:impact+milestone+(reviewed?2:3),reason};
}

function selectedRows(rows,today){
 const candidates=rows.map(row=>candidate(row,today)).filter(Boolean);
 candidates.sort((a,b)=>b.score-a.score||b.row.eventDate.localeCompare(a.row.eventDate)||a.row.id.localeCompare(b.row.id,'en'));
 const groups=[];
 for(const item of candidates){
  const sharedHistory=item.row.kind==='history'&&rows.some(row=>row!==item.row&&row.kind==='history'&&
   row.eventDate===item.row.eventDate&&timelineUrl(row.canonicalUrl)===item.url);
  const keys=new Set([sharedHistory?null:item.url,item.row.eventKey?'key:'+item.row.eventKey:null,timelineUrl(item.row.evidenceUrl)].filter(Boolean));
  // Curated history pages can cover several events on different dates.
  const match=groups.filter(group=>group.item.row.eventDate===item.row.eventDate&&[...keys].some(key=>group.keys.has(key)));
  if(!match.length){groups.push({item,keys,reports:[item]});continue;}
  const [group,...others]=match;
  group.reports.push(item,...others.flatMap(other=>other.reports));
  for(const key of [...keys,...others.flatMap(other=>[...other.keys])])group.keys.add(key);
  for(const other of others)groups.splice(groups.indexOf(other),1);
 }
 return groups.slice(0,3).map(({item,reports})=>({
  id:item.row.id,event:item.row,reason:item.reason,
  evidence:[...new Map(reports.flatMap(({row,url})=>[
   {url,title:row.sourceTitle||row.title},...(row.evidenceUrl?[{url:row.evidenceUrl,title:'事件发生日期的核对依据'}]:[])
  ]).map(report=>[report.url,report])).values()]
 }));
}

export function reconcileTimelineMonths(previous,events,now,{archive=true}={}){
 const today=shanghaiDay(now),month=today.slice(0,7),groups=new Map();
 const archivedIds=new Set(Object.values(previous?.months||{}).filter(entry=>entry.archivedAt).flatMap(entry=>entry.picks.map(pick=>pick.id)));
 for(const event of events){
  if(archivedIds.has(event.id)||!validDay(event.eventDate)||event.eventDate>today)continue;
  const key=event.eventDate.slice(0,7);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(event);
 }
 const months={...previous?.months};
 const stamp=new Date(now).toISOString();
 for(const [key,rows] of groups){
  if(months[key]?.archivedAt||key>month)continue;
  const picks=selectedRows(rows,today);
  months[key]={picks,archivedAt:archive&&key<month?stamp:null};
 }
 // Finalize a previously open month even if all its candidates were withdrawn.
 for(const [key,entry] of Object.entries(months)){
  if(archive&&key<month&&!entry.archivedAt&&!groups.has(key))months[key]={picks:[],archivedAt:stamp};
 }
 if(!groups.has(month))months[month]={picks:[],archivedAt:null};
 return {months};
}

export function monthlyChart(timeline,events,now){
 // Legacy content is readable before the first successful scheduled update.
 const month=shanghaiDay(now).slice(0,7),stored=timeline||reconcileTimelineMonths(null,events,now,{archive:false});
 const byId=new Map(events.map(event=>[event.id,event])),chart=[];
 for(const [key,selection] of Object.entries(stored.months)){
  for(const pick of selection.picks){
   const event=byId.get(pick.id);
   const displayed=selection.archivedAt?pick.event||event:event;
   if(event&&displayed.eventDate.startsWith(key+'-'))chart.push({...displayed,month:key,provisional:!selection.archivedAt,selectionReason:pick.reason,evidence:pick.evidence});
  }
 }
 // A year or month from historical evidence is not a made-up day.
 for(const event of events)if(event.kind==='history'&&!validDay(event.eventDate))chart.push(event);
 chart.sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||a.id.localeCompare(b.id));
 return {chartItems:chart,month,months:Object.fromEntries(Object.entries(stored.months).map(([key,entry])=>[key,{
  archivedAt:entry.archivedAt,count:chart.filter(event=>event.month===key).length
 }]))};
}

export function reviewTimelineNews(snapshot,id,review,now=Date.now()){
 if(Object.values(snapshot.timelineMonthly?.months||{}).some(entry=>entry.archivedAt&&entry.picks.some(pick=>pick.id==='review_'+id))){
  throw Error('该资讯已入选归档。请先通过归档纠错移除该条，再修改审核资料。');
 }
 if(!/^[a-zA-Z0-9_-]{1,150}$/.test(id)||!validDay(review.eventDate)||review.eventDate>shanghaiDay(now)||!timelineUrl(review.evidenceUrl)||
  !['title','summary','reason'].every(key=>typeof review[key]==='string'&&review[key].trim()&&review[key].length<=1200)||
  ![review.impact,review.milestone].every(value=>Number.isInteger(value)&&value>=1&&value<=3)||
  (review.eventKey!==undefined&&(typeof review.eventKey!=='string'||review.eventKey.length>160)))throw Error('须填写已核实的实际发生日、证据、简介、入选理由和 1–3 分影响/里程碑等级');
 const next={...snapshot,timelineEditorial:{...snapshot.timelineEditorial,reviews:{...snapshot.timelineEditorial?.reviews,[id]:{
  ...Object.fromEntries(['eventDate','title','summary','reason','eventKey','impact','milestone'].map(key=>[key,review[key]])),
  evidenceUrl:timelineUrl(review.evidenceUrl)
 }}}};
 if(!reviewedNews(next,now).some(item=>item.id==='review_'+id))throw Error('该资讯未公开或来源未获准');
 return next;
}

export function correctTimelineMonth(snapshot,events,{month,ids,reason,operator},now){
 const entry=snapshot.timelineMonthly?.months[month];
 if(!entry?.archivedAt)throw Error('只能纠正已归档的月份');
 if(!Array.isArray(ids)||ids.length>3||new Set(ids).size!==ids.length||typeof reason!=='string'||!reason.trim()||reason.length>1000||
  typeof operator!=='string'||!operator.trim()||operator.length>120)throw Error('须填写 0–3 个有效事件、纠错理由和操作人');
 const otherMonths=Object.entries(snapshot.timelineMonthly.months).filter(([key,selected])=>key!==month&&selected.archivedAt);
 if(otherMonths.some(([,selected])=>selected.picks.some(pick=>ids.includes(pick.id))))throw Error('该事件已归入另一归档月份');
 const today=shanghaiDay(now),picks=ids.map(id=>{
  const row=events.find(event=>event.id===id&&event.eventDate.startsWith(month+'-'));
  const pick=row&&selectedRows([row],today)[0];
  if(!pick)throw Error('事件不属于该月或缺少有效证据：'+id);
  return entry.picks.find(previous=>previous.id===id)||pick;
 });
 if(selectedRows(events.filter(event=>ids.includes(event.id)),today).length!==ids.length)throw Error('同一事件不能重复入选');
 const correction={month,operator,reason,at:new Date(now).toISOString(),before:entry.picks,after:picks};
 return {...snapshot,timelineMonthly:{months:{...snapshot.timelineMonthly.months,[month]:{...entry,picks}}},
  timelineEditorial:{...snapshot.timelineEditorial,corrections:[...snapshot.timelineEditorial?.corrections||[],correction]}};
}
