import {readFileSync,writeFileSync,renameSync} from 'node:fs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const key=x=>x&&typeof x==='object'?(x.id??x.userId):undefined;
const reactionKey=target=>row=>typeof row?.[target]==='string'&&typeof row.userId==='string'
  ?JSON.stringify([row[target],row.userId]):undefined;
const articleUserKey=reactionKey('articleId');
const articleCollectionKeys=new Map([
  ['articleLikes',articleUserKey],
  ['articleBookmarks',articleUserKey],
  ['articleBookmarkRemovals',articleUserKey],
  ['articleComments',row=>row?.id],
  ['articleCommentLikes',reactionKey('commentId')]
]);

function articleRowsByKey(rows,rowKey){
  const output=new Map();
  for(const row of rows){
    const id=rowKey(row);
    if(id===undefined)return null;
    if(!output.has(id))output.set(id,row);
  }
  return output;
}

function mergeArticleRows(base,local,current,rowKey,preferExplicit){
  if(![base,local,current].every(value=>value===undefined||Array.isArray(value)))return null;
  const old=articleRowsByKey(base??[],rowKey);
  const next=articleRowsByKey(local??[],rowKey);
  const merged=articleRowsByKey(current??[],rowKey);
  if(!old||!next||!merged)return null;
  for(const [id,row] of merged){
    if(!old.has(id))continue;
    if(!next.has(id))merged.delete(id);
    else merged.set(id,mergeValue(old.get(id),next.get(id),row));
  }
  for(const [id,row] of next){
    if(old.has(id))continue;
    if(!merged.has(id)||preferExplicit&&merged.get(id).legacy===true&&row.legacy!==true)merged.set(id,row);
  }
  return [...merged.values()];
}

export function mergeSnapshotChanges(base,local,current){
  const result=mergeValue(base,local,current,true);
  if(Array.isArray(result?.articleBookmarkRemovals)&&result.articleBookmarkRemovals.length&&Array.isArray(result.articleBookmarks)){
    const removed=new Set(result.articleBookmarkRemovals.map(articleUserKey));
    // A stale import may have started before the account's explicit removal was saved.
    result.articleBookmarks=result.articleBookmarks.filter(row=>row?.legacy!==true||!removed.has(articleUserKey(row)));
  }
  return result;
}

function mergeValue(base,local,current,isStore=false){
  if(equal(base,local))return structuredClone(current);
  if(Array.isArray(base)&&Array.isArray(local)&&Array.isArray(current)&&[...base,...local,...current].every(x=>key(x)!==undefined)){
    const old=new Map(base.map(x=>[key(x),x])),next=new Map(local.map(x=>[key(x),x]));
    const result=current.filter(x=>!old.has(key(x))||next.has(key(x))).map(x=>next.has(key(x))&&old.has(key(x))?mergeValue(old.get(key(x)),next.get(key(x)),x):x);
    for(const item of local)if(!old.has(key(item))&&!result.some(x=>key(x)===key(item)))result.push(item);
    return result;
  }
  if(base&&local&&current&&!Array.isArray(local)&&typeof base==='object'&&typeof local==='object'&&typeof current==='object'){
    const result=structuredClone(current);
    for(const k of Object.keys(base))if(!(k in local))delete result[k];
    for(const k of Object.keys(local)){
      if(equal(base[k],local[k]))continue;
      const rowKey=isStore&&articleCollectionKeys.get(k);
      // A snapshot read before any article interaction may lack these collections.
      const articleRows=rowKey&&mergeArticleRows(base[k],local[k],current[k],rowKey,k==='articleBookmarks');
      result[k]=articleRows||(k in base&&k in current?mergeValue(base[k],local[k],current[k]):structuredClone(local[k]));
    }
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
