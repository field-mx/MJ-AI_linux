import test from 'node:test';import assert from 'node:assert/strict';
import {infoChannel,infoFeedQuery,infoFeedRoute,infoFeedDetail,loadInfoFeed,infoFeedSignature} from '../../src/modules/info-feed-data.js';
import {renderInfoFeed} from '../../src/pages/info-feed.js';import {renderInfo} from '../../src/pages/info.js';
import {applicationSearchReturn} from '../../src/modules/application-search-context.js';
import {captureInfoFeed,restoreInfoFeed} from '../../src/modules/info-feed-state.js';
const item=(extra={})=>({id:'source-one',groupId:'group-one',kind:'source_case',title:'有依据的应用材料',task:'真实公开任务说明',sourceNature:'作者研究示例，不是客户交付',industryId:'research',industryIds:['research'],taskIds:['research'],source:{name:'组织作者',url:'https://example.org/original'},...extra});
const payload=(items=[item()])=>({items,total:items.length,page:1,pageSize:20,facets:{industries:[{id:'research',name:'科研辅助'}],taskTypes:[{id:'research',name:'科研评测'}]},meta:{searchRevision:'semantic-one'}});

test('channels map existing public filters without inventing backend enums or business-tool channels',()=>{
 assert.equal(infoChannel({}).id,'recommended');assert.equal(infoChannel({category:'AI资讯'}).id,'recommended');assert.equal(infoChannel({topic:'solo-business'}).id,'solo');
 assert.equal(infoFeedQuery({channel:'cases',q:'测试',industry:'research',task:'research',limit:8,page:2}).topic,'public-practice');
 assert.equal(infoFeedQuery({channel:'industry'}).sourceType,'editorial-guide');assert.equal(infoFeedQuery({channel:'research'}).sourceType,'organization-author');
 const next=infoFeedRoute({channel:'solo',topic:'solo-business',q:'预测',limit:8,page:3},{channel:'research',page:1});assert.equal(next.q,'预测');assert.equal(next.limit,8);assert.equal(next.page,1);assert.equal(next.topic,undefined);assert.equal(infoFeedQuery(next).sourceType,'organization-author');
 const oldNews=infoFeedQuery({category:'AI资讯',task:'research',industry:'research'});assert.equal(oldNews.task,'research');assert.equal(oldNews.industry,'research');assert.equal(oldNews.category,undefined);
});

test('new feed details retain only whitelisted filter context and reuse existing return helpers',()=>{
 const route={channel:'cases',q:'语音 & 文字',industry:'research',task:'research',page:3,limit:8,email:'PRIVATE',returnUrl:'https://foreign.test'};
 const target=infoFeedDetail(item(),route),back=applicationSearchReturn(target);
 assert.deepEqual(back,{view:'info',channel:'cases',q:route.q,industry:'research',task:'research',page:3,limit:8,feedResume:'1'});assert.equal(target.view,'industry');assert.equal(target.applicationId,'source-one');assert.doesNotMatch(JSON.stringify(target),/PRIVATE|foreign/);
 assert.equal(infoFeedDetail(item({kind:'news'}),route).view,'article');assert.equal(applicationSearchReturn({returnTo:'unknown'}),null);
});

test('recommendation reads the server-ranked index once and enriches only visible news through public detail',async()=>{
 const calls=[],items=[item(),item({id:'text-guide',groupId:'guide',kind:'editorial_guide'}),item({id:'news-a',groupId:'news',kind:'news'})];
 const data=await loadInfoFeed({q:'词',page:2,limit:8},async(path,query)=>{calls.push({path,query});return path==='/api/public/application-search'?{...payload(items),page:2,pageSize:8}:{item:{id:'news-a',cover:{src:'original.png',kind:'source_image',width:400,height:700}}};});
 assert.equal(calls.length,2);assert.equal(calls[0].path,'/api/public/application-search');assert.equal(calls[0].query.page,2);assert.equal(calls[1].path,'/api/public/news/news-a');assert.deepEqual(data.items.map(row=>row.id),items.map(row=>row.id));assert.equal(data.items[2].infoMedia.cover.src,'original.png');
});

