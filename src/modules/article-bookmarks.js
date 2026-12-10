import {readLocal,writeLocal} from './client-storage.js';
import {queryPath,request} from './api-client.js';

const legacyKey=owner=>`mijie.articleFavorites.${owner}.v1`;
const legacyIds=owner=>{
  const saved=owner?readLocal(legacyKey(owner),[]):[];
  return Array.isArray(saved)?[...new Set(saved.filter(id=>typeof id==='string'&&id))]:[];
};
const forgetLegacy=(owner,id)=>writeLocal(legacyKey(owner),legacyIds(owner).filter(old=>old!==id));
export const articlePath=id=>`/api/me/news/${encodeURIComponent(id)}`;

async function writeArticleBookmark(user,id,selected,{legacy=false,signal}={}){
  signal?.throwIfAborted();
  const path=articlePath(id)+'/bookmark'+(legacy?'?legacy=1':'');
  const result=await request(path,{method:selected?'POST':'DELETE',signal});
  if(typeof result.bookmarked!=='boolean'||!Number.isSafeInteger(result.bookmarkCount)||result.bookmarkCount<0){
    throw new Error('资讯收藏读取失败');
  }
  signal?.throwIfAborted();
  // Both a completed import and a recorded cancellation retire the old entry.
  if(legacyIds(user.id).includes(id))forgetLegacy(user.id,id);
  return result;
}

export async function setArticleBookmark(user,id,selected,signal){
  await verifyBookmarkOwner(user,signal);
  return writeArticleBookmark(user,id,selected,{signal});
}

async function verifyBookmarkOwner(user,signal){
  const {user:current}=await request('/api/auth/me',{signal});
  signal?.throwIfAborted();
  if(current?.id!==user.id)throw Object.assign(new Error('登录账号已改变'),{status:401});
}

async function importLegacyBookmark(user,id,signal){
  if(!legacyIds(user.id).includes(id))return null;
  try{
    return await writeArticleBookmark(user,id,true,{legacy:true,signal});
  }catch(error){
    signal?.throwIfAborted();
    if(error.status!==404)throw error;
    forgetLegacy(user.id,id);
    return null;
  }
}

export async function loadArticleInteractions(id,user,signal,get=path=>request(path,{signal})){
  const data=await get(`/api/public/news/${encodeURIComponent(id)}/interactions`);
  signal?.throwIfAborted();
  if(!Array.isArray(data?.comments))throw new Error('资讯互动读取失败');
  if(!user||user.isDemo||!legacyIds(user.id).includes(id))return data;
  try{
    await verifyBookmarkOwner(user,signal);
    return {...data,...await importLegacyBookmark(user,id,signal)};
  }catch(error){
    signal?.throwIfAborted();
    if(error.name==='AbortError')throw error;
    return data;
  }
}

export async function listArticleBookmarks(user,{all=false,signal}={}){
  const local=legacyIds(user.id);
  if(user.isDemo)return {ids:local,total:local.length};
  let migrationPending=false;
  try{
    await verifyBookmarkOwner(user,signal);
    for(const id of local){
      try{await importLegacyBookmark(user,id,signal);}
      catch(error){
        signal?.throwIfAborted();
        if(error.name==='AbortError'||error.status===401)throw error;
        migrationPending=legacyIds(user.id).length>0;
        break;
      }
    }
    const get=page=>request(queryPath('/api/me/news/bookmarks',{page,limit:30}),{signal});
    const first=await get(1),ids=[...first.articleIds];
    if(all){
      for(let page=2;page<=Math.ceil(first.total/first.pageSize);page++){
        const result=await get(page);
        ids.push(...result.articleIds);
      }
    }
    signal?.throwIfAborted();
    return {ids:[...new Set(ids)],total:first.total,migrationPending};
  }catch(error){
    signal?.throwIfAborted();
    if(error.name==='AbortError')throw error;
    return {ids:[],total:0,migrationPending:legacyIds(user.id).length>0,readFailed:true};
  }
}
