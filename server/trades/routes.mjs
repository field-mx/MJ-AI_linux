import{createHash,randomUUID}from'node:crypto';import{mkdirSync,existsSync,writeFileSync,renameSync,createReadStream,unlinkSync}from'node:fs';import{join}from'node:path';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const extensions=new Set(['txt','md','csv','json','pdf','png','jpg','jpeg','webp','zip','docx','xlsx','pptx']);
export function createTradeRoutes({service,evidenceDir,payments}){
 mkdirSync(evidenceDir,{recursive:true,mode:0o700});
 return async function handleTrades(req,res,url,c){
  const path=url.pathname;if(!path.startsWith('/api/trades'))return false;if(!/^\/api\/trades(?:\/|$)/.test(path))return false;
  const send=(body,status=200)=>{c.sendJson(res,status,body,{'cache-control':'no-store'});return true;};
  if(path.startsWith('/api/trades/notifications/'))throw fail('支付机构尚未开通，不接收付款状态通知',503);
  let business=c.readStore(),user=c.requireAuth(req,business);
  const privileged=()=>{if(!user.isAdmin||user.isDemo||!user.emailVerifiedAt)throw fail('需要正式运营权限',403);};
  if(!['GET','HEAD'].includes(req.method)){
   let origin;try{origin=new URL(req.headers.origin).origin;}catch{throw fail('交易操作需要来自本站',403);}
   if(origin!==(process.env.PUBLIC_SITE_URL?new URL(process.env.PUBLIC_SITE_URL).origin:url.origin)||req.headers['sec-fetch-site']==='cross-site')throw fail('交易操作需要来自本站',403);
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw fail('请使用JSON提交交易操作',415);
   if(user.isDemo)throw fail('演示账号不能创建或推进真实交易，请使用自己的账号',403);
  }
  const body=async(limit)=>{const b=await c.readBody(req,limit);if(!b||typeof b!=='object'||Array.isArray(b))throw fail('交易请求格式无效');business=c.readStore();user=c.requireAuth(req,business);if(user.isDemo)throw fail('演示账号不能执行真实交易操作',403);return b;};
  const capability=()=>({payments:payments.status(),feeBps:0,reviewPolicy:'不自动验收放款，逾期进入人工提醒与协调。',singleStage:true});
  function context(roomId){const room=business.rooms.find(r=>r.id===roomId&&r.type!=='direct'&&[r.buyerId,r.sellerId].includes(user.id));if(!room)throw fail('任务会话不存在或无权访问',404);const task=business.demands.find(t=>t.id===room.demandId);if(!task)throw fail('关联任务不存在',404);const buyer=business.users.find(u=>u.id===room.buyerId),seller=business.users.find(u=>u.id===room.sellerId);return{roomId:room.id,taskId:task.id,buyerId:room.buyerId,sellerId:room.sellerId,buyerName:buyer?.name||'需求方',sellerName:seller?.name||'服务者',title:task.title,scope:task.description,quotedAmountCents:Math.round(Number(room.quotedAmount||task.budget)*100),participantsEligible:Boolean(buyer&&seller&&!buyer.isDemo&&!seller.isDemo&&buyer.email&&seller.email&&buyer.passwordHash&&seller.passwordHash)};}
  if(path==='/api/trades/config'&&req.method==='GET')return send(capability());
  if(path==='/api/trades/context'&&req.method==='GET'){const ctx=context(url.searchParams.get('roomId'));return send({context:ctx,item:service.forRoom(ctx.roomId),...capability()});}
  if(path==='/api/trades/admin'&&req.method==='GET'){privileged();return send({items:service.list(user),...capability()});}
  if(path==='/api/trades'&&req.method==='GET'){const items=service.list(user).filter(t=>[t.buyerId,t.sellerId].includes(user.id));return send({items,legacyItems:business.orders.filter(o=>[o.buyerId,o.sellerId].includes(user.id)).map(o=>({...o,legacy:true})),...capability()});}
  if(path==='/api/trades'&&req.method==='POST'){const b=await body(),ctx=context(b.roomId);if(!ctx.participantsEligible)throw fail('交易双方均需使用正式账号，演示会话不能创建合同',403);const item=service.create({actor:user,context:ctx,terms:b.terms});return send({item,...capability()},201);}
  const m=path.match(/^\/api\/trades\/([a-f0-9-]{36})(?:\/(terms|agree|cancel|payments|deliveries|acceptance|changes|refund|refund-withdraw|refund-review|dispute|resolve|files|events)(?:\/([\w-]{1,100}))?)?$/);if(!m)throw fail('交易接口不存在',404);
  const id=m[1],action=m[2],fileId=m[3];
  const item=service.get(id,user);
  if(!action&&req.method==='GET')return send({item,...capability()});
  if(action==='events'&&req.method==='GET')return send({items:service.events(id,user)});
  if(action==='files'&&fileId&&['GET','HEAD'].includes(req.method)){
   const file=service.file(id,fileId,user),storage=join(evidenceDir,file.storageName);if(!/^[a-f0-9]{64}\.blob$/.test(file.storageName)||!existsSync(storage))throw fail('交付文件暂不可用，请联系平台核实',404);
   res.writeHead(200,{'content-type':'application/octet-stream','content-length':file.size,'content-disposition':"attachment; filename=\"evidence\"; filename*=UTF-8''"+encodeURIComponent(file.name),'cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"sandbox; default-src 'none'"});if(req.method==='HEAD')res.end();else createReadStream(storage).pipe(res);return true;
  }
  if(action==='files'&&!fileId&&req.method==='POST'){
   const b=await body(12*1024*1024);if(typeof b.name!=='string'||b.name.length<1||b.name.length>160||/[\x00-\x1f\\/]/.test(b.name)||!extensions.has(b.name.split('.').at(-1).toLowerCase()))throw fail('支持文档、图片和ZIP文件，文件名需有效');
   if(typeof b.base64!=='string'||b.base64.length>Math.ceil(8*1024*1024*4/3)+4||! /^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))throw fail('文件无效或超过8MB');const bytes=Buffer.from(b.base64,'base64');if(!bytes.length||bytes.length>8*1024*1024||bytes.toString('base64')!==b.base64)throw fail('文件编码无效或超过8MB');
   const sha256=createHash('sha256').update(bytes).digest('hex'),storageName=sha256+'.blob',target=join(evidenceDir,storageName);
   const file={id:randomUUID(),name:b.name,size:bytes.length,sha256,storageName};service.registerFile(id,user,file,()=>{if(!existsSync(target)){const tmp=target+'.'+randomUUID()+'.tmp';try{writeFileSync(tmp,bytes,{mode:0o600});renameSync(tmp,target);}finally{if(existsSync(tmp))unlinkSync(tmp);}}});const{storageName:privateName,...visible}=file;return send({file:visible,item:service.get(id,user)},201);
  }
  if(req.method!=='POST'&&!(action==='terms'&&req.method==='PUT'))throw fail('不支持的交易操作',405);const b=await body();let updated;
  if(action==='agree')updated=service.agree(id,user,b);
  else if(action==='terms')updated=service.revise(id,user,b);
  else if(action==='cancel')updated=service.cancel(id,user,b);
  else if(action==='payments'){if(!payments.status().available)throw fail(payments.status().message,503);throw fail('当前支付产品尚未通过验证，暂不能发起付款',503);}
  else if(action==='deliveries')updated=service.deliver(id,user,b);
  else if(action==='changes')updated=service.requestChanges(id,user,b);
  else if(action==='acceptance')updated=service.accept(id,user,b);
  else if(action==='refund')updated=service.requestRefund(id,user,b);
  else if(action==='refund-withdraw')updated=service.withdrawRefund(id,user);
  else if(action==='refund-review')updated=service.reviewRefund(id,user,b);
  else if(action==='dispute')updated=service.dispute(id,user,b);
  else if(action==='resolve'){privileged();updated=service.resolveDispute(id,user,b);}
  else throw fail('交易接口不存在',404);
  return send({item:service.get(id,user),...capability()});
 };
}
