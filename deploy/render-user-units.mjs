import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {parseArgs} from 'node:util';

const {values}=parseArgs({options:{
 output:{type:'string'},'data-path':{type:'string'},'content-path':{type:'string'},
 origin:{type:'string'},port:{type:'string',default:'4173'},'rankings-env':{type:'string'}
}});
const root=resolve(import.meta.dirname,'..');
function path(value,label){
 if(typeof value!=='string'||!isAbsolute(value)||/[\x00-\x1f\x7f]/.test(value))throw Error(label+' must be an absolute path without control characters');
 return value;
}
const output=path(values.output,'--output');
const data=path(values['data-path']??join(root,'data/store.json'),'--data-path');
const content=path(values['content-path']??join(dirname(data),'content-store.json'),'--content-path');
if(data===content)throw Error('Business data and public content must use separate files');
if(!/^\d{1,5}$/.test(values.port)||+values.port<1||+values.port>65535)throw Error('Invalid port');
if(Buffer.byteLength(join(dirname(data),'.community-jobs/publish.sock'))>103)throw Error('Business data directory is too deep for the editorial socket');
const origin=values.origin?new URL(values.origin):null;
if(origin&&(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash))throw Error('--origin must be an HTTPS origin');
if(+process.versions.node.split('.')[0]<24)throw Error('Run this renderer with the target Node.js 24+ executable');
if(values['rankings-env'])path(values['rankings-env'],'--rankings-env');

const unitValue=s=>'"'+s.replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('%','%%')+'"';
const literalPath=s=>s.replaceAll('%','%%');
const argument=s=>unitValue(s.replaceAll('$','$$$$'));
const start=(...args)=>'ExecStart='+[process.execPath,...args].map(argument).join(' ');
const env=(key,val)=>'Environment='+unitValue(key+'='+val);
const common=['WorkingDirectory='+literalPath(root),'NoNewPrivileges=true','UMask=0077'];
const paths=[env('DATA_PATH',data),env('CONTENT_DATA_PATH',content)];
const direct='UnsetEnvironment=NODE_USE_ENV_PROXY HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy';
const tasks={
 'rankings':{desc:'Synchronize public AI rankings',cmd:['scripts/ingest-content.mjs','--rankings','--output',content], timeout:180,extra:[direct,...(values['rankings-env']?['EnvironmentFile='+literalPath(values['rankings-env'])]:[])]},
 'practices':{desc:'Refresh public AI practices',cmd:['scripts/refresh-ai-practices.mjs'],timeout:150,extra:[direct,'Nice=5']},
 'capital':{desc:'Check official AI IPO filings',cmd:['scripts/refresh-learn-capital.mjs'],timeout:120,extra:['Nice=5',...(origin?[env('SEC_EDGAR_USER_AGENT','Mijie AI public filings watcher '+origin.origin+'/')]:[])]},
 'community-editorial':{desc:'Publish Mijie AI community reading',cmd:['scripts/publish-community-editorial.mjs','--daily'],timeout:20,depends:true}
};
function file(name,lines){writeFileSync(join(output,name),Array.isArray(lines)?lines.join('\n')+'\n':lines,{flag:'wx',mode:0o644});}
mkdirSync(output,{recursive:false,mode:0o700});
file('ai-broker.service',['[Unit]','Description=Mijie AI website','After=network-online.target','','[Service]','Type=simple',...common,...paths,env('PORT',values.port),...(origin?[env('PUBLIC_SITE_URL',origin.origin),env('COOKIE_SECURE','1')]:[]),start('server.mjs','--production'),'Restart=on-failure','RestartSec=3s','','[Install]','WantedBy=default.target']);
for(const [id,task] of Object.entries(tasks)){
 const name='ai-broker-'+id;
 file(name+'.service',['[Unit]','Description='+task.desc,task.depends?'After=ai-broker.service':'After=network-online.target',...(task.depends?['Requires=ai-broker.service']:[]),'','[Service]','Type=oneshot',...common,...paths,...(task.extra||[]),start(...task.cmd),'TimeoutStartSec='+task.timeout]);
 file(name+'.timer',readFileSync(join(root,'deploy',name+'.timer'),'utf8'));
}
console.log('Wrote web service and 4 timers to '+output+'; no units were installed.');