test('confirmed news404 removes its card while temporary image lookup failure retains text honestly',async()=>{
 for(const status of [404,503]){const data=await loadInfoFeed({},async path=>{if(path==='/api/public/application-search')return payload([item({kind:'news'})]);throw Object.assign(Error('PRIVATE_TRANSPORT'),{status});});if(status===404){assert.equal(data.items.length,0);assert.equal(data.total,1);assert.equal(data.unavailable,1);}else{assert.equal(data.items.length,1);assert.equal(data.items[0].infoMediaError,true);assert.match(renderInfoFeed(data,{}),/配图暂未核对/);assert.doesNotMatch(renderInfoFeed(data,{}),/PRIVATE_TRANSPORT/);}}
});

test('a confirmed404 in one page cannot hide later public pages by subtracting from the server total',async()=>{
 const data=await loadInfoFeed({},async path=>{if(path==='/api/public/application-search')return{...payload([item({id:'gone',groupId:'gone',kind:'news'}),item()]),total:3,pageSize:2};throw Object.assign(Error('not public'),{status:404});});assert.equal(data.items.length,1);assert.equal(data.total,3);const html=renderInfoFeed(data,{});assert.match(html,/下一页/);assert.match(html,/page=2/);assert.match(html,/状态正在核对/);assert.doesNotMatch(html,/共 3 条公开资料/);
});

test('old news landing and recommendation retain no-cover news through the existing text index',async()=>{
 const calls=[];const data=await loadInfoFeed({category:'AI资讯'},async path=>{calls.push(path);return path==='/api/public/application-search'?payload([item({kind:'news'})]):{item:{id:'source-one',displayTitle:'没有封面的真实资讯'}};});assert.equal(data.items.length,1);assert.equal(calls.includes('/api/public/news'),false);const html=renderInfoFeed(data,{});assert.match(html,/AI资讯/);assert.match(html,/learn-info-editorial\.svg/);assert.match(html,/栏目封面/);
});

test('malformed successful public data and duplicate records reject instead of fabricating a valid empty feed',async()=>{
 for(const value of [{},{...payload(),total:-1},{...payload(),facets:{}},payload([item(),item()])])await assert.rejects(loadInfoFeed({},async()=>value));
});

test('cards escape source text, preserve editorial nature and use explicit owned covers instead of untrusted images',()=>{
 const original=item({kind:'news',infoMedia:{cover:{src:'assets/portal/source-images/own.png',kind:'project_image',width:500,height:900},summary:'有配图时也能阅读的摘要',publishedAt:'2026-11-01T00:00:00Z'},source:{name:'<script>source</script>',url:'javascript:bad()'}});
 const html=renderInfoFeed(payload([original,item({id:'guide',groupId:'guide',kind:'editorial_guide',title:'<img src=x onerror=bad()>'})]),{});assert.match(html,/source-images\/own.png/);assert.match(html,/width="500" height="900"/);assert.match(html,/有配图时也能阅读的摘要/);assert.match(html,/<time datetime="2026-11-01">2026-11-01<\/time>/);assert.match(html,/<div class="info-stream-cover"><a data-route href="\?view=article/);assert.match(html,/编辑指南 · 非实际效果/);const metadata=renderInfoFeed(payload([item({kind:'news',publishedAt:null,infoMedia:{publishedAt:'2026-11-01T00:00:00Z'}})]),{});assert.doesNotMatch(metadata,/<time datetime=/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|<img src=x|href="javascript:/);
 for(const cover of [undefined,{src:'generated.png',kind:'source_image',generated:true},{src:'default.png',kind:'editorial_cover'}]){const rendered=renderInfoFeed(payload([item({kind:'news',infoMedia:{cover}})]),{});assert.doesNotMatch(rendered,/generated\.png|default\.png/);assert.match(rendered,/learn-info-editorial\.svg/);assert.match(rendered,/真实公开任务说明/);}
});

