import test from 'node:test';
import assert from 'node:assert/strict';
import {renderInfoFeedResults} from '../../src/pages/info-feed.js';
const item=id=>({id,kind:'news',title:id,infoMedia:{id,cover:{src:'assets/portal/source-images/'+id+'.jpg',kind:'source_image'}}});
const page=(number,ids,total=5)=>({items:ids.map(item),total,page:number,pageSize:2,facets:{industries:[],taskTypes:[]},meta:{searchRevision:'fixture-'+number}});

test('feed has an automatic-load sentinel and no previous/next navigation even when more results exist',()=>{
 const html=renderInfoFeedResults(page(1,['a','b']),{view:'info'});
 assert.match(html,/data-info-stream-end/);
 assert.doesNotMatch(html,/上一页|下一页|内容分页|rd-pagination/);
});
test('parallel bottom triggers append one batch, preserve older items and deduplicate original-URL groups',async()=>{
 const {createInfoFeedStream}=await import('../../src/modules/info-feed-stream.js');
 let release;const waiting=new Promise(resolve=>release=resolve);
 const stream=createInfoFeedStream(page(1,['a','b']),async requested=>{await waiting;assert.equal(requested,2);return page(2,['b','c']);});
 const first=stream.more(),second=stream.more();release();await Promise.all([first,second]);
 assert.deepEqual(stream.payload.items.map(row=>row.id),['a','b','c']);
 assert.equal(stream.payload.loadedPages,2);assert.equal(stream.payload.lastPage,2);
});
test('failed append retains cards and retries the same batch without skipping it',async()=>{
 const {createInfoFeedStream}=await import('../../src/modules/info-feed-stream.js');
 let fail=true;
 const stream=createInfoFeedStream(page(1,['a','b']),async requested=>{assert.equal(requested,2);if(fail)throw Error('offline');return page(2,['c','d']);});
 await assert.rejects(stream.more(),/offline/);
 assert.deepEqual(stream.payload.items.map(row=>row.id),['a','b']);assert.equal(stream.payload.lastPage,1);
 fail=false;await stream.more();assert.deepEqual(stream.payload.items.map(row=>row.id),['a','b','c','d']);
});
test('refresh rebuilds the full loaded window instead of collapsing an infinite stream to its first batch',async()=>{
 const {createInfoFeedStream}=await import('../../src/modules/info-feed-stream.js');
 let updated=false;
 const stream=createInfoFeedStream(page(1,['a','b']),async requested=>page(requested,requested===1?(updated?['new','a']:['a','b']):['c','d']));
 await stream.more();updated=true;await stream.refresh();
 assert.equal(stream.payload.loadedPages,2);assert.deepEqual(stream.payload.items.map(row=>row.id),['new','a','c','d']);
});
test('an exhausted stream stops fetching while a restored two-batch window remains appendable',async()=>{
 const {createInfoFeedStream,loadInfoFeedWindow}=await import('../../src/modules/info-feed-stream.js');
 const restored=await loadInfoFeedWindow({view:'info'},async (_path,query)=>page(Number(query.page),query.page===1?['a','b']:['c','d']),2);
 const stream=createInfoFeedStream(restored,async requested=>{assert.equal(requested,3);return page(3,['e']);});
 await stream.more();await stream.more();
 assert.equal(stream.hasMore,false);assert.deepEqual(stream.payload.items.map(row=>row.id),['a','b','c','d','e']);
});
