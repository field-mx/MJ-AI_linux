import assert from 'node:assert/strict';
import test from 'node:test';
import {buildEventTimeline,nearestTimelineYear,renderEventTimeline,renderTimelineSelection,renderEventReader,timelinePosition} from '../../src/modules/learn-event-curve.js';

const first={id:'artificial-neuron-1943',eventDate:'1943',title:'人工神经元'};
const imageNet={id:'imagenet-2009',eventDate:'2009',title:'ImageNet'};
const event={id:'chatgpt-2022',eventDate:'2022-11-30',dateLabel:'2022年11月30日',title:'ChatGPT 发布',
 meaning:'开放对话体验。',canonicalUrl:'https://openai.com/index/chatgpt/',sourceName:'OpenAI',selectionReason:'原始公告'};
const events=[event,first,imageNet,event,{id:'draft',eventDate:'2023-09-21',published:false},{id:'invalid',eventDate:'2024-02-30'}];

test('calendar positions, discrete years and month selection show the recorded dates',()=>{
 const model=buildEventTimeline(events,['2026-01','oops']);
 assert.deepEqual(model.years,[1943,2009,2022,2026]);
 assert.equal(model.events.length,3);
 assert.equal(nearestTimelineYear(model.years,1945),1943);
 assert.equal(nearestTimelineYear(model.years,2025),2026);
 assert.equal(timelinePosition(1943,model.first,model.last),0);
 assert.equal(timelinePosition(2026,model.first,model.last),1);
 assert.equal(timelinePosition(2026,2026,2026),.5);
 assert.match(renderTimelineSelection(model,2022,'2022-11'),/ChatGPT 发布/);
 assert.doesNotMatch(renderTimelineSelection(model,2022,'2022-12'),/ChatGPT 发布/);
 assert.match(renderTimelineSelection(model,2026,'2026-01'),/暂无已收录/);
});

test('the overview has a keyboard-operable range and keeps source details in the reader',()=>{
 const chart=renderEventTimeline({items:events,chartItems:[first,event]});
 assert.match(chart,/<input type="range" min="1943" max="2022" value="2022"/);
 assert.match(chart,/data-learn-event="chatgpt-2022" aria-haspopup="dialog"/);
 assert.match(chart,/\.svg/);
 assert.match(chart,/其他原始记录/);
 assert.match(chart,/ImageNet/);
 assert.doesNotMatch(chart,/开放对话体验|原始公告|openai\.com/);
 const card=renderEventReader(event,events);
 assert.match(card,/data-marker-card-logo[^>]*><img[^>]*assets\/portal\/logos\/openai\.svg/);
 assert.match(card,/开放对话体验。/);
 assert.match(card,/入选理由/);
 assert.match(card,/https:\/\/openai\.com\/index\/chatgpt\//);
});
