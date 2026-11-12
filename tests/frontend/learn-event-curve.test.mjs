import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {eventCurveLayout,renderEventCurve,renderEventReader,eventMark} from '../../src/modules/learn-event-curve.js';
import {timelineX} from '../../src/modules/learn-timeline-layout.js';
const events=JSON.parse(readFileSync(new URL('../../config/ai-timeline.json',import.meta.url))).events;
test('cumulative count is based on distinct public records since 2009, with real dates and no mutation',()=>{
 const before=JSON.stringify(events),layout=eventCurveLayout(events);assert.equal(layout.positions.length,43);assert.deepEqual(layout.positions.map(p=>p.count),Array.from({length:43},(_,i)=>i+1));assert.equal(JSON.stringify(events),before);
 for(const p of layout.positions){assert.equal(p.x,timelineX(p.event.eventDate,layout));assert.equal(p.y,layout.bottom-p.count/layout.max*(layout.bottom-layout.top));}
 for(let i=1;i<layout.positions.length;i++){assert.ok(layout.positions[i].x>=layout.positions[i-1].x);assert.ok(layout.positions[i].y<layout.positions[i-1].y);}
 for(let i=0;i<layout.positions.length;i++)for(let j=i+1;j<layout.positions.length;j++){const a=layout.positions[i],b=layout.positions[j];assert.ok(Math.abs(a.labelX-b.labelX)>=(a.labelWidth+b.labelWidth)/2+5||Math.abs(a.labelY-b.labelY)>=41,'all labels stay individually readable');}
});
test('unpublished, duplicate and invalid dates never invent a cumulative milestone',()=>{
 const rows=[{id:'b',eventDate:'2025-02-01',title:'B'},{id:'a',eventDate:'2025-02-01',title:'A'},{id:'b',eventDate:'2025-02-01',title:'duplicate'},{id:'old',eventDate:'1950'},{id:'gone',eventDate:'2025',published:false},{id:'invalid',eventDate:'2025-02-30'}];
 const layout=eventCurveLayout(rows);assert.deepEqual(layout.positions.map(p=>p.event.id),['a','b']);assert.equal(layout.positions[0].x,layout.positions[1].x);assert.equal(layout.positions[1].count,2);assert.ok(layout.positions[0].y>layout.positions[1].y);
 const remaining=eventCurveLayout(rows.filter(e=>e.id!=='a'));assert.equal(remaining.positions.length,1);assert.equal(remaining.positions[0].count,1);
 assert.doesNotMatch(renderEventCurve([]),/NaN|Infinity|undefined/);assert.match(renderEventCurve(null),/事件资料尚未读取/);assert.doesNotMatch(renderEventCurve(null),/0 件已收录事件/);
});
test('nodes contain only a brand or keyword while reader exposes attributable media and safe source text',()=>{
 const html=renderEventCurve(events);assert.equal((html.match(/data-learn-event=/g)||[]).length,43);assert.equal((html.match(/data-event-point=/g)||[]).length,43);assert.doesNotMatch(html,/learn-event-read|learn-curve-layer|data-learn-value=/);assert.match(eventMark({id:'imagenet-2009',title:'ImageNet'}),/>ImageNet</);assert.match(eventMark({id:'chatgpt-2022',title:'ChatGPT'}),/logos\/openai.svg/);
 const detail=renderEventReader(events.find(e=>e.id==='deepseek-r1-2025'),events);assert.match(detail,/data-event-image/);assert.match(detail,/deepseek-r1-benchmark.jpg/);assert.match(detail,/MIT/);assert.match(detail,/作者自测/);
 const safe=renderEventReader({id:'new',eventDate:'2026',dateLabel:'2026',title:'<script>bad</script>',meaning:'<img src=x>正文。',canonicalUrl:'javascript:bad()'},[]);assert.doesNotMatch(safe,/<script>|<img src=x|href="javascript:/);assert.match(safe,/&lt;script&gt;/);assert.match(safe,/非事件现场图片/);
});

test('the real loader failure placeholder cannot be rendered as a factual zero events',async()=>{
 const {loadLearnExperience}=await import('../../src/modules/learn-experience-data.js'),{renderLearnExperience}=await import('../../src/pages/learn-experience.js');
 const failed=await loadLearnExperience({section:'past'},async()=>{throw Error('offline');}),unknown=renderLearnExperience(failed,{});assert.match(unknown,/事件资料尚未读取/);assert.doesNotMatch(unknown,/0 件已收录事件/);
 const empty=renderLearnExperience({section:'past',failed:[],timeline:{items:[],meta:{hasError:false}}},{});assert.match(empty,/0 件已收录事件/);
 const retained=renderLearnExperience({section:'past',failed:['/api/public/timeline'],timeline:{items:events,meta:{hasError:false}}},{});assert.match(retained,/43 件已收录事件/);
});
