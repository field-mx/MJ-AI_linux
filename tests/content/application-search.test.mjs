import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchApplications} from '../../server/domain/application-search.mjs';
import {emptyContent} from '../../server/storage/content-store.mjs';
const defaults=JSON.parse(readFileSync(new URL('../../config/application-search.json',import.meta.url),'utf8'));
const at=Date.parse('2026-11-10T12:00:00.000Z'),copy=structuredClone;
function fixture(){
 const app={id:'app-source-one',kind:'source_case',title:'Alpha 录音工作流',task:'beta transcription',inputExample:'Public speech inputs',aiAssistedSteps:['Prepare inputs','Read an author method'],outputExample:'Scoped author result, not our experiment',resultScope:'The author benchmark only',limitations:'Requires human checks',sourceNature:'Organization author report, not customer delivery',industryId:'software',industryIds:['software','research'],taskIds:['programming'],canonicalUrl:'https://example.org/case',sourceId:'application-one',sourceTitle:'Original source title',sourceExcerpt:'A brief author excerpt.',publishedAt:'2026-11-01T00:00:00.000Z',sourceUpdatedAt:'2026-11-02T00:00:00.000Z',curatedAt:'2026-11-09',editorial:true,published:true};
 const appSource={id:'application-one',name:'Case source',applicationId:app.id,endpoint:app.canonicalUrl,format:'hf-blog',permissionStatus:'approved',enabled:true};
 const source={id:'media-one',name:'Pretend corporate branding',kind:'news',adapter:'public-rss',endpoint:'https://example.org/feed',permissionStatus:'approved',enabled:true};
 const config=copy(defaults);config.canonicalRules.push({sourceIds:['application-one'],canonicalUrl:app.canonicalUrl,sourceType:'organization-author',name:'Verified author',nature:'Author report, not independent validation'});config.sourceRules.push({sourceId:source.id,sourceType:'technology-media',name:'Example media',expectedAdapter:'public-rss',canonical:{hosts:['example.org'],pathPrefixes:['/case','/news/']}});config.recordRules.push({id:app.id,kind:'source_case',canonicalUrl:app.canonicalUrl,topicIds:['public-practice']});
 const snapshot={...emptyContent(),applications:[],news:[],applicationSources:[],sources:[]},options={applicationConfig:{cases:[app],sources:[appSource]},newsConfig:{drafts:[]},sources:[source],searchConfig:config,now:at};
 return{snapshot,options,app,appSource,source,config};
}
function news(extra={}){return{id:'news-one',sourceId:'media-one',canonicalUrl:'https://example.org/news/one',displayTitle:'A source headline',summary:'A short report on beta and network',industryIds:['software'],publishedAt:'2026-11-08T00:00:00.000Z',published:true,contentKind:'source_excerpt',...extra};}
const run=(f,q={})=>searchApplications(f.snapshot,f.options,q);
const units=s=>[...String(s||'').matchAll(/\p{Script=Han}|[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)].length;

test('normalizes AND keywords across public fields and combines independent industry/task/source/topic filters',()=>{
 const f=fixture();let data=run(f,{q:'  ＡＬＰＨＡ　 BETA ',industry:'research',task:'programming',sourceType:'organization-author',topic:'public-practice'});
 assert.equal(data.total,1);assert.equal(data.pageSize,15);assert.equal(data.meta.query.q,'ALPHA BETA');assert.ok(data.items[0].matchedFields.includes('标题'));assert.ok(data.items[0].matchedFields.includes('任务'));assert.match(data.items[0].sortReasons.join(' '),/关键词命中/);
 assert.equal(run(f,{q:'alpha missing-term'}).total,0);assert.equal(run(f,{industry:'commerce'}).total,0);assert.equal(run(f,{task:'forecast'}).total,0);assert.equal(run(f,{topic:'solo-business'}).total,0);
});

test('groups canonical aliases before pagination, prefers a structured case, and retains original related IDs',()=>{
 const f=fixture();f.snapshot.news=[news({canonicalUrl:'https://example.org/case?utm_source=reader#section',displayTitle:'Related source account',summary:'group-only network'})];let data=run(f,{q:'alpha network'});assert.equal(data.total,1);assert.equal(data.items[0].id,f.app.id);assert.deepEqual(data.items[0].related.map(x=>x.id),['news-one']);assert.ok(data.items[0].matchedFields.includes('资讯摘要'));assert.equal(data.items[0].source.url,'https://example.org/case');
 const stable=data.items[0].groupId;f.snapshot.applications=[{...f.app,published:false}];data=run(f);assert.equal(data.total,1);assert.equal(data.items[0].id,'news-one');assert.equal(data.items[0].groupId,stable);assert.deepEqual(data.items[0].related,[]);assert.equal(data.items[0].outputExample,null);assert.deepEqual(data.items[0].topicIds,[]);assert.equal(run(f,{q:'Scoped author result'}).total,0);assert.equal(run(f,{topic:'public-practice'}).total,0);
 // Functional query parameters and protocol boundaries are not collapsed.
 f.snapshot.news.push(news({id:'news-two',canonicalUrl:'https://example.org/case?version=2'}));assert.equal(run(f).total,2);
});

test('removed, invalid and future records are excluded before grouping and invalid stored cases never revive their seed',()=>{
 const f=fixture();f.snapshot.news=[news({canonicalUrl:f.app.canonicalUrl}),news({id:'future',canonicalUrl:'https://example.org/news/future',publishedAt:'2026-11-10T12:05:01Z'}),news({id:'invalid-calendar',publishedAt:'2026-02-30T00:00:00Z'}),news({id:'javascript',canonicalUrl:'javascript:alert(1)'}),news({id:'bad-title',displayTitle:{secret:'do not coerce'}}),news({id:'withdrawn',published:false})];
 f.snapshot.applications=[{...f.app,outputExample:42}];let data=run(f);assert.equal(data.total,1);assert.equal(data.items[0].kind,'news');assert.deepEqual(data.items[0].related,[]);assert.deepEqual(data.items[0].topicIds,[]);
 f.snapshot.applications=[{...f.app,publishedAt:'2026-11-10T12:06:00Z',sourceUpdatedAt:null}];assert.equal(run(f).items[0].kind,'news');f.snapshot.applications=[{...f.app,sourceUpdatedAt:'2026-10-31T00:00:00Z'}];assert.equal(run(f).items[0].kind,'news');
 f.snapshot.applications=[copy(f.app),copy(f.app)];assert.equal(run(f).items[0].kind,'news');
});

test('source identity requires the configured role and canonical ownership rather than branding, sourceId, badges or relay text',()=>{
 const f=fixture();f.snapshot.news=[news({displayTitle:'Company Official Enterprise Article',canonicalUrl:'https://unverified.example/news/one'})];let item=run(f,{q:'Enterprise'}).items[0];assert.equal(item.sourceType,'unknown');assert.doesNotMatch(item.source.name,/corporate|Official|Enterprise/);assert.equal(run(f,{sourceType:'company-official'}).total,0);
 f.snapshot.news=[news()];assert.equal(run(f,{q:'source headline'}).items[0].sourceType,'technology-media');f.options.sources[0].adapter='huggingface';item=run(f,{q:'source headline'}).items[0];assert.equal(item.sourceType,'unknown');assert.equal(item.publishedAt,null);assert.equal(item.metadataCreatedAt,'2026-11-08T00:00:00.000Z');
 const unavailable=run(f).facets.sourceTypes.filter(t=>['national-media','company-official','social-platform'].includes(t.id));assert.equal(unavailable.length,3);assert.ok(unavailable.every(t=>t.indexedCount===0&&t.availability==='not_connected'));
});

test('model metadata has separate creation/modification dates and never wins newest by treating them as original publication',()=>{
 const f=fixture();f.options.sources.push({id:'hf-qwen',kind:'news',adapter:'huggingface',author:'Qwen',endpoint:'https://huggingface.co/api/models?author=Qwen',permissionStatus:'approved'});f.snapshot.news=[news({id:'metadata',sourceId:'hf-qwen',canonicalUrl:'https://huggingface.co/Qwen/model',displayTitle:'Qwen/model repository metadata',publishedAt:'2026-11-10T10:00:00Z',sourceUpdatedAt:'2026-11-10T11:00:00Z',category:'模型动态'}),news({id:'dated-news',publishedAt:'2026-11-02T00:00:00Z'})];const data=run(f,{sort:'newest'}),m=data.items.find(x=>x.id==='metadata');assert.equal(m.sourceType,'model-metadata');assert.equal(m.publishedAt,null);assert.equal(m.sourceUpdatedAt,null);assert.equal(m.metadataCreatedAt,'2026-11-10T10:00:00.000Z');assert.equal(m.metadataUpdatedAt,'2026-11-10T11:00:00.000Z');assert.equal(m.outputExample,null);assert.deepEqual(m.aiAssistedSteps,[]);assert.equal(data.items.at(-1).id,'metadata');assert.equal(data.items[0].id,'dated-news');
});

test('the mixed HF feed and metadata accounts are never elevated by an ID when endpoint, author or article ownership differs',()=>{
 const f=fixture(),url='https://huggingface.co/blog/allenai/fairstress';f.options.sources.push({id:'hf-blog',kind:'news',adapter:'rss',endpoint:'https://attacker.example/feed',permissionStatus:'approved'});f.snapshot.news=[news({id:'hf-article',sourceId:'hf-blog',canonicalUrl:url})];assert.equal(run(f,{q:'headline'}).items[0].sourceType,'unknown');
 f.options.sources.at(-1).endpoint='https://huggingface.co/blog/feed.xml';assert.equal(run(f,{q:'headline'}).items[0].sourceType,'organization-author');f.snapshot.news[0].canonicalUrl='https://huggingface.co/blog/unverified-author/same-company-name';assert.equal(run(f,{q:'headline'}).items[0].sourceType,'unknown');
 f.appSource.endpoint='https://attacker.example/case';assert.equal(run(f,{q:'alpha'}).items[0].sourceType,'unknown');
});

test('no-image news is text-searchable without importing cover assets, inventing task results or leaking private fields',()=>{
 const f=fixture();f.snapshot.news=[news({sourceSnapshot:{secretSnapshot:'never search me'},sourceCandidate:{secret:'private'},validators:{authorization:'private'},sourceConflict:{fields:['summary'],checkedAt:'2026-11-09T00:00:00Z'},coverImageUrl:'https://example.org/private.png',imageFetch:{status:'blocked',private:'secret'},internalError:'private'})];const data=run(f,{q:'headline'}),item=data.items[0];assert.equal(item.kind,'news');for(const key of['task','inputExample','outputExample','resultScope','limitations'])assert.equal(item[key],null);assert.equal(item.needsCheck,true);assert.equal(item.views,null);assert.equal(run(f,{q:'secretSnapshot'}).total,0);const json=JSON.stringify(data);assert.doesNotMatch(json,/sourceSnapshot|sourceCandidate|validators|authorization|internalError|coverImageUrl|private\.png|never search me/);
});

test('one canonical group shares a strict original quotation budget across header, source excerpts and related titles',()=>{
 const f=fixture(),long=Array.from({length:100},(_,i)=>'word'+i).join(' ');f.options.applicationConfig.cases[0].sourceTitle=long;f.options.applicationConfig.cases[0].sourceExcerpt=long;f.snapshot.news=[news({canonicalUrl:f.app.canonicalUrl,displayTitle:long,summary:long}),news({id:'related-two',canonicalUrl:f.app.canonicalUrl,displayTitle:long,summary:long})];let item=run(f).items[0];const quoted=[item.source.title,item.source.excerpt,...item.related.filter(x=>!x.title.startsWith('相关原记录')).map(x=>x.title)];assert.ok(quoted.reduce((n,x)=>n+units(x),0)<=25);assert.equal(item.related.length,2);assert.doesNotMatch(JSON.stringify(item),/word30/);
 f.snapshot.applications=[{...f.app,published:false}];item=run(f).items[0];assert.ok([item.title,item.source.title,item.source.excerpt,...item.related.filter(x=>!x.title.startsWith('相关原记录')).map(x=>x.title)].reduce((n,x)=>n+units(x),0)<=25);assert.equal(units(item.title),25);
});

test('explicit associated editorial news titles are kept separate from raw quotes, and unrelated drafts cannot override them',()=>{
 const f=fixture(),raw=news({displayTitle:'Raw title',originalTitle:'Raw title'});f.snapshot.news=[raw];f.options.newsConfig.drafts=[{source:{id:raw.id,canonicalUrl:raw.canonicalUrl,displayTitle:'Raw title'},displayTitle:'中文编辑标题',summary:'编辑说明'}];let item=run(f,{q:'中文编辑'}).items[0];assert.equal(item.title,'中文编辑标题');assert.equal(item.titleNature,'本站整理标题');assert.equal(item.outputExample,null);f.options.newsConfig.drafts[0].source.canonicalUrl+='?different=1';assert.equal(run(f,{q:'中文编辑'}).total,0);
});

test('normalizer boilerplate and fallback editorial summaries are not relabelled as original-source quotations or methods',()=>{
 const f=fixture();f.snapshot.news=[news({summary:'这篇报道围绕“模型更新”介绍相关进展。可结合原文了解具体方法、适用场景和使用条件。'})];let item=run(f,{q:'适用场景'}).items[0];assert.equal(item.source.excerpt,null);assert.ok(item.matchedFields.includes('编辑摘要'));assert.deepEqual(item.aiAssistedSteps,[]);assert.equal(item.outputExample,null);
 f.snapshot.news=[news({id:'metadata',category:'模型动态',contentKind:undefined,summary:'研发机构的公开模型仓库条目。'})];item=run(f,{q:'模型仓库'}).items[0];assert.equal(item.source.excerpt,null);assert.equal(item.publishedAt,null);
});

test('editorial topic overrides and mapping changes affect only published members and change the semantic revision',()=>{
 const f=fixture(),original=run(f);assert.equal(original.facets.topics.find(t=>t.id==='public-practice').indexedCount,1);f.snapshot.applications=[{...f.app,topicIds:[]}];let data=run(f);assert.deepEqual(data.items[0].topicIds,[]);assert.notEqual(data.meta.searchRevision,original.meta.searchRevision);f.snapshot.applications[0].topicIds=['solo-business'];assert.equal(run(f,{topic:'solo-business'}).total,1);f.snapshot.applications[0].published=false;assert.equal(run(f,{topic:'solo-business'}).total,0);
});

test('sorting is explained, uses true original dates, stable ID ties, and never substitutes curated/check dates',()=>{
 const f=fixture();f.snapshot.news=[news({id:'news-z',canonicalUrl:'https://example.org/news/z',publishedAt:'2026-11-08T00:00:00Z'}),news({id:'news-a',canonicalUrl:'https://example.org/news/a',publishedAt:'2026-11-08T00:00:00Z'}),news({id:'news-unknown',canonicalUrl:'https://example.org/news/unknown',publishedAt:null,fetchedAt:'2026-11-10T11:59:59Z',curatedAt:'2026-11-10'})];let data=run(f,{sort:'newest'});assert.deepEqual(data.items.map(x=>x.id),['news-a','news-z','app-source-one','news-unknown']);assert.match(data.items.at(-1).sortReasons.join(' '),/未知/);assert.match(data.meta.sort.reason,/原始发表/);assert.doesNotMatch(data.items[0].sortReasons.join(' '),/按来源接近/);
 f.snapshot.news[0].displayTitle='alpha beta';data=run(f,{q:'alpha beta'});assert.equal(data.items[0].id,'news-z');assert.match(data.meta.sort.reason,/关键词相关/);
});

test('bounded pagination, parameter errors and unavailable views sorting are explicit instead of silent resets',()=>{
 const f=fixture();f.snapshot.news=[news()];let data=run(f,{limit:'1',page:'2'});assert.equal(data.total,2);assert.equal(data.items.length,1);assert.equal(data.page,2);assert.equal(data.pageSize,1);assert.equal(run(f,{page:9999}).items.length,0);
 for(const q of[{q:[]},{q:'x'.repeat(241)},{industry:'made-up'},{task:'made-up'},{sourceType:'official'},{topic:'viral'},{sort:'popular'},{limit:51},{limit:0},{page:-1},{page:1.5},{q:Array(13).fill('word').join(' ')}])assert.throws(()=>run(f,q),e=>e.status===400);
 assert.throws(()=>run(f,{sort:'views',q:'alpha',industry:'software'}),e=>e.status===400&&e.code==='views_unavailable'&&/浏览/.test(e.message));assert.equal(run(f).meta.metrics.views.available,false);
});

test('revision ignores unrelated models, rankings, company/business/private changes, but reflects public edits, checks and source policy',()=>{
 const f=fixture();f.snapshot.news=[news(),news({id:'second',canonicalUrl:'https://example.org/news/two'})];const first=run(f).meta.searchRevision;f.snapshot.revision=900;f.snapshot.models.push({id:'new-model',private:'ignored'});f.snapshot.companies=[{private:'ignored'}];f.snapshot.demands=[{secret:'not indexed'}];f.snapshot.news[0].sourceSnapshot={secret:'private'};f.snapshot.sources.push({id:'catalog-unrelated',lastError:'private error'});f.snapshot.news.reverse();assert.equal(run(f).meta.searchRevision,first);
 f.snapshot.news[0].summary+=' changed';assert.notEqual(run(f).meta.searchRevision,first);const beforePolicy=run(f).meta.searchRevision;f.config.sourceTypes.find(x=>x.id==='technology-media').proximity=3;assert.notEqual(run(f).meta.searchRevision,beforePolicy);
 const beforeCheck=run(f).meta.searchRevision;f.snapshot.applicationSources=[{id:'application-one',status:'ready',lastAttemptAt:'2026-11-10T11:59:00Z',lastSuccessAt:'2026-11-10T11:59:00Z',lastCheckOutcome:'ready'}];assert.notEqual(run(f).meta.searchRevision,beforeCheck);
});

test('errors and malformed high-level states remain generic; bad collection/config types are never mistaken for an empty successful index',()=>{
 const f=fixture();f.snapshot.readError='private path and bearer token';f.snapshot.sources=[{id:'media-one',lastError:'secret connection detail',status:'stale',validators:{secret:'hidden'}}];f.snapshot.news=[news()];const data=run(f);assert.equal(data.meta.hasError,true);assert.doesNotMatch(JSON.stringify(data),/bearer|private path|connection detail|validators|hidden/);assert.equal(data.items.find(x=>x.kind==='news').source.check.lastCheckOutcome,null);
 f.snapshot.news={};assert.throws(()=>run(f),e=>e.status===503);f.snapshot.news=[];f.config.sourceTypes.push(null);assert.throws(()=>run(f),e=>e.status===503);f.config=copy(defaults);f.options.searchConfig=f.config;f.options.newsConfig=null;assert.throws(()=>run(f),e=>e.status===503);
});

test('legacy editorial guides retain stable IDs and describe themes as an editorial collection rather than measured uptake',()=>{
 const f=fixture();f.snapshot.applications=emptyContent().applications;const data=run(f,{topic:'solo-business'});assert.equal(data.total,4);assert.ok(data.items.every(x=>x.kind==='editorial_guide'&&x.sourceType==='editorial-guide'&&x.publishedAt===null&&x.views===null));assert.match(data.facets.topics.find(x=>x.id==='solo-business').description,/不是收入保证/);assert.match(data.facets.topics.find(x=>x.id==='public-practice').description,/不是实际使用量/);assert.equal(data.meta.coverage.indexedCount,7);
});

test('a legal sparse author case keeps missing details unknown and its sorting explanation never claims complete evidence',()=>{
 const f=fixture();Object.assign(f.app,{task:null,problem:null,inputExample:null,aiAssistedSteps:[],outputExample:null,resultScope:null,limitations:null});
 const item=run(f).items[0];assert.equal(item.kind,'source_case');for(const key of['task','inputExample','outputExample','resultScope','limitations'])assert.equal(item[key],null);assert.deepEqual(item.aiAssistedSteps,[]);
 const explanation=item.sortReasons.join(' ');assert.doesNotMatch(explanation,/具有任务、输入、方法和结果尺度/);assert.match(explanation,/当前披露/);assert.match(explanation,/缺失.*未知/);
});
