import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createPublicationStore} from '../../server/storage/publication-store.mjs';
import {createPublicContent} from '../../server/domain/public-content.mjs';
const raw={news:[{id:'old',canonicalUrl:'https://example.org/story?a=1',displayTitle:'Code',published:true},{id:'no-flag',canonicalUrl:'https://example.org/no-flag'},{id:'hidden',canonicalUrl:'https://example.org/hidden',published:false}]};
function setup(t){const dir=mkdtempSync(join(tmpdir(),'mijie-publication-'));const store=createPublicationStore(join(dir,'publishing.sqlite'));t.after(()=>{try{store.close();}catch{}rmSync(dir,{recursive:true,force:true});});return store;}
test('legacy visibility survives import and restart; identity and manual classification survive re-ingestion',t=>{
 const store=setup(t),resolver=createPublicContent(store);const a=resolver.news(raw);assert.deepEqual(a.news.map(x=>x.id),['old','no-flag']);
 const cid=a.news[0].contentId;store.put('classification',cid,{value:{applicationDirections:['writing'],contentType:'tutorial',topic:null,source:'manual'},revision:1});
 const b=createPublicContent(store).news({...raw,news:[{...raw.news[0],id:'new-id',displayTitle:'Changed'}]});
 assert.equal(b.news[0].contentId,cid);assert.equal(b.news[0].contentType,'tutorial');assert.deepEqual(b.news[0].applicationDirections,['writing']);assert.equal(store.alias('news','old').contentId,cid);
});
test('withdrawal overrides raw publication, new ingest ids, restart and unavailable database',t=>{
 const store=setup(t),resolver=createPublicContent(store),cid=resolver.news(raw).news[0].contentId;
 store.put('publication',cid,{id:cid,status:'withdrawn',revision:1});
 const incoming={news:[{...raw.news[0],id:'new-id',published:true}]};
 assert.equal(resolver.news(incoming).news.length,0);assert.equal(createPublicContent(store).news(incoming).news.length,0);
 store.close();assert.throws(()=>resolver.news(raw),e=>e.status===503);
});
test('known private states remain private and source query parameters are not conflated',t=>{
 const store=setup(t),resolver=createPublicContent(store);
 const data=resolver.news({news:[{...raw.news[0],status:'draft'},{id:'other',canonicalUrl:'https://example.org/story?a=2',published:true}]});
 assert.equal(data.news.length,1);assert.equal(data.news[0].id,'other');
});
test('later private raw versions cannot leak and duplicate aliases cannot bypass withdrawal',t=>{
 const store=setup(t),resolver=createPublicContent(store);resolver.news(raw);
 const changed={...raw.news[0],status:'draft',summary:'PRIVATE DRAFT'};
 assert.equal(resolver.news({news:[changed]}).news.length,0);
 const second={...raw.news[1],id:'same-url-private',published:false};
 assert.equal(resolver.news({news:[raw.news[1],second]}).news.length,0);
});
test('malformed articles are quarantined without hiding other public content; aliases are deduplicated',t=>{
 const store=setup(t),resolver=createPublicContent(store);
 const result=resolver.news({news:[raw.news[0],{...raw.news[0],id:'alias'},{id:'invalid',canonicalUrl:'https://'}]});
 assert.equal(result.news.length,1);assert.equal(store.list('quarantine').length,1);
});
test('identity and withdrawal survive a real SQLite close and reopen',t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-reopen-'));const path=join(dir,'publication.sqlite');
 let store=createPublicationStore(path);const cid=createPublicContent(store).news(raw).news[0].contentId;
 store.put('publication',cid,{id:cid,status:'withdrawn',revision:1});store.close();
 store=createPublicationStore(path);t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});assert.equal(store.alias('news','old').contentId,cid);assert.equal(createPublicContent(store).news(raw).news.some(n=>n.contentId===cid),false);
});
test('a truncated previously initialized state database cannot republish cached articles',t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-damage-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'publication.sqlite');
 const store=createPublicationStore(path);const cid=createPublicContent(store).news(raw).news[0].contentId;store.put('publication',cid,{id:cid,status:'withdrawn'});store.close();
 writeFileSync(path,'');assert.throws(()=>createPublicationStore(path),e=>e.status===503);
});
test('v1 to v2 migration preserves stable identities and withdrawal state',t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-migrate-')),path=join(dir,'publication.sqlite');let store=createPublicationStore(path);t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const cid=createPublicContent(store).news(raw).news[0].contentId;store.put('publication',cid,{id:cid,status:'withdrawn',revision:4});
 store.db.exec('DROP TABLE comments; PRAGMA user_version=1;');store.close();writeFileSync(path+'.initialized','1\n');
 store=createPublicationStore(path);assert.equal(store.db.prepare('PRAGMA user_version').get().user_version,2);assert.equal(store.alias('news','old').contentId,cid);assert.equal(store.get('publication',cid).revision,4);assert.equal(createPublicContent(store).news(raw).news.some(x=>x.contentId===cid),false);assert.deepEqual(store.comments(cid),[]);
});
