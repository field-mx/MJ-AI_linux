import {randomUUID} from 'node:crypto';
import {invalid} from './task-category.mjs';
import {communityAvatarUrl,publicCommunityPosts} from './community.mjs';
import {publicWorksList,publishedWorkMetrics} from './works.mjs';
import {followCounts,isFollowing} from './follows.mjs';
import {friendRelationship} from './friends.mjs';
import schools from '../../config/schools.json' with {type:'json'};
import {easyWriteTool} from '../../src/modules/builtin-tools.js';
import {toPublicCase} from './provider-public.mjs';
import {communityPlatformRole} from './community-editorial-identity.mjs';

export function isActiveCreator(user){
 return Boolean(user&&typeof user.id==='string'&&!user.isDemo&&!user.disabledAt&&!user.deletedAt&&user.active!==false&&
  !['disabled','deleted','suspended'].includes(user.status)&&!user.isBot&&!user.isSystem&&!user.communityPlatformRole&&!communityPlatformRole(user)&&(user.email||user.phone));
}
export function findCreator(store,id){
 const direct=(store.users||[]).find(user=>user.id===id);
 if(direct)return isActiveCreator(direct)?direct:null;
 const legacy=(store.providerPublicProfiles||[]).find(profile=>profile.id===id&&profile.published===true);
 const owner=legacy&&(store.users||[]).find(user=>user.id===legacy.ownerId);
 return isActiveCreator(owner)?owner:null;
}
const text=(value,max)=>typeof value==='string'?value.slice(0,max):'';
const schoolsById=new Map(schools.map(school=>[school.id,school]));
const bannerPresets=new Set(['preset:emerald','preset:midnight','preset:sunset','preset:ink','preset:ocean']);
const bannerMediaPath=/^\/api\/public\/community\/media\/([A-Za-z0-9_-]{1,80})$/;
function profileText(value,max){
 return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim().slice(0,max):'';
}
function editableProfileText(value,max,name){
 if(typeof value!=='string'||value.length>max)throw invalid(name+'格式或长度无效');
 return profileText(value,max);
}
function validBannerUrl(store,userId,value){
 if(typeof value!=='string'||value.length>300)return false;
 if(value===''||bannerPresets.has(value))return true;
 const media=bannerMediaPath.exec(value);
 return Boolean(media&&(store.communityMedia||[]).some(row=>row.id===media[1]&&row.ownerId===userId&&!row.deletedAt));
}
const publicTags=(value,max)=>Array.isArray(value)?value.filter(row=>typeof row==='string'&&row.trim()).slice(0,max).map(row=>row.slice(0,40)):[];
function linkUrl(value){
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
function publicLinks(value){
 return (Array.isArray(value)?value:[]).flatMap(row=>{
  const url=linkUrl(row?.url);
  return url&&typeof row.label==='string'?[{label:row.label.slice(0,60),url}]:[];
 }).slice(0,4);
}
export function creatorProfile(store,user,{privateRead=false}={}){
 const saved=(store.creatorProfiles||[]).find(row=>row.userId===user.id);
 const legacy=(store.providerPublicProfiles||[]).find(row=>row.ownerId===user.id&&(privateRead||row.published===true));
 const school=schoolsById.get(saved?.schoolId);
 const schoolId=school?.id||profileText(saved?.schoolId,64);
 return {headline:text(saved?.headline??legacy?.headline,80),bio:text(saved?.bio??legacy?.bio,1000),
  skills:publicTags(saved?.skills??legacy?.skills,12),domains:publicTags(saved?.domains??legacy?.industries,8),links:publicLinks(saved?.links),
  schoolId,schoolName:school?.name||profileText(saved?.schoolName,60),major:profileText(saved?.major,60),signature:profileText(saved?.signature,120),
  bannerImageUrl:validBannerUrl(store,user.id,saved?.bannerImageUrl)?saved.bannerImageUrl:''};
}
export function toPublicLegacyCase(row,store){
 if(!row||row.published!==true||row.deletedAt||row.moderationHidden||(row.visibility!==undefined&&row.visibility!=='public'))return null;
 const ownerId=[row.ownerId,row.userId,row.authorId].find(value=>typeof value==='string'&&value);
 const owner=ownerId&&(store.users||[]).find(user=>user.id===ownerId);
 if(!isActiveCreator(owner))return null;
 const title=typeof row.title==='string'?row.title.trim():'';
 const problem=typeof row.problem==='string'?row.problem.trim():'';
 const approach=typeof row.approach==='string'?row.approach.trim():'';
 const outcome=typeof row.outcome==='string'?row.outcome.trim():'';
 if(!title||!problem||!approach||!outcome)return null;
 const profile=(store.providerPublicProfiles||[]).find(item=>item.id===row.providerProfileId&&item.published===true);
 const evidenceUrls=(Array.isArray(row.evidenceUrls)?row.evidenceUrls:[]).flatMap(value=>{
  const url=linkUrl(value);
  return url?[url]:[];
 }).slice(0,12);
 return {id:row.id,title:title.slice(0,100),problem:problem.slice(0,1500),approach:approach.slice(0,1500),outcome:outcome.slice(0,1500),
  providerProfileId:profile?profile.id:owner.id,evidenceUrls,updatedAt:row.updatedAt||row.createdAt||null,dataMode:'live'};
}
function publicCreatorActivity(store,user,viewerId,easyWriteAuthorId,metrics=publishedWorkMetrics(store,viewerId)){
 const authorPosts=(store.communityPosts||[]).filter(row=>row.authorId===user.id);
 const published=publicCommunityPosts({...store,communityPosts:authorPosts},{limit:12},null,{includeEngagementTotal:true});
 const authorWorks=publicWorksList(store,{authorId:user.id,pageSize:12},{metrics});
 const hasEasyWrite=easyWriteAuthorId===user.id;
 let totalWorkStars=0,totalWorkUses=0;
 for(const entry of metrics.ranked){
  if(entry.work.authorId!==user.id)continue;
  totalWorkStars+=entry.starsCount;
  totalWorkUses+=entry.usesCount;
 }
 const stats={worksCount:authorWorks.total+Number(hasEasyWrite),postsCount:published.total,
  ...followCounts(store,{followerId:user.id,targetUserId:user.id}),
  likesAndFavoritesCount:published.engagementTotal+totalWorkStars,totalWorkStars,totalWorkUses};
 return {published,authorWorks,hasEasyWrite,stats};
}

function publicCreatorIdentity(store,user){
 const profile=creatorProfile(store,user);
 const school=schoolsById.get(profile.schoolId);
 return {id:user.id,name:text(user.name,80),avatarUrl:communityAvatarUrl(user),...profile,
  bannerTheme:bannerPresets.has(profile.bannerImageUrl)?profile.bannerImageUrl.slice('preset:'.length):null,
  schoolEmblemUrl:school?.verified?school.emblemUrl:null};
}

export function publicEasyWriteAuthor(store,id,viewerId=null){
 const user=id&&findCreator(store,id);
 return user?publicWorkAuthor(store,user,viewerId,{easyWriteAuthorId:user.id}):null;
}

export function publicWorkAuthor(store,user,viewerId,{easyWriteAuthorId=null,currentId=null,metrics}={}){
 const {authorWorks,stats:{followingCount,followersCount,likesAndFavoritesCount,worksCount}}=
  publicCreatorActivity(store,user,viewerId,easyWriteAuthorId,metrics);
 const otherWorks=authorWorks.items.filter(work=>work.id!==currentId).slice(0,4)
  .map(({id,workCode,title,category,type,starsCount})=>({id,workCode:workCode||'',title,category,type,starsCount}));
 return {...publicCreatorIdentity(store,user),otherWorks,stats:{followingCount,followersCount,likesAndFavoritesCount,worksCount},
  viewerState:{following:isFollowing(store,viewerId,user.id)}};
}

export function publicCreatorProfile(store,id,viewerId=null,{easyWriteAuthorId=null}={}){
 const user=findCreator(store,id);
 if(!user)throw invalid('作者不存在或已停用',404);
 const {published,authorWorks,hasEasyWrite,stats}=publicCreatorActivity(store,user,viewerId,easyWriteAuthorId);
 const posts=published.items.map(({id,title,excerpt,publishedAt,topicName,images})=>({id,title,excerpt,publishedAt,topicName,
  images:images.map(({id,url,alt,width,height})=>({id,url,alt,width,height}))}));
 const taskRows=(store.demands||[]).filter(row=>row.buyerId===user.id&&!row.deletedAt&&row.published!==false&&
  (row.visibility===undefined||row.visibility==='public')&&['matching','closed','completed'].includes(row.status));
 const tasks=taskRows.sort((a,b)=>String(b.createdAt||'').localeCompare(a.createdAt||'')).slice(0,12)
  .map(({id,title,description,budget,deadline,status,createdAt,category,tags})=>({id,title,description,budget,deadline,status,createdAt,category,tags:publicTags(tags,8)}));
 const profiles=new Set((store.providerPublicProfiles||[]).filter(row=>row.ownerId===user.id).map(row=>row.id));
 const existing=(store.publicCases||[]).filter(row=>profiles.has(row.providerProfileId)&&!row.deletedAt&&!row.moderationHidden&&(row.visibility===undefined||row.visibility==='public')).map(row=>toPublicCase(row,store)).filter(Boolean).map(row=>({...row,detailAvailable:true}));
 const legacyCases=(store.cases||[]).filter(row=>row.published===true&&!row.deletedAt&&!row.moderationHidden&&(row.visibility===undefined||row.visibility==='public')&&
  [row.ownerId,row.userId,row.authorId].includes(user.id)).map(row=>({...row,detailAvailable:Boolean(toPublicLegacyCase(row,store))}));
 const ownCases=(store.creatorCases||[]).filter(row=>row.authorId===user.id&&row.published!==false&&!row.deletedAt).map(row=>({
  id:row.id,
  title:text(row.title,100),
  problem:text(row.problem,1500),
  approach:text(row.approach,1500),
  outcome:text(row.outcome,1500),
  source:row.source==='platform_task'?'platform_task':'manual',
  relatedWorkCode:typeof row.relatedWorkCode==='string'&&row.relatedWorkCode?row.relatedWorkCode:null,
  taskRefId:typeof row.taskRefId==='string'&&row.taskRefId?row.taskRefId:null,
  updatedAt:row.updatedAt||row.createdAt||null,
  detailAvailable:false
 }));
 const caseMap=new Map([...existing,...legacyCases,...ownCases].map(row=>[row.id,row]));
 const cases=[...caseMap.values()].sort((a,b)=>String(b.updatedAt||'').localeCompare(a.updatedAt||''))
  .map(({id,title,problem,approach,outcome,source,relatedWorkCode,taskRefId,updatedAt,detailAvailable})=>({
   id,title,problem,approach,outcome,
   ...(source?{source}:{}),
   ...(relatedWorkCode?{relatedWorkCode}:{}),
   ...(taskRefId?{taskRefId}:{}),
   updatedAt,detailAvailable:detailAvailable!==false
  }));
 const works=authorWorks.items.map(({id,workCode,type,category,subCategory,title,summary,coverImages,currentVersion,approvedAt,updatedAt,starsCount,usesCount,viewerStarred,starRank,hostedEligible,canTryOnPlatform,usedModels,modelCompanies})=>
  ({id,workCode,type,category,subCategory,title,summary,coverImages,currentVersion,approvedAt,updatedAt,starsCount,usesCount,viewerStarred,starRank,hostedEligible,canTryOnPlatform,usedModels,modelCompanies}));
 if(hasEasyWrite)works.unshift({...easyWriteTool,builtinTool:true});
 return {creator:{...publicCreatorIdentity(store,user),company:text(user.company,100),joinedAt:user.createdAt||null,
  stats:{...stats,tasksCount:taskRows.length,casesCount:cases.length}},
  viewerState:{following:isFollowing(store,viewerId,user.id),...friendRelationship(store,viewerId,user.id)},works,posts,tasks,cases};
}
function field(value,max,name){
 if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))throw invalid(name+'格式或长度无效');
 return value.trim();
}
function tags(value,max,name){
 if(!Array.isArray(value)||value.length>max)throw invalid(name+'数量无效');
 return [...new Set(value.map(row=>field(row,40,name)).filter(Boolean))];
}
export function saveCreatorProfile(store,userId,input,now=new Date().toISOString()){
 const user=(store.users||[]).find(row=>row.id===userId);
 if(!isActiveCreator(user))throw invalid('当前账号不能编辑个人主页',403);
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('个人资料格式无效');
 if(Object.keys(input).some(key=>!['headline','bio','skills','domains','links','schoolId','schoolName','major','signature','bannerImageUrl'].includes(key)))throw invalid('个人资料包含不支持的字段');
 const previous=creatorProfile(store,user);
 const next={...previous};
 if(input.headline!==undefined)next.headline=field(input.headline,80,'定位');
 if(input.bio!==undefined)next.bio=field(input.bio,1000,'简介');
 if(input.skills!==undefined)next.skills=tags(input.skills,12,'技能');
 if(input.domains!==undefined)next.domains=tags(input.domains,8,'方向');
 if(input.links!==undefined){
  if(!Array.isArray(input.links)||input.links.length>4)throw invalid('个人外链最多4项');
  next.links=input.links.map(row=>{
   if(!row||typeof row!=='object'||Array.isArray(row))throw invalid('个人外链格式无效');
   const label=field(row.label,60,'外链名称'),url=typeof row.url==='string'&&row.url.length<=1000?linkUrl(row.url):null;
   if(!label||!url)throw invalid('个人外链需填写名称和HTTPS网址');
   return {label,url};
  });
 }
 if(input.schoolId!==undefined){
  const school=schoolsById.get(input.schoolId);
  if(!school&&input.schoolId!==null&&input.schoolId!=='')throw invalid('高校编号无效');
  next.schoolId=school?.id||'';
  next.schoolName=school?.name||'';
 }
 // Older clients may still send this field; the school directory determines the stored name.
 if(input.schoolName!==undefined)editableProfileText(input.schoolName,60,'学校名称');
 if(input.major!==undefined)next.major=editableProfileText(input.major,60,'专业名称');
 if(input.signature!==undefined)next.signature=editableProfileText(input.signature,120,'个人签名');
 if(input.bannerImageUrl!==undefined){
  if(!validBannerUrl(store,userId,input.bannerImageUrl))throw invalid('个人背景图无效');
  next.bannerImageUrl=input.bannerImageUrl;
 }
 store.creatorProfiles??=[];
 let record=store.creatorProfiles.find(row=>row.userId===userId);
 if(!record){record={id:'creator_'+randomUUID(),userId,createdAt:now};store.creatorProfiles.push(record);}
 Object.assign(record,next,{updatedAt:now});
 return {...next};
}
export function findStandardDirectRoom(store,userA,userB){
 if(!userA||!userB||userA===userB)return null;
 const directKey=[userA,userB].sort().join(':');
 const matches=(store.rooms||[]).filter(row=>{
  if(!row)return false;
  const pair=[row.buyerId,row.sellerId];
  if(!pair.includes(userA)||!pair.includes(userB))return false;
  return (row.kind==='direct_dm'&&row.directKey===directKey)||(row.type==='direct'&&row.chatMode==='standard'&&!row.demandId);
 });
 if(!matches.length)return null;
 if(matches.length===1)return matches[0];
 const matchIds=new Set(matches.map(row=>row.id));
 const latestByRoom=new Map();
 for(const msg of store.messages||[]){
  if(!msg||!matchIds.has(msg.roomId))continue;
  const ts=Date.parse(msg.createdAt||0)||0;
  if(ts>(latestByRoom.get(msg.roomId)||0))latestByRoom.set(msg.roomId,ts);
 }
 return matches.slice().sort((a,b)=>{
  const aHas=latestByRoom.has(a.id)?1:0,bHas=latestByRoom.has(b.id)?1:0;
  if(aHas!==bHas)return bHas-aHas;
  const aTs=latestByRoom.get(a.id)||(Date.parse(a.createdAt||0)||0);
  const bTs=latestByRoom.get(b.id)||(Date.parse(b.createdAt||0)||0);
  if(aTs!==bTs)return bTs-aTs;
  const aKind=a.kind==='direct_dm'?1:0,bKind=b.kind==='direct_dm'?1:0;
  return bKind-aKind;
 })[0];
}
export function createDirectMessage(store,senderId,input,now=new Date().toISOString()){
 const sender=(store.users||[]).find(row=>row.id===senderId);
 if(!isActiveCreator(sender))throw invalid('当前账号不能发起私信',403);
 if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.targetUserId!=='string'||input.targetUserId.length>100)throw invalid('私信对象无效');
 if(input.targetUserId===senderId)throw invalid('不能给自己发私信');
 const target=(store.users||[]).find(row=>row.id===input.targetUserId);
 if(!isActiveCreator(target))throw invalid('私信对象不存在或已停用',404);
 let initialMessage=null;
 if(input.initialMessage!==undefined){
  initialMessage=field(input.initialMessage,1000,'首条消息');
  if(!initialMessage)throw invalid('首条消息不能为空');
 }
 const directKey=[sender.id,target.id].sort().join(':');
 let room=findStandardDirectRoom(store,sender.id,target.id);
 if(room){
  room.kind='direct_dm';
  room.directKey=directKey;
  return {room,created:false,message:null};
 }
 room={id:randomUUID(),kind:'direct_dm',directKey,type:'direct',chatMode:'standard',demandId:null,
  buyerId:sender.id,sellerId:target.id,status:'chatting',createdAt:now};
 store.rooms??=[];store.rooms.unshift(room);
 let message=null;
 if(initialMessage){
  message={id:randomUUID(),roomId:room.id,senderId:sender.id,mode:'standard',kind:'text',text:initialMessage,createdAt:now};
  store.messages??=[];store.messages.push(message);
 }
 return {room,created:true,message};
}

