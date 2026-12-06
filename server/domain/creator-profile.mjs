import {randomUUID} from 'node:crypto';
import {invalid} from './task-category.mjs';
import {communityAvatarUrl,publicCommunityPosts} from './community.mjs';
import {publicWorksList} from './works.mjs';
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
 return {headline:text(saved?.headline??legacy?.headline,80),bio:text(saved?.bio??legacy?.bio,1000),
  skills:publicTags(saved?.skills??legacy?.skills,12),domains:publicTags(saved?.domains??legacy?.industries,8),links:publicLinks(saved?.links)};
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
export function publicCreatorProfile(store,id){
 const user=findCreator(store,id);
 if(!user)throw invalid('作者不存在或已停用',404);
 const profile=creatorProfile(store,user);
 const authorPosts=(store.communityPosts||[]).filter(row=>row.authorId===user.id);
 const published=publicCommunityPosts({...store,communityPosts:authorPosts},{limit:12});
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
 const caseMap=new Map([...existing,...legacyCases].map(row=>[row.id,row]));
 const cases=[...caseMap.values()].sort((a,b)=>String(b.updatedAt||'').localeCompare(a.updatedAt||''))
  .map(({id,title,problem,approach,outcome,updatedAt,detailAvailable})=>({id,title,problem,approach,outcome,updatedAt,detailAvailable:detailAvailable!==false}));
 const authorWorks=publicWorksList(store,{authorId:user.id,pageSize:12});
 const works=authorWorks.items.map(({id,workCode,type,category,subCategory,title,summary,coverImages,currentVersion,approvedAt,updatedAt})=>
  ({id,workCode,type,category,subCategory,title,summary,coverImages,currentVersion,approvedAt,updatedAt}));
 return {creator:{id:user.id,name:text(user.name,80),avatarUrl:communityAvatarUrl(user),company:text(user.company,100),...profile,joinedAt:user.createdAt||null,
  stats:{worksCount:authorWorks.total,postsCount:published.total,tasksCount:taskRows.length,casesCount:cases.length}},works,posts,tasks,cases};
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
 if(Object.keys(input).some(key=>!['headline','bio','skills','domains','links'].includes(key)))throw invalid('个人资料包含不支持的字段');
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
 store.creatorProfiles??=[];
 let record=store.creatorProfiles.find(row=>row.userId===userId);
 if(!record){record={id:'creator_'+randomUUID(),userId,createdAt:now};store.creatorProfiles.push(record);}
 Object.assign(record,next,{updatedAt:now});
 return {...next};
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
 let room=(store.rooms||[]).find(row=>row.kind==='direct_dm'&&row.directKey===directKey&&
  [row.buyerId,row.sellerId].includes(sender.id)&&[row.buyerId,row.sellerId].includes(target.id));
 if(room)return {room,created:false,message:null};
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

