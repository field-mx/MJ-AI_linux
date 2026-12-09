import {createHash,randomUUID} from 'node:crypto';
import {isIP} from 'node:net';
import {readFileSync} from 'node:fs';
import {invalid} from './task-category.mjs';
import {isActiveCreator,creatorProfile} from './creator-profile.mjs';
import {communityAvatarUrl} from './community.mjs';

const config=JSON.parse(readFileSync(new URL('../../config/work-categories.json',import.meta.url),'utf8'));
const categoryMap=new Map(config.categories.map(c=>[c.id,new Set(c.subs.map(s=>s.id))]));
export const WORK_TYPES=new Set(['skill','app','case']);
export const WORK_STATUSES=new Set(['draft','pending_review','published','rejected']);
export const TRACK_EVENT_FIELDS={view:'views',copy_prompt:'promptCopies',demo_click:'demoClicks',download_click:'downloadClicks'};
const workStatFields=Object.values(TRACK_EVENT_FIELDS);
const TRACK_TTL_MS=30*60*1000;
const TRACK_MAX_ENTRIES=20000;
const trackDedupeMap=new Map();

export function shouldCountWorkTrack(ipHash,workId,event,nowMs=Date.now()){
 const key=`${ipHash}:${workId}:${event}`;
 const existing=trackDedupeMap.get(key);
 if(existing!==undefined&&nowMs-existing<TRACK_TTL_MS){
  trackDedupeMap.delete(key);
  trackDedupeMap.set(key,existing);
  return false;
 }
 if(existing!==undefined)trackDedupeMap.delete(key);
 if(trackDedupeMap.size>=TRACK_MAX_ENTRIES){
  for(const [k,ts] of trackDedupeMap){
   if(nowMs-ts>=TRACK_TTL_MS||trackDedupeMap.size>=TRACK_MAX_ENTRIES)trackDedupeMap.delete(k);
   if(trackDedupeMap.size<TRACK_MAX_ENTRIES)break;
  }
 }
 trackDedupeMap.set(key,nowMs);
 return true;
}

export function resolvePublishedWork(store,idOrCode){
 const raw=String(idOrCode||'').trim();
 if(!raw)return null;
 const codeQuery=normalizeWorkCodeQuery(raw);
 return (store.creatorWorks||[]).find(w=>{
  if(w.status!=='published'||w.deletedAt)return false;
  return w.id===raw||Boolean(codeQuery&&w.workCode===codeQuery);
 })||null;
}

export function normalizeMonetization(input,existing=null){
 const base=existing&&typeof existing==='object'?existing:{mode:'free',freeQuota:null,priceCents:null,creatorShareRate:null};
 if(input===undefined)return {...base};
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('商业化扩展配置格式无效');
 const mode=input.mode??base.mode??'free';
 if(!['free','freemium','paid'].includes(mode))throw invalid('不支持的商业化模式');
 return {
  mode,
  freeQuota:input.freeQuota!==undefined?(input.freeQuota===null?null:Math.max(0,Number(input.freeQuota)||0)):base.freeQuota??null,
  priceCents:input.priceCents!==undefined?(input.priceCents===null?null:Math.max(0,Math.round(Number(input.priceCents)||0))):base.priceCents??null,
  creatorShareRate:input.creatorShareRate!==undefined?(input.creatorShareRate===null?null:Math.min(1,Math.max(0,Number(input.creatorShareRate)||0))):base.creatorShareRate??null
 };
}

export function isWorkAdmin(user){
 return Boolean(user&&user.isAdmin===true&&!user.isDemo&&!user.disabledAt&&!user.deletedAt);
}

function isPrivateIpv4(ip){
 const parts=ip.split('.').map(Number);
 if(parts.length!==4||parts.some(n=>!Number.isInteger(n)||n<0||n>255))return true;
 const [a,b]=parts;
 if(a===0||a===10||a===127)return true;
 if(a===169&&b===254)return true;
 if(a===172&&b>=16&&b<=31)return true;
 if(a===192&&b===168)return true;
 if(a===100&&b>=64&&b<=127)return true;
 return false;
}

