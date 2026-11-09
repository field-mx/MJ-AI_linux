import {readFileSync,existsSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
import {backup,DatabaseSync} from 'node:sqlite';
import {createPublicationStore} from '../server/storage/publication-store.mjs';
import {importTimelineCatalog,validateTimelineCatalog} from '../server/domain/timeline-content.mjs';
const root=resolve(import.meta.dirname,'..'),local=resolve(root,'.execution'),args=process.argv.slice(2);
if(args.some((a,i)=>!['--apply','--replace-curated','--database'].includes(a)&&args[i-1]!=='--database'))throw Error('Usage: node scripts/import-timeline.mjs [--apply] [--replace-curated] [--database local-path]');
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
 else store={alias:(kind,id)=>snapshot.prepare('SELECT content_id FROM aliases WHERE alias=?').get(kind+':'+id),list:namespace=>snapshot.prepare('SELECT payload FROM records WHERE namespace=?').all(namespace).map(r=>JSON.parse(r.payload)),get:(namespace,id)=>{const r=snapshot.prepare('SELECT payload FROM records WHERE namespace=? AND id=?').get(namespace,id);return r?JSON.parse(r.payload):null;}};
 console.log(JSON.stringify(importTimelineCatalog(store,catalog,{apply,replaceCurated:args.includes('--replace-curated'),authorization:'2026-11-09 用户要求从1990年代起精选进入大众视野的突破，贵精不贵多，替换上一版专业年表；只撤回原始未人工改动的旧目录导入'})));
}finally{store?.close?.();snapshot.close();}
