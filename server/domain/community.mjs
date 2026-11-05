import {randomUUID,createHash} from 'node:crypto';import {requireRealOperator} from '../security/production-policy.mjs';import {relevance} from './content-discovery.mjs';import {directions} from './content-taxonomy.mjs';
const fail=(text,status=400)=>Object.assign(Error(text),{status});
export function postEligible(store,user,now=Date.now()){
 if(!user?.email||user.isDemo||user.disabledAt)return false;const invitation=store.get('communityInvitation',user.id),mute=store.get('communityMute',user.id);
 return Boolean(invitation&&!invitation.revokedAt&&invitation.expiresAt>now&&!(mute?.until>now));
}
export function settlePostReports(store,row,action,user,now=Date.now()){
 if(action!=='withdraw')return;for(const report of store.list('postReport').filter(r=>r.contentId===row.id&&r.status!=='resolved'))store.put('postReport',report.id,{...report,status:'resolved',resolution:row.authorId===user.id?'作者已撤回':row.moderationReason||'运营已撤回',processedBy:user.id,processedAt:new Date(now).toISOString()});
}
export function createCommunity({store,publication,readUsers,resolveDiscussion,emit=()=>{},now=()=>Date.now()}){
 const member=user=>{const u=readUsers().find(u=>u.id===user?.id);if(!u?.email||u.isDemo||u.disabledAt)throw fail('需要正常的正式账号',403);return u;};
 const operator=user=>requireRealOperator(member(user));
 function publicPost(id){
  const ident=store.resolve(id)||store.alias('post',id);if(ident?.entityKind!=='post')return null;
  const row=store.get('editorial',ident.contentId),state=store.get('publication',ident.contentId),author=readUsers().find(u=>u.id===row?.authorId);
  if(!row||state?.status!=='published'||!state.publishedBody||!author?.email||author.isDemo||author.disabledAt)return null;
  let context=null;if(state.publishedBody.discussionContext){try{context=resolveDiscussion(state.publishedBody.discussionContext);}catch{}}
  return {...state.publishedBody,id:row.id,contentId:row.id,contentType:'post',authorId:row.authorId,discussionContext:context};
 }
 function publicItems(q={}){
  if(String(q.q||'').length>200||q.postType&&!['experience','work','question'].includes(q.postType)||q.direction&&q.direction!=='unclassified'&&!directions.some(d=>d.id===q.direction))throw fail('帖子筛选无效');
  return store.list('editorial').filter(r=>r.kind==='post').map(r=>publicPost(r.id)).filter(p=>p&&(!q.postType||p.postType===q.postType)&&(!q.direction||(q.direction==='unclassified'?!p.applicationDirections?.length:p.applicationDirections?.includes(q.direction)))&&relevance(p,q.q)>=0).sort((a,b)=>(q.q?relevance(b,q.q)-relevance(a,q.q):0)||String(b.publishedAt).localeCompare(String(a.publishedAt)));
 }
 function publicList(q={}){let items=publicItems(q);if(q.contextKind||q.contextId){const context=resolveDiscussion({kind:q.contextKind,id:q.contextId});items=items.filter(p=>p.discussionContext?.kind===context.kind&&p.discussionContext?.id===context.id);}const page=Number(q.page||1);if(!Number.isSafeInteger(page)||page<1)throw fail('分页无效');return {items:items.slice((page-1)*20,page*20),total:items.length,page,pageSize:20};}
 function own(user,id){user=member(user);const row=publication.get(id);if(row.kind!=='post'||row.authorId!==user.id)throw fail('帖子不存在或无权访问',404);return row;}
 function save(user,{id,expectedRevision,expectedClassificationRevision,patch}={}){
  user=member(user);if(!patch||typeof patch!=='object'||Array.isArray(patch))throw fail('帖子格式无效');const old=id?own(user,id):null;
  if(!old){const mine=store.list('editorial').filter(r=>r.kind==='post'&&r.authorId===user.id);if(mine.filter(r=>now()-Date.parse(r.createdAt)<3600000).length>=5)throw fail('新建帖子过于频繁，请稍后再试',429);}
  const text=patch.bodyText??old?.workingBody.bodyText??'';if(typeof text!=='string')throw fail('正文格式无效');
  return publication.savePost(user,{id,expectedRevision,expectedClassificationRevision,patch:{...patch,bodyText:text,summary:text.slice(0,240),contentType:'news',topic:null,authorName:user.name||'社区成员',postType:patch.postType||old?.workingBody.postType||'experience'}});
 }
 function authorAction(user,id,action,revision){user=member(user);own(user,id);return publication.transitionPost(user,id,action,revision);}
 function invitations(user){operator(user);return {items:store.list('communityInvitation'),users:readUsers().filter(u=>u.email&&!u.isDemo&&!u.disabledAt).map(({id,name,email})=>({id,name,email}))};}
 function invite(user,body){
  user=operator(user);if(!body||typeof body!=='object')throw fail('邀请格式无效');const target=readUsers().find(u=>u.id===body.userId);if(!target?.email||target.isDemo||target.disabledAt||target.id===user.id)throw fail('请选择另一正常正式账号',403);
  if(typeof body.reason!=='string'||body.reason.trim().length<2||body.reason.length>500)throw fail('请填写操作理由');
  return store.tx(()=>{const old=store.get('communityInvitation',target.id);if((old?.revision||0)!==body.expectedRevision)throw fail('邀请已变更，请刷新',409);
   let row;if(body.action==='revoke'){if(!old)throw fail('邀请不存在',404);row={...old,revokedAt:now()};}else if(body.action==='grant'){const expiresAt=Date.parse(body.expiresAt);if(!Number.isFinite(expiresAt)||expiresAt<=now()||expiresAt>now()+366*86400000)throw fail('邀请有效期应在未来一年内');row={id:target.id,userId:target.id,grantedAt:now(),expiresAt,revokedAt:null};}else throw fail('邀请操作无效');
   Object.assign(row,{revision:(old?.revision||0)+1,operatorId:user.id,reason:body.reason,updatedAt:new Date(now()).toISOString()});store.put('communityInvitation',target.id,row);const id=randomUUID();store.put('audit',id,{...row,id,type:'community_invitation'});return row;
  });
 }
 function report(user,id,reason){user=member(user);const post=publicPost(id);if(!post)throw fail('帖子不存在或已撤回',404);id=post.contentId;if(typeof reason!=='string'||reason.trim().length<2||reason.length>500)throw fail('请填写举报理由');const key=user.id+':'+id;return store.tx(()=>{const old=store.get('postReport',key);if(old)return {id:key,status:old.status};store.put('postReport',key,{id:key,contentId:id,userId:user.id,reason:reason.trim(),status:'open',createdAt:new Date(now()).toISOString()});return {id:key,status:'open'};});}
 function adminAction(user,id,body){
  user=operator(user);const row=publication.get(id);if(row.kind!=='post')throw fail('帖子不存在',404);id=row.id;if(row.authorId===user.id)throw fail('本人帖子需另一运营审核或裁决举报；可在本人投稿页撤回',403);
  if(['approve','reject','publish','withdraw'].includes(body.action)){const result=publication.moderatePost(user,id,body.action,body.expectedRevision,body.reason);if(body.action==='publish')emit('post_published',id);return result;}
  if(!['dismiss-report','mute-author'].includes(body.action)||typeof body.reason!=='string'||body.reason.trim().length<2||body.reason.length>500)throw fail('请填写有效的处理方式及理由');
  const key=user.id+':'+(body.requestId||createHash('sha256').update(JSON.stringify([id,body.action,body.reason,body.hours,body.expectedRevision])).digest('hex'));
  return store.tx(()=>{const previous=store.get('communityAction',key);if(previous)return previous;if(row.revision!==body.expectedRevision)throw fail('帖子已变更，请刷新',409);
   if(body.action==='mute-author'){const hours=Number(body.hours);if(!Number.isFinite(hours)||hours<1||hours>168)throw fail('社区禁言为1—168小时');store.put('communityMute',row.authorId,{until:now()+hours*3600000,operatorId:user.id,reason:body.reason});}
   for(const r of store.list('postReport').filter(r=>r.contentId===id&&r.status!=='resolved'))store.put('postReport',r.id,{...r,status:'resolved',resolution:body.reason,processedBy:user.id,processedAt:new Date(now()).toISOString()});
   const auditId=randomUUID();store.put('audit',auditId,{id:auditId,type:'community_moderation',contentId:id,operatorId:user.id,action:body.action,reason:body.reason,at:now()});const result={ok:true};store.put('communityAction',key,result);return result;
  });
 }
 return {publicPost,publicItems,publicList,own,save,authorAction,invitations,invite,report,adminAction,mine:user=>{user=member(user);return {items:store.list('editorial').filter(r=>r.kind==='post'&&r.authorId===user.id).map(r=>publication.get(r.id)),canPost:postEligible(store,user,now())};},queue:user=>{operator(user);return {items:store.list('editorial').filter(r=>r.kind==='post'),reports:store.list('postReport')};}};
}
