import {randomUUID} from 'node:crypto';
import {invalid} from './task-category.mjs';
import {isActiveCreator,findCreator,creatorProfile} from './creator-profile.mjs';
import {communityAvatarUrl} from './community.mjs';
import {normalizeWorkCodeQuery} from './works.mjs';

function cleanField(value,max,name,{required=false}={}){
 if(value===undefined||value===null){
  if(required)throw invalid(name+'不能为空');
  return '';
 }
 if(typeof value!=='string'||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))throw invalid(name+'格式无效');
 const trimmed=value.trim();
 if(required&&!trimmed)throw invalid(name+'不能为空');
 if(trimmed.length>max)throw invalid(`${name}不能超过 ${max} 字`);
 return trimmed;
}

function publicActor(store,userId){
 const user=(store.users||[]).find(u=>u.id===userId);
 if(!user)return {id:userId,name:'平台成员',avatarUrl:null,headline:''};
 const profile=creatorProfile(store,user);
 return {id:user.id,name:String(user.name||'平台成员').slice(0,80),avatarUrl:communityAvatarUrl(user),headline:profile.headline||''};
}

function enrichDirectRequest(store,dr){
 return {
  ...structuredClone(dr),
  requester:publicActor(store,dr.requesterId),
  targetUser:publicActor(store,dr.targetUserId)
 };
}

function pushNotification(store,recipientId,actorId,requestId,type,message,now){
 store.directRequestNotifications??=[];
 store.directRequestNotifications.unshift({
  id:'drn_'+randomUUID(),
  type,
  recipientId,
  actorId,
  requestId,
  message:String(message||'').slice(0,200),
  createdAt:now,
  readAt:null
 });
}

function normalizePublicDeadline(raw){
 const s=String(raw||'').trim();
 if(['今天','3 天内','一周内','一个月内'].includes(s))return s;
 if(s==='1周内'||s==='7天内'||s==='7 天内')return '一周内';
 if(s==='3天内')return '3 天内';
 if(s==='1个月内'||s==='30天内')return '一个月内';
 return '一周内';
}

export function createDirectRequest(store,requesterId,input,now=new Date().toISOString()){
 const requester=(store.users||[]).find(u=>u.id===requesterId);
 if(!isActiveCreator(requester))throw invalid('当前账号不能发起定向求助',403);
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('定向求助数据格式无效');
 const targetUserId=typeof input.targetUserId==='string'?input.targetUserId.trim():'';
 if(!targetUserId||targetUserId.length>100)throw invalid('请选择目标作者');
 if(targetUserId===requesterId)throw invalid('不能给自己发送定向求助',400);
 const target=findCreator(store,targetUserId);
 if(!target)throw invalid('目标作者不存在或已停用',404);
 if(target.id===requesterId)throw invalid('不能给自己发送定向求助',400);

 const title=cleanField(input.title,80,'需求标题',{required:true});
 const description=cleanField(input.description,3000,'具体需求说明',{required:true});
 const budget=Number(input.budget);
 if(!Number.isFinite(budget)||budget<1||budget>1e6||Math.abs(budget*100-Math.round(budget*100))>1e-6){
  throw invalid('预算须为 1—1,000,000 元，最多两位小数');
 }
 const deadline=cleanField(input.deadline,40,'期望交付时间',{required:true});

 let workId=null,workCode=null;
 const rawCode=typeof input.workCode==='string'?input.workCode.trim():'';
 const rawWorkId=typeof input.workId==='string'?input.workId.trim():'';
 if(rawCode){
  const normalized=normalizeWorkCodeQuery(rawCode);
  const work=(store.creatorWorks||[]).find(w=>w.status==='published'&&!w.deletedAt&&(normalized?w.workCode===normalized:w.id===rawCode));
  if(!work)throw invalid('关联作品不存在或未公开',404);
  workId=work.id;
  workCode=work.workCode||null;
 }else if(rawWorkId){
  const work=(store.creatorWorks||[]).find(w=>w.status==='published'&&!w.deletedAt&&w.id===rawWorkId);
  if(!work)throw invalid('关联作品不存在或未公开',404);
  workId=work.id;
  workCode=work.workCode||null;
 }

 const record={
  id:'dr_'+randomUUID(),
  visibility:'direct',
  requesterId:requester.id,
  targetUserId:target.id,
  workId,
  workCode,
  title,
  description,
  budget:Math.round(budget*100)/100,
  deadline,
  status:'pending',
  responseNote:'',
  roomId:null,
  publicDemandId:null,
  publicCaseConsent:{requester:false,target:false},
  publishedCaseId:null,
  createdAt:now,
  updatedAt:now
 };
 store.directRequests??=[];
 store.directRequests.unshift(record);
 pushNotification(store,target.id,requester.id,record.id,'direct_request',`${requester.name||'平台成员'} 向你发起了定向求助：${title}`,now);
 return enrichDirectRequest(store,record);
}

