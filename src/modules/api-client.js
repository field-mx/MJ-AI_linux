async function fetchPayload(path,{signal,...options}={}){
 const res=await fetch(path,{credentials:'same-origin',...options,signal,headers:{'content-type':'application/json',...options.headers}});
 const payload=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(new Error(payload.error||'请求失败'),{status:res.status});return payload;
}
export function queryPath(path,query){const params=new URLSearchParams();for(const [k,v] of Object.entries(query||{}))if(v!==undefined&&v!==null&&v!=='')params.set(k,String(v));return path+'?'+params;}

const entries=new Map(),pendingReads=new Map();
const lifetime=45000,staleWindow=15000;
let owner='';
export function setReadOwner(user){
 const next=user?String(user.id)+(user.isDemo?':demo':''):'';
 if(next!==owner){entries.clear();pendingReads.clear();owner=next;}
}
function family(path){
 const base=path.split('?')[0];
 const match=/^\/api\/public\/(community\/posts|news|rankings|applications|application-search|learn-capital|landscape|timeline|companies|works)$/.exec(base);
 if(!match){
  if(/^\/api\/public\/news\/(?!status$|refresh$)[^/]+$/.test(base))return 'news';
  if(/^\/api\/public\/community\/posts\/[^/]+\/discussion$/.test(base))return 'community/posts';
  if(base==='/api/public/works/leaderboard')return 'works';
  return '';
 }
 return match[1];
}
function invalidate(path){
 const groups=/\/(auth|profile|follows|users|admin)(?:[/?]|$)/.test(path)?null:
  /\/(community|posts|replies)(?:[/?]|$)/.test(path)?['community/posts']:
  /\/(news|articles)(?:[/?]|$)/.test(path)?['news','application-search']:
  /\/(works|applications|easywrite)(?:[/?]|$)/.test(path)?['works','applications','application-search']:
  /\/(rankings|models)(?:[/?]|$)/.test(path)?['rankings']:null;
 for(const map of [entries,pendingReads]){
  for(const [key,entry] of map)if(!groups||groups.includes(entry.group))map.delete(key);
 }
}
function readOnce(path,group,authorOnly){
 const pending=pendingReads.get(path);
 if(pending)return pending.promise;
 const slot={group};
 // A departed view may share the same read with a newly opened view.
 slot.promise=fetchPayload(path,{signal:AbortSignal.timeout(12000)}).then(value=>{
  const data=authorOnly?{author:value.author}:value;
  if(pendingReads.get(path)===slot){
   entries.delete(path);
   entries.set(path,{group,data,time:Date.now()});
   if(entries.size>50)entries.delete(entries.keys().next().value);
  }
  return data;
 }).finally(()=>{if(pendingReads.get(path)===slot)pendingReads.delete(path);});
 pendingReads.set(path,slot);
 return slot.promise;
}
export async function request(path,{signal,publicAuthorOnly=false,...options}={}){
 if((options.method||'GET').toUpperCase()!=='GET'){
  try{return await fetchPayload(path,{signal,...options});}
  finally{invalidate(path);}
 }
 const authorOnly=publicAuthorOnly&&path==='/api/easywrite';
 const group=authorOnly?'works':family(path);
 if(!group||options.headers||options.credentials||options.cache==='no-store')return fetchPayload(path,{signal,...options});
 if(options.cache==='reload'){entries.delete(path);pendingReads.delete(path);}
 signal?.throwIfAborted?.();
 const hit=entries.get(path),age=hit?Date.now()-hit.time:Infinity;
 if(age<lifetime+staleWindow){
  entries.delete(path);entries.set(path,hit);
  if(age>=lifetime)void readOnce(path,group,authorOnly).catch(()=>{});
  return structuredClone(hit.data);
 }
 const currentOwner=owner;
 const data=await readOnce(path,group,authorOnly);
 if(currentOwner!==owner)throw new DOMException('Account changed','AbortError');
 signal?.throwIfAborted?.();
 return structuredClone(data);
}
