import test from 'node:test';import assert from 'node:assert/strict';import {parseRoute} from '../../src/modules/router.js';import {renderSectionNavigation} from '../../src/modules/section-navigation.js';import {loadLearnExperience} from '../../src/modules/learn-experience-data.js';import {renderLearnExperience,renderCompanyDetail} from '../../src/pages/learn-experience.js';
import {eventCurveLayout} from '../../src/modules/learn-event-curve.js';
test('dense years directly show every real milestone without summary or expansion controls',()=>{
 const events=Array.from({length:5},(_,i)=>({id:'dense-'+i,eventDate:'2025-0'+(i+1)+'-01',dateLabel:'date',title:'event',meaning:'meaning',canonicalUrl:'https://example.org/'+i}));
 const html=renderLearnExperience({section:'past',failed:[],timeline:{items:events}},{});assert.equal((html.match(/data-learn-event="/g)||[]).length,5);assert.equal((html.match(/class="learn-event-dot"/g)||[]).length,5);assert.doesNotMatch(html,/data-learn-year-toggle|year-group|展开本年|收起本年|件大事/);
});
test('continuous knowledge starts with past while explicit eras and unrelated deep links remain stable',()=>{
 for(const query of ['', '?view=learn','?view=learn&section=unknown'])assert.equal(parseRoute(query).section,'past');for(const section of ['past','present','future'])assert.equal(parseRoute('?view=learn&section='+section).section,section);assert.deepEqual(parseRoute('?view=article&id=real'),{view:'article',id:'real'});
 assert.equal(renderSectionNavigation(parseRoute('')),'');const nav=renderSectionNavigation({view:'models'});assert.match(nav,/过去/);assert.match(nav,/现在/);assert.match(nav,/将来/);
});
test('each era reads only its required public data and future CTA needs no private or unrelated API',async()=>{
 for(const [section,expected]of [['past',['/api/public/timeline','/api/public/landscape']],['present',['/api/public/companies','/api/public/landscape']],['future',[]]]){const calls=[];const data=await loadLearnExperience({section},async path=>{calls.push(path);return {items:[],meta:{}};});assert.deepEqual(calls.sort(),expected.sort());const html=renderLearnExperience(data,{},{});assert.match(html,new RegExp('data-learn-experience="'+section+'"'));if(section==='future'){assert.match(html,/从我的想法开始/);assert.match(html,/view=guide/);assert.match(html,/panel=directions/);}}
});
test('now keeps sample labels and sourced selections while removing the requested footer',()=>{
 const html=renderLearnExperience({section:'present',failed:[],companies:{items:[],total:0},landscape:{conferences:[],stories:[],locations:[]}},{});assert.match(html,/AI原住民/);assert.match(html,/本站收录 AI 公司/);assert.match(html,/暂无可靠数据/);assert.doesNotMatch(html,/default-cover|generated|认知概览/);assert.equal((html.match(/data-learn-story=/g)||[]).length,3);for(const text of ['AI微短剧','人工智能+','700多份数学研究手稿','新华社','中国政府网','Nature','独立验证'])assert.ok(html.includes(text));assert.doesNotMatch(html,/learn-evidence-links|data-learn-details=|data-learn-retry|暂未收录该主题|重新读取资料/);for(const id of ['life','industry','research'])assert.ok(html.includes('view=article&amp;id=learn-selection-'+id));assert.equal((html.match(/<img data-news-cover/g)||[]).length,3);
 const detail=renderCompanyDetail({id:'real',name:'<script>bad</script>',summary:'<img src=x>',features:[]},{city:'<script>',sourceUrl:'javascript:bad()'});assert.doesNotMatch(detail,/<script>|<img src=x|href="javascript:/);assert.match(detail,/&lt;script&gt;/);
});
test('timeline begins at ImageNet era while earlier records stay outside the default graph',()=>{
 const event=(id,eventDate)=>({id,eventDate,dateLabel:eventDate,title:id,meaning:'source-based text',kind:'history',canonicalUrl:'https://example.org/'+id});const html=renderLearnExperience({section:'past',failed:[],timeline:{items:[event('old','1950'),event('imagenet','2009'),event('R1','2025-01-20')],meta:{}}},{});assert.ok(html.includes('data-learn-event="imagenet"'));assert.ok(!html.includes('data-learn-event="old"'));assert.match(html,/完整样本暂未读取/);assert.match(html,/2025-01-20/);
});
test('dense event labels avoid collisions without changing date coordinates or cumulative counts',()=>{
 const events=Array.from({length:8},(_,i)=>({id:'same-'+i,eventDate:'2025-01-01',title:'Event '+i})),layout=eventCurveLayout(events);assert.equal(new Set(layout.positions.map(p=>p.x)).size,1);assert.deepEqual(layout.positions.map(p=>p.count),[1,2,3,4,5,6,7,8]);
 for(let i=0;i<layout.positions.length;i++)for(let j=i+1;j<layout.positions.length;j++){const a=layout.positions[i],b=layout.positions[j];assert.ok(Math.abs(a.labelX-b.labelX)>=(a.labelWidth+b.labelWidth)/2+5||Math.abs(a.labelY-b.labelY)>=41);}
});
test('legacy company/scope links label the selected sample and do not draw other companies as unlabelled map points',()=>{
 const data={section:'present',failed:[],companies:{items:[{id:'keep',name:'已选择公司',features:[],products:[],models:[]}],total:1},landscape:{locations:[{companyId:'keep',latitude:40,longitude:10,labelX:40,labelY:30},{companyId:'other',latitude:20,longitude:60,labelX:60,labelY:40}],stories:[],conferences:[]}};
 const html=renderLearnExperience(data,{company:'keep'});assert.match(html,/当前范围 AI 公司/);assert.doesNotMatch(html,/data-learn-company="other"/);assert.match(html,/data-learn-company="keep"/);assert.match(html,/data-atlas-stage/);
});
