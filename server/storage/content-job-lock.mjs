import{openSync,closeSync,readFileSync,writeFileSync,unlinkSync,mkdirSync,statSync}from'node:fs';import{dirname}from'node:path';import{randomUUID}from'node:crypto';
// All network collectors share a separate job lock; publication retains its atomic write lock.
export async function withContentJobLock(path,work,{timeoutMs=190000}={}){
 const lock=path+'.collector.lock',token=randomUUID(),deadline=Date.now()+timeoutMs;mkdirSync(dirname(path),{recursive:true});let fd;
 while(fd===undefined){
  try{fd=openSync(lock,'wx');writeFileSync(fd,JSON.stringify({pid:process.pid,token}));}
  catch(error){if(error.code!=='EEXIST')throw error;
   try{const raw=readFileSync(lock,'utf8');let owner;try{owner=JSON.parse(raw);}catch{if(Date.now()-statSync(lock).mtimeMs>200000)unlinkSync(lock);}
    if(owner?.pid){try{process.kill(owner.pid,0);}catch(e){if(e.code==='ESRCH'&&readFileSync(lock,'utf8')===raw)unlinkSync(lock);}}
   }catch{/* Another collector may have released it. */}
   if(Date.now()>deadline)throw Error('Content collector is busy');await new Promise(r=>setTimeout(r,100));
  }
 }
 try{return await work();}finally{closeSync(fd);try{if(JSON.parse(readFileSync(lock,'utf8')).token===token)unlinkSync(lock);}catch{}}
}
