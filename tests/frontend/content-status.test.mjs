import test from 'node:test';import assert from 'node:assert/strict';
import {newsRefreshMessage} from '../../src/modules/news-feed-controls.js';
import {sourceFooter} from '../../src/modules/shared-ui.js';
import {renderInfo} from '../../src/pages/info.js';
test('source checks are not described as new content and partial failures remain visible',()=>{
 assert.match(newsRefreshMessage({lastResult:{succeeded:2,added:0,updated:0,failed:1}}),/暂未发现新的公开内容变化/);
 assert.match(newsRefreshMessage({lastResult:{succeeded:2,added:0,updated:0,failed:1}}),/1 个来源暂不可用/);
 assert.match(newsRefreshMessage({lastResult:{succeeded:1,updated:1,conflicts:1}}),/更新 1 条/);
 assert.match(newsRefreshMessage({lastResult:{succeeded:1,conflicts:1}}),/已保留编辑内容/);
 assert.match(sourceFooter({sourceStates:[{id:'manual',name:'归档',adapter:'manual',status:'ready',lastSuccessAt:'2026-10-01'}]}),/不自动更新/);
 assert.match(sourceFooter({sourceStates:[{id:'rss',name:'RSS',status:'ready'}]}),/实际内容变化时间尚无记录/);
});

test('the actual info page describes only a configured running scheduler as automatic checking',async()=>{
 const render=scheduled=>renderInfo({view:'info'},{get:async path=>path.endsWith('/news')?{items:[],meta:{sourceStates:[],newsRefresh:{scheduled,sourceCount:4}}}:path.endsWith('/industries')?{items:[]}:{snapshot:null,meta:{sourceStates:[]}}});
 const stopped=await render(false);assert.match(stopped,/discover-refresh-frequency">自动检查未启用，可手动刷新/);assert.doesNotMatch(stopped,/每 1 分钟自动更新/);
 const started=await render(true);assert.match(started,/discover-refresh-frequency">每 1 分钟自动检查/);assert.doesNotMatch(started,/每 1 分钟自动更新/);
});
