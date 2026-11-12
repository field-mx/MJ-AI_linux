import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
export async function startTestServer({businessFixture,contentFixture,production=false,staticRoot,sourcesFixture,newsRefreshEnabled=false,extraCaCerts,timelineFixture,timelineRefreshEnabled=false,companyFixture,companyRefreshEnabled=false,directionsRefreshEnabled=false,applicationsFixture,applicationsRefreshEnabled=false,searchFixture,landscapeRefreshEnabled=false}={}) {
  const root=resolve(import.meta.dirname,'../..');
  const dir=mkdtempSync(join(tmpdir(),'mijie-test-'));
  const business=join(dir,'store.json'),content=join(dir,'content-store.json');
  writeFileSync(business,JSON.stringify(businessFixture??JSON.parse(readFileSync(join(root,'tests/fixtures/business-store.json')))));
  writeFileSync(content,JSON.stringify(contentFixture??{contentSchemaVersion:1,sources:[],news:[],models:[],priceOffers:[],rankings:[],industries:[],applications:[]}));
  const sources=join(dir,'content-sources.json');if(sourcesFixture)writeFileSync(sources,JSON.stringify(sourcesFixture));
  const timeline=join(dir,'ai-timeline.json');if(timelineFixture)writeFileSync(timeline,JSON.stringify(timelineFixture));
  const companies=join(dir,'ai-companies.json');if(companyFixture)writeFileSync(companies,JSON.stringify(companyFixture));
  const applications=join(dir,'ai-applications.json');if(applicationsFixture)writeFileSync(applications,JSON.stringify(applicationsFixture));
  const search=join(dir,'application-search.json');if(searchFixture)writeFileSync(search,JSON.stringify(searchFixture));
  const child=spawn(process.execPath,['server.mjs',...(production?['--production']:[])],{cwd:root,env:{...process.env,APPLICATION_SEARCH_CONFIG_PATH:searchFixture?search:'',LANDSCAPE_REFRESH_ENABLED:landscapeRefreshEnabled?'1':'0',NEWS_REFRESH_ENABLED:newsRefreshEnabled?'1':'0',APPLICATIONS_CONFIG_PATH:applicationsFixture?applications:'',APPLICATIONS_REFRESH_ENABLED:applicationsRefreshEnabled?'1':'0',DIRECTIONS_REFRESH_ENABLED:directionsRefreshEnabled?'1':'0',CONTENT_SOURCES_PATH:sourcesFixture?sources:'',TIMELINE_REFRESH_ENABLED:timelineRefreshEnabled?'1':'0',TIMELINE_CONFIG_PATH:timelineFixture?timeline:'',COMPANY_REFRESH_ENABLED:companyRefreshEnabled?'1':'0',COMPANY_CONFIG_PATH:companyFixture?companies:'',PORT:'0',DATA_PATH:business,CONTENT_DATA_PATH:content,...(staticRoot?{STATIC_ROOT:staticRoot}:{}),...(extraCaCerts?{NODE_EXTRA_CA_CERTS:resolve(extraCaCerts)}:{})},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
  const stop=async()=>{if(child.exitCode===null){child.kill();await once(child,'exit');}rmSync(dir,{recursive:true,force:true});};
  try {
    for(let n=0;n<100;n++){
      const match=logs.match(/本机访问：http:\/\/localhost:(\d+)/);
      if(match)return {baseUrl:`http://127.0.0.1:${match[1]}`,paths:{business,content,dir,sources:sourcesFixture?sources:null},stop};
      if(child.exitCode!==null)throw Error(logs);
      await new Promise(r=>setTimeout(r,50));
    }throw Error('Test server timeout: '+logs);
  }catch(error){await stop();throw error;}
}
