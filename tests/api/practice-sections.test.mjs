import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {emptyContent} from '../../server/storage/content-store.mjs';
import {searchApplications} from '../../server/domain/application-search.mjs';
import {refreshPractices} from '../../server/content/practices-refresh.mjs';
import {practiceConfig} from '../../server/domain/ai-practices.mjs';

test('real public routes expose all industry sections and links after seed; a news image remains in its original feed',async t=>{
 const fixture=emptyContent();
 const old=searchApplications(fixture,{}, {presentation:'feed'});
 const server=await startTestServer({contentFixture:fixture});t.after(server.stop);
 const business=readFileSync(server.paths.business,'utf8'),content=readFileSync(server.paths.content,'utf8');
 const at=()=>Date.parse('2026-11-24T01:00:00Z');
 await refreshPractices({outputPath:server.paths.content,seedOnly:true,now:at});
 const get=async path=>{const response=await fetch(server.baseUrl+path);assert.equal(response.status,200,path);return response.json();};
 const search=(section,query='')=>get('/api/public/application-search?presentation=section&section='+section+query);
 for(const section of ['cases','industry','solo','research']){
  const {items}=await search(section);
  assert.ok(items.some(row=>row.practice&&row.source.url),section);
  assert.ok(items.every(row=>!row.infoMedia&&row.kind!=='news'),section);
 }
 for(const id of ['commerce','marketing','software','manufacturing','education','research']){
  const {items}=await search('industry','&industry='+id);
  assert.ok(items.filter(row=>row.practice).length>=2,id);
  assert.ok(items.every(row=>row.industryIds.includes(id)),id);
 }
 const featured=(await search('industry','&industry=software')).items.find(row=>row.practice);
 const detail=await get('/api/public/industries/software?applicationId='+featured.id);
 assert.equal(detail.item.applications[0].source.url,featured.source.url);
 assert.equal(detail.item.applications[0].practice.summary,featured.practice.summary);
 const pictureOnly=await get('/api/public/application-search?presentation=feed');
 assert.deepEqual(pictureOnly.items,old.items);
 assert.equal(readFileSync(server.paths.business,'utf8'),business);
 assert.equal(readFileSync(server.paths.content,'utf8'),content);
});

test('first section page shows new qualified entries alongside curated guides; a 304 does not advance the result revision',async t=>{
 const server=await startTestServer({contentFixture:emptyContent()});t.after(server.stop);
 const source={id:'practice-example',name:'Example',role:'organization-author',endpoint:'https://example.org/news/feed',allowedHosts:['example.org'],articleHosts:['example.org'],articlePaths:['/news/'],casePaths:['/news/']};
 const configuration={...practiceConfig,feeds:[source]};
 const rss='<rss><channel><item><title>Acme brings AI to its software team and its testing process</title><description>Acme uses Copilot to build a testing workflow that generates cases for software development.</description><link>https://example.org/news/ai-testing</link><pubDate>Mon, 23 Nov 2026 15:00:00 GMT</pubDate></item></channel></rss>';
 let time=Date.parse('2026-11-24T01:00:00Z');
 const refresh=fetchImpl=>refreshPractices({outputPath:server.paths.content,configuration,fetchImpl,now:()=>time});
 const get=async()=>{const response=await fetch(server.baseUrl+'/api/public/application-search?presentation=section&section=industry');assert.equal(response.status,200);return response.json();};
 await refresh(()=>new Response(rss,{headers:{etag:'"1"'}}));
 const first=await get();
 assert.equal(first.items.filter(row=>row.practice?.origin==='seed').slice(0,3).length,3);
 assert.ok(first.items.some(row=>row.practice?.origin==='feed'));
 time+=300_000;
 await refresh(()=>new Response(null,{status:304}));
 const second=await get();
 assert.notEqual(first.meta.practice.lastCheckedAt,second.meta.practice.lastCheckedAt);
 assert.equal(second.meta.searchRevision,first.meta.searchRevision);
 assert.deepEqual(second.items.map(row=>row.id),first.items.map(row=>row.id));
});
