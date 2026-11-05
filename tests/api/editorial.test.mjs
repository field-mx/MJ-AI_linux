import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';import {businessFixture,login} from '../helpers/publication-fixtures.mjs';
const patch={displayTitle:'Original platform article',summary:'A factual summary with more than twenty characters.',bodyText:'Published body',authorName:'Fixture Author',rightsNote:'Original text, permission declared by author',contentType:'news',applicationDirections:['office'],topic:'industry',tags:['test']};
test('original publishing separates working and public versions, rejects self-review and hides withdrawn data everywhere',async t=>{
 const s=await startTestServer({businessFixture:businessFixture()});t.after(s.stop);const author=await login(s),reviewer=await login(s,'reviewer'),member=await login(s,'member');
 const write=(path,headers,body,method='POST')=>fetch(s.baseUrl+path,{method,headers,body:JSON.stringify(body)});
 const saved=await (await write('/api/admin/news-localizations',author,{kind:'news',expectedRevision:0,patch},'PUT')).json();let row=saved.item;assert.ok(row.id);const path='/api/admin/news-localizations/'+row.id;
 assert.equal((await fetch(s.baseUrl+'/api/public/news/'+row.legacyId)).status,404);assert.equal((await fetch(s.baseUrl+path+'/preview')).status,401);assert.equal((await fetch(s.baseUrl+path+'/preview',{headers:member})).status,403);
 const next=async(action,headers=reviewer)=>{const r=await write(path+'/'+action,headers,{expectedRevision:row.revision});assert.equal(r.status,200,await r.clone().text());row=(await r.json()).item;};
 await next('submit',author);assert.equal((await write(path+'/approve',author,{expectedRevision:row.revision})).status,403);await next('approve');
 assert.equal((await write(path+'/publish',author,{expectedRevision:row.revision})).status,403);await next('publish');
 let publicItem=(await (await fetch(s.baseUrl+'/api/public/news/'+row.legacyId)).json()).item;assert.equal(publicItem.bodyText,'Published body');assert.equal(publicItem.contentId,row.id);assert.equal((await (await fetch(s.baseUrl+'/api/public/news')).json()).total,1);
 const staleRevision=row.revision;row=(await (await write(path,author,{kind:'news',expectedRevision:row.revision,patch:{...patch,bodyText:'PRIVATE UNPUBLISHED WORK',summary:'PRIVATE UNPUBLISHED WORK with enough summary text.'}},'PUT')).json()).item;
 assert.equal((await write(path,author,{kind:'news',expectedRevision:staleRevision,patch},'PUT')).status,409);
 publicItem=(await (await fetch(s.baseUrl+'/api/public/news/'+row.legacyId)).json()).item;assert.equal(publicItem.bodyText,'Published body');assert.equal((await (await fetch(s.baseUrl+'/api/public/search?q=PRIVATE')).json()).groups.news.total,0);
 await next('withdraw',author);assert.equal((await fetch(s.baseUrl+'/api/public/news/'+row.legacyId)).status,404);assert.equal((await fetch(s.baseUrl+'/api/public/comments?targetType=content&targetId='+row.id)).status,404);assert.equal((await (await fetch(s.baseUrl+'/api/public/search?q=Original')).json()).groups.news.total,0);
 assert.ok((await (await fetch(s.baseUrl+path+'/history',{headers:reviewer})).json()).items.length>=5);
});
test('a source draft never overwrites its public snapshot, even when the collector refreshes',async t=>{
 const image=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url))).sourceImages[0];
 const content={contentSchemaVersion:1,revision:1,sources:[],news:[{id:image.newsId,sourceId:'fixture',canonicalUrl:image.canonicalUrl,displayTitle:image.originalTitle,summary:'Public original summary',published:true}],models:[],rankings:[],priceOffers:[]};
 const s=await startTestServer({businessFixture:businessFixture(),contentFixture:content});t.after(s.stop);const author=await login(s);
 const before=(await (await fetch(s.baseUrl+'/api/public/news/'+image.newsId)).json()).item;
 const r=await fetch(s.baseUrl+'/api/admin/news-localizations/'+before.contentId,{method:'PUT',headers:author,body:JSON.stringify({kind:'news',expectedRevision:0,patch:{...patch,summary:'PRIVATE source draft never public'}})});assert.equal(r.status,200);
 writeFileSync(s.paths.content,JSON.stringify({...content,revision:2,news:[{...content.news[0],summary:'Collector changed source'}]}));
 const after=(await (await fetch(s.baseUrl+'/api/public/news/'+image.newsId)).json()).item;assert.equal(after.summary,before.summary);assert.equal(after.contentId,before.contentId);
});
test('timeline requires source/date and only exposes the approved published revision',async t=>{
 const s=await startTestServer({businessFixture:businessFixture()});t.after(s.stop);const author=await login(s),reviewer=await login(s,'reviewer');
 let row=(await (await fetch(s.baseUrl+'/api/admin/news-localizations',{method:'PUT',headers:author,body:JSON.stringify({kind:'timeline',expectedRevision:0,patch:{...patch,eventDate:'2020-02-30',evidenceUrl:'https://example.org/primary'}})})).json()).item;
 const action=(name,headers)=>fetch(s.baseUrl+'/api/admin/news-localizations/'+row.id+'/'+name,{method:'POST',headers,body:JSON.stringify({expectedRevision:row.revision})});
 assert.equal((await action('submit',author)).status,400);
 row=(await (await fetch(s.baseUrl+'/api/admin/news-localizations/'+row.id,{method:'PUT',headers:author,body:JSON.stringify({kind:'timeline',expectedRevision:row.revision,patch:{eventDate:'2020-02-20'}})})).json()).item;
 assert.equal((await (await fetch(s.baseUrl+'/api/public/timeline')).json()).items.length,0);
 for(const [name,headers] of [['submit',author],['approve',reviewer],['publish',reviewer]]){const r=await action(name,headers);assert.equal(r.status,200);row=(await r.json()).item;}
 assert.equal((await (await fetch(s.baseUrl+'/api/public/timeline?year=2020')).json()).items.length,1);assert.equal((await (await fetch(s.baseUrl+'/api/public/timeline?year=2021')).json()).items.length,0);assert.equal((await (await fetch(s.baseUrl+'/api/public/news')).json()).total,0);
});
test('a classification correction made during editorial review cannot be silently overwritten',async t=>{
 const s=await startTestServer({businessFixture:businessFixture()});t.after(s.stop);const author=await login(s),reviewer=await login(s,'reviewer');
 const send=(path,headers,body,method='POST')=>fetch(s.baseUrl+path,{method,headers,body:JSON.stringify(body)});
 let row=(await (await send('/api/admin/news-localizations',author,{kind:'news',expectedRevision:0,patch},'PUT')).json()).item;const path='/api/admin/news-localizations/'+row.id;
 for(const [action,headers] of [['submit',author],['approve',reviewer]])row=(await (await send(path+'/'+action,headers,{expectedRevision:row.revision})).json()).item;
 assert.equal((await send('/api/admin/content-classifications',reviewer,{contentId:row.id,expectedRevision:0,reason:'Correction during review',value:{applicationDirections:['creative'],contentType:'news',topic:'industry'}},'PUT')).status,200);
 assert.equal((await send(path+'/publish',reviewer,{expectedRevision:row.revision})).status,409);
 assert.equal((await send(path,author,{kind:'news',expectedRevision:row.revision,expectedClassificationRevision:0,patch},'PUT')).status,409);
 row=(await (await send(path,author,{kind:'news',expectedRevision:row.revision,expectedClassificationRevision:1,patch:{...patch,applicationDirections:['creative']}},'PUT')).json()).item;
 for(const [action,headers] of [['submit',author],['approve',reviewer],['publish',reviewer]]){const r=await send(path+'/'+action,headers,{expectedRevision:row.revision});assert.equal(r.status,200);row=(await r.json()).item;}
 assert.deepEqual((await (await fetch(s.baseUrl+'/api/public/news/'+row.legacyId)).json()).item.applicationDirections,['creative']);
 assert.equal((await send('/api/admin/content-classifications',reviewer,{contentId:row.id,expectedRevision:row.classificationRevision,reason:'Restore automatic classification',clear:true},'PUT')).status,200);
 const refreshed=(await (await fetch(s.baseUrl+path,{headers:author})).json()).item;assert.equal(refreshed.classificationConflict,true);assert.equal(refreshed.currentClassification.source,'auto');assert.deepEqual(refreshed.currentClassification.applicationDirections,[]);
});
