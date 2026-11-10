import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {emptyContent} from '../../server/storage/content-store.mjs';

test('public source state survives a broken private store and trims internal diagnostics',async t=>{
 const contentFixture={...emptyContent(),revision:6,sources:[{id:'fixture',name:'隔离测试',kind:'news',status:'stale',lastAttemptAt:'2026-11-10T00:00:00Z',lastSuccessAt:'2026-11-09T00:00:00Z',endpoint:'PRIVATE',validators:{etag:'PRIVATE'},lastError:'PRIVATE'}]};
 const server=await startTestServer({contentFixture});t.after(server.stop);writeFileSync(server.paths.business,'broken private database');
 const response=await fetch(server.baseUrl+'/api/public/content/status');assert.equal(response.status,200);const body=await response.json();assert.equal(body.revision,6);assert.equal(body.sources[0].hasError,true);assert.ok(!JSON.stringify(body).includes('PRIVATE'));assert.equal(body.lastContentChangeAt,null);
 const news=await(await fetch(server.baseUrl+'/api/public/news/status')).json();assert.equal(news.scheduled,false);assert.equal(news.revision,6);
});

test('public articles omit editorial notes, source snapshots and raw collection internals',async t=>{
 const config=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url))),original=config.sourceImages[0];
 const news={id:original.newsId,sourceId:'fixture',canonicalUrl:original.canonicalUrl,displayTitle:original.originalTitle,publishedAt:'2026-11-09T00:00:00Z',sourceSnapshot:{token:'PRIVATE'},sourceConflict:{private:'PRIVATE'},privateEditorialNote:'PRIVATE',tags:['public-tag'],imageFetch:{checkedAt:'2026-11-10T00:00:00Z',status:'ready',debug:'PRIVATE'},firstSeenAt:'2026-11-10T00:00:00Z'};
 const server=await startTestServer({contentFixture:{...emptyContent(),news:[news]}});t.after(server.stop);
 const response=await fetch(server.baseUrl+'/api/public/news/'+news.id);assert.equal(response.status,200);const body=await response.json();assert.equal(body.item.firstSeenAt,news.firstSeenAt);assert.equal(body.item.publishedAt,news.publishedAt);assert.deepEqual(body.item.tags,['public-tag']);assert.equal(body.item.imageFetch.checkedAt,news.imageFetch.checkedAt);assert.ok(!JSON.stringify(body.item).includes('PRIVATE'));
});
