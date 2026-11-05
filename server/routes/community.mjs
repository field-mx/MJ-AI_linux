import {sameOrigin,fail} from './classifications.mjs';
export async function handleCommunity(req,res,url,c){
 const path=url.pathname,p=url.searchParams,pub=/^\/api\/public\/posts(?:\/([^/]+))?$/.exec(path),mine=/^\/api\/me\/posts(?:\/([^/]+)(?:\/(submit|withdraw))?)?$/.exec(path),admin=/^\/api\/admin\/posts(?:\/([^/]+))?$/.exec(path),report=/^\/api\/posts\/([^/]+)\/reports$/.exec(path),invite=path==='/api/admin/community-invitations',notifications=path==='/api/me/notifications';
 if(!pub&&!mine&&!admin&&!report&&!invite&&!notifications)return false;
 const send=data=>{c.sendJson(res,200,data,{'cache-control':'no-store'});return true;};
 if(pub){if(req.method!=='GET')throw fail('不支持的公开操作',405);if(pub[1]){const item=c.community.publicPost(decodeURIComponent(pub[1]));if(!item)throw fail('帖子不存在或已撤回',404);return send({item});}return send(c.community.publicList(Object.fromEntries(p)));}
 const user=c.requireAuth(req,c.readStore());
 if(req.method==='GET'){if(mine)return send(mine[1]?{item:c.community.own(user,decodeURIComponent(mine[1]))}:c.community.mine(user));if(admin)return send(c.community.queue(user));if(invite)return send(c.community.invitations(user));if(notifications)return send(c.notifications.list(user,{page:Number(p.get('page')||1)}));throw fail('不支持的操作',405);}
 sameOrigin(req,url);const body=await c.readBody(req);if(!body||typeof body!=='object'||Array.isArray(body))throw fail('请求格式无效');
 if(mine&&req.method==='PUT'&&!mine[2])return send({item:c.community.save(user,{id:mine[1]&&decodeURIComponent(mine[1]),expectedRevision:body.expectedRevision,expectedClassificationRevision:body.expectedClassificationRevision,patch:body.patch})});
 if(mine&&req.method==='POST'&&mine[2])return send({item:c.community.authorAction(user,decodeURIComponent(mine[1]),mine[2],body.expectedRevision)});
 if(admin&&admin[1]&&req.method==='POST')return send({item:c.community.adminAction(user,decodeURIComponent(admin[1]),body)});
 if(invite&&req.method==='POST')return send({item:c.community.invite(user,body)});
 if(report&&req.method==='POST')return send(c.community.report(user,decodeURIComponent(report[1]),body.reason));
 if(notifications&&req.method==='POST')return send(c.notifications.mark(user,body.ids));
 throw fail('不支持的社区操作',405);
}
