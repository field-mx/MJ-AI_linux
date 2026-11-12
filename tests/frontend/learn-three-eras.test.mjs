import test from 'node:test';import assert from 'node:assert/strict';import {parseRoute} from '../../src/modules/router.js';import {renderSectionNavigation} from '../../src/modules/section-navigation.js';import {loadLearnExperience} from '../../src/modules/learn-experience-data.js';import {renderLearnExperience,renderCompanyDetail} from '../../src/pages/learn-experience.js';
import {timelineLayout,timelineDisplayEvents} from '../../src/modules/learn-timeline-layout.js';
test('dense years can expand all original events on their real dates without creating summary event dots',()=>{
 const events=Array.from({length:5},(_,i)=>({id:'dense-'+i,eventDate:'2025-0'+(i+1)+'-01',dateLabel:'date',title:'event',meaning:'meaning',canonicalUrl:'https://example.org/'+i}));
 const collapsed=timelineDisplayEvents(events);assert.equal(collapsed.length,3);assert.equal(collapsed.filter(e=>e.kind==='year-group').length,1);
 const expanded=timelineDisplayEvents(events,['2025']);assert.equal(expanded.filter(e=>e.kind!=='year-group').length,5);for(const original of events)assert.strictEqual(expanded.find(e=>e.id===original.id),original);
 const data={section:'past',failed:[],timeline:{items:events}};const html=renderLearnExperience(data,{},{}),full=renderLearnExperience(data,{}, {learnExpandedYears:['2025']});assert.match(html,/data-learn-year-toggle="2025"/);assert.equal((html.match(/class="learn-time-dot"/g)||[]).length,2);assert.equal((full.match(/data-learn-event="/g)||[]).length,5);assert.equal((full.match(/class="learn-time-dot"/g)||[]).length,5);
});
test('home and legacy knowledge entry default to now, while explicit eras and unrelated deep links remain stable',()=>{
 for(const query of ['', '?view=learn','?view=learn&section=unknown'])assert.equal(parseRoute(query).section,'present');for(const section of ['past','present','future'])assert.equal(parseRoute('?view=learn&section='+section).section,section);assert.deepEqual(parseRoute('?view=article&id=real'),{view:'article',id:'real'});
 const nav=renderSectionNavigation(parseRoute(''));assert.equal((nav.match(/class="section-tab(?: |")/g)||[]).length,3);assert.match(nav,/aria-current="page"[^>]*>现在/);assert.doesNotMatch(nav,/认知概览|公司与榜单/);
});
test('each era reads only its required public data and future CTA needs no private or unrelated API',async()=>{
 for(const [section,expected]of [['past',['/api/public/timeline','/api/public/landscape']],['present',['/api/public/companies','/api/public/landscape']],['future',[]]]){const calls=[];const data=await loadLearnExperience({section},async path=>{calls.push(path);return {items:[],meta:{}};});assert.deepEqual(calls.sort(),expected.sort());const html=renderLearnExperience(data,{},{});assert.match(html,new RegExp('data-learn-experience="'+section+'"'));if(section==='future'){assert.match(html,/从我的想法开始/);assert.match(html,/view=guide/);assert.match(html,/panel=directions/);}}
});
test('now never labels registry samples as global totals or invents images and preserves independent tool destinations',()=>{
 const html=renderLearnExperience({section:'present',failed:[],companies:{items:[],total:0},landscape:{conferences:[],stories:[],locations:[]}},{});assert.match(html,/AI原住民/);assert.match(html,/本站收录 AI 公司/);assert.match(html,/暂无可靠数据/);assert.doesNotMatch(html,/default-cover|generated|认知概览/);for(const view of ['rankings','models','compare','info'])assert.ok(html.includes('view='+view));
 const detail=renderCompanyDetail({id:'real',name:'<script>bad</script>',summary:'<img src=x>',features:[]},{city:'<script>',sourceUrl:'javascript:bad()'});assert.doesNotMatch(detail,/<script>|<img src=x|href="javascript:/);assert.match(detail,/&lt;script&gt;/);
});
test('timeline begins at ImageNet era while earlier records stay outside the default graph',()=>{
 const event=(id,eventDate)=>({id,eventDate,dateLabel:eventDate,title:id,meaning:'source-based text',kind:'history',canonicalUrl:'https://example.org/'+id});const html=renderLearnExperience({section:'past',failed:[],timeline:{items:[event('old','1950'),event('imagenet','2009'),event('R1','2025-01-20')],meta:{}}},{});assert.ok(html.includes('data-learn-event="imagenet"'));assert.ok(!html.includes('data-learn-event="old"'));assert.match(html,/样本估值暂未读取/);assert.match(html,/2025-01-20/);
});
test('same-month historical events receive enough lanes to remain individually readable without inventing a value axis',()=>{
 const events=Array.from({length:8},(_,i)=>({id:'same-'+i,eventDate:'2025-01-'+String(i+1).padStart(2,'0')})),layout=timelineLayout(events);assert.equal(new Set(layout.positions.map(p=>p.lane)).size,8);assert.ok(layout.axis>8*122);for(let i=0;i<layout.positions.length;i++)for(let j=i+1;j<layout.positions.length;j++){const a=layout.positions[i],b=layout.positions[j];assert.ok(Math.abs(a.x-b.x)>=210||Math.abs(a.lane-b.lane)*140>=122);}
});
test('legacy company/scope links label the selected sample and do not draw other companies as unlabelled map points',()=>{
 const data={section:'present',failed:[],companies:{items:[{id:'keep',name:'已选择公司',features:[],products:[],models:[]}],total:1},landscape:{locations:[{companyId:'keep',latitude:40,longitude:10,labelX:40,labelY:30},{companyId:'other',latitude:20,longitude:60,labelX:60,labelY:40}],stories:[],conferences:[]}};
 const html=renderLearnExperience(data,{company:'keep'});assert.match(html,/当前范围 AI 公司/);assert.doesNotMatch(html,/data-learn-company="other"/);assert.match(html,/data-learn-company="keep"/);assert.match(html,/data-atlas-stage/);
});
