import {directions,topics,contentTypes,validateClassification,autoClassification} from '../domain/content-taxonomy.mjs';
export const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function sameOrigin(req,url){
  let origin;try{origin=new URL(req.headers.origin).origin;}catch{throw fail('操作需要来自本站',403);}
  const expected=process.env.PUBLIC_SITE_URL?new URL(process.env.PUBLIC_SITE_URL).origin:url.origin;
  if(origin!==expected||req.headers['sec-fetch-site']==='cross-site')throw fail('操作需要来自本站',403);
  if(!String(req.headers['content-type']||'').startsWith('application/json'))throw fail('请使用 JSON 请求',415);
}
export async function handleClassifications(req,res,url,c){
  if(url.pathname==='/api/public/taxonomy'&&req.method==='GET'){c.sendJson(res,200,{directions,topics,contentTypes},{'cache-control':'no-store'});return true;}
  if(url.pathname!=='/api/admin/content-classifications')return false;
  const operator=c.requireOperator(req);
  const id=url.searchParams.get('id');
  if(req.method==='GET'){
    const raw=c.readRawContent();c.publicContent.news(raw);
    let items=raw.news.map(n=>{const identity=c.publications.alias('news',n.id),row=c.publications.get('classification',identity.contentId);return {id:n.id,contentId:identity.contentId,title:n.displayTitle,value:row?.value||autoClassification(n),revision:row?.revision||0};});
    if(id)items=items.filter(n=>n.id===id||n.contentId===id);
    c.sendJson(res,200,{items,...{directions,topics,contentTypes}},{'cache-control':'no-store'});return true;
  }
  if(req.method!=='PUT')throw fail('不支持的分类操作',405);
  sameOrigin(req,url);const body=await c.readBody(req);
  const result=c.publications.tx(()=>{
    if(!c.publications.resolve(body.contentId))throw fail('内容不存在',404);
    const old=c.publications.get('classification',body.contentId);
    if((old?.revision||0)!==body.expectedRevision)throw fail('分类已变更，请刷新',409);
    if(typeof body.reason!=='string'||body.reason.trim().length<2||body.reason.length>500)throw fail('请填写纠错理由');
    const row={id:body.contentId,value:body.clear===true?null:validateClassification(body.value),revision:(old?.revision||0)+1,updatedAt:new Date().toISOString(),operatorId:operator.id};
    c.publications.put('classification',body.contentId,row);
    const auditId=crypto.randomUUID();c.publications.put('audit',auditId,{id:auditId,action:'classify',...row,reason:body.reason});return row;
  });
  c.sendJson(res,200,{item:result},{'cache-control':'no-store'});return true;
}
