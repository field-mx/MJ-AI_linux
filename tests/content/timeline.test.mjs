import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {parseTimelineFeed,createTimelineRefresh,publicTimeline} from '../../server/content/timeline.mjs';
test('curated milestones coalesce with matching RSS URLs without losing editorial identity, edits or withdrawal',()=>{
 const event={id:'curated-gpt5',eventDate:'2025-08-07',title:'中文历史事件',meaning:'编辑说明',sourceId:'history',canonicalUrl:'https://example.org/index/gpt5/'},config={events:[event],sources:[]};
 const rss={...event,id:'rss-id',kind:'official-release',title:'Introducing GPT-5',sourceId:'rss',canonicalUrl:event.canonicalUrl+'?utm_source=feed#read',published:true};
 let result=publicTimeline({timeline:[rss]},config);assert.equal(result.items.length,1);assert.equal(result.items[0].id,event.id);assert.equal(result.items[0].title,event.title);
 result=publicTimeline({timeline:[{...event,title:'本地编辑',published:true},rss]},config);assert.equal(result.items[0].title,'本地编辑');
 assert.equal(publicTimeline({timeline:[{...event,published:false},rss]},config).items.length,0);
 assert.equal(publicTimeline({timeline:[{...rss,published:false}]},config).items.length,0);
 const different={...rss,id:'different',canonicalUrl:'https://example.org/index/gpt5/?edition=other'};assert.equal(publicTimeline({timeline:[different]},config).items.length,2);
 const second={...event,id:'distinct-history',eventDate:'2026-01-01',title:'同一历史回顾支持的另一事件'};assert.equal(publicTimeline({timeline:[]},{...config,events:[event,second]}).items.length,2);
});
import {emptyContent,publishContentSnapshot} from '../../server/storage/content-store.mjs';
const at='2026-11-10T00:00:00Z',source={id:'official',name:'隔离官方测试',type:'rss',endpoint:'https://example.com/feed',format:'rss',allowedHosts:['example.com'],articleHosts:['example.com'],articlePaths:['/index/'],intervalSeconds:60};
const xml=(title='Introducing GPT-6: test model',date='Mon, 09 Nov 2026 00:00:00 GMT',link='https://example.com/index/model')=>`<rss><channel><item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate><description>This is explicitly an isolated model release fixture, not real news.</description></item></channel></rss>`;
test('timeline accepts explicit releases, rejects uncertain dates, foreign links and XML entities',()=>{
 assert.equal(parseTimelineFeed(xml(),source,at).items.length,1);
 assert.equal(parseTimelineFeed(xml('Company earnings'),source,at).items.length,0);
 for(const title of ['Introducing Codex app','Introducing Codex for macOS','Introducing GPT-6 connectors','Introducing GPT-6: connectors'])assert.equal(parseTimelineFeed(xml(title),source,at).items.length,0);
 assert.equal(parseTimelineFeed(xml('Introducing GPT-6 in ChatGPT'),source,at).items.length,0);
 assert.equal(parseTimelineFeed(xml(undefined,'Tue, 10 Nov 2026 12:00:00 GMT'),source,at).rejected.future_date,1);
 assert.equal(parseTimelineFeed(xml(undefined,'2026-11-09'),source,at).rejected.invalid_date,1);
 for(const url of ['https://evil.test/index/x','http://example.com/index/x','https://example.com:8443/index/x','https://user:pass@example.com/index/x'])assert.equal(parseTimelineFeed(xml(undefined,undefined,url),source,at).rejected.invalid_url,1);
 assert.throws(()=>parseTimelineFeed('<!DOCTYPE x>'+xml(),source,at));
});
function setup(t,config={sources:[source],events:[]}){const dir=mkdtempSync(join(tmpdir(),'timeline-')),path=join(dir,'content.json');t.after(()=>rmSync(dir,{recursive:true,force:true}));writeFileSync(path,JSON.stringify(emptyContent()));let clock=Date.parse(at),body=xml(),fail=false,hook=()=>{};const job=createTimelineRefresh({config,outputPath:path,now:()=>clock,fetchImpl:async()=>{await hook();if(fail)throw Error('Offline');return new Response(body,{status:200,headers:{etag:'"test"'}});}});return {path,job,read:()=>JSON.parse(readFileSync(path)),advance:()=>clock+=60001,setBody:x=>body=x,setFail:x=>fail=x,hook:x=>hook=x,async run(){job.trigger();await job.settled();}};}

