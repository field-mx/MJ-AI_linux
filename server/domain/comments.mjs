import {randomUUID,createHash} from 'node:crypto';
import {requireRealOperator} from '../security/production-policy.mjs';
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function createComments({store,resolveTarget,readUsers,now=()=>Date.now(),emit=()=>{}}){
 const active=(user,posting=false)=>{user=readUsers().find(u=>u.id===user?.id);if(!user||user.isDemo||user.disabledAt||!user.email)throw fail('请使用正常的正式账号参与讨论',403);const mute=store.get('commentMute',user.id);if(posting&&(mute?.until>now()||store.get('communityMute',user.id)?.until>now()))throw fail('评论权限暂时受限，请稍后再试',403);return user;};
 const target=id=>{const result=resolveTarget(id);if(!result)throw fail('内容不存在或已撤回',404);return result;};
 const dto=(row,users)=>({id:row.id,contentId:row.contentId,parentId:row.parentId||null,text:row.status==='visible'?row.text:'',status:row.status,authorId:row.authorId,authorName:users.find(u=>u.id===row.authorId)?.name||'用户',createdAt:row.createdAt,revision:row.revision});
 function list(contentId,{page=1,limit=20}={}){
  target(contentId);if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(limit)||limit<1||limit>50)throw fail('评论分页无效');
  const users=readUsers(),rows=store.comments(contentId).sort((a,b)=>a.at-b.at),visible=rows.filter(r=>r.status==='visible'),parents=new Set(visible.map(r=>r.parentId).filter(Boolean));
  const displayed=rows.filter(r=>r.status==='visible'||(['hidden','deleted'].includes(r.status)&&parents.has(r.id)));
  return {items:displayed.slice((page-1)*limit,page*limit).map(r=>dto(r,users)),total:displayed.length,visibleCount:visible.length,page,pageSize:limit};
 }
 function create(user,body){
  if(!body||typeof body!=='object'||Array.isArray(body))throw fail('评论格式无效');
  user=active(user,true);if(body.targetType!=='content'||typeof body.targetId!=='string')throw fail('评论目标无效');target(body.targetId);
  const text=typeof body.text==='string'?body.text.trim():'';if(!text||text.length>2000)throw fail('评论需为1—2000字');
  if(!/^[\w-]{8,100}$/.test(body.requestId||''))throw fail('评论请求标识无效');
  const fingerprint=createHash('sha256').update(JSON.stringify([body.targetId,body.parentId||null,text])).digest('hex'),requestKey=user.id+':'+body.requestId;
  const result=store.tx(()=>{
   const request=store.get('commentRequest',requestKey);if(request){if(request.fingerprint!==fingerprint)throw fail('重复标识的评论内容已改变',409);return store.comment(request.id);}
   const all=store.comments(),mine=all.filter(r=>r.authorId===user.id),age=now()-Date.parse(user.createdAt||''),newAccount=!Number.isFinite(age)||age<86400000,interval=newAccount?120000:30000;
   const hourly=mine.filter(r=>now()-r.at<3600000),daily=mine.filter(r=>now()-r.at<86400000),waits=[...mine.map(r=>r.at+interval-now()),...(hourly.length>=(newAccount?10:60)?[Math.min(...hourly.map(r=>r.at))+3600000-now()]:[]),...(newAccount&&daily.length>=20?[Math.min(...daily.map(r=>r.at))+86400000-now()]:[])];
   const retry=Math.max(0,...waits);if(retry>0)throw Object.assign(fail('评论过于频繁，请在 '+Math.ceil(retry/1000)+' 秒后重试',429),{retryAfterSeconds:Math.ceil(retry/1000)});
   let parent=null;if(body.parentId){parent=store.comment(body.parentId);if(!parent||parent.contentId!==body.targetId||parent.status!=='visible')throw fail('回复对象不可用',404);}
   const repeated=mine.filter(r=>now()-r.at<600000&&r.text===text&&r.contentId!==body.targetId).length>=2,links=(text.match(/https?:\/\//g)||[]).length;
   const row={id:'comment_'+randomUUID(),contentId:body.targetId,parentId:parent?(parent.parentId||parent.id):null,replyToId:parent?.id||null,authorId:user.id,text,status:repeated||links>3?'pending':'visible',at:now(),createdAt:new Date(now()).toISOString(),revision:1};
   store.saveComment(row);store.put('commentRequest',requestKey,{id:row.id,fingerprint});
   if(row.status==='visible'&&parent&&parent.authorId!==user.id){const id='notification_'+row.id;store.put('notification',id,{id,userId:parent.authorId,contentId:row.contentId,commentId:row.id,type:'reply',createdAt:row.createdAt,read:false});}
   return row;
  });emit('comment_created',result.id);return {...dto(result,readUsers()),text:result.text};
 }
 function remove(user,id){user=active(user);const current=store.comment(id);if(!current)throw fail('评论不存在',404);target(current.contentId);return store.tx(()=>{const row=store.comment(id);if(row.authorId!==user.id)throw fail('只能删除自己的评论',403);if(row.status==='deleted')return {id:row.id,status:'deleted'};const next={...row,text:'',status:'deleted',revision:row.revision+1};store.saveComment(next);
  for(const report of store.list('report').filter(r=>r.commentId===id&&r.status!=='resolved'))store.put('report',report.id,{...report,status:'resolved',resolution:'作者已删除评论',action:'author_delete',processedAt:new Date(now()).toISOString()});
  const auditId=randomUUID();store.put('audit',auditId,{id:auditId,type:'author_delete',commentId:id,operatorId:user.id,at:now()});return {id:next.id,status:next.status};});}
 function report(user,id,reason){user=active(user);if(typeof reason!=='string'||reason.trim().length<2||reason.length>500)throw fail('请填写举报理由');const row=store.comment(id);if(!row||row.status!=='visible')throw fail('评论不可举报',404);target(row.contentId);return store.tx(()=>{const key=user.id+':'+id;const old=store.get('report',key);if(old)return {id:old.id,status:old.status};const result={id:key,commentId:id,contentId:row.contentId,reporterId:user.id,reason:reason.trim(),status:'open',createdAt:new Date(now()).toISOString()};store.put('report',key,result);return {id:key,status:'open'};});}
 function moderate(operator,body){operator=active(operator);requireRealOperator(operator);if(body.action==='restore'){const row=store.comment(body.id);if(!row)throw fail('评论不存在',404);target(row.contentId);}return store.tx(()=>{
  const row=store.comment(body.id);if(!row)throw fail('评论不存在',404);if(row.authorId===operator.id)throw fail('不能处理自己评论的审核或举报',403);
  if(row.revision!==body.expectedRevision)throw fail('评论已变更，请刷新',409);if(typeof body.reason!=='string'||body.reason.trim().length<2||body.reason.length>500)throw fail('请填写处理理由');
  if(!['hide','restore','dismiss','mute'].includes(body.action))throw fail('不支持的处理');
  if(row.status==='deleted'&&['hide','restore'].includes(body.action))throw fail('作者已删除的评论不能重新公开',409);
  if(body.action==='restore'&&row.status==='deleted')throw fail('已被作者删除的评论不能恢复',409);
  if(body.action==='restore'&&row.replyToId){const parent=store.comment(row.replyToId),id='notification_'+row.id;if(parent&&parent.authorId!==row.authorId&&!store.get('notification',id))store.put('notification',id,{id,userId:parent.authorId,contentId:row.contentId,commentId:row.id,type:'reply',createdAt:row.createdAt,read:false});}
  store.saveComment({...row,status:body.action==='hide'?'hidden':body.action==='restore'?'visible':row.status,revision:row.revision+1});
  if(body.action==='mute'){const hours=Number(body.hours);if(!Number.isFinite(hours)||hours<1||hours>168)throw fail('禁言期限为1—168小时');store.put('commentMute',row.authorId,{until:now()+hours*3600000,operatorId:operator.id,reason:body.reason});}
  for(const report of store.list('report').filter(r=>r.commentId===row.id&&r.status!=='resolved'))store.put('report',report.id,{...report,status:'resolved',operatorId:operator.id,resolution:body.reason,action:body.action,processedAt:new Date(now()).toISOString()});
  const id=randomUUID();store.put('audit',id,{id,type:'comment_moderation',commentId:row.id,operatorId:operator.id,action:body.action,reason:body.reason,at:now()});return {ok:true};
 });}
 return {list,create,remove,report,moderate,mine:user=>store.comments().filter(r=>r.authorId===user.id&&resolveTarget(r.contentId)).map(r=>({...dto(r,readUsers()),text:r.text})),queue:()=>({comments:store.comments().filter(r=>r.status!=='deleted'),reports:store.list('report')})};
}
