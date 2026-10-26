import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runIngestion} from '../server/content/ingestion.mjs';
const args=process.argv.slice(2),value=flag=>args.includes(flag)?args[args.indexOf(flag)+1]:null;
const root=resolve(import.meta.dirname,'..'),output=value('--output');
if(!output||!output.startsWith('/'))throw Error('Use --output <absolute content-store.json path>');
let sources=JSON.parse(readFileSync(resolve(root,'config/content-sources.json'),'utf8'));
if(value('--source')){sources=sources.filter(s=>s.id===value('--source'));if(!sources.length)throw Error('Unknown configured source');}
if(args.includes('--rankings'))sources=sources.filter(s=>s.kind==='ranking'&&s.adapter!=='manual');
const manualSnapshot=JSON.parse(readFileSync(resolve(root,'config/ranking-public-snapshot.json'),'utf8'));
const report=await runIngestion({sources,outputPath:output,dryRun:args.includes('--dry-run'),manualSnapshot});
console.log(JSON.stringify(report,null,2));if(report.sources.some(s=>!s.ok))process.exitCode=2;
