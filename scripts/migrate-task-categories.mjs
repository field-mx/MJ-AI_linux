import {readFileSync,writeFileSync,renameSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {migrateTaskCategories} from '../server/domain/task-category.mjs';
const args=process.argv.slice(2),value=flag=>args.includes(flag)?args[args.indexOf(flag)+1]:null;
const input=value('--input');if(!input||!input.startsWith('/'))throw Error('Use --input <absolute store.json path>');
const bytes=readFileSync(input),result=migrateTaskCategories(JSON.parse(bytes));
const report={mode:args.includes('--apply')?'apply':'dry-run',changedCount:result.changedCount,unknown:result.report};
if(args.includes('--apply')){
 const backupDir=value('--backup-dir');if(!backupDir||!backupDir.startsWith('/'))throw Error('An explicit --backup-dir is required');
 // Operator must stop the service first: migration is an offline administrative command.
 const timestamp=new Date().toISOString().replace(/[:.]/g,'-');mkdirSync(backupDir,{recursive:true});
 const backup=join(resolve(backupDir),'store-before-category-'+timestamp+'.json');if(existsSync(backup))throw Error('Backup already exists');
 writeFileSync(backup,bytes,{flag:'wx',mode:0o600});
 if(!readFileSync(input).equals(bytes))throw Error('Business store changed; stop service before migration');
 const tmp=resolve(dirname(input),'.category-migration.tmp');writeFileSync(tmp,JSON.stringify(result.store,null,2)+'\n',{mode:0o600});renameSync(tmp,input);report.backup=backup;
}
console.log(JSON.stringify(report,null,2));
