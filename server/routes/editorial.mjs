import {sameOrigin,fail} from './classifications.mjs';
export async function handleEditorial(req,res,url,c){
 const path=url.pathname;
 if(path==='/api/public/timeline'&&req.method==='GET'){const year=url.searchParams.get('year');let items=c.editorial.timeline();if(year){if(!/^\d{4}$/.test(year))throw fail('年份无效');items=items.filter(x=>x.eventDate.startsWith(year));}items.sort((a,b)=>b.eventDate.localeCompare(a.eventDate));c.sendJson(res,200,{items},{'cache-control':'no-store'});return true;}
 const match=/^\/api\/admin\/news-localizations(?:\/([^/]+)(?:\/(submit|approve|reject|publish|withdraw|preview|history))?)?$/.exec(path),options=path==='/api/admin/news-options';
 if(!match&&!options)return false;const user=c.requireOperator(req);const send=data=>{c.sendJson(res,200,data,{'cache-control':'no-store'});return true;};
 c.syncPublic();
 if(match?.[1]&&c.editorial.get(decodeURIComponent(match[1])).kind==='post')throw fail('社区帖子请使用社区管理入口',404);
 if(options&&req.method==='GET')return send({...c.options,relations:c.relationOptions?.()||{tasks:[],cases:[],articles:[]},translationAvailable:false});
 if(match&&req.method==='GET'){
  if(match[1]){const item=c.editorial.get(decodeURIComponent(match[1]));if(match[2]==='history')return send({items:c.editorial.history(item.id)});return send({item});}
  let items=c.editorial.list();const status=url.searchParams.get('status'),kind=url.searchParams.get('kind');if(status)items=items.filter(r=>r.status===status);if(kind)items=items.filter(r=>r.kind===kind);const page=Number(url.searchParams.get('page')||1);if(!Number.isSafeInteger(page)||page<1)throw fail('分页无效');return send({items:items.slice((page-1)*20,page*20),total:items.length,page,pageSize:20});
 }
 sameOrigin(req,url);const body=await c.readBody(req);if(!body||typeof body!=='object'||Array.isArray(body))throw fail('稿件格式无效');
 if(match&&req.method==='PUT'&&!match[2])return send({item:c.editorial.save(user,{id:match[1]&&decodeURIComponent(match[1]),expectedRevision:body.expectedRevision,expectedClassificationRevision:body.expectedClassificationRevision,patch:body.patch,kind:body.kind||'news'})});
 if(match&&req.method==='POST'&&match[2]&&!['history','preview'].includes(match[2]))return send({item:c.editorial.transition(user,decodeURIComponent(match[1]),match[2],body.expectedRevision)});
 throw fail('不支持的内容操作',405);
}
