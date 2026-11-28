import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createNewsRefresh} from '../../server/content/news-refresh.mjs';
import {syncDailyTimeline} from '../../server/content/timeline-daily.mjs';
import {publicTimeline} from '../../server/content/timeline.mjs';
import {emptyContent} from '../../server/storage/content-store.mjs';

const source={id:'press',name:'原作者动态',kind:'news',adapter:'public-rss',format:'rss',permissionStatus:'approved',
 endpoint:'https://example.org/rss',allowedHosts:['example.org'],articleHosts:['example.org']};

test('the approved news collector publishes one daily timeline index per Beijing day and retries after a failed run',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'mijie-daily-')),path=join(directory,'content.json');
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 writeFileSync(path,JSON.stringify(emptyContent()));
 let now=Date.parse('2026-11-22T15:59:50Z'),fail=false,rows=[];
 const rss=()=>'<rss><channel>'+rows.map(([id,title,date])=>
  `<item><title>${title}</title><link>https://example.org/${id}</link><pubDate>${new Date(date).toUTCString()}</pubDate></item>`
 ).join('')+'</channel></rss>';
 const run=()=>createNewsRefresh({sources:[source],outputPath:path,now:()=>now,
  fetchImpl:async()=>{if(fail)throw Error('offline');return new Response(rss());}});
 const event=(id,title,time)=>[id,title,Date.parse(time)];
 rows=[
  event('one','AI 团队发布推理模型','2026-11-22T14:00:00Z'),
  event('duplicate','AI 团队发布推理模型','2026-11-22T14:03:00Z'),
  event('promo','AI 模型发布会预告与报名','2026-11-22T14:04:00Z'),
  ['no-date','AI 推出另一种语言模型','bad'],
  event('future','AI 机构发布未来模型','2026-11-23T00:00:00Z')
 ];
 const task=run(),read=()=>JSON.parse(readFileSync(path)),view=(config={events:[],sources:[]})=>publicTimeline(read(),config,null,now,[source]);
 task.trigger();
 await task.settled();
 const initial=read().timelineDaily;
 assert.equal(initial.day,'2026-11-22');
 assert.equal(view().dailyItems.length,1);
 assert.equal(view().dailyItems[0].eventDate,'2026-11-22');
 assert.equal(view().dailyItems[0].verification,'来源报道');
 fail=true;
 now+=12000;
 task.trigger();
 await task.settled();
 assert.deepEqual(read().timelineDaily,initial);
 fail=false;
 now+=10000;
 rows.push(event('new','Claude 辅助数学证明成果公布','2026-11-22T16:00:00Z'));
 const restarted=run();
 restarted.trigger();
 await restarted.settled();
 assert.equal(read().timelineDaily.day,'2026-11-23');
 assert.equal(view().dailyItems.length,2);
 assert.ok(view().dailyItems.some(row=>row.verification==='研究报道 · 待核验'));
 const recovered=read().timelineDaily;
 now+=10000;
 rows.push(event('later','AI 企业推出应用模型','2026-11-22T16:00:15Z'));
 restarted.trigger();
 await restarted.settled();
 assert.deepEqual(read().timelineDaily,recovered);
 assert.equal(view({events:[],sources:[],dailyHighlights:[{
  id:'verified',eventDate:'2026-11-23',title:'经核验的数学进展',canonicalUrl:'https://research.example/proof',
  verification:'形式化核验',reportAliases:['Claude 辅助数学证明']
 }]}).dailyItems.filter(row=>row.eventDate==='2026-11-23').length,1);
 const withdrawn=read();
 withdrawn.news.find(item=>item.canonicalUrl.endsWith('/new')).published=false;
 writeFileSync(path,JSON.stringify(withdrawn));
 assert.equal(view().dailyItems.length,1);
 assert.equal(view().dailyWithdrawnIds.length,1);
 assert.equal(view().chartItems.length,0);
});

test('daily reports coalesce a named version launch and exclude conference schedules',()=>{
 const at='2026-10-28T12:00:00Z',now=Date.parse(at);
 const titles=[
  '蚂蚁百灵开源 Ling-3.1-flash-1019：让 Personal Agent 走向真实业务',
  'Personal Agent走向真实任务，蚂蚁百灵开源 Ling-3.1-flash-1019',
  '2026 奇点智能技术大会最新日程公布！',
  'AI 研究团队发布另一套开源模型'
 ];
 const snapshot={...emptyContent(),news:titles.map((displayTitle,i)=>({
  id:String(i),sourceId:source.id,displayTitle,publishedAt:at,canonicalUrl:'https://example.org/'+i
 }))};
 assert.deepEqual(syncDailyTimeline(snapshot,[source],now).ids,['0','3']);
});
