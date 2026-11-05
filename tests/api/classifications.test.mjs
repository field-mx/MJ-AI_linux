import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {businessFixture,login} from '../helpers/publication-fixtures.mjs';
const image=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url))).sourceImages[0];
const content={contentSchemaVersion:1,revision:1,sources:[],news:[{id:image.newsId,sourceId:'test',canonicalUrl:image.canonicalUrl,displayTitle:image.originalTitle,published:true}],models:[],priceOffers:[],rankings:[]};
test('operator classification writes are persistent, versioned, origin-checked and isolated from ordinary users',async t=>{
 const business=businessFixture();
 const s=await startTestServer({businessFixture:business,contentFixture:content});t.after(s.stop);
 assert.equal((await fetch(s.baseUrl+'/api/public/taxonomy')).status,200);
 assert.equal((await fetch(s.baseUrl+'/api/admin/content-classifications')).status,401);
 const headers=await login(s);
 const d=await (await fetch(s.baseUrl+'/api/admin/content-classifications',{headers})).json();assert.equal(d.items.length,1);
 const body={contentId:d.items[0].contentId,expectedRevision:0,reason:'manual correction',value:{applicationDirections:['research'],contentType:'tutorial',topic:'research'}};
 assert.equal((await fetch(s.baseUrl+'/api/admin/content-classifications',{method:'PUT',headers:{...headers,origin:'https://outside.invalid'},body:JSON.stringify(body)})).status,403);
 assert.equal((await fetch(s.baseUrl+'/api/admin/content-classifications',{method:'PUT',headers,body:JSON.stringify(body)})).status,200);
 assert.equal((await fetch(s.baseUrl+'/api/admin/content-classifications',{method:'PUT',headers,body:JSON.stringify(body)})).status,409);
 const found=await (await fetch(s.baseUrl+'/api/public/news?direction=research&contentType=tutorial')).json();assert.equal(found.total,1);assert.equal(found.items[0].contentId,body.contentId);
 assert.equal((await (await fetch(s.baseUrl+'/api/public/news?direction=creative')).json()).total,0);
});
test('an old article URL resolves its stable identity after the source changes its ingest id',async t=>{
 const s=await startTestServer({contentFixture:content});t.after(s.stop);
 const before=await (await fetch(s.baseUrl+'/api/public/news/'+image.newsId)).json();
 writeFileSync(s.paths.content,JSON.stringify({...content,revision:2,news:[{...content.news[0],id:'replacement'}]}));
 const response=await fetch(s.baseUrl+'/api/public/news/'+image.newsId);assert.equal(response.status,200);
 const after=(await response.json()).item;assert.equal(after.contentId,before.item.contentId);assert.equal(after.id,before.item.id);assert.deepEqual(after.cover,before.item.cover);
 assert.equal((await (await fetch(s.baseUrl+'/api/public/news')).json()).total,1);
});