export function listDirectRequests(store,userId,{box='all'}={}){
 const user=(store.users||[]).find(u=>u.id===userId);
 if(!isActiveCreator(user))throw invalid('当前账号不能访问定向求助',403);
 if(!['all','sent','received'].includes(box))throw invalid('求助箱参数无效');
 const all=(store.directRequests||[]).filter(r=>r.requesterId===userId||r.targetUserId===userId);
 const sentCount=all.filter(r=>r.requesterId===userId).length;
 const receivedRows=all.filter(r=>r.targetUserId===userId);
 const pendingReceived=receivedRows.filter(r=>r.status==='pending').length;
 const filtered=(box==='sent'?all.filter(r=>r.requesterId===userId):box==='received'?receivedRows:all)
  .slice()
  .sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||''));
 return {
  items:filtered.map(r=>enrichDirectRequest(store,r)),
  counts:{sent:sentCount,received:receivedRows.length,pendingReceived}
 };
}

export function getDirectRequest(store,userId,requestId){
 const dr=(store.directRequests||[]).find(r=>r.id===requestId);
 if(!dr)throw invalid('定向求助不存在',404);
 if(dr.requesterId!==userId&&dr.targetUserId!==userId)throw invalid('无权查看该定向求助',403);
 return enrichDirectRequest(store,dr);
}

export function respondDirectRequest(store,targetUserId,requestId,input,now=new Date().toISOString()){
 const dr=(store.directRequests||[]).find(r=>r.id===requestId);
 if(!dr)throw invalid('定向求助不存在',404);
 if(dr.targetUserId!==targetUserId)throw invalid('仅目标作者可回应该定向求助',403);
 if(dr.status!=='pending')throw invalid('该定向求助已处理，无法重复回应',409);
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('回应参数无效');
 const action=input.action;
 if(!['accept','decline','suggest_public'].includes(action))throw invalid('回应操作必须为 accept、decline 或 suggest_public');
 const note=cleanField(input.note??input.responseNote??'',500,'回复说明');

 let room=null;
 if(action==='accept'){
  dr.status='accepted';
  dr.responseNote=note;
  dr.updatedAt=now;
  const directKey=[dr.requesterId,dr.targetUserId].sort().join(':');
  store.rooms??=[];
  room=store.rooms.find(r=>r.kind==='direct_dm'&&r.directKey===directKey&&
   [r.buyerId,r.sellerId].includes(dr.requesterId)&&[r.buyerId,r.sellerId].includes(dr.targetUserId))||null;
  if(!room){
   room={id:randomUUID(),kind:'direct_dm',directKey,type:'direct',chatMode:'standard',demandId:null,
    buyerId:dr.requesterId,sellerId:dr.targetUserId,status:'chatting',createdAt:now};
   store.rooms.unshift(room);
  }
  dr.roomId=room.id;
  const cardText=`【定向求助已接受】${dr.title}${dr.workCode?`（参考作品：${dr.workCode}）`:''} · 预算 ¥${dr.budget} · 期望交付：${dr.deadline}${note?`\n作者回复：${note}`:''}`;
  store.messages??=[];
  store.messages.push({id:randomUUID(),roomId:room.id,senderId:targetUserId,mode:'standard',kind:'text',text:cardText,createdAt:now});
  pushNotification(store,dr.requesterId,targetUserId,dr.id,'direct_request_response',`作者已接受你的定向求助「${dr.title}」，可进入 1v1 沟通`,now);
 }else if(action==='decline'){
  dr.status='declined';
  dr.responseNote=note;
  dr.updatedAt=now;
  pushNotification(store,dr.requesterId,targetUserId,dr.id,'direct_request_response',`作者婉拒了你的定向求助「${dr.title}」`,now);
 }else{
  dr.status='suggest_public';
  dr.responseNote=note;
  dr.updatedAt=now;
  pushNotification(store,dr.requesterId,targetUserId,dr.id,'direct_request_response',`作者建议将「${dr.title}」转到公开任务广场招募`,now);
 }
 return {request:enrichDirectRequest(store,dr),room:room?structuredClone(room):null};
}

