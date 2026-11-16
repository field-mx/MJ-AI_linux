import {isDirectLocalRequest} from './request-context.mjs';
const loopback=address=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address);
export function createCanonicalSitePolicy({siteUrl,enabled=false}={}){
 if(!enabled||!siteUrl)return()=>null;
 const canonical=new URL(siteUrl);
 if(canonical.protocol!=='https:'||canonical.username||canonical.password||canonical.pathname!=='/'||canonical.search||canonical.hash)throw Error('PUBLIC_SITE_URL must be the canonical HTTPS origin');
 return(req,url)=>{
  // Keep local-control authorization in its original handler, never in a redirect.
  if(url.pathname==='/server-control'||url.pathname==='/api/server'||url.pathname.startsWith('/api/server/'))return null;
  let host;
  try{host=new URL('https://'+(req.headers.host||''));}catch{}
  const plainHost=host?.hostname;
  if(isDirectLocalRequest(req)&&['localhost','127.0.0.1','[::1]'].includes(plainHost))return null;
  if(loopback(req.socket?.remoteAddress)&&req.headers['x-forwarded-proto']==='https'&&host?.origin===canonical.origin&&!host.username&&!host.password&&host.pathname==='/')return null;
  // Never resolve an untrusted URL against the destination: absolute-form requests
  // and leading // paths must not be able to change the redirect's host.
  const target=new URL(canonical.origin);target.pathname=url.pathname;target.search=url.search;
  return target.href;
 };
}
