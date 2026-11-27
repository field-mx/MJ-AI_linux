import {request} from 'node:http';
import {dirname,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {communityJobSocket} from '../server/content/community-editorial-jobs.mjs';

try{
 const {values}=parseArgs({options:{seed:{type:'boolean'},daily:{type:'boolean'},'dry-run':{type:'boolean'},store:{type:'string'}}});
 const modes=['seed','daily','dry-run'].filter(key=>values[key]);
 if(modes.length!==1)throw Error('Choose exactly one of --seed, --daily, --dry-run');
 const storePath=resolve(values.store||process.env.DATA_PATH||'data/store.json');
 const result=await new Promise((resolveRequest,reject)=>{
  const req=request({socketPath:communityJobSocket(dirname(storePath)),path:'/'+modes[0],method:'POST',headers:{'content-length':0},timeout:15000},async response=>{
   try{
    let details='';for await(const part of response){details+=part;if(details.length>64_000)throw Error('Unexpected job response');}
    const body=JSON.parse(details);if(response.statusCode!==200)throw Error(body.error||'Community job could not run');
    resolveRequest(body);
   }catch(error){reject(error);}
  });
  req.once('timeout',()=>req.destroy(Error('Community job timed out')));
  req.once('error',reject);
  req.end();
 });
 console.info(JSON.stringify(result));
}catch(error){console.error(error.message);process.exitCode=1;}
