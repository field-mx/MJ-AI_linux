import {readFileSync,writeFileSync,renameSync} from 'node:fs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const key=x=>x&&typeof x==='object'?(x.id??x.userId):undefined;
export function mergeSnapshotChanges(base,local,current){
  if(equal(base,local))return structuredClone(current);
  if(Array.isArray(base)&&Array.isArray(local)&&Array.isArray(current)&&[...base,...local,...current].every(x=>key(x)!==undefined)){
    const old=new Map(base.map(x=>[key(x),x])),next=new Map(local.map(x=>[key(x),x]));
    const result=current.filter(x=>!old.has(key(x))||next.has(key(x))).map(x=>next.has(key(x))&&old.has(key(x))?mergeSnapshotChanges(old.get(key(x)),next.get(key(x)),x):x);
    for(const item of local)if(!old.has(key(item))&&!result.some(x=>key(x)===key(item)))result.push(item);
    return result;
  }
  if(base&&local&&current&&!Array.isArray(local)&&typeof base==='object'&&typeof local==='object'&&typeof current==='object'){
    const result=structuredClone(current);
    for(const k of Object.keys(base))if(!(k in local))delete result[k];
    for(const k of Object.keys(local))if(!equal(base[k],local[k]))result[k]=k in base&&k in current?mergeSnapshotChanges(base[k],local[k],current[k]):structuredClone(local[k]);
    return result;
  }
  return structuredClone(local);
}
export function createBusinessStore(path){
  const versions=new WeakMap();
  function readStore(){const data=JSON.parse(readFileSync(path,'utf8'));versions.set(data,structuredClone(data));return data;}
  function writeStore(local){const current=JSON.parse(readFileSync(path,'utf8'));const next=versions.has(local)?mergeSnapshotChanges(versions.get(local),local,current):local;const tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify(next,null,2)+'\n');renameSync(tmp,path);versions.set(local,structuredClone(local));}
  function mutateBusinessStore(mutator){const data=readStore();const result=mutator(data);if(result&&typeof result.then==='function')throw Error('Business mutations must be synchronous');writeStore(data);return result;}
  return {readStore,writeStore,mutateBusinessStore};
}
