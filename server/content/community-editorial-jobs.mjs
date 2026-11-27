import {chmodSync,lstatSync,mkdirSync,readFileSync,unlinkSync} from 'node:fs';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {join} from 'node:path';
import {runCommunityEditorial} from './community-editorial.mjs';

export const communityJobSocket=dataDir=>join(dataDir,'.community-jobs','publish.sock');
const modes=new Set(['seed','daily','dry-run']);

async function clearStaleSocket(path){
 let stat;try{stat=lstatSync(path);}catch(error){if(error.code==='ENOENT')return;throw error;}
 if(!stat.isSocket()||stat.uid!==process.getuid())throw Error('Community job socket path is occupied');
 await new Promise((resolve,reject)=>{
  const connectProbe=connect(path);
  connectProbe.setTimeout(1000,()=>{connectProbe.destroy();reject(Error('Community job socket is busy'));});
  connectProbe.once('connect',()=>{connectProbe.destroy();reject(Error('Community job socket is active'));});
  connectProbe.once('error',error=>{
   if(error.code!=='ECONNREFUSED'){reject(error);return;}
   try{
    const stale=lstatSync(path);
    if(stale.dev!==stat.dev||stale.ino!==stat.ino)throw Error('Community job socket changed before cleanup');
    unlinkSync(path);resolve();
   }catch(cleanup){if(cleanup.code==='ENOENT')resolve();else reject(cleanup);}
  });
 });
}

export async function startCommunityEditorialJobs({root,dataDir,readStore,readContent,mutateBusinessStore}){
 const dir=join(dataDir,'.community-jobs'),path=communityJobSocket(dataDir);
 if(Buffer.byteLength(path)>103)throw Error('Community job socket path is too long');
 mkdirSync(dir,{recursive:true,mode:0o700});
 const stat=lstatSync(dir);
 if(!stat.isDirectory()||stat.uid!==process.getuid()||(stat.mode&0o777)!==0o700)throw Error('Community job directory must belong to the service user and use mode 0700');
 await clearStaleSocket(path);
 const jobServer=createServer({requestTimeout:5000,headersTimeout:3500,maxHeaderSize:4096},(req,res)=>{
  const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',connection:'close'});res.end(JSON.stringify(body)+'\n');};
  const mode=req.url?.slice(1);
  if(req.method!=='POST'||!modes.has(mode)||req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0){send(404,{error:'Unknown community job'});return;}
  try{
   const config=JSON.parse(readFileSync(join(root,'config/community-editorial.json'),'utf8'));
   const result=runCommunityEditorial({mode,readStore,readContent,mutateBusinessStore,config,assetDir:join(root,'config/community-editorial-media'),mediaDir:join(dataDir,'community-media')});
   send(200,result);
  }catch(error){console.error('社区编辑任务未完成：'+error.message);send(500,{error:'社区编辑任务未完成；请查看服务日志。'});}
 });
 jobServer.keepAliveTimeout=1000;
 await new Promise((resolve,reject)=>{jobServer.once('error',reject);jobServer.listen(path,()=>{jobServer.removeListener('error',reject);resolve();});});
 jobServer.on('error',error=>console.error('社区编辑任务连接中断：'+error.message));
 try{chmodSync(path,0o600);}catch(error){jobServer.close();throw error;}
 return jobServer;
}