function normalizeCaseWorkCode(value){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string'||value.length>40)throw invalid('关联作品编号格式无效');
 const trimmed=value.trim();
 if(!trimmed)return null;
 const m=/^\s*mj\s*:?\s*(\d{4})\s*\.?\s*(\d{5})\s*$/i.exec(trimmed);
 if(!m)throw invalid('关联作品编号须为 MJ:YYMM.NNNNN 格式');
 return `MJ:${m[1]}.${m[2]}`;
}

export function listOwnCreatorCases(store,authorId){
 const user=(store.users||[]).find(row=>row.id===authorId);
 if(!isActiveCreator(user))throw invalid('当前账号不能管理解决案例',403);
 return (store.creatorCases||[])
  .filter(row=>row.authorId===authorId&&!row.deletedAt)
  .sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||''))
  .map(row=>structuredClone(row));
}

export function createCreatorCase(store,authorId,input,now=new Date().toISOString()){
 const user=(store.users||[]).find(row=>row.id===authorId);
 if(!isActiveCreator(user))throw invalid('当前账号不能添加解决案例',403);
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('案例数据格式无效');
 const title=field(input.title,100,'案例标题');
 const problem=field(input.problem,1500,'遇到的问题');
 const approach=field(input.approach,1500,'解决思路');
 const outcome=field(input.outcome,1500,'交付结果');
 if(!title||!problem||!approach||!outcome)throw invalid('案例标题、问题、解决思路与结果均不能为空');
 const relatedWorkCode=normalizeCaseWorkCode(input.relatedWorkCode);
 const published=input.published===undefined?true:Boolean(input.published);
 const record={
  id:'case_'+randomUUID(),
  authorId,
  source:'manual',
  title,
  problem,
  approach,
  outcome,
  relatedWorkCode,
  taskRefId:null,
  published,
  createdAt:now,
  updatedAt:now
 };
 store.creatorCases??=[];
 store.creatorCases.unshift(record);
 return structuredClone(record);
}

