import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
export async function startTestServer({businessFixture,contentFixture,production=false,staticRoot,_portRetries=0}={}) {
  const root=resolve(import.meta.dirname,'../..');
  const dir=mkdtempSync(join(tmpdir(),'mijie-test-'));
  const business=join(dir,'store.json'),content=join(dir,'content-store.json');
  writeFileSync(business,JSON.stringify(businessFixture??JSON.parse(readFileSync(join(root,'tests/fixtures/business-store.json')))));
  writeFileSync(content,JSON.stringify(contentFixture??{contentSchemaVersion:1,sources:[],news:[],models:[],priceOffers:[],rankings:[],industries:[],applications:[]}));
  const child=spawn(process.execPath,['server.mjs',...(production?['--production']:[])],{cwd:root,env:{...process.env,NEWS_REFRESH_ENABLED:'0',PORT:'0',DATA_PATH:business,CONTENT_DATA_PATH:content,...(staticRoot?{STATIC_ROOT:staticRoot}:{})},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
  const stop=async()=>{if(child.exitCode===null){child.kill();await once(child,'exit');}rmSync(dir,{recursive:true,force:true});};
  try {
    for(let n=0;n<100;n++){
      const match=logs.match(/本机访问：http:\/\/localhost:(\d+)/);
      if(match){
        const baseUrl=`http://127.0.0.1:${match[1]}`;
        try{await fetch(baseUrl+'/api/health');}catch(error){
          // Windows can allocate a Fetch-forbidden port (e.g. 6667) for PORT=0.
          // Retry only that allocation failure, never an application assertion.
          if(error.cause?.message==='bad port'&&_portRetries<4){await stop();return startTestServer({businessFixture,contentFixture,production,staticRoot,_portRetries:_portRetries+1});}
          throw error;
        }
        return {baseUrl,paths:{business,content,dir},stop};
      }
      if(child.exitCode!==null)throw Error(logs);
      await new Promise(r=>setTimeout(r,50));
    }throw Error('Test server timeout: '+logs);
  }catch(error){await stop();throw error;}
}