function isForbiddenHost(hostname){
 const host=String(hostname||'').trim().toLowerCase().replace(/^\[|\]$/g,'');
 if(!host||host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal'))return true;
 const ipVer=isIP(host);
 if(ipVer===4)return isPrivateIpv4(host);
 if(ipVer===6){
  if(host==='::'||host==='::1')return true;
  if(host.startsWith('fe80:')||host.startsWith('fc')||host.startsWith('fd'))return true;
  const v4=host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if(v4)return isPrivateIpv4(v4[1]);
 }
 return false;
}

export function validateSafeHttpsUrl(value,fieldName='链接'){
 if(value===undefined||value===null||value==='')return '';
 if(typeof value!=='string'||value.length>1000||/[\u0000-\u001f\u007f]/.test(value))throw invalid(fieldName+'格式或长度无效');
 const trimmed=value.trim();
 if(!trimmed)return '';
 let url;
 try{url=new URL(trimmed);}catch{throw invalid(fieldName+'必须是有效的 HTTPS 网址');}
 if(url.protocol!=='https:'||url.username||url.password||isForbiddenHost(url.hostname)){
  throw invalid(fieldName+'仅支持公网 HTTPS 网址');
 }
 return url.href;
}

function cleanText(value,max,name,{required=false}={}){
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

function cleanTags(value){
 if(value===undefined||value===null)return [];
 if(!Array.isArray(value)||value.length>8)throw invalid('标签最多 8 个');
 const out=[];
 for(const raw of value){
  const t=cleanText(raw,30,'标签');
  if(t&&!out.includes(t))out.push(t);
 }
 return out;
}

function cleanCoverImages(store,authorId,value,existing=[]){
 if(value===undefined||value===null)return existing;
 if(!Array.isArray(value)||value.length>6)throw invalid('效果图最多 6 张');
 const mediaList=Array.isArray(store.communityMedia)?store.communityMedia:[];
 const allowedExisting=new Set(existing.map(img=>img.id));
 const out=[],seen=new Set();
 for(const item of value){
  if(!item||typeof item!=='object'||Array.isArray(item))throw invalid('效果图格式无效');
  const id=typeof item.id==='string'?item.id.trim():'';
  if(!id||seen.has(id))continue;
  const media=mediaList.find(m=>m.id===id&&!m.deletedAt);
  if(!media)throw invalid('包含无效或已删除的图片资源');
  if(media.ownerId!==authorId&&!allowedExisting.has(id))throw invalid('只能使用本人上传的图片');
  seen.add(id);
  out.push({id:media.id,url:`/api/public/community/media/${media.id}`,alt:cleanText(item.alt,120,'图片描述')||'作品效果图'});
 }
 return out;
}

function validateCategory(category,subCategory){
 if(!categoryMap.has(category))throw invalid('请选择有效的一级分类');
 const subs=categoryMap.get(category);
 if(!subs.has(subCategory))throw invalid('请选择有效的二级分类');
}

export function computeWorkFingerprint(work){
 const canonical={
  authorId:String(work?.authorId||''),
  type:String(work?.type||''),
  title:String(work?.title||''),
  summary:String(work?.summary||''),
  description:String(work?.description||''),
  installPrompt:String(work?.installPrompt||''),
  demoUrl:String(work?.demoUrl||''),
  downloadUrl:String(work?.downloadUrl||'')
 };
 return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function beijingYYMM(now=Date.now()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'2-digit',month:'2-digit'}).formatToParts(new Date(now));
 const yy=parts.find(p=>p.type==='year')?.value||'26';
 const mm=parts.find(p=>p.type==='month')?.value||'01';
 return `${yy}${mm}`;
}

export function issueArxivWorkCode(store,now=Date.now()){
 const yymm=beijingYYMM(now);
 store.workCodeCounters??={};
 const next=(Number(store.workCodeCounters[yymm])||0)+1;
 store.workCodeCounters[yymm]=next;
 return `MJ:${yymm}.${String(next).padStart(5,'0')}`;
}

export function normalizeWorkCodeQuery(q){
 if(typeof q!=='string')return null;
 const m=/^\s*mj\s*:?\s*(\d{4})\s*\.?\s*(\d{5})\s*$/i.exec(q);
 return m?`MJ:${m[1]}.${m[2]}`:null;
}

export function workStatistics(work,deltas={}){
 return Object.fromEntries(workStatFields.map(field=>{
  const stored=Number(work.stats?.[field]);
  return [field,(Number.isFinite(stored)?stored:0)+(deltas[field]||0)];
 }));
}

function workStarUsers(store,workId){
 return new Set((store.workStars||[]).filter(row=>row.workId===workId).map(row=>row.userId));
}

export function setWorkStar(store,userId,idOrCode,starred,createdAt=new Date().toISOString()){
 const work=resolvePublishedWork(store,idOrCode);
 const author=work&&(store.users||[]).find(user=>user.id===work.authorId);
 if(!isActiveCreator(author))throw invalid('作品不存在或未公开',404);
 const workId=work.id,id=userId+':'+workId;
 const rows=store.workStars??=[];
 if(starred){
  if(!rows.some(row=>row.id===id))rows.push({id,userId,workId,createdAt});
 }else{
  store.workStars=rows.filter(row=>row.id!==id);
 }
 return {starred,starsCount:workStarUsers(store,workId).size};
}

export function publishedWorkMetrics(store,viewerId=null){
 const activeIds=new Set((store.users||[]).filter(isActiveCreator).map(user=>user.id));
 const usersByWork=new Map();
 for(const row of store.workStars||[]){
  let users=usersByWork.get(row.workId);
  if(!users)usersByWork.set(row.workId,users=new Set());
  users.add(row.userId);
 }
 const ranked=(store.creatorWorks||[])
  .filter(work=>work.status==='published'&&!work.deletedAt&&activeIds.has(work.authorId))
  .map(work=>{
   const stars=usersByWork.get(work.id);
   const stats=workStatistics(work);
   return {work,stats,starsCount:stars?.size||0,usesCount:workStatFields.reduce((total,field)=>total+stats[field],0),
    viewerStarred:Boolean(viewerId&&stars?.has(viewerId)),publishedAt:Date.parse(work.approvedAt||work.updatedAt)||0};
  })
  .sort((a,b)=>b.starsCount-a.starsCount||b.usesCount-a.usesCount||b.publishedAt-a.publishedAt||
   (a.work.id<b.work.id?-1:a.work.id>b.work.id?1:0));
 const byId=new Map(ranked.map((entry,index)=>{
  entry.rank=index+1;
  return [entry.work.id,entry];
 }));
 return {ranked,byId};
}

function publicAuthor(user,store){
 const {headline,schoolId,schoolName,major}=creatorProfile(store,user);
 return {id:user.id,name:String(user.name||'创作者').slice(0,80),avatarUrl:communityAvatarUrl(user),headline,schoolId,schoolName,major};
}

function publicWorkSummary(work,store,entry,{allRanks=false}={}){
 const {stats,starsCount,usesCount,viewerStarred,rank}=entry;
 const hostedEligible=rank<=10;
 const starRank=hostedEligible||allRanks?rank:null;
 const user=(store.users||[]).find(u=>u.id===work.authorId);
 return {
  id:work.id,
  workCode:work.workCode,
  authorId:work.authorId,
  author:user?publicAuthor(user,store):null,
  type:work.type,
  category:work.category,
  subCategory:work.subCategory,
  title:work.title,
  summary:work.summary,
  coverImages:Array.isArray(work.coverImages)?work.coverImages.map(({id,url,alt})=>({id,url,alt})):[],
  tags:Array.isArray(work.tags)?work.tags.filter(tag=>typeof tag==='string'):[],
  currentVersion:work.currentVersion||1,
  fingerprint:work.fingerprint,
  approvedAt:work.approvedAt,
  updatedAt:work.updatedAt,
  stats,starsCount,usesCount,viewerStarred,starRank,hostedEligible
 };
}

function publicWorkFull(work,store,entry){
 return {
  ...publicWorkSummary(work,store,entry),
  description:work.description||'',
  videoUrl:work.videoUrl||'',
  installPrompt:work.installPrompt||'',
  demoUrl:work.demoUrl||'',
  downloadUrl:work.downloadUrl||'',
  versions:Array.isArray(work.versions)?work.versions:[],
  monetization:work.monetization||{mode:'free',freeQuota:null,priceCents:null,creatorShareRate:null},
  createdAt:work.createdAt
 };
}

function validateSubmissionFields(work){
 if(!work.title)throw invalid('提交审核前请填写作品标题');
 if(!work.summary)throw invalid('提交审核前请填写一句话核心效果');
 if(work.type==='skill'&&!work.installPrompt)throw invalid('Skill 类型作品必须填写一键安装提示词或命令');
}

function validateWorkInput(store,authorId,input,existing=null){
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid('作品数据格式无效');
 const type=input.type!==undefined?String(input.type):existing?.type;
 if(!WORK_TYPES.has(type))throw invalid('请选择有效的作品类型（skill / app / case）');
 const category=input.category!==undefined?String(input.category):existing?.category;
 const subCategory=input.subCategory!==undefined?String(input.subCategory):existing?.subCategory;
 validateCategory(category,subCategory);
 const title=input.title!==undefined?cleanText(input.title,100,'作品标题',{required:true}):existing?.title;
 const summary=input.summary!==undefined?cleanText(input.summary,200,'一句话核心效果',{required:true}):existing?.summary;
 const description=input.description!==undefined?cleanText(input.description,5000,'详细介绍'):(existing?.description||'');
 const installPrompt=input.installPrompt!==undefined?cleanText(input.installPrompt,4000,'安装提示词'):(existing?.installPrompt||'');
 const videoUrl=input.videoUrl!==undefined?validateSafeHttpsUrl(input.videoUrl,'视频链接'):(existing?.videoUrl||'');
 const demoUrl=input.demoUrl!==undefined?validateSafeHttpsUrl(input.demoUrl,'体验链接'):(existing?.demoUrl||'');
 const downloadUrl=input.downloadUrl!==undefined?validateSafeHttpsUrl(input.downloadUrl,'下载链接'):(existing?.downloadUrl||'');
 const tags=input.tags!==undefined?cleanTags(input.tags):(existing?.tags||[]);
 const coverImages=input.coverImages!==undefined?cleanCoverImages(store,authorId,input.coverImages,existing?.coverImages||[]):(existing?.coverImages||[]);
 const monetization=normalizeMonetization(input.monetization,existing?.monetization);
 return {type,category,subCategory,title,summary,description,installPrompt,videoUrl,demoUrl,downloadUrl,tags,coverImages,monetization};
}

export function createWork(store,authorId,input,now=new Date().toISOString()){
 const author=(store.users||[]).find(u=>u.id===authorId);
 if(!isActiveCreator(author))throw invalid('当前账号不能发布作品',403);
 const fields=validateWorkInput(store,authorId,input);
 const submit=input.submit===true;
 if(submit)validateSubmissionFields(fields);
 const work={
  id:'work_'+randomUUID(),
  workCode:null,
  authorId,
  ...fields,
  status:submit?'pending_review':'draft',
  reviewNote:'',
  reviewedBy:null,
  pendingChangeNote:'',
  approvedAt:null,
  currentVersion:0,
  fingerprint:computeWorkFingerprint({authorId,...fields}),
  versions:[],
  stats:{views:0,promptCopies:0,demoClicks:0,downloadClicks:0},
  monetization:fields.monetization,
  createdAt:now,
  updatedAt:now,
  deletedAt:null
 };
 store.creatorWorks??=[];
 store.creatorWorks.unshift(work);
 return structuredClone(work);
}

export function updateWork(store,authorId,workId,input,now=new Date().toISOString()){
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 if(work.authorId!==authorId)throw invalid('无权修改他人作品',403);
 const prevFp=computeWorkFingerprint(work);
 const prevMedia=JSON.stringify({c:work.category,s:work.subCategory,v:work.videoUrl,i:work.coverImages});
 const fields=validateWorkInput(store,authorId,input,work);
 const nextFp=computeWorkFingerprint({authorId,...fields});
 const nextMedia=JSON.stringify({c:fields.category,s:fields.subCategory,v:fields.videoUrl,i:fields.coverImages});
 const changed=prevFp!==nextFp||prevMedia!==nextMedia;
 const changeNote=input.changeNote!==undefined?cleanText(input.changeNote,200,'更新说明'):'';
 Object.assign(work,fields,{updatedAt:now});
 if(work.status==='published'){
  if(changed){
   work.status=input.submit===false?'draft':'pending_review';
   work.pendingChangeNote=changeNote||'内容更新';
   if(work.status==='pending_review')validateSubmissionFields(work);
  }
 }else if(input.submit===true){
  validateSubmissionFields(work);
  work.status='pending_review';
  if(changeNote)work.pendingChangeNote=changeNote;
 }
 work.fingerprint=nextFp;
 return structuredClone(work);
}

export function submitWork(store,authorId,workId,now=new Date().toISOString()){
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 if(work.authorId!==authorId)throw invalid('无权提交他人作品',403);
 if(work.status==='published')throw invalid('作品已处于过审发布状态',400);
 validateSubmissionFields(work);
 work.status='pending_review';
 work.reviewNote='';
 work.updatedAt=now;
 return structuredClone(work);
}

export function deleteWork(store,authorId,workId,now=new Date().toISOString()){
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 if(work.authorId!==authorId)throw invalid('无权删除他人作品',403);
 work.deletedAt=now;
 work.updatedAt=now;
 return {deleted:true,id:work.id};
}

export function listOwnWorks(store,authorId){
 return (store.creatorWorks||[])
  .filter(w=>w.authorId===authorId&&!w.deletedAt)
  .sort((a,b)=>String(b.updatedAt||'').localeCompare(a.updatedAt||''))
  .map(w=>structuredClone(w));
}

export function adminListWorks(store,adminUser,{status='pending_review'}={}){
 if(!isWorkAdmin(adminUser))throw invalid('仅管理员可访问作品审核队列',403);
 const items=(store.creatorWorks||[])
  .filter(w=>!w.deletedAt&&(status==='all'||!status||w.status===status))
  .sort((a,b)=>String(b.updatedAt||'').localeCompare(a.updatedAt||''))
  .map(w=>{
   const user=(store.users||[]).find(u=>u.id===w.authorId);
   return {...structuredClone(w),author:user?publicAuthor(user,store):null};
  });
 return {items,total:items.length};
}

export function approveWork(store,workId,adminUser,note='',now=Date.now()){
 if(!isWorkAdmin(adminUser))throw invalid('仅管理员可执行作品审核',403);
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 const cleanNote=cleanText(note,500,'审核备注');
 const iso=new Date(now).toISOString();
 const fp=computeWorkFingerprint(work);
 if(!work.workCode){
  work.workCode=issueArxivWorkCode(store,now);
  work.approvedAt=iso;
  work.currentVersion=1;
  work.versions=[{version:1,fingerprint:fp,publishedAt:iso,title:work.title,summary:work.summary,changeNote:cleanNote||work.pendingChangeNote||'首次过审发布'}];
 }else{
  work.currentVersion=(Number(work.currentVersion)||1)+1;
  work.versions=[...(Array.isArray(work.versions)?work.versions:[]),{version:work.currentVersion,fingerprint:fp,publishedAt:iso,title:work.title,summary:work.summary,changeNote:work.pendingChangeNote||cleanNote||'版本更新'}];
 }
 work.status='published';
 work.fingerprint=fp;
 work.reviewedBy=adminUser.id;
 work.reviewNote=cleanNote;
 work.pendingChangeNote='';
 work.updatedAt=iso;
 return structuredClone(work);
}

export function rejectWork(store,workId,adminUser,note='',now=Date.now()){
 if(!isWorkAdmin(adminUser))throw invalid('仅管理员可执行作品审核',403);
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 const cleanNote=cleanText(note,500,'退回原因');
 work.status='rejected';
 work.reviewNote=cleanNote||'未通过审核，请修改后重新提交';
 work.reviewedBy=adminUser.id;
 work.updatedAt=new Date(now).toISOString();
 return structuredClone(work);
}

export function publicWorksList(store,query={},{viewerId=null,metrics=publishedWorkMetrics(store,viewerId)}={}){
 const pageSize=Math.min(50,Math.max(1,Number(query.pageSize)||18));
 const page=Math.max(1,Number(query.page)||1);
 const q=String(query.q||'').trim();
 const codeQuery=normalizeWorkCodeQuery(q);
 const allPublished=(store.creatorWorks||[]).filter(work=>metrics.byId.has(work.id));
 let filtered=allPublished.filter(w=>{
  if(query.category&&w.category!==query.category)return false;
  if(query.sub&&w.subCategory!==query.sub)return false;
  if(query.type&&query.type!=='all'&&w.type!==query.type)return false;
  if(query.authorId&&w.authorId!==query.authorId)return false;
  return true;
 });
 if(codeQuery){
  const exact=filtered.filter(w=>w.workCode===codeQuery);
  filtered=exact.length?exact:filtered.filter(w=>String(w.workCode||'').toLowerCase().includes(q.toLowerCase()));
 }else if(q){
  const lower=q.toLowerCase();
  filtered=filtered.filter(w=>{
   const user=(store.users||[]).find(u=>u.id===w.authorId);
   const hay=[w.workCode,w.title,w.summary,w.description,...(w.tags||[]),user?.name].filter(Boolean).join(' ').toLowerCase();
   return hay.includes(lower);
  });
 }
 if(query.sort==='popular'){
  filtered.sort((a,b)=>((b.stats?.views||0)+(b.stats?.promptCopies||0)*2)-((a.stats?.views||0)+(a.stats?.promptCopies||0)*2));
 }else{
  filtered.sort((a,b)=>String(b.approvedAt||b.updatedAt||'').localeCompare(a.approvedAt||a.updatedAt||''));
 }
 const total=filtered.length;
 const items=filtered.slice((page-1)*pageSize,page*pageSize).map(work=>publicWorkSummary(work,store,metrics.byId.get(work.id)));
 return {items,total,page,pageSize};
}

export function publicWorkLeaderboard(store,rawLimit,viewerId=null){
 const limit=rawLimit==null?10:Number(rawLimit);
 if(rawLimit!=null&&(!/^\d+$/.test(String(rawLimit))||!Number.isInteger(limit)||limit<1||limit>50)){
  throw invalid('排行榜数量须为 1 至 50 的整数');
 }
 const {ranked}=publishedWorkMetrics(store,viewerId);
 const items=ranked.slice(0,limit).map(entry=>publicWorkSummary(entry.work,store,entry,{allRanks:true}));
 return {items,top5:items.slice(0,5),top10Ids:ranked.slice(0,10).map(entry=>entry.work.id),total:ranked.length};
}

export function publicWorkDetail(store,idOrCode,viewerId=null){
 const work=resolvePublishedWork(store,idOrCode);
 const {byId}=publishedWorkMetrics(store,viewerId);
 const entry=work&&byId.get(work.id);
 if(!entry)throw invalid('作品不存在或未公开',404);
 const author=(store.users||[]).find(u=>u.id===work.authorId);
 const otherWorks=(store.creatorWorks||[])
  .filter(w=>w.authorId===work.authorId&&w.id!==work.id&&w.status==='published'&&!w.deletedAt)
  .sort((a,b)=>String(b.approvedAt||b.updatedAt||'').localeCompare(a.approvedAt||a.updatedAt||''))
  .slice(0,4)
  .map(other=>publicWorkSummary(other,store,byId.get(other.id)));
 return {
  work:publicWorkFull(work,store,entry),
  author:publicAuthor(author,store),
  versions:Array.isArray(work.versions)?work.versions:[],
  otherWorks
 };
}
