import {readFileSync,existsSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {backup,DatabaseSync} from 'node:sqlite';
import {createPublicationStore} from '../server/storage/publication-store.mjs';
import {importTimelineCatalog,validateTimelineCatalog} from '../server/domain/timeline-content.mjs';
const root=resolve(import.meta.dirname,'..'),local=resolve(root,'.execution'),args=process.argv.slice(2);
if(args.some((a,i)=>a!=='--apply'&&a!=='--database'&&args[i-1]!=='--database'))throw Error('Usage: node scripts/import-timeline.mjs [--apply] [--database local-path]');
const option=args.indexOf('--database');if(option>=0&&!args[option+1])throw Error('Missing database path');
const path=resolve(root,option>=0?args[option+1]:'.execution/local-preview/publishing.sqlite');
if(!existsSync(path)||!existsSync(path+'.initialized'))throw Error('Only an existing initialized local preview database may be used');
const rel=relative(realpathSync(local),realpathSync(path));
if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('Import restricted to this repository .execution directory');
const catalog=JSON.parse(readFileSync(resolve(root,'config/ai-timeline.json'),'utf8'));validateTimelineCatalog(catalog);
const apply=args.includes('--apply');
// Dry-run and the pre-mutation backup use a genuinely read-only connection.
// They do not initialize, migrate or rewrite the database/initialized marker.
const snapshot=new DatabaseSync(path,{readOnly:true});let store;
try{
 if(![1,2].includes(snapshot.prepare('PRAGMA user_version').get().user_version))throw Error('Unsupported local database schema');
 // SQLite online backup includes committed WAL content and is safe with a live preview.
 if(apply){const target=path+'.before-timeline-'+Date.now()+'.sqlite';await backup(snapshot,target);console.log('Local backup: '+target);store=createPublicationStore(path);}
 else store={alias:(kind,id)=>snapshot.prepare('SELECT content_id FROM aliases WHERE alias=?').get(kind+':'+id)};
 console.log(JSON.stringify(importTimelineCatalog(store,catalog,{apply,authorization:'2026-11-09 用户要求检索公开资料、整理并加入 AI 大事记；面向大众并图文并茂'})));
}finally{store?.close?.();snapshot.close();}
