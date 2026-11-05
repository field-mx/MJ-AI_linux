import {sameOrigin,fail} from './classifications.mjs';
export async function handleComments(req,res,url,c){
 const path=url.pathname,publicList=path==='/api/public/comments',create=path==='/api/comments',mine=path==='/api/me/comments',single=/^\/api\/comments\/([^/]+)(\/reports)?$/.exec(path),admin=['/api/admin/comments','/api/admin/reports'].includes(path);
 if(!publicList&&!create&&!mine&&!single&&!admin)return false;
 const send=data=>{c.sendJson(res,200,data,{'cache-control':'no-store'});return true;};
 if(publicList){if(req.method!=='GET')throw fail('不支持的评论操作',405);if(url.searchParams.get('targetType')!=='content')throw fail('评论目标无效');return send(c.comments.list(url.searchParams.get('targetId'),{page:Number(url.searchParams.get('page')||1),limit:Number(url.searchParams.get('limit')||20)}));}
 const user=c.requireAuth(req,c.readStore());
 if(admin){c.requireOperator(req);if(req.method==='GET')return send(c.comments.queue());sameOrigin(req,url);if(req.method!=='POST')throw fail('不支持的管理操作',405);return send(c.comments.moderate(user,await c.readBody(req)));}
 if(mine&&req.method==='GET')return send({items:c.comments.mine(user)});
 sameOrigin(req,url);
 if(create&&req.method==='POST')return send({item:c.comments.create(user,await c.readBody(req))});
 if(single&&single[2]&&req.method==='POST')return send(c.comments.report(user,decodeURIComponent(single[1]),(await c.readBody(req)).reason));
 if(single&&!single[2]&&req.method==='DELETE')return send(c.comments.remove(user,decodeURIComponent(single[1])));
 throw fail('不支持的评论操作',405);
}