test('landing contains one channel row, compact auxiliary entries, and no former banner or ranking request',async()=>{
 const paths=[];const html=await renderInfo({}, {get:async path=>{paths.push(path);return payload();}});assert.deepEqual(paths,['/api/public/application-search']);assert.equal((html.match(/aria-label="AI应用内容频道"/g)||[]).length,1);assert.doesNotMatch(html,/pitch-hero|portal-journey|discover-rankings|rd-publish-strip|找到我的 AI 解法|可参考的 AI 应用资料/);
 for(const target of ['mode=search','view=models','view=guide','view=rankings'])assert.ok(html.includes(target));assert.match(html,/id="info-feed-filters"/);assert.match(html,/name="industry"/);assert.match(html,/name="task"/);assert.match(html,/来源作者材料 · 非本站实测/);
});

test('read failure and genuine empty results remain different, and private diagnostics are never rendered',async()=>{
 const failed=await renderInfo({}, {get:async()=>{throw Error('PRIVATE_ENV');}});assert.match(failed,/读取失败/);assert.doesNotMatch(failed,/PRIVATE_ENV|暂无符合条件的已收录内容/);
 const empty=await renderInfo({}, {get:async()=>payload([])});assert.match(empty,/暂无符合条件的已收录内容/);assert.doesNotMatch(empty,/读取失败/);
});

test('feed signature ignores unrelated check clocks but detects presentation, image and visibility changes',()=>{
 const a=payload(),b={...a,meta:{...a.meta,lastAttemptAt:'new clock'}};assert.equal(infoFeedSignature(a),infoFeedSignature(b));assert.notEqual(infoFeedSignature(a),infoFeedSignature(payload([item({title:'真实新标题'})])));assert.notEqual(infoFeedSignature(a),infoFeedSignature(payload([])));
});

test('feed signature follows changed detail destinations and source links for the same public group',()=>{
 const before=payload();
 for(const changed of [item({industryId:'software',industryIds:['software']}),item({id:'replacement'}),item({source:{name:'组织作者',url:'https://example.org/revised'}})])assert.notEqual(infoFeedSignature(before),infoFeedSignature(payload([changed])));
});

test('return restores reading anchor, channel scroll and unsent filter state without taking new external focus',()=>{
 const body={},fields=[{name:'q',value:'未提交文字'},{name:'industry',value:'research'}],filter={open:true},channels={scrollLeft:180},scrolls=[],doc={body,documentElement:{},activeElement:body,querySelector:()=>null,defaultView:{scrollY:400,scrollTo:value=>scrolls.push(value.top)}};
 const link={focus(){doc.activeElement=this;}},card={dataset:{infoItem:'group-one'},getBoundingClientRect:()=>({top:100,bottom:300}),querySelector:()=>link};link.closest=()=>card;
 const root={ownerDocument:doc,querySelector:selector=>selector==='#info-feed-filters'?{querySelectorAll:()=>fields}:selector==='.info-stream-filter'?filter:selector==='.info-stream-channels'?channels:null,querySelectorAll:selector=>selector==='[data-info-item]'?[card]:selector==='#info-feed-filters [name]'?fields:[]};
 const route={channel:'cases',q:'applied'};doc.activeElement=link;captureInfoFeed(root,route);fields[0].value='applied';filter.open=false;channels.scrollLeft=0;doc.activeElement=body;doc.defaultView.scrollY=0;restoreInfoFeed(root,route);assert.equal(fields[0].value,'未提交文字');assert.equal(filter.open,true);assert.equal(channels.scrollLeft,180);assert.equal(doc.activeElement,link);assert.equal(scrolls.at(-1),0);
 const external={};doc.activeElement=external;fields[0].value='applied';filter.open=false;restoreInfoFeed(root,route);assert.equal(fields[0].value,'未提交文字');assert.equal(filter.open,true);assert.equal(doc.activeElement,external);assert.equal(scrolls.length,1);
});