export function updateCreatorCase(store,authorId,caseId,input,now=new Date().toISOString()){
 const row=(store.creatorCases||[]).find(item=>item.id===caseId&&!item.deletedAt);
 if(!row)throw invalid('案例不存在',404);
 if(row.authorId!==authorId)throw invalid('无权修改他人案例',403);
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('案例数据格式无效');
 if(input.title!==undefined){const v=field(input.title,100,'案例标题');if(!v)throw invalid('案例标题不能为空');row.title=v;}
 if(input.problem!==undefined){const v=field(input.problem,1500,'遇到的问题');if(!v)throw invalid('遇到的问题不能为空');row.problem=v;}
 if(input.approach!==undefined){const v=field(input.approach,1500,'解决思路');if(!v)throw invalid('解决思路不能为空');row.approach=v;}
 if(input.outcome!==undefined){const v=field(input.outcome,1500,'交付结果');if(!v)throw invalid('交付结果不能为空');row.outcome=v;}
 if(input.relatedWorkCode!==undefined)row.relatedWorkCode=normalizeCaseWorkCode(input.relatedWorkCode);
 if(input.published!==undefined)row.published=Boolean(input.published);
 row.updatedAt=now;
 return structuredClone(row);
}

export function deleteCreatorCase(store,authorId,caseId,now=new Date().toISOString()){
 const row=(store.creatorCases||[]).find(item=>item.id===caseId&&!item.deletedAt);
 if(!row)throw invalid('案例不存在',404);
 if(row.authorId!==authorId)throw invalid('无权删除他人案例',403);
 row.deletedAt=now;
 row.published=false;
 row.updatedAt=now;
 return {deleted:true,id:row.id};
}

