import {sameOrigin,fail} from './classifications.mjs';
export async function handleEvents(req,res,url,c){
 if(url.pathname==='/api/events'&&req.method==='POST'){sameOrigin(req,url);const body=await c.readBody(req);const item=c.events.record(body);c.sendJson(res,202,{accepted:true,id:item.id},{'cache-control':'no-store'});return true;}
 if(url.pathname==='/api/admin/metrics'&&req.method==='GET'){c.requireOperator(req);c.sendJson(res,200,c.events.metrics(),{'cache-control':'no-store'});return true;}
 return false;
}
