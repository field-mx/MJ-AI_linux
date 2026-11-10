import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {contentHash,mergeSourceNews,publicContentStatus} from '../../server/content/source-sync.mjs';
import {createNewsRefresh} from '../../server/content/news-refresh.mjs';
import {emptyContent,publishContentSnapshot} from '../../server/storage/content-store.mjs';
import {normalizePublicFeed} from '../../server/content/public-news.mjs';
import {presentNews} from '../../server/content/news-media.mjs';
import {runIngestion} from '../../server/content/ingestion.mjs';

const at='2026-11-10T00:00:00.000Z';
const source={id:'controlled',name:'隔离测试源',kind:'news',adapter:'public-rss',format:'rss',endpoint:'https://example.org/feed',homepageUrl:'https://example.org',allowedHosts:['example.org'],articleHosts:['example.org'],articlePaths:['/post/'],permissionStatus:'approved',enabled:true};
const xml=(title='AI 编程工具隔离测试',description='人工智能辅助整理代码，这是一段足够长的测试内容说明。')=>`<rss><channel><item><title>${title}</title><link>https://example.org/post/one</link><description>${description}</description><pubDate>Mon, 09 Nov 2026 00:00:00 GMT</pubDate></item></channel></rss>`;

test('semantic hash ignores checks and ingestion metadata while retaining dates and real values',()=>{
 const value={id:'one',publishedAt:at,summary:'原内容',sourceSnapshot:{summary:'内部快照'}};
 assert.equal(contentHash(value),contentHash({...value,fetchedAt:'later',lastCheckedAt:'later',firstSeenAt:'later',sourceConflict:{fields:['summary']}}));
 assert.notEqual(contentHash(value),contentHash({...value,summary:'变更'}));
 assert.notEqual(contentHash(value),contentHash({...value,publishedAt:'2026-11-09'}));
});

test('source merge updates unedited fields, preserves manual fields and never republishes a withdrawal',()=>{
 const original={id:'one',sourceId:'controlled',canonicalUrl:'https://example.org/post/one',displayTitle:'原始标题',originalTitle:'原始标题',summary:'原始摘要',published:true,publishedAt:'2026-11-09',fetchedAt:at};
 const first=mergeSourceNews(null,original,at);assert.equal(first.firstSeenAt,at);
 const edited={...first,displayTitle:'人工标题',published:false,privateEditorialNote:'不要公开的源编辑注记'};
 const unchangedSource=mergeSourceNews(edited,original,'2026-11-10T00:30:00Z');assert.equal(unchangedSource.displayTitle,'人工标题');assert.equal(unchangedSource.sourceConflict,undefined);assert.notEqual(unchangedSource.needsReview,true);
 const next=mergeSourceNews(edited,{...original,displayTitle:'新源标题',originalTitle:'新源标题',summary:'新源摘要',fetchedAt:'2026-11-10T01:00:00Z'},'2026-11-10T01:00:00Z');
 assert.equal(next.displayTitle,'人工标题');assert.equal(next.summary,'新源摘要');assert.equal(next.published,false);assert.equal(next.id,'one');assert.equal(next.firstSeenAt,at);assert.equal(next.publishedAt,'2026-11-09');assert.ok(next.sourceConflict.fields.includes('displayTitle'));
 const repeated=mergeSourceNews(next,{...original,displayTitle:'新源标题',originalTitle:'新源标题',summary:'新源摘要'},'2026-11-10T02:00:00Z');assert.equal(repeated.sourceConflict.checkedAt,next.sourceConflict.checkedAt);assert.equal(repeated.lastChangedAt,next.lastChangedAt);
 const legacy=mergeSourceNews({...original,displayTitle:'旧人工标题'},{...original,displayTitle:'新源标题'},at);assert.equal(legacy.displayTitle,'旧人工标题');assert.equal(legacy.firstSeenAt,null);
 const redated=mergeSourceNews(first,{...original,publishedAt:at},at);assert.equal(redated.publishedAt,'2026-11-09');assert.ok(redated.sourceConflict.fields.includes('publishedAt'));
 assert.deepEqual(mergeSourceNews(first,{...original,sourceId:'different-source',displayTitle:'误覆盖'},at),first);
});

