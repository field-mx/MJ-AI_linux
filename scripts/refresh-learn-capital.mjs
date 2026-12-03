import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {refreshCapital} from '../server/content/learn-capital.mjs';
const {values}=parseArgs({options:{output:{type:'string'},'dry-run':{type:'boolean'},force:{type:'boolean'}}});
try{
 const result=await refreshCapital({outputPath:resolve(values.output||process.env.CONTENT_DATA_PATH||'data/content-store.json'),dryRun:values['dry-run'],force:values.force,...(process.env.SEC_EDGAR_USER_AGENT?{agent:process.env.SEC_EDGAR_USER_AGENT}:{})});
 console.info(JSON.stringify(result));
}catch(error){
 console.error('资本数据检查未完成，已保留已有记录：'+error.message);process.exitCode=1;
}
