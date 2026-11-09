import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {join} from 'node:path';
import {startTestServer} from '../helpers/test-server.mjs';import {businessFixture,login} from '../helpers/publication-fixtures.mjs';
import {createPublicationStore} from '../../server/storage/publication-store.mjs';import {importTimelineCatalog} from '../../server/domain/timeline-content.mjs';
const catalog=JSON.parse(readFileSync(new URL('../../config/ai-timeline.json',import.meta.url)));
test('catalog API exposes only published metadata; authorized edits need independent review and withdrawn cards stay hidden on reimport',async t=>{
 const s=await startTestServer({businessFixture:businessFixture()});const store=createPublicationStore(join(s.paths.dir,'publishing.sqlite'));t.after(async()=>{store.close();await s.stop();});
 importTimelineCatalog(store,catalog,{apply:true,authorization:'isolated fixture user request'});
 const get=path=>fetch(s.baseUrl+path);const list=async query=>(await (await get('/api/public/timeline'+query)).json());
 let data=await list('?page=1');assert.equal(data.total,catalog.entries.length);assert.equal(data.items.length,12);assert.equal(data.categories.length,3);assert.equal((await get('/api/public/timeline?category=unknown')).status,400);
 const row=data.items[0];assert.equal(row.provenance.mode,'user_authorized_catalog');assert.equal(row.authorId,undefined);assert.equal(row.workingBody,undefined);assert.ok(row.evidenceUrl.startsWith('https://'));assert.equal((await get('/api/admin/news-localizations/'+row.contentId)).status,401);
 const author=await login(s),reviewer=await login(s,'reviewer');
 const send=(path,headers,body,method='POST')=>fetch(s.baseUrl+path,{method,headers,body:JSON.stringify(body)});
 const path='/api/admin/news-localizations/'+row.contentId;
 let draft=(await (await send(path,author,{kind:'timeline',expectedRevision:1,patch:{summary:'PRIVATE revised material, not yet independently approved.',eventDate:'2020',organization:'PRIVATE GROUP'}},'PUT')).json()).item;
 data=await list('');assert.ok(!JSON.stringify(data).includes('PRIVATE'));assert.equal(data.items.find(x=>x.contentId===row.contentId).eventDate,row.eventDate);
 for(const [action,headers] of [['submit',author],['approve',reviewer],['publish',reviewer]]){const r=await send(path+'/'+action,headers,{expectedRevision:draft.revision});assert.equal(r.status,200,await r.clone().text());draft=(await r.json()).item;}
 assert.equal((await list('?year=2020&organization=PRIVATE+GROUP')).items[0].eventDate,'2020');
 const withdrawn=await send(path+'/withdraw',author,{expectedRevision:draft.revision});assert.equal(withdrawn.status,200);
 importTimelineCatalog(store,catalog,{apply:true,authorization:'repeat isolated fixture'});
 data=await list('');assert.equal(data.total,catalog.entries.length-1);assert.ok(!JSON.stringify(data).includes('PRIVATE GROUP'));assert.ok(!data.items.some(x=>x.contentId===row.contentId));
 assert.equal((await list('?category=model&organization=DeepSeek&q=R1')).total,1);
});
test('real operator classification corrections and cleared overrides protect old timeline imports from reselection',async t=>{
 const s=await startTestServer({businessFixture:businessFixture()}),store=createPublicationStore(join(s.paths.dir,'publishing.sqlite'));t.after(async()=>{store.close();await s.stop();});
 const old=JSON.parse(readFileSync(new URL('../../docs/archive/ai-timeline-technical-2026-11-09.json',import.meta.url)));old.entries=old.entries.slice(0,3);
 importTimelineCatalog(store,old,{apply:true,authorization:'previous isolated request'});const ids=old.entries.map(e=>store.alias('timeline','catalog_'+e.id).contentId),headers=await login(s);
 const classify=(id,revision,clear=false)=>fetch(s.baseUrl+'/api/admin/content-classifications',{method:'PUT',headers,body:JSON.stringify({contentId:id,expectedRevision:revision,clear,reason:'real operator correction fixture',value:{applicationDirections:['office'],contentType:'news',topic:'industry'}})});
 assert.equal((await classify(ids[0],0)).status,200);assert.equal((await classify(ids[1],0)).status,200);assert.equal((await classify(ids[1],1,true)).status,200);
 assert.equal(store.get('classification',ids[1]).value,null);assert.equal(store.get('editorial',ids[0]).revision,1);
 const result=importTimelineCatalog(store,catalog,{apply:true,replaceCurated:true,authorization:'new isolated explicit public-milestone request'});assert.equal(result.preservedEdited,2);assert.equal(result.retired,1);
 const shown=(await (await fetch(s.baseUrl+'/api/public/timeline')).json()).items;
 for(const id of ids.slice(0,2))assert.ok(shown.some(x=>x.contentId===id));assert.ok(!shown.some(x=>x.contentId===ids[2]));
});