test('RSS future dates are rejected without inventing a timezone or replacing unknown publication dates',()=>{
 const rejected=[],feed=xml().replace('Mon, 09 Nov 2026 00:00:00 GMT','Tue, 10 Nov 2026 08:00:00 GMT');
 assert.equal(normalizePublicFeed(feed,source,at,{onRejected:x=>rejected.push(x)}).news.length,0);
 assert.equal(rejected[0].reason,'future_date');assert.equal(rejected[0].publishedAt,'2026-11-10T08:00:00.000Z');
 const unknown=normalizePublicFeed(xml().replace(/<pubDate>.*?<\/pubDate>/,''),source,at).news[0];assert.equal(unknown.publishedAt,null);
});

test('scheduled checks distinguish unchanged content, real edits, failures and recovery',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-sync-')),path=join(dir,'content.json');t.after(()=>rmSync(dir,{recursive:true,force:true}));
 publishContentSnapshot({...emptyContent(),revision:1},{targetPath:path});
 let clock=Date.parse(at),text=xml(),fail=false,tick;
 const service=createNewsRefresh({sources:[source],outputPath:path,now:()=>clock,fetchImpl:async()=>{if(fail)throw Error('controlled failure');return new Response(text);},setIntervalImpl:fn=>{tick=fn;return{unref(){}};},clearIntervalImpl:()=>{}});t.after(()=>service.stop());
 service.start();await service.settled();let saved=JSON.parse(readFileSync(path));const initial=saved.news[0];assert.equal(service.status().scheduled,true);assert.equal(service.status().lastResult.added,1);const changed=saved.lastContentChangeAt;
 clock+=60001;tick();await service.settled();saved=JSON.parse(readFileSync(path));assert.equal(service.status().lastResult.contentChanged,false);assert.equal(service.status().lastResult.updated,0);assert.equal(saved.lastContentChangeAt,changed);assert.equal(saved.news[0].firstSeenAt,initial.firstSeenAt);assert.notEqual(saved.sources[0].lastAttemptAt,at);
 text=xml('AI 编程工具新版本','人工智能辅助整理代码，这是确实发生变化的测试源摘要。');clock+=60001;tick();await service.settled();saved=JSON.parse(readFileSync(path));assert.equal(saved.news.length,1);assert.equal(saved.news[0].id,initial.id);assert.equal(saved.news[0].publishedAt,initial.publishedAt);assert.equal(service.status().lastResult.updated,1);assert.notEqual(saved.lastContentChangeAt,changed);
 const reliable=contentHash(saved.news),reliableAt=saved.lastContentChangeAt;fail=true;clock+=60001;tick();await service.settled();saved=JSON.parse(readFileSync(path));assert.equal(contentHash(saved.news),reliable);assert.equal(saved.lastContentChangeAt,reliableAt);assert.equal(saved.sources[0].status,'stale');assert.equal(service.status().lastResult.failed,1);
 fail=false;clock+=60001;tick();await service.settled();assert.equal(JSON.parse(readFileSync(path)).sources[0].status,'ready');assert.equal(service.status().lastResult.updated,0);
});

test('public state omits endpoint, validators, raw errors and unrelated private data',()=>{
 const state=publicContentStatus({...emptyContent(),revision:2,users:[{email:'PRIVATE'}],sources:[{...source,endpoint:'PRIVATE',validators:{etag:'PRIVATE'},lastError:'PRIVATE',rejectedReasons:{privateToken:'PRIVATE',future_date:3},lastAttemptAt:at,lastSuccessAt:at}]});
 assert.ok(!JSON.stringify(state).includes('PRIVATE'));assert.equal(state.sources[0].hasError,true);assert.equal(state.sources[0].rejectedReasons.future_date,3);assert.equal(state.lastCheckedAt,at);assert.equal(state.lastContentChangeAt,null);
});

test('legacy cached future dates remain stored but cannot look like verified current feed cards',()=>{
 const news={id:'future',canonicalUrl:'https://example.org/post/future',displayTitle:'AI 测试',publishedAt:'2099-01-01T00:00:00Z',privateEditorialNote:'PRIVATE'};
 const presented=presentNews(news);assert.equal(presented.publicationTimeStatus,'future');assert.equal(presented.cardEligible,false);assert.equal(presented.publishedAt,news.publishedAt);assert.ok(!JSON.stringify(presented).includes('PRIVATE'));
});

