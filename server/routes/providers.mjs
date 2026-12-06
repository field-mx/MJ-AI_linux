import {toPublicProvider,toPublicCase,saveProviderProfile,savePublicCase,publishPublicCase} from '../domain/provider-public.mjs';
import {toPublicLegacyCase} from '../domain/creator-profile.mjs';
import {createTaskRoom} from '../domain/task-room.mjs';
import {invalid} from '../domain/task-category.mjs';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';

export async function handleProviders(req,res,url,c){
 const path=url.pathname;
 const pub=/^\/api\/public\/(providers|cases)(\/[^/]+)?$/.exec(path);
 const mine=path==='/api/me/provider-profile';
 const invite=path==='/api/me/provider-invitations';
 const admin=/^\/api\/admin\/public-cases(?:\/([^/]+)(?:\/(publish|withdraw))?)?$/.exec(path);
 if(!pub&&!mine&&!invite&&!admin)return false;
 const store=c.readStore(),now=new Date().toISOString();
 const send=(x,status=200)=>{c.sendJson(res,status,x,{'cache-control':'no-store'});return true;};
 if(pub&&req.method==='GET'){
  const source=pub[1]==='providers'?store.providerPublicProfiles||[]:store.publicCases||[];
  const map=pub[1]==='providers'?toPublicProvider:toPublicCase;
  let items=source.map(r=>map(r,store)).filter(Boolean);
  if(pub[2]){
   const targetId=decodePathParam(pub[2].slice(1),'资料编号无效');
   const item=items.find(r=>r.id===targetId)||(pub[1]==='cases'?(store.cases||[]).map(r=>toPublicLegacyCase(r,store)).find(r=>r&&r.id===targetId):null);
   if(!item)throw invalid('资料未公开或已撤回',404);
   return send({item});
  }
  const q=(url.searchParams.get('q')||'').toLowerCase();
  if(q)items=items.filter(r=>JSON.stringify(r).toLowerCase().includes(q));
  return send({items,total:items.length});
 }
 const user=c.requireAuth(req,store);
 if(mine&&req.method==='GET')return send({item:(store.providerPublicProfiles||[]).find(p=>p.ownerId===user.id)||null});
 if(mine&&req.method==='PUT'){
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true,message:'资料更新需要来自本站'});
  const body=await c.readBody(req);
  return send({item:c.mutateBusinessStore(fresh=>saveProviderProfile(fresh,user.id,body,now))});
 }
 if(invite&&req.method==='POST'){
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true,message:'发起邀请需要来自本站'});
  const body=await c.readBody(req);
  const room=c.mutateBusinessStore(fresh=>{
   const p=(fresh.providerPublicProfiles||[]).find(p=>p.id===body.providerProfileId);
   if(!toPublicProvider(p,fresh))throw invalid('服务者已撤回公开或不存在',404);
   return createTaskRoom(fresh,{buyerId:user.id,sellerId:p.ownerId,demandId:body.demandId,chatMode:body.chatMode||'standard'},now);
  });
  return send({room},201);
 }
 if(admin){
  c.requireOperator(req);
  if(req.method==='GET'){return send({items:store.publicCases||[]});}
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true,message:'案例管理操作需要来自本站'});
  const caseId=admin[1]?decodePathParam(admin[1],'案例编号无效'):undefined;
  const body=await c.readBody(req);
  const item=c.mutateBusinessStore(fresh=>{
   const params={operatorId:user.id,id:caseId,expectedRevision:body.expectedRevision};
   if(admin[2])return publishPublicCase(fresh,{...params,published:admin[2]==='publish'},now);
   const patch=body.patch||{};
   for(const id of patch.modelIds||[])if(!c.readContent().models.some(m=>m.id===id))throw invalid('案例模型不存在');
   for(const id of patch.mediaAssetIds||[])if(!c.readContent().mediaAssets?.some(m=>m.id===id))throw invalid('案例媒体不存在');
   return savePublicCase(fresh,{...params,patch},now);
  });
  return send({item});
 }
 throw invalid('不支持的资料操作',405);
}
