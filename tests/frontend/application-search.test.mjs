import test from 'node:test';import assert from 'node:assert/strict';
import {renderApplicationSearchResults,renderApplicationSearch} from '../../src/pages/application-search.js';
import {applicationSearchDetail,applicationSearchReturn,applicationSearchKey} from '../../src/modules/application-search-context.js';
import {renderInfo} from '../../src/pages/info.js';import {applicationListRoute} from '../../src/pages/applications.js';
const route={view:'info',mode:'search',q:'预测 输入',industry:'commerce',task:'forecast',sourceType:'organization-author',topic:'public-practice',sort:'relevance',page:'2',limit:'15'};
const sample={id:'app-source-one',groupId:'canonical-one',kind:'source_case',title:'有范围的作者预测例子',task:'用公开历史数据做预测',outputExample:'作者在指定基准报告结果',resultScope:'特定数据集，不是客户收益',limitations:'需回测且不保证泛化',industryId:'commerce',industryIds:['commerce'],sourceTypeLabel:'组织作者资料',sourceNature:'作者报告，非本站复现',publishedAt:null,source:{name:'作者页',url:'https://example.org/original',check:{lastCheckOutcome:'ready'}},matchedFields:['任务'],sortReasons:['任务与关键词匹配','作者材料不等于独立验证'],related:[{id:'report-one',kind:'news',title:'同一原文的报道'}]};
const payload=()=>({items:[sample],total:16,page:2,pageSize:15,facets:{industries:[{id:'commerce',name:'电商'}],taskTypes:[{id:'forecast',name:'时间序列预测'}],sourceTypes:[{id:'organization-author',name:'组织作者资料',indexedCount:5,availability:'available'},{id:'national-media',name:'国家级媒体',indexedCount:0,availability:'not_connected'}],topics:[{id:'public-practice',name:'别人都在用AI做什么',indexedCount:5}]},meta:{query:route,searchRevision:'own-index',coverage:{scopeText:'只检索已收录应用与资讯文字，非全网'},metrics:{views:{available:false,reason:'没有可比浏览指标'}}}});
test('search results distinguish source, evidence, original date unknown, grouped records and unavailable popularity',()=>{
 const html=renderApplicationSearchResults(payload(),route);for(const text of['组织作者资料','作者报告的产出','特定数据集，不是客户收益','原始发表 未知','不重复计为效果证据','没有可比浏览指标','国家级媒体：本索引未接入','不是全网使用率或热门榜'])assert.ok(html.includes(text),text);
 assert.match(html,/value="views" disabled/);assert.doesNotMatch(html,/<img|默认封面|已验证客户效果|0 次浏览/);assert.match(html,/关键词匹配：任务/);assert.match(html,/topic=solo-business/);assert.match(html,/topic=public-practice/);
});
test('case and news detail return contexts retain every committed condition without filtering the detail by the search task',()=>{
 for(const item of [sample,{...sample,id:'report-one',kind:'news'}]){const detail=applicationSearchDetail(item,route);assert.equal(detail.task,undefined);assert.equal(detail.searchTask,'forecast');assert.equal(detail.searchPage,'2');const back=applicationSearchReturn(detail);assert.deepEqual(back,route);if(item.kind!=='news')assert.deepEqual(applicationListRoute(detail),route);}
 assert.equal(applicationSearchReturn({view:'industry',id:'commerce'}),null);
});
test('first failure is separate from a legitimate zero result, and views recovery retains the other query conditions',async()=>{
 const html=await renderApplicationSearch({...route,sort:'views'},{get:async()=>{throw Object.assign(Error('浏览量暂无可比数据'),{status:400});}});assert.match(html,/筛选条件暂不可用/);assert.doesNotMatch(html,/当前组合暂无已收录资料/);assert.match(html,/保留条件，改用默认排序/);assert.match(html,/sourceType=organization-author/);assert.match(html,/topic=public-practice/);
 const empty=renderApplicationSearchResults({...payload(),items:[],total:0},route);assert.match(empty,/当前组合暂无已收录资料/);assert.match(empty,/不表示全网没有资料/);assert.match(empty,/整理我的问题/);
 const unavailable=renderApplicationSearchResults({...payload(),items:[],total:0,meta:{...payload().meta,query:{...route,sourceType:'national-media'}}},{...route,sourceType:'national-media'});assert.match(unavailable,/本索引尚未接入国家级媒体/);assert.match(unavailable,/保留其他条件，清除来源类型/);assert.match(unavailable,/不是浏览量/);
});
test('info search mode reads only its public search endpoint, and a metadata date is never presented as original publication',async()=>{
 const calls=[];const html=await renderInfo(route,{get:async(path,query)=>{calls.push({path,query});return payload();}});assert.deepEqual(calls.map(row=>row.path),['/api/public/application-search']);assert.equal(calls[0].query.topic,'public-practice');assert.match(html,/检索应用与资料/);
 const metadata=renderApplicationSearchResults({...payload(),items:[{...sample,kind:'news',outputExample:null,publishedAt:null,metadataCreatedAt:'2026-11-01T00:00:00Z'}]},route);assert.match(metadata,/原始发表 未知/);assert.match(metadata,/仓库创建/);assert.match(metadata,/不是原文发表/);assert.match(metadata,/尚无结构化效果证据/);
});
test('untrusted text and links remain escaped',()=>{const html=renderApplicationSearchResults({...payload(),items:[{...sample,title:'<script>unsafe()</script>',task:'<img src=x>',source:{url:'javascript:unsafe()',name:'<svg>'},sortReasons:['<script>bad</script>']}]},route);assert.doesNotMatch(html,/<script>|<img\b|<svg>|href="javascript:/);assert.match(html,/&lt;script&gt;/);});
test('a valid current response with partial source warning keeps authoritative withdrawal and known unconnected-source emptiness',()=>{
 const current=renderApplicationSearchResults({...payload(),items:[],total:0,meta:{...payload().meta,hasError:true,query:{...route,sourceType:'national-media'},searchRevision:'new-withdrawal'}},{...route,sourceType:'national-media'});
 assert.match(current,/data-search-read-failure="false"/);assert.match(current,/部分来源或缓存暂未完成核对/);assert.match(current,/本索引尚未接入国家级媒体/);assert.doesNotMatch(current,/暂时无法读取检索结果|暂不能据此判断/);assert.doesNotMatch(current,/data-search-result="canonical-one"/);
});
test('a malformed successful response is a read failure rather than a claim of zero matches',async()=>{const html=await renderApplicationSearch(route,{get:async()=>({})});assert.match(html,/data-search-read-failure="true"/);assert.match(html,/暂时无法读取检索结果/);assert.doesNotMatch(html,/当前组合暂无已收录资料/);});
test('query identity distinguishes the actual keyword all from an absent keyword while normalizing only valid filter aliases',()=>{assert.notEqual(applicationSearchKey({q:'all'}),applicationSearchKey({q:''}));assert.equal(applicationSearchKey({q:' ＡＩ  输入 ',industry:' all ',page:'0001',limit:'015'}),applicationSearchKey({q:'ai 输入',industry:'',page:1,limit:15}));});
