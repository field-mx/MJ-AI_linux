import {resolvePublicReference} from '../domain/public-references.mjs';
export async function handlePublicReferences(req,res,url,c){
 if(url.pathname!=='/api/public/references')return false;
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
 const send=(status,body,extra={})=>{c.sendJson(res,status,body,{...headers,...extra});return true;};
 if(req.method!=='GET')return send(405,{error:'仅支持核对公开资料。'},{allow:'GET'});
 try{
  if([...url.searchParams.keys()].some(k=>!['kind','id'].includes(k))||url.searchParams.getAll('kind').length!==1||url.searchParams.getAll('id').length!==1)throw Object.assign(Error('公开资料引用格式无效。'),{status:400});
  return send(200,{item:resolvePublicReference({kind:url.searchParams.get('kind'),id:url.searchParams.get('id')},c)});
 }catch(error){const status=[400,404].includes(error.status)?error.status:503;return send(status,{error:status===503?'公开资料暂时无法核对，请稍后重试。':error.message});}
}
