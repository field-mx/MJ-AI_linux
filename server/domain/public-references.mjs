import {normalizePublicReference} from './public-reference-types.mjs';
import {publicCommunityPost} from './community.mjs';
import {publicApplications,resolveApplications} from './applications.mjs';
const fail=(message,status)=>{throw Object.assign(Error(message),{status});};
const missing=()=>fail('资料不存在或目前不可公开引用。',404);
const unavailable=()=>fail('公开资料暂时无法核对，请稍后重试。',503);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
function read(fn){try{const data=fn?.();if(!object(data)||data.readError)unavailable();return data;}catch(error){if(error.status===503)throw error;unavailable();}}
function find(data,key,id){if(!Array.isArray(data[key]))unavailable();const matches=data[key].filter(x=>object(x)&&x.id===id);if(matches.length>1)unavailable();return matches[0]||null;}
const hidden=row=>row.published===false||row.visibility!==undefined&&row.visibility!=='public'||row.private===true||['draft','withdrawn','private'].includes(row.status);
export function referenceArticleAvailable(row,now=Date.now()){
 if(!row||hidden(row)||row.published!==undefined&&typeof row.published!=='boolean')return false;
 if(row.publishedAt!=null){const value=row.publishedAt,ms=Date.parse(value),parts=typeof value==='string'&&/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(value);if(!parts||!Number.isFinite(ms)||ms>now+300000)return false;const day=new Date(0);day.setUTCFullYear(+parts[1],+parts[2]-1,+parts[3]);day.setUTCHours(0,0,0,0);if(day.toISOString().slice(0,10)!==value.slice(0,10))return false;}
 return true;
}
export function resolvePublicReference(input,{readContent,readStore,applicationConfig={cases:[],sources:[]},now=Date.now()}={}){
 const ref=normalizePublicReference(input,{allowPost:true});let row,title,route,archived=false,closed=false;
 if(ref.kind==='post'){
  const store=read(readStore);try{row=publicCommunityPost(store,ref.id).item;}catch(error){if(error.status===404)missing();unavailable();}title=row.title;route={view:'post',id:ref.id};
 }else if(ref.kind==='task'){
  const store=read(readStore);row=find(store,'demands',ref.id);if(!row||hidden(row)||!['matching','closed'].includes(row.status))missing();
  const owner=find(store,'users',row.buyerId);if(!owner||owner.isDemo||owner.disabledAt||typeof owner.name!=='string'||!owner.name.trim()||owner.name.length>80)missing();
  title=row.title;closed=row.status==='closed';route={view:'task',id:ref.id};
 }else{
  const content=read(readContent);
  if(ref.kind==='article'){row=find(content,'news',ref.id);if(!referenceArticleAvailable(row,now))missing();title=row.displayTitle;route={view:'article',id:ref.id};}
  if(ref.kind==='model'){row=find(content,'models',ref.id);if(!row||hidden(row))missing();title=row.displayName;archived=row.active===false;route={view:'model',id:ref.id};}
  if(ref.kind==='industry'){row=find(content,'industries',ref.id);if(!row||hidden(row))missing();title=row.name;route={view:'industry',id:ref.id};}
  if(ref.kind==='application'){
   const candidates=resolveApplications(content,applicationConfig).filter(x=>x.id===ref.id);if(candidates.length>1)unavailable();if(!candidates.length||hidden(candidates[0]))missing();
   try{row=publicApplications(content,applicationConfig,null,{id:ref.id}).items[0];}catch{unavailable();}if(!row)missing();
   if(!row.industryId||!find(content,'industries',row.industryId))unavailable();title=row.title;route={view:'industry',id:row.industryId,applicationId:ref.id};
  }
 }
 if(typeof title!=='string'||!title.trim()||title.length>2000)unavailable();
 return {...ref,title,route,archived,closed};
}
