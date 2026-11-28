import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {emptyContent} from '../../server/storage/content-store.mjs';
import {createTimelineRefresh,parseTimelineFeed,publicTimeline,timelineItems} from '../../server/content/timeline.mjs';
import {correctTimelineMonth,reviewTimelineNews,shanghaiDay} from '../../server/content/timeline-months.mjs';

const alpha={id:'alpha',name:'首发源',type:'rss',format:'rss',releaseRule:'openai',endpoint:'https://alpha.example/rss',allowedHosts:['alpha.example'],articleHosts:['alpha.example']};
const beta={...alpha,id:'beta',endpoint:'https://beta.example/rss',allowedHosts:['beta.example'],articleHosts:['beta.example']};
const config={sources:[alpha,beta],events:[{id:'early',sourceId:'history',eventDate:'1950',title:'早期资料',canonicalUrl:'https://archive.example/1950'}]};
const rss=(host,models,date)=>'<rss><channel>'+models.map(model=>`<item><title>Introducing ${model}</title><link>https://${host}/${model}</link><pubDate>${new Date(date).toUTCString()}</pubDate><description>The named model is generally available from the official product announcement.</description></item>`).join('')+'</channel></rss>';

test('hourly scheduling follows the Shanghai month boundary and recovers without re-running a committed hour',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-timeline-months-')),path=join(dir,'content.json');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 writeFileSync(path,JSON.stringify(emptyContent()));
 let now=Date.parse('2026-10-31T15:59:55Z'),calls=0,nextTick,delay,fail=false;
 const make=()=>createTimelineRefresh({config,outputPath:path,now:()=>now,
  fetchImpl:async url=>{
   calls++;
   if(fail&&url.hostname==='beta.example')throw Error('offline');
   const models=url.hostname==='alpha.example'?['GPT-5','GPT-6','GPT-7','GPT-8']:['GPT-5'];
   return new Response(rss(url.hostname,models,'2026-10-31T13:00:00Z'));
  },
  setTimeoutImpl:(task,ms)=>{nextTick=task;delay=ms;return 1;},clearTimeoutImpl(){}});
 const read=()=>JSON.parse(readFileSync(path));
 const task=make();t.after(()=>task.stop());
 task.start();
 await task.settled();
 assert.equal(delay,5000);
 assert.equal(calls,2);
 const initial=read();
 assert.equal(initial.timelineMonthly.months['2026-10'].picks.length,3);
 assert.equal(initial.timelineMonthly.months['2026-10'].archivedAt,null);
 assert.ok(initial.timelineMonthly.months['2026-10'].picks.find(pick=>pick.event.title==='Introducing GPT-5')?.evidence.length===2);
 fail=true;now+=5000;nextTick();
 await task.settled();
 assert.equal(shanghaiDay(now),'2026-11-01');
 assert.equal(delay,3600000);
 assert.deepEqual(read().timelineMonthly,initial.timelineMonthly);
 assert.equal(task.status().lastError,'部分来源未完成检查，沿用上次有效精选。');
 task.stop();
 const restarted=make();t.after(()=>restarted.stop());
 restarted.start();
 await restarted.settled();
 assert.equal(calls,4);
 fail=false;now+=3600000;nextTick();
 await restarted.settled();
 const closed=read(),result=publicTimeline(closed,config,restarted.status(),now);
 assert.equal(calls,6);
 assert.equal(result.months['2026-10'].archivedAt,new Date(now).toISOString());
 assert.equal(result.chartItems.filter(row=>row.month==='2026-10'&&!row.provisional).length,3);
 assert.ok(result.items.some(row=>row.id==='early'));
 const selection=result.chartItems.filter(row=>row.month==='2026-10').slice(0,1).map(row=>row.id);
 const corrected=correctTimelineMonth(closed,timelineItems(closed,config,now),{month:'2026-10',ids:selection,reason:'依据原始公告修订',operator:'fixture'},now);
 assert.equal(corrected.timelineEditorial.corrections[0].before.length,3);
 assert.deepEqual(corrected.timelineEditorial.corrections[0].after.map(row=>row.id),selection);
 assert.deepEqual(publicTimeline(corrected,config,null,now).chartItems.filter(row=>row.month==='2026-10').map(row=>row.id),selection);
});

test('news requires permission, a verified day and already-public release before it can be reviewed',()=>{
 const now=Date.parse('2026-11-01T01:00:00Z');
 const snapshot={...emptyContent(),sources:[{id:'press',permissionStatus:'approved'}],news:[{id:'item',sourceId:'press',publishedAt:'2026-11-01T02:00:00Z',canonicalUrl:'https://press.example/report'}]};
 const review={eventDate:'2026-10-30',title:'已核实的里程碑',summary:'来源明确记录了事件发生日。',reason:'有行业范围内的里程碑意义',evidenceUrl:'https://company.example/announcement',impact:3,milestone:3};
 assert.throws(()=>reviewTimelineNews(snapshot,'item',review,now),/未公开/);
 snapshot.news[0].publishedAt='2026-11-01T00:00:00Z';
 const reviewed=reviewTimelineNews(snapshot,'item',review,now);
 const result=publicTimeline(reviewed,{events:[],sources:[]},null,now);
 const event=result.chartItems.find(row=>row.id==='review_item');
 assert.equal(event.month,'2026-10');
 assert.equal(event.provisional,true);
 assert.equal(event.evidence.length,2);
 assert.throws(()=>reviewTimelineNews({...snapshot,sources:[{id:'press',permissionStatus:'pending'}]},'item',review,now),/未公开或来源未获准/);
});

test('official RSS holds back embargoed articles and ambiguous dates until there is verified publication evidence',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-timeline-release-')),path=join(dir,'content.json');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const first=Date.parse('2026-11-30T18:00:00Z');
 const row=(model,at,description)=>`<item><title>Introducing ${model}</title><link>https://alpha.example/${model}</link><pubDate>${new Date(at).toUTCString()}</pubDate><description>${description}</description></item>`;
 const feed='<rss><channel>'+[
  row('GPT-8',first-3600000,'GPT-8 was first released on November 30, 2026. This post summarizes the release.'),
  row('GPT-9',first-3600000,'GPT-9 will be generally available to all users.'),
  row('GPT-10',first+180000,'The model is available today in the official product. Other channels will be available next month.')
 ].join('')+'</channel></rss>';
 const parsed=parseTimelineFeed(feed,alpha,new Date(first).toISOString());
 assert.deepEqual(parsed.items,[]);
 assert.deepEqual(parsed.rejected,{date_review_required:2,future_date:1});
 let now=first;
 const task=createTimelineRefresh({config:{sources:[alpha],events:[]},outputPath:path,now:()=>now,
  fetchImpl:async(_url,options)=>{
   assert.equal(new Headers(options.headers).has('if-none-match'),false);
   return new Response(feed,{headers:{etag:'"feed-v1"'}});
  }});
 task.trigger();
 await task.settled();
 now+=3600000;
 task.trigger();
 await task.settled();
 const result=publicTimeline(JSON.parse(readFileSync(path)),{sources:[alpha],events:[]},null,now);
 assert.deepEqual(result.chartItems.map(item=>[item.title,item.month]),[['Introducing GPT-10','2026-12']]);
});
