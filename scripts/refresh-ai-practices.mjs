import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {refreshPractices} from '../server/content/practices-refresh.mjs';

const {values}=parseArgs({options:{output:{type:'string'},'seed-only':{type:'boolean'},'dry-run':{type:'boolean'}}});
const output=values.output||process.env.CONTENT_DATA_PATH||'data/content-store.json';
try{
 const result=await refreshPractices({outputPath:resolve(output),seedOnly:values['seed-only'],dryRun:values['dry-run']});
 console.info(JSON.stringify(result));
}catch(error){
 console.error('AI 应用资料未同步，已保留原有缓存：'+error.message);
 process.exitCode=1;
}