test('a titleless official page needs an explicit title actually present in visible body',async t=>{
 const history={...source,id:'history-titleless',type:'history',format:'html',requiredText:['Doubao','2024'],titleText:'Official model launch'},event={id:'model-event',sourceId:history.id,eventDate:'2024-05-15',dateLabel:'2024-05-15',title:'Reliable editorial event',meaning:'Source based',canonicalUrl:'https://example.com/model'};
 const f=setup(t,{sources:[history],events:[event]}),body='<title></title><h1>Official model launch</h1><p>Doubao 2024</p>';f.setBody(body);await f.run();assert.equal(f.read().timelineSources[0].status,'ready');assert.equal(f.read().timeline[0].sourceTitle,history.titleText);
 for(const value of [undefined,'Unrelated headline','   ']){history.titleText=value;f.advance();await f.run();assert.equal(f.read().timelineSources[0].status,'stale');assert.equal(f.read().timeline[0].title,'Reliable editorial event');}
 history.titleText='Official model launch';f.setBody('<title></title><script>Official model launch</script><p>Doubao 2024</p>');f.advance();await f.run();assert.equal(f.read().timelineSources[0].status,'stale');
 f.setBody(body);f.advance();await f.run();assert.equal(f.read().timelineSources[0].status,'ready');
});
test('automatic collection deduplicates, changes exact source title, fixes date, retains edits/withdrawal and recovers failure',async t=>{
 const f=setup(t);await f.run();let snapshot=f.read(),item=snapshot.timeline[0];assert.equal(item.eventDate,'2026-11-09');const first=item.firstSeenAt,changed=item.lastChangedAt;
 f.advance();await f.run();assert.equal(f.read().timeline.length,1);assert.equal(f.read().timeline[0].lastChangedAt,changed);
 f.advance();f.setBody(xml('Introducing GPT-6: test model updated','Sun, 08 Nov 2026 00:00:00 GMT'));await f.run();item=f.read().timeline[0];assert.match(item.title,/updated/);assert.equal(item.eventDate,'2026-11-09');assert.equal(item.firstSeenAt,first);assert.ok(item.sourceConflict.fields.includes('eventDate'));
 snapshot=f.read();snapshot.timeline[0].title='Local reliable editorial title';snapshot.timeline[0].published=false;writeFileSync(f.path,JSON.stringify(snapshot));
 f.advance();f.setBody(xml('Introducing GPT-6: test model latest'));await f.run();assert.equal(f.read().timeline[0].title,'Local reliable editorial title');assert.equal(f.read().timeline[0].published,false);
 f.advance();f.setFail(true);await f.run();assert.equal(f.read().timelineSources[0].status,'stale');assert.equal(f.read().timeline.length,1);
 f.advance();f.setFail(false);await f.run();assert.equal(f.read().timelineSources[0].status,'ready');
});
test('history required evidence failure keeps original event and concurrent unrelated edits survive',async t=>{
 const history={...source,id:'history',type:'history',format:'html',requiredText:['original event','1950']},event={id:'turing',sourceId:'history',eventDate:'1950-10',dateLabel:'1950年10月',canonicalUrl:history.endpoint,title:'Historical fact',meaning:'Careful explanation',sourceName:'Original source'};
 const f=setup(t,{sources:[history],events:[event]});f.setBody('<html><title>Original journal</title><p>Original event 1950</p></html>');
 f.hook(()=>{const current=f.read();current.models=[{id:'concurrent-model'}];publishContentSnapshot({...current,revision:current.revision+1},{targetPath:f.path,expectedRevision:current.revision});});await f.run();assert.equal(f.read().models[0].id,'concurrent-model');assert.equal(f.read().timeline[0].eventDate,'1950-10');
 f.hook(()=>{});f.advance();f.setBody('<html><title>Sign in</title></html>');await f.run();assert.equal(f.read().timelineSources[0].needsCheck,true);assert.equal(f.read().timeline[0].sourceTitle,'Original journal');
 const dto=publicTimeline(f.read(),{events:[event]},f.job.status());assert.equal(dto.items[0].eventDate,'1950-10');assert.ok(!JSON.stringify(dto).includes('sourceSnapshot'));assert.ok(!JSON.stringify(dto).includes('validators'));
});
test('304 keeps reliable events and a changed verification policy forces a new body even within interval',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'timeline-policy-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'content.json');
 writeFileSync(path,JSON.stringify(emptyContent()));let clock=Date.parse(at),requests=[];
 const history={...source,id:'history',type:'history',format:'html',requiredText:['event','1950']},event={id:'one',sourceId:'history',eventDate:'1950',dateLabel:'1950',canonicalUrl:history.endpoint,title:'Reliable event',meaning:'Evidence-based explanation',sourceName:'Original source'},config={sources:[history],events:[event]};
 const job=createTimelineRefresh({config,outputPath:path,now:()=>clock,fetchImpl:async(_url,options)=>{requests.push(options.headers);return options.headers['if-none-match']?new Response(null,{status:304,headers:{etag:'"v1"'}}):new Response('<title>Original title</title><p>event 1950</p>',{headers:{etag:'"v1"'}});}});
 job.trigger();await job.settled();const changed=JSON.parse(readFileSync(path)).timelineRefresh.lastContentChangeAt;
 clock+=60001;job.trigger();await job.settled();assert.equal(requests[1]['if-none-match'],'"v1"');assert.equal(JSON.parse(readFileSync(path)).timelineRefresh.lastContentChangeAt,changed);
 history.requiredText.push('new evidence required');clock+=1;job.trigger();await job.settled();assert.equal(requests.length,3);assert.equal(requests[2]['if-none-match'],undefined);const data=JSON.parse(readFileSync(path));assert.equal(data.timeline[0].title,'Reliable event');assert.equal(data.timelineSources[0].needsCheck,true);
});
