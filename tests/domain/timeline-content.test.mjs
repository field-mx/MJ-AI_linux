import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {timelineDate,validateTimelineCatalog,importTimelineCatalog,queryTimeline} from '../../server/domain/timeline-content.mjs';
import {createPublicationStore} from '../../server/storage/publication-store.mjs';
const catalog=JSON.parse(readFileSync(new URL('../../config/ai-timeline.json',import.meta.url)));
test('timeline preserves honest year/month/day precision and rejects impossible dates',()=>{
 for(const [s,precision] of [['1956','year'],['1950-10','month'],['2024-02-29','day']])assert.equal(timelineDate(s).precision,precision);
 for(const s of ['2023-02-29','2024-02-30','2024-13','2024-00','2024-2-3','2024-01-00','0000','today','2025-01-01T00:00:00Z'])assert.throws(()=>timelineDate(s));
});
test('curated catalog has unique identities, primary HTTPS evidence, date and visual metadata',()=>{
 const checked=validateTimelineCatalog(catalog);assert.equal(checked.entries.length,12);assert.ok(checked.entries.every(x=>x.eventDate>='1990'&&x.coverageUrl&&x.publicMeaning&&x.milestoneTag));assert.ok(checked.entries.some(x=>x.id==='milestone-seedance2'));assert.ok(checked.entries.some(x=>x.id==='milestone-alphago'&&x.eventDate==='2016-03-15'));
 const mutate=fn=>{const c=structuredClone(catalog);fn(c);return c;};
 assert.throws(()=>validateTimelineCatalog(mutate(c=>c.entries.push(c.entries[0]))));
 assert.throws(()=>validateTimelineCatalog(mutate(c=>c.entries[0].evidenceUrl='javascript:alert(1)')));
 assert.throws(()=>validateTimelineCatalog(mutate(c=>c.entries[0].eventDate='2099-01-01')));
 assert.throws(()=>validateTimelineCatalog(mutate(c=>{c.entries[0].category='concept';c.entries[0].dateRole='event';})));
 assert.throws(()=>validateTimelineCatalog(mutate(c=>c.entries[0].visualKind='<svg>')));
});
test('explicit catalog import is atomic and idempotent; never overwrites withdrawn content or manual drafts',t=>{
 const dir=mkdtempSync(join(tmpdir(),'timeline-import-')),store=createPublicationStore(join(dir,'db.sqlite'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const c={...catalog,entries:catalog.entries.slice(0,4)};
 assert.equal(importTimelineCatalog(store,c).created,4);assert.equal(store.list('publication').length,0);
 assert.throws(()=>importTimelineCatalog(store,c,{apply:true}));
 const saved=store.identity('timeline','catalog_'+c.entries[0].id);store.put('editorial',saved.contentId,{status:'draft',workingBody:{summary:'PRIVATE manual work'}});
 assert.equal(importTimelineCatalog(store,c,{apply:true,authorization:'isolated user fixture'}).created,3);
 const row=store.list('publication')[0];assert.equal(row.origin,'user_authorized_catalog');assert.equal(store.get('editorial',row.id).reviewedBy,null);assert.equal(store.get('editorialRevision',row.id+':1').actorId,null);
 store.put('publication',row.id,{...row,status:'withdrawn'});
 assert.equal(importTimelineCatalog(store,c,{apply:true,authorization:'isolated user fixture'}).created,0);
 assert.equal(store.get('publication',row.id).status,'withdrawn');assert.equal(store.get('editorial',saved.contentId).workingBody.summary,'PRIVATE manual work');
 assert.equal(store.list('editorialRevision').length,3);
 const before=store.list('publication');const original=store.put;let calls=0;store.put=(...args)=>{if(++calls===2)throw Error('isolated write failure');return original(...args);};
 assert.throws(()=>importTimelineCatalog(store,{...catalog,entries:catalog.entries.slice(4,7)},{apply:true,authorization:'fixture'}));
 store.put=original;assert.deepEqual(store.list('publication'),before);assert.equal(store.alias('timeline','catalog_'+catalog.entries[4].id),null);
});
test('timeline filtering sorts, paginates, groups and returns only supplied public records',()=>{
 const items=validateTimelineCatalog(catalog).entries.map((e,i)=>({...e,contentId:'fixture_'+i}));
 const all=queryTimeline(items,new URLSearchParams('page=1'));assert.equal(all.items.length,12);assert.equal(all.total,items.length);assert.ok(all.items[0].eventDate>=all.items[11].eventDate);
 const q=queryTimeline(items,new URLSearchParams('category=model&organization=DeepSeek&q=R1&page=1'));assert.equal(q.total,1);assert.ok(q.items[0].displayTitle.includes('R1'));
 const first=queryTimeline(items,new URLSearchParams('sort=asc'));assert.equal(first.items.length,items.length);assert.equal(first.items[0].eventDate,'1997-05');
 for(const params of ['year=20','category=PRIVATE','sort=bad','page=0','page=1.2'])assert.throws(()=>queryTimeline(items,new URLSearchParams(params)));
});
test('explicit editorial reselection retires only untouched imported records and preserves drafts, history and withdrawals',t=>{
 const dir=mkdtempSync(join(tmpdir(),'milestone-reselection-')),store=createPublicationStore(join(dir,'db.sqlite'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const old=JSON.parse(readFileSync(new URL('../../docs/archive/ai-timeline-technical-2026-11-09.json',import.meta.url)));
 importTimelineCatalog(store,old,{apply:true,authorization:'previous isolated user request'});
 const withdrawn=store.alias('timeline','catalog_'+old.entries[0].id).contentId,edited=store.alias('timeline','catalog_'+old.entries[1].id).contentId,retired=store.alias('timeline','catalog_'+old.entries[2].id).contentId;
 store.put('publication',withdrawn,{...store.get('publication',withdrawn),status:'withdrawn'});
 store.put('editorial',edited,{...store.get('editorial',edited),revision:2,status:'draft',lastEditorId:'real-editor-fixture'});
 const before=store.list('publication');const dry=importTimelineCatalog(store,catalog,{replaceCurated:true});assert.equal(dry.retired,76);assert.equal(dry.preservedEdited,1);assert.deepEqual(store.list('publication'),before);
 const result=importTimelineCatalog(store,catalog,{apply:true,replaceCurated:true,authorization:'user explicitly selects public milestones'});assert.equal(result.created,12);assert.equal(result.retired,76);assert.equal(result.preservedEdited,1);
 assert.equal(store.get('publication',withdrawn).status,'withdrawn');assert.equal(store.get('publication',edited).status,'published');assert.equal(store.get('editorial',edited).status,'draft');
 assert.equal(store.get('publication',retired).status,'withdrawn');assert.equal(store.get('editorialRevision',retired+':2').action,'catalog_reselection_withdraw');assert.equal(store.get('editorialRevision',retired+':1').status,'published');
 assert.equal(importTimelineCatalog(store,catalog,{apply:true,replaceCurated:true,authorization:'repeat'}).retired,0);
 assert.equal(importTimelineCatalog(store,old,{apply:true,authorization:'old catalog cannot revive'}).created,0);assert.equal(store.get('publication',retired).status,'withdrawn');
});
test('reselection is atomic across insertion, withdrawal and audit on storage failure',t=>{
 const dir=mkdtempSync(join(tmpdir(),'milestone-atomic-')),store=createPublicationStore(join(dir,'db.sqlite'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const old=JSON.parse(readFileSync(new URL('../../docs/archive/ai-timeline-technical-2026-11-09.json',import.meta.url)));old.entries=old.entries.slice(0,2);
 importTimelineCatalog(store,old,{apply:true,authorization:'previous isolated fixture'});const before=store.list('publication'),put=store.put;
 store.put=(ns,id,row)=>{if(ns==='editorialRevision'&&row.action==='catalog_reselection_withdraw')throw Error('isolated audit write failure');return put(ns,id,row);};
 assert.throws(()=>importTimelineCatalog(store,catalog,{apply:true,replaceCurated:true,authorization:'isolated new request'}));store.put=put;
 assert.deepEqual(store.list('publication'),before);assert.equal(store.alias('timeline','catalog_'+catalog.entries[0].id),null);
});