test('an unchanged catalog check only advances verification, not actual content-change time',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-catalog-clock-')),path=join(dir,'content.json');t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const catalog={id:'catalog',kind:'catalog',adapter:'openrouter',endpoint:'https://example.org/models',allowedHosts:['example.org'],permissionStatus:'approved'};
 const raw={data:[{id:'vendor/model',name:'Model',created:1,architecture:{output_modalities:['text']},pricing:{prompt:'0.000001',completion:'0.000002'}}]};
 const options={sources:[catalog],outputPath:path,fetchImpl:async()=>new Response(JSON.stringify(raw))};
 await runIngestion({...options,clock:()=>at});const first=JSON.parse(readFileSync(path));
 const later='2026-11-10T00:01:00.000Z',report=await runIngestion({...options,clock:()=>later}),second=JSON.parse(readFileSync(path));
 assert.equal(second.models[0].verifiedAt,later);assert.equal(second.sources[0].lastSuccessAt,later);assert.equal(report.sources[0].contentChanged,false);assert.equal(second.lastContentChangeAt,first.lastContentChangeAt);assert.equal(second.sources[0].lastContentChangeAt,first.sources[0].lastContentChangeAt);
});

test('an unrelated image-phase revision cannot discard source changes before persisting the new ETag',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-sync-race-')),path=join(dir,'content.json');t.after(()=>rmSync(dir,{recursive:true,force:true}));
 publishContentSnapshot({...emptyContent(),revision:1},{targetPath:path});let time=Date.parse(at),calls=0,race=false;
 const service=createNewsRefresh({sources:[source],outputPath:path,now:()=>time,fetchImpl:async(url,options)=>{
  calls++;if(calls===1)return new Response(xml(),{headers:{etag:'"v1"'}});
  if(calls===2)return new Response(xml('AI 编程工具真实新题','这是一段源本身真实变更的较长摘要，必须与校验器一起保存。'),{headers:{etag:'"v2"'}});
  assert.equal(options.headers['if-none-match'],'"v2"');return new Response(null,{status:304});
 },collectImages:async news=>{
  if(race){race=false;const latest=JSON.parse(readFileSync(path));latest.models.push({id:'unrelated-editorial-change'});latest.news[0].published=false;publishContentSnapshot({...latest,revision:latest.revision+1},{targetPath:path,expectedRevision:latest.revision});}
  return news;
 }});t.after(()=>service.stop());
 service.trigger();await service.settled();race=true;time+=60001;service.trigger();await service.settled();
 let saved=JSON.parse(readFileSync(path));assert.equal(saved.news[0].displayTitle,'AI 编程工具真实新题');assert.equal(saved.news[0].published,false);assert.equal(saved.models[0].id,'unrelated-editorial-change');assert.equal(saved.sources[0].validators.etag,'"v2"');
 time+=60001;service.trigger();await service.settled();saved=JSON.parse(readFileSync(path));assert.equal(saved.news[0].displayTitle,'AI 编程工具真实新题');assert.equal(saved.news[0].published,false);assert.equal(service.status().lastResult.updated,0);
});

test('multiple conflict rounds preserve independent review flags and all unresolved fields',()=>{
 for(const needsReview of [false,true]){
  const raw={id:'multi',sourceId:'controlled',canonicalUrl:'https://example.org/post/multi',displayTitle:'源标题',originalTitle:'源标题',summary:'源摘要',published:true};
  const original={...mergeSourceNews(null,raw,at),needsReview},edited={...original,displayTitle:'人工标题',summary:'人工摘要'};
  const incoming1={...raw,displayTitle:'新源标题',originalTitle:'新源标题'},one=mergeSourceNews(edited,incoming1,at);
  assert.deepEqual(one.sourceConflict.fields,['displayTitle']);assert.equal(one.needsReview,needsReview);assert.equal(presentNews(one).needsReview,true);
  const incoming2={...incoming1,summary:'新源摘要'},two=mergeSourceNews(one,incoming2,'2026-11-10T01:00:00Z');
  assert.deepEqual(new Set(two.sourceConflict.fields),new Set(['displayTitle','summary']));
  const summaryResolved=mergeSourceNews({...two,summary:'新源摘要'},incoming2,'2026-11-10T02:00:00Z');assert.deepEqual(summaryResolved.sourceConflict.fields,['displayTitle']);assert.equal(presentNews(summaryResolved).needsReview,true);
  const allResolved=mergeSourceNews({...summaryResolved,displayTitle:'新源标题'},incoming2,'2026-11-10T03:00:00Z');assert.equal(allResolved.sourceConflict,undefined);assert.equal(allResolved.needsReview,needsReview);assert.equal(presentNews(allResolved).needsReview,needsReview);
 }
});