export function convertDirectRequestToPublic(store,requesterId,requestId,now=new Date().toISOString()){
 const dr=(store.directRequests||[]).find(r=>r.id===requestId);
 if(!dr)throw invalid('定向求助不存在',404);
 if(dr.requesterId!==requesterId)throw invalid('仅发单人可将定向求助转为公开任务',403);
 if(!['pending','declined','suggest_public'].includes(dr.status))throw invalid('当前状态不能转为公开任务',409);

 const demand={
  id:randomUUID(),
  buyerId:dr.requesterId,
  category:'project',
  lane:'expert',
  title:dr.title.slice(0,80),
  description:dr.description.slice(0,2000),
  budget:dr.budget,
  deadline:normalizePublicDeadline(dr.deadline),
  tags:dr.workCode?[dr.workCode]:[],
  status:'matching',
  visibility:'public',
  sourceDirectRequestId:dr.id,
  createdAt:now
 };
 store.demands??=[];
 store.demands.unshift(demand);
 dr.publicDemandId=demand.id;
 dr.status='converted_public';
 dr.updatedAt=now;
 return {request:enrichDirectRequest(store,dr),demand:structuredClone(demand)};
}

export function completeDirectRequest(store,userId,requestId,now=new Date().toISOString()){
 const dr=(store.directRequests||[]).find(r=>r.id===requestId);
 if(!dr)throw invalid('定向求助不存在',404);
 if(dr.requesterId!==userId&&dr.targetUserId!==userId)throw invalid('无权操作该定向求助',403);
 if(dr.status!=='accepted')throw invalid('仅沟通中的定向求助可标记完成',409);
 dr.status='completed';
 dr.completedAt=now;
 dr.completedBy=userId;
 dr.updatedAt=now;
 const peerId=userId===dr.requesterId?dr.targetUserId:dr.requesterId;
 pushNotification(store,peerId,userId,dr.id,'direct_request_completed',`定向求助「${dr.title}」已标记完成，双方同意后可沉淀为公开案例`,now);
 return enrichDirectRequest(store,dr);
}

export function submitDirectRequestCaseConsent(store,userId,requestId,input,now=new Date().toISOString()){
 const dr=(store.directRequests||[]).find(r=>r.id===requestId);
 if(!dr)throw invalid('定向求助不存在',404);
 if(dr.requesterId!==userId&&dr.targetUserId!==userId)throw invalid('无权操作该定向求助',403);
 if(dr.status!=='completed')throw invalid('仅已完成的求助可确认沉淀为公开案例',409);
 if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.agree!=='boolean')throw invalid('请明确选择是否同意公开脱敏案例');

 dr.publicCaseConsent??={requester:false,target:false};
 if(userId===dr.requesterId)dr.publicCaseConsent.requester=input.agree;
 if(userId===dr.targetUserId)dr.publicCaseConsent.target=input.agree;

 if(input.agree&&input.publicSummary&&typeof input.publicSummary==='object'&&!Array.isArray(input.publicSummary)){
  const s=input.publicSummary;
  dr.publicCaseSummaryDraft={
   ...(s.title!==undefined?{title:cleanField(s.title,100,'案例标题')}:{}),
   ...(s.problem!==undefined?{problem:cleanField(s.problem,1500,'遇到的问题')}:{}),
   ...(s.approach!==undefined?{approach:cleanField(s.approach,1500,'解决思路')}:{}),
   ...(s.outcome!==undefined?{outcome:cleanField(s.outcome,1500,'交付结果')}:{})
  };
 }
 dr.updatedAt=now;

 let publishedCase=null;
 if(dr.publicCaseConsent.requester===true&&dr.publicCaseConsent.target===true&&!dr.publishedCaseId){
  const draft=dr.publicCaseSummaryDraft||{};
  const title=(draft.title||dr.title).slice(0,100);
  const problem=(draft.problem||dr.description).slice(0,1500);
  const approach=(draft.approach||'通过平台 1v1 定向沟通协作完成方案设计与交付').slice(0,1500);
  const outcome=(draft.outcome||'已完成交付并经需求方与作者双方确认').slice(0,1500);
  publishedCase={
   id:'case_'+randomUUID(),
   authorId:dr.targetUserId,
   source:'platform_task',
   title,
   problem,
   approach,
   outcome,
   relatedWorkCode:dr.workCode||null,
   taskRefId:dr.id,
   published:true,
   createdAt:now,
   updatedAt:now
  };
  store.creatorCases??=[];
  store.creatorCases.unshift(publishedCase);
  dr.publishedCaseId=publishedCase.id;
 }
 return {request:enrichDirectRequest(store,dr),publishedCase:publishedCase?structuredClone(publishedCase):null};
}
