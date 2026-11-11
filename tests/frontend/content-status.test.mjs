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

test('the streamlined info page retains source refresh without inventing scheduler or content-change facts',async()=>{
 const render=scheduled=>renderInfo({view:'info'},{get:async()=>({items:[],total:0,page:1,pageSize:20,facets:{industries:[],taskTypes:[]},meta:{searchRevision:'real-index',newsRefresh:{scheduled,sourceCount:4}}})});
 for(const scheduled of [false,true]){const html=await render(scheduled);assert.match(html,/data-info-source-refresh/);assert.match(html,/来源核对成功不等于出现新内容/);assert.doesNotMatch(html,/每\s*1\s*分钟自动更新|discover-refresh-frequency/);}
});
