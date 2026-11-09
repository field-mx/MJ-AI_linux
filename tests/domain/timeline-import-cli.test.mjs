import test from 'node:test';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';import {resolve,join} from 'node:path';import {tmpdir} from 'node:os';import {DatabaseSync} from 'node:sqlite';
import {createPublicationStore} from '../../server/storage/publication-store.mjs';
import {importTimelineCatalog} from '../../server/domain/timeline-content.mjs';
const root=resolve(import.meta.dirname,'../..');
test('local importer defaults to read-only, backs up before applying, and rejects paths outside local preview area',()=>{
 const local=join(root,'.execution');mkdirSync(local,{recursive:true});const dir=mkdtempSync(join(local,'timeline-cli-')),outside=mkdtempSync(join(tmpdir(),'timeline-outside-'));
 const db=join(dir,'db.sqlite'),external=join(outside,'db.sqlite');for(const path of [db,external])createPublicationStore(path).close();
 const cli=(path,apply=false,replace=false)=>execFileSync(process.execPath,['scripts/import-timeline.mjs','--database',path,...(apply?['--apply']:[]),...(replace?['--replace-curated']:[])],{cwd:root,encoding:'utf8',stdio:'pipe'});
 try{
  const bytes=readFileSync(db),marker=readFileSync(db+'.initialized');assert.ok(cli(db).includes('"apply":false'));assert.deepEqual(readFileSync(db),bytes);assert.deepEqual(readFileSync(db+'.initialized'),marker);
  assert.throws(()=>cli(external,true));const unchanged=createPublicationStore(external);assert.equal(unchanged.list('publication').length,0);unchanged.close();
  assert.ok(cli(db,true).includes('"created":12'));const files=readdirSync(dir).filter(x=>x.includes('.before-timeline-'));assert.equal(files.length,1);
  const backup=createPublicationStore(join(dir,files[0]));assert.equal(backup.list('publication').length,0);backup.close();
  assert.ok(cli(db,true).includes('"created":0'));
  const v1=join(dir,'legacy.sqlite'),legacy=createPublicationStore(v1);legacy.db.exec('PRAGMA user_version=1');legacy.close();writeFileSync(v1+'.initialized','1\n');
  const oldBytes=readFileSync(v1),oldMarker=readFileSync(v1+'.initialized');assert.ok(cli(v1).includes('"apply":false'));assert.deepEqual(readFileSync(v1),oldBytes);assert.deepEqual(readFileSync(v1+'.initialized'),oldMarker);
  assert.ok(cli(v1,true).includes('"created":12'));const v1Backup=readdirSync(dir).find(x=>x.startsWith('legacy.sqlite.before-timeline-'));
  const before=new DatabaseSync(join(dir,v1Backup),{readOnly:true});assert.equal(before.prepare('PRAGMA user_version').get().user_version,1);assert.equal(before.prepare("SELECT COUNT(*) AS n FROM records WHERE namespace='publication'").get().n,0);before.close();
  const after=new DatabaseSync(v1,{readOnly:true});assert.equal(after.prepare('PRAGMA user_version').get().user_version,2);after.close();
  const replacement=join(dir,'replace.sqlite'),previous=createPublicationStore(replacement),archive=JSON.parse(readFileSync(join(root,'docs/archive/ai-timeline-technical-2026-11-09.json')));archive.entries=archive.entries.slice(0,3);
  importTimelineCatalog(previous,archive,{apply:true,authorization:'isolated previous catalog'});previous.close();
  const previousBytes=readFileSync(replacement);assert.ok(cli(replacement,false,true).includes('"retired":3'));assert.deepEqual(readFileSync(replacement),previousBytes);
  assert.ok(cli(replacement,true,true).includes('"retired":3'));assert.ok(cli(replacement,false,true).includes('"retired":0'));
 }finally{rmSync(dir,{recursive:true,force:true});rmSync(outside,{recursive:true,force:true});}
});
