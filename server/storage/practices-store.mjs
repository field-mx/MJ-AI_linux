import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {validatePracticeIndex} from '../domain/ai-practices.mjs';

export const practiceIndexPath = contentPath => contentPath+'.practices.json';
export const practiceHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function readPracticeIndex(path){
 try{return validatePracticeIndex(JSON.parse(readFileSync(path,'utf8')));}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
}

// Readers see a complete old or new file. An unreadable replacement keeps the previous valid index.
export function createPracticeReader(contentPath){
 const path=practiceIndexPath(contentPath);
 let previous=null,version=null;
 return ()=>{
  try{
   const status=statSync(path,{bigint:true}), key=status.ino+':'+status.mtimeNs+':'+status.size;
   if(version!==key){const current=readPracticeIndex(path);if(!current)throw Error('Practice index changed during read');previous=current;version=key;}
   return previous?{practiceIndex:previous}:{};
  }catch(error){
   if(error.code==='ENOENT'&&!previous)return {};
   return {...(previous?{practiceIndex:previous}:{}),practiceReadError:true};
  }
 };
}

// All writers hold withContentJobLock on this sidecar, separate from the rest of the public cache.
export function publishPracticeIndex(path,index){
 validatePracticeIndex(index);mkdirSync(dirname(path),{recursive:true});
 const temp=path+'.'+randomUUID()+'.tmp';
 try{writeFileSync(temp,JSON.stringify(index),{flag:'wx',mode:0o644});renameSync(temp,path);}
 finally{try{unlinkSync(temp);}catch(error){if(error.code!=='ENOENT')throw error;}}
}
