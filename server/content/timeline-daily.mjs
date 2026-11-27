import {shanghaiDay,timelineUrl} from './timeline-months.mjs';

const dayMs=86400000;
const recentDays=60;
const limitPerDay=4;
const headline=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const recentTopic=/发布|开源|推出|开放|上线|立项|公布|论文|证明|猜想|新模型|训练成果|基准|研究.{0,4}(?:结果|成果|发现)|引入|升级|新架构|突破/;
const promotion=/报名|专访|直播|折扣|预告|箭在弦上|即将发布|将于.{0,16}发布|大会.{0,12}(?:日程|议程)|论坛.{0,8}(?:日程|议程)|AICon|怎么用|使用教程|派早报|每周周报|评测招募|招聘|赞助/i;
const approved=source=>source.kind==='news'&&source.adapter==='public-rss'&&source.permissionStatus==='approved'&&source.enabled!==false&&source.status!=='disabled';
const dailyId=id=>'daily_'+id;

function eligible(item,sources,now){
 const time=Date.parse(item.publishedAt);
 return sources.has(item.sourceId)&&item.published!==false&&!item.needsReview&&!item.sourceConflict?.fields?.length&&
  item.publicationTimeStatus!=='future'&&Number.isFinite(time)&&time<=now&&timelineUrl(item.canonicalUrl)&&
  typeof item.displayTitle==='string'&&recentTopic.test(item.displayTitle)&&!promotion.test(item.displayTitle);
}

function matchesHighlight(report,highlights){
 const title=headline(report.displayTitle);
 const time=Date.parse(report.publishedAt);
 return highlights.some(event=>timelineUrl(event.canonicalUrl)===timelineUrl(report.canonicalUrl)||
  Math.abs(time-Date.parse(event.eventDate))<=3*dayMs&&(event.reportAliases||[]).some(alias=>title.includes(headline(alias))));
}

function modelLaunchKey(title){
 if(!/发布|开源|推出|上线|开放/.test(title))return null;
 const versions=[...new Set((title.normalize('NFKC').match(/\b[a-z][a-z0-9]*-\d+(?:\.\d+)+(?:-[a-z0-9]+)+\b/gi)||[]).map(headline))];
 return versions.length===1?versions[0]:null;
}

export function syncDailyTimeline(snapshot,configured,now){
 const today=shanghaiDay(now);
 if(snapshot.timelineDaily?.day===today)return snapshot.timelineDaily;
 const sources=new Map(configured.filter(approved).map(source=>[source.id,source]));
 const oldest=shanghaiDay(now-(recentDays-1)*dayMs);
 const seenUrls=new Set(),seenHeadlines=new Set(),seenLaunches=new Map(),counts=new Map(),ids=[];
 const items=snapshot.news.filter(item=>eligible(item,sources,now))
  .sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||a.id.localeCompare(b.id));
 for(const item of items){
  const day=shanghaiDay(item.publishedAt);
  if(day<oldest)break;
  const key=headline(item.displayTitle),url=timelineUrl(item.canonicalUrl),count=counts.get(day)||0;
  const launch=modelLaunchKey(item.displayTitle),lastLaunch=seenLaunches.get(launch),date=Date.parse(day);
  if(count>=limitPerDay||seenUrls.has(url)||seenHeadlines.has(key)||(lastLaunch!==undefined&&lastLaunch-date<=dayMs))continue;
  if(launch)seenLaunches.set(launch,date);
  seenUrls.add(url);
  seenHeadlines.add(key);
  counts.set(day,count+1);
  ids.push(item.id);
 }
 return {day:today,syncedAt:new Date(now).toISOString(),ids};
}

function formatUpdate(record,source){
 const eventDate=shanghaiDay(record.publishedAt);
 return {id:dailyId(record.id),kind:'daily-report',eventDate,dateLabel:eventDate+' · 报道日期',
  publishedAt:record.publishedAt,title:record.displayTitle,meaning:String(record.summary||'').trim().slice(0,180),
  sourceId:source.id,sourceName:source.name.split(' · ')[0],canonicalUrl:timelineUrl(record.canonicalUrl),
  verification:/定理|猜想|数学难题|数学证明/.test(record.displayTitle)?'研究报道 · 待核验':'来源报道'};
}

export function publicDailyTimeline(snapshot,highlights,configured,existing,now){
 const today=shanghaiDay(now);
 const sources=new Map((configured||snapshot.sources).filter(approved).map(source=>[source.id,source]));
 const alreadyPublished=new Set(existing.map(event=>timelineUrl(event.canonicalUrl)));
 const publishedHighlights=highlights.filter(item=>item.eventDate<=today);
 const verified=publishedHighlights.filter(item=>!alreadyPublished.has(timelineUrl(item.canonicalUrl)))
  .map(({reportAliases,...item})=>({...item,kind:'daily-highlight',dateLabel:item.eventDate}));
 const byId=new Map(snapshot.news.map(item=>[item.id,item]));
 const withdrawnIds=[];
 const reports=[];
 for(const id of snapshot.timelineDaily?.ids||[]){
  const item=byId.get(id);
  if(!item||!eligible(item,sources,now)){
   withdrawnIds.push(dailyId(id));
   continue;
  }
  if(!alreadyPublished.has(timelineUrl(item.canonicalUrl))&&!matchesHighlight(item,publishedHighlights))reports.push(formatUpdate(item,sources.get(item.sourceId)));
 }
 return {
  dailyItems:[...verified,...reports],
  dailyWithdrawnIds:withdrawnIds,
  daily:{day:snapshot.timelineDaily?.day||null,lastSyncAt:snapshot.timelineDaily?.syncedAt||null},
 };
}
