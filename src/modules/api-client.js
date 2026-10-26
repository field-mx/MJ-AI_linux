export async function request(path,{signal,...options}={}){
 const res=await fetch(path,{credentials:'same-origin',...options,signal,headers:{'content-type':'application/json',...options.headers}});
 const payload=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(new Error(payload.error||'请求失败'),{status:res.status});return payload;
}
export function queryPath(path,query){const params=new URLSearchParams();for(const [k,v] of Object.entries(query||{}))if(v!==undefined&&v!==null&&v!=='')params.set(k,String(v));return path+'?'+params;}
