import {awardWorkApproval,awardLike,computeWorkPoints,workUseCount} from './points.mjs';
import {resolveEffectiveSearchConfig} from './admin-runtime-config.mjs';
import {savedPageTheme} from './work-page-theme.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {invalid} from './task-category.mjs';
import {isActiveCreator,creatorProfile,publicWorkAuthor} from './creator-profile.mjs';
import {communityAvatarUrl} from './community.mjs';
import {workMediaUrl} from './work-media.mjs';
import {isWorkLinkInput,isPublicWorkHttps,publicWorkHttps} from '../../src/modules/work-link-policy.js';
import {workLocalSandbox} from '../../src/modules/work-public-media.js';
import {LEGACY_DEFAULT_USED_MODELS,normalizeUsedModels} from '../../src/modules/work-models-catalog.js';

const config=JSON.parse(readFileSync(new URL('../../config/work-categories.json',import.meta.url),'utf8'));
const categoryMap=new Map(config.categories.map(c=>[c.id,new Set(c.subs.map(s=>s.id))]));
export const WORK_TYPES=new Set(['skill','app','case']);
export const WORK_STATUSES=new Set(['draft','pending_review','published','rejected']);
export const TRACK_EVENT_FIELDS={view:'views',copy_prompt:'promptCopies',demo_click:'demoClicks',download_click:'downloadClicks'};
const workStatFields=Object.values(TRACK_EVENT_FIELDS);
const deployModes=new Set(['local_package','online_service','open_source','prompt_skill']);
const runtimeTypes=new Set(['static_web','python_backend','node_backend','other_binary','none']);
const backendTypes=new Set(['python_backend','node_backend']);
const manifestFields={entryFile:300,installCommand:600,startCommand:600,envHints:1500};
const HOSTING_LIMIT=10;

export function isPublicWork(work){
 return work.status==='published'&&!work.deletedAt&&!work.moderationHidden&&
  (work.visibility===undefined||work.visibility==='public');
}

export function resolvePublishedWork(store,idOrCode){
 const raw=String(idOrCode||'').trim();
 if(!raw)return null;
 const codeQuery=normalizeWorkCodeQuery(raw);
 return (store.creatorWorks||[]).find(w=>{
  if(!isPublicWork(w))return false;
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

export function validateSafeHttpsUrl(value,fieldName='链接'){
 if(value===undefined||value===null||value==='')return '';
 if(!isWorkLinkInput(value))throw invalid(fieldName+'格式或长度无效');
 const trimmed=value.trim();
 if(!trimmed)return '';
 let url;
 try{url=new URL(trimmed);}catch{throw invalid(fieldName+'必须是有效的 HTTPS 网址');}
 if(!isPublicWorkHttps(url)){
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
 if(value===null)return [];
 if(!Array.isArray(value)||value.length>6)throw invalid('效果图最多 6 张');
 const allowedExisting=new Set(existing.map(img=>img.id));
 const out=[],seen=new Set();
 for(const item of value){
  const id=attachmentId(item,'效果图');
  if(!id||seen.has(id))continue;
  const workMedia=(store.workMedia||[]).find(media=>media.id===id&&media.kind==='cover'&&!media.deletedAt);
  const legacyMedia=(store.communityMedia||[]).find(media=>media.id===id&&!media.deletedAt);
  if(!workMedia&&!legacyMedia)throw invalid('包含无效或已删除的图片资源');
  const allowed=workMedia?workMedia.ownerId===authorId:legacyMedia.ownerId===authorId||allowedExisting.has(id);
  if(!allowed)throw invalid('只能使用本人上传的图片');
  seen.add(id);
  const url=workMedia?workMediaUrl(id):'/api/public/community/media/'+id;
  out.push({id,url,alt:cleanText(item.alt,120,'图片描述')||'作品效果图'});
 }
 return out;
}

function attachmentId(value,name){
 if(value===null||value===undefined)return '';
 const id=typeof value==='string'?value:value?.id;
 if(typeof id!=='string'||!id||id.length>100)throw invalid(name+'格式无效');
 return id;
}

function packageDetails(record){
 const {id,fileName,byteSize,sha256,fileCount,uncompressedBytes,hasIndexHtml,hasServerScripts,detectedRuntime,entryHint,uploadedAt}=record;
 return {id,fileName,byteSize,sha256,fileCount,uncompressedBytes,hasIndexHtml,hasServerScripts,detectedRuntime,entryHint,uploadedAt};
}

function cleanPackage(store,authorId,input){
 const id=attachmentId(input,'压缩包');
 if(!id)return null;
 const record=(store.workPackages||[]).find(file=>file.id===id&&file.ownerId===authorId&&!file.deletedAt);
 if(!record)throw invalid('只能使用本人上传的有效压缩包');
 return packageDetails(record);
}

function cleanDemoMedia(store,authorId,input){
 const id=attachmentId(input,'演示媒体');
 if(!id)return null;
 const record=(store.workMedia||[]).find(media=>media.id===id&&media.ownerId===authorId&&media.kind==='demo'&&!media.deletedAt);
 if(!record)throw invalid('只能使用本人上传的有效演示媒体');
 return {id:record.id,url:workMediaUrl(record.id),mimeType:record.mimeType,byteSize:record.byteSize,
  durationHint:cleanText(input?.durationHint,60,'演示时长')};
}

function defaultDeployModes(type,demoUrl){
 return [...(type==='skill'?['prompt_skill']:[]),...(demoUrl?['online_service']:[])];
}

function cleanDeployModes(value,type,demoUrl){
 if(value===undefined)return defaultDeployModes(type,demoUrl);
 const modes=typeof value==='string'?[value]:value;
 if(!Array.isArray(modes)||modes.length>4||modes.some(mode=>!deployModes.has(mode)))throw invalid('运行方式无效');
 const selected=new Set(modes.filter(mode=>mode!=='prompt_skill'));
 if(type==='skill')selected.add('prompt_skill');
 return [...deployModes].filter(mode=>selected.has(mode));
}

function cleanRuntimeManifest(value){
 if(value!=null&&(typeof value!=='object'||Array.isArray(value)))throw invalid('启动清单格式无效');
 return Object.fromEntries(Object.entries(manifestFields).map(([key,max])=>[key,cleanText(value?.[key],max,'启动清单')]));
}

function cleanEmbedPermission(value){
 if(value===undefined)return false;
 if(typeof value!=='boolean')throw invalid('体验链接的嵌入选项无效');
 return value;
}

function hasBackend(work){
 return backendTypes.has(work.runtimeType);
}

function requiredUsedModels(input){
 const models=normalizeUsedModels(input,{strict:true});
 if(!models.length)throw invalid('请至少选择一个本案例使用的模型');
 return models;
}

function modelProjection(work){
 // Keep legacy defaults out of storage and out of the original version fingerprints.
 const usedModels=normalizeUsedModels(work.usedModels?.length?work.usedModels:LEGACY_DEFAULT_USED_MODELS);
 return {usedModels,modelCompanies:[...new Set(usedModels.map(item=>item.company))]};
}

export function canRunOnPlatform(work){
 return Boolean((work.packageFile?.id&&workLocalSandbox(work))||
  (work.runtimeStatus==='top10_hosted'&&publicWorkHttps(work.sandboxUrl))||
  (work.allowDemoEmbed===true&&publicWorkHttps(work.demoUrl)));
}

function runtimeProjection(work,hostedEligible){
 const runtimeStatus=work.runtimeStatus||(work.demoUrl?'external_live':'none');
 if(runtimeStatus==='top10_hosted'&&!hostedEligible)return {runtimeStatus:'queued_for_sandbox',sandboxUrl:''};
 return {runtimeStatus,sandboxUrl:work.sandboxUrl||''};
}

function publicRuntimeFields(work,hostedEligible){
 const pkg=work.packageFile;
 const media=work.demoVideo;
 return {
  deployMode:work.deployMode||defaultDeployModes(work.type,work.demoUrl),
  runtimeType:work.runtimeType||'none',
  ...runtimeProjection(work,hostedEligible),
  ...(!hostedEligible&&work.runtimeStatus==='static_sandbox'?{sandboxUrl:''}:{}),
  demoUrl:work.demoUrl||'',
  allowDemoEmbed:work.allowDemoEmbed===true,
  repoUrl:work.repoUrl||'',
  runtimeManifest:cleanRuntimeManifest(work.runtimeManifest),
  packageFile:pkg?{id:pkg.id,fileName:pkg.fileName,byteSize:pkg.byteSize,sha256:pkg.sha256,hasIndexHtml:pkg.hasIndexHtml}:null,
  demoVideo:media?{id:media.id,url:workMediaUrl(media.id),mimeType:media.mimeType,byteSize:media.byteSize,durationHint:media.durationHint||''}:null
 };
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
 if(work?.usedModels?.length)canonical.usedModels=normalizeUsedModels(work.usedModels);
 if(work?.packageFile)canonical.packageSha256=String(work.packageFile.sha256||'');
 if(work?.repoUrl)canonical.repoUrl=work.repoUrl;
 if(work?.runtimeType&&work.runtimeType!=='none')canonical.runtimeType=work.runtimeType;
 if(Object.values(work?.runtimeManifest||{}).some(Boolean))canonical.runtimeManifest=work.runtimeManifest;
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
 if(!isActiveCreator(store.users.find(user=>user.id===userId)))throw invalid('当前账号不能打星',403);
 const workId=work.id,id=userId+':'+workId;
 const rows=store.workStars??=[];
 if(starred){
  if(!rows.some(row=>row.workId===workId&&row.userId===userId)){
   rows.push({id,userId,workId,createdAt});
   awardLike(store,'work',workId,work.authorId,userId,createdAt);
  }
 }else{
  store.workStars=rows.filter(row=>row.workId!==workId||row.userId!==userId);
 }
 const voters=workStarUsers(store,workId);
 voters.delete(work.authorId);
 return {starred,starsCount:voters.size};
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
  .filter(work=>isPublicWork(work)&&activeIds.has(work.authorId))
  .map(work=>{
   const stars=usersByWork.get(work.id);
   const stats=workStatistics(work);
   const starsCount=(stars?.size||0)-Number(Boolean(stars?.has(work.authorId)));
   const points=computeWorkPoints(store,work,stats,starsCount);
   // Keep the historic view-inclusive usage tie-breaker, without double-counting views in points.
   return {work,stats,points,starsCount,usesCount:stats.views+workUseCount(work,stats),
    viewerStarred:Boolean(viewerId&&stars?.has(viewerId)),publishedAt:Date.parse(work.approvedAt||work.updatedAt)||0};
  })
  .sort((a,b)=>b.points-a.points||b.starsCount-a.starsCount||b.usesCount-a.usesCount||b.publishedAt-a.publishedAt||
   (a.work.id<b.work.id?-1:a.work.id>b.work.id?1:0));
 const publishedIds=new Set(ranked.map(entry=>entry.work.id));
 const pins=resolveEffectiveSearchConfig().caseDeployment.pinnedWorkIds;
 const pinned=new Set([...new Set(pins)].filter(id=>publishedIds.has(id)).slice(0,HOSTING_LIMIT));
 let remaining=HOSTING_LIMIT-pinned.size;
 const byId=new Map(ranked.map((entry,index)=>{
  entry.pointsRank=entry.rank=index+1;
  entry.deploymentMode=pinned.has(entry.work.id)?'pinned':remaining>0?'auto_top10':'none';
  if(entry.deploymentMode==='auto_top10')remaining--;
  entry.hostedEligible=entry.deploymentMode!=='none';
  entry.canTryOnPlatform=entry.hostedEligible&&canRunOnPlatform(entry.work);
  return [entry.work.id,entry];
 }));
 return {ranked,byId};
}

function publicAuthor(user,store){
 const {headline,schoolId,schoolName,major}=creatorProfile(store,user);
 return {id:user.id,name:String(user.name||'创作者').slice(0,80),avatarUrl:communityAvatarUrl(user),headline,schoolId,schoolName,major};
}

export function publicWorkSummary(work,store,entry){
 const {stats,starsCount,usesCount,viewerStarred,rank:starRank,hostedEligible,canTryOnPlatform}=entry;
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
  ...modelProjection(work),
  ...publicRuntimeFields(work,hostedEligible),
  coverImages:Array.isArray(work.coverImages)?work.coverImages.map(({id,url,alt})=>({id,url,alt})):[],
  tags:Array.isArray(work.tags)?work.tags.filter(tag=>typeof tag==='string'):[],
  currentVersion:work.currentVersion||1,
  fingerprint:work.fingerprint,
  approvedAt:work.approvedAt,
  updatedAt:work.updatedAt,
  stats,starsCount,usesCount,viewerStarred,starRank,points:entry.points,pointsRank:entry.pointsRank,
  hostedEligible,canTryOnPlatform,deploymentMode:entry.deploymentMode
 };
}

function publicWorkFull(work,store,entry){
 return {
  ...publicWorkSummary(work,store,entry),
  description:work.description||'',
  pageTheme:savedPageTheme(work.pageTheme),
  videoUrl:work.videoUrl||'',
  installPrompt:work.installPrompt||'',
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
 const {deployMode=[],runtimeType='none',packageFile}=work;
 if(deployMode.includes('local_package')&&(!packageFile||runtimeType==='none'))throw invalid('请选择程序类型并上传 ZIP 压缩包');
 if(deployMode.includes('online_service')&&!work.demoUrl)throw invalid('请填写 HTTPS 体验链接');
 if(deployMode.includes('open_source')&&!work.repoUrl&&!packageFile)throw invalid('请填写开源仓库链接或上传 ZIP 压缩包');
 if(runtimeType!=='none'&&!packageFile)throw invalid('此程序类型需要上传 ZIP 压缩包');
 if(runtimeType==='static_web'&&(!packageFile.hasIndexHtml||packageFile.hasServerScripts)){
  throw invalid('静态应用需包含 index.html，且只能使用前端文件');
 }
}

function validateReviewAttachments(store,work){
 const packageFile=cleanPackage(store,work.authorId,work.packageFile);
 cleanDemoMedia(store,work.authorId,work.demoVideo);
 if(work.coverImages?.length)cleanCoverImages(store,work.authorId,work.coverImages,work.coverImages);
 validateSubmissionFields({...work,packageFile});
 return packageFile?(store.workPackages||[]).find(record=>record.id===packageFile.id&&record.ownerId===work.authorId):null;
}

function workReviewFields(work){
 const {category,subCategory,videoUrl,coverImages,deployMode,runtimeType,allowDemoEmbed,packageFile,demoVideo}=work;
 return JSON.stringify({category,subCategory,videoUrl:videoUrl||'',coverImages:coverImages||[],
  deployMode:deployMode||defaultDeployModes(work.type,work.demoUrl),runtimeType:runtimeType||'none',
  allowDemoEmbed:allowDemoEmbed===true,packageId:packageFile?.id||'',demoVideo:demoVideo||null});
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
 const usedModels=requiredUsedModels(input.usedModels===undefined?existing?.usedModels:input.usedModels);
 const tags=input.tags!==undefined?cleanTags(input.tags):(existing?.tags||[]);
 const coverImages=input.coverImages!==undefined?cleanCoverImages(store,authorId,input.coverImages,existing?.coverImages||[]):(existing?.coverImages||[]);
 const monetization=normalizeMonetization(input.monetization,existing?.monetization);
 const deployMode=cleanDeployModes(input.deployMode!==undefined?input.deployMode:existing?.deployMode,type,demoUrl);
 const runtimeType=input.runtimeType!==undefined?input.runtimeType:(existing?.runtimeType||'none');
 if(!runtimeTypes.has(runtimeType))throw invalid('程序类型无效');
 const allowDemoEmbed=cleanEmbedPermission(input.allowDemoEmbed!==undefined?input.allowDemoEmbed:existing?.allowDemoEmbed)&&Boolean(demoUrl);
 const repoUrl=input.repoUrl!==undefined?validateSafeHttpsUrl(input.repoUrl,'开源仓库链接'):(existing?.repoUrl||'');
 const runtimeManifest=cleanRuntimeManifest(input.runtimeManifest??existing?.runtimeManifest);
 const packageFile=cleanPackage(store,authorId,input.packageFile!==undefined?input.packageFile:existing?.packageFile);
 const demoVideo=cleanDemoMedia(store,authorId,input.demoVideo!==undefined?input.demoVideo:existing?.demoVideo);
 return {type,category,subCategory,title,summary,description,installPrompt,videoUrl,demoUrl,downloadUrl,tags,usedModels,
  coverImages,monetization,deployMode,runtimeType,allowDemoEmbed,repoUrl,runtimeManifest,packageFile,demoVideo};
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
  runtimeStatus:'none',
  sandboxUrl:'',
  status:submit?'pending_review':'draft',
  reviewNote:'',
  reviewedBy:null,
  pendingChangeNote:'',
  submittedAt:submit?now:null,
  reviewedAt:null,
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

function startWorkReview(work,now){
 work.status='pending_review';
 work.submittedAt=now;
 work.reviewedAt=null;
 work.reviewedBy=null;
 work.reviewNote='';
}

export function updateWork(store,authorId,workId,input,now=new Date().toISOString()){
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 if(work.authorId!==authorId)throw invalid('无权修改他人作品',403);
 const prevFp=computeWorkFingerprint(work);
 const prevMedia=workReviewFields(work);
 const fields=validateWorkInput(store,authorId,input,work);
 const nextFp=computeWorkFingerprint({authorId,...fields});
 const nextMedia=workReviewFields(fields);
 const changed=prevFp!==nextFp||prevMedia!==nextMedia;
 const changeNote=input.changeNote!==undefined?cleanText(input.changeNote,200,'更新说明'):'';
 Object.assign(work,fields,{updatedAt:now});
 if(work.status==='published'){
  if(changed){
   work.runtimeStatus='none';
   work.sandboxUrl='';
   work.pendingChangeNote=changeNote||'内容更新';
   if(input.submit===false)work.status='draft';
   else{
    validateSubmissionFields(work);
    startWorkReview(work,now);
   }
  }
 }else if(input.submit===true){
  validateSubmissionFields(work);
  startWorkReview(work,now);
  if(changeNote)work.pendingChangeNote=changeNote;
 }
 work.fingerprint=nextFp;
 return structuredClone(work);
}

export function submitWork(store,authorId,workId,now=new Date().toISOString(),usedModels=undefined){
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 if(work.authorId!==authorId)throw invalid('无权提交他人作品',403);
 if(work.status==='published')throw invalid('作品已处于过审发布状态',400);
 const models=requiredUsedModels(usedModels===undefined?work.usedModels:usedModels);
 validateReviewAttachments(store,{...work,usedModels:models});
 work.usedModels=models;
 work.fingerprint=computeWorkFingerprint(work);
 startWorkReview(work,now);
 work.updatedAt=now;
 return structuredClone(work);
}

export function deleteWork(store,authorId,workId,now=new Date().toISOString()){
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 if(work.authorId!==authorId)throw invalid('无权删除他人作品',403);
 work.deletedAt=now;
 work.runtimeStatus='none';
 work.sandboxUrl='';
 work.updatedAt=now;
 return {deleted:true,id:work.id};
}

function ownWorkDetail(work,entry){
 const {rank:starRank=null,hostedEligible=false,canTryOnPlatform=false}=entry||{};
 return {
  ...structuredClone(work),...modelProjection(work),
  pageTheme:savedPageTheme(work.pageTheme),deployMode:work.deployMode||defaultDeployModes(work.type,work.demoUrl),
  runtimeType:work.runtimeType||'none',...runtimeProjection(work,hostedEligible),
  starRank,hostedEligible,canTryOnPlatform,deploymentMode:entry?.deploymentMode||'none',
  submittedAt:work.submittedAt||(work.status==='draft'?null:work.createdAt||null),approvedAt:work.approvedAt||null,
  reviewedAt:work.reviewedAt||(work.status==='published'?work.approvedAt:work.status==='rejected'?work.updatedAt:null)||null,
  updatedAt:work.updatedAt||work.createdAt||null
 };
}

export function listOwnWorks(store,authorId){
 const {byId}=publishedWorkMetrics(store);
 return (store.creatorWorks||[])
  .filter(w=>w.authorId===authorId&&!w.deletedAt)
  .sort((a,b)=>String(b.updatedAt||'').localeCompare(a.updatedAt||''))
  .map(w=>ownWorkDetail(w,byId.get(w.id)));
}

export function adminListWorks(store,adminUser,{status='pending_review'}={}){
 if(!isWorkAdmin(adminUser))throw invalid('仅管理员可访问作品审核队列',403);
 const {byId}=publishedWorkMetrics(store);
 const items=(store.creatorWorks||[])
  .filter(w=>!w.deletedAt&&(status==='all'||!status||w.status===status))
  .sort((a,b)=>String(b.updatedAt||'').localeCompare(a.updatedAt||''))
  .map(w=>{
   const user=(store.users||[]).find(u=>u.id===w.authorId);
   return {...ownWorkDetail(w,byId.get(w.id)),configuredSandboxUrl:w.runtimeStatus==='top10_hosted'?w.sandboxUrl||'':'',
    author:user?publicAuthor(user,store):null};
  });
 return {items,total:items.length};
}

export function approveWork(store,workId,adminUser,note='',now=Date.now(),{prepareStatic}={}){
 if(!isWorkAdmin(adminUser))throw invalid('仅管理员可执行作品审核',403);
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 const cleanNote=cleanText(note,500,'审核备注');
 const iso=new Date(now).toISOString();
 // The existing review queue can contain submissions from before model selection.
 // New writes and submissions always validate the author's selection before entering it.
 if(work.usedModels!=null&&(!Array.isArray(work.usedModels)||work.usedModels.length))requiredUsedModels(work.usedModels);
 const trustedPackage=validateReviewAttachments(store,work);
 let runtimeStatus=work.demoUrl?'external_live':'none';
 let sandboxUrl='';
 if(work.runtimeType==='static_web'){
  if(!prepareStatic)throw invalid('静态沙箱暂不可用',503);
  prepareStatic({...work,packageFile:trustedPackage});
  runtimeStatus='static_sandbox';
  sandboxUrl='/sandbox/works/'+work.id+'/index.html';
 }else if(hasBackend(work))runtimeStatus='queued_for_sandbox';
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
 work.runtimeStatus=runtimeStatus;
 work.sandboxUrl=sandboxUrl;
 work.fingerprint=fp;
 work.reviewedBy=adminUser.id;
 work.reviewNote=cleanNote;
 work.pendingChangeNote='';
 work.reviewedAt=iso;
 work.updatedAt=iso;
 if(isPublicWork(work)&&isActiveCreator(store.users?.find(user=>user.id===work.authorId)))awardWorkApproval(store,work,now);
 return structuredClone(work);
}

export function rejectWork(store,workId,adminUser,note='',now=Date.now()){
 if(!isWorkAdmin(adminUser))throw invalid('仅管理员可执行作品审核',403);
 const work=(store.creatorWorks||[]).find(w=>w.id===workId&&!w.deletedAt);
 if(!work)throw invalid('作品不存在',404);
 const cleanNote=cleanText(note,500,'退回原因');
 work.status='rejected';
 work.runtimeStatus='none';
 work.sandboxUrl='';
 work.reviewNote=cleanNote||'未通过审核，请修改后重新提交';
 work.reviewedBy=adminUser.id;
 work.reviewedAt=new Date(now).toISOString();
 work.updatedAt=work.reviewedAt;
 return structuredClone(work);
}

export function configureWorkRuntime(store,workId,adminUser,sandboxUrl,siteOrigin,rankedStore=store){
 if(!isWorkAdmin(adminUser))throw invalid('仅管理员可配置作品托管',403);
 const work=(store.creatorWorks||[]).find(item=>item.id===workId&&!item.deletedAt);
 if(!work||work.status!=='published'||!hasBackend(work))throw invalid('只可配置已发布的 Python 或 Node 作品',404);
 const url=validateSafeHttpsUrl(sandboxUrl,'托管链接');
 if(url&&new URL(url).hostname===new URL(siteOrigin).hostname)throw invalid('请填写独立运行服务器的网址');
 if(url&&!publishedWorkMetrics(rankedStore).byId.get(workId)?.hostedEligible)throw invalid('当前作品未获得 10 个托管名额之一',409);
 work.runtimeStatus=url?'top10_hosted':'queued_for_sandbox';
 work.sandboxUrl=url;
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
 const items=ranked.slice(0,limit).map(entry=>publicWorkSummary(entry.work,store,entry));
 return {items,top5:items.slice(0,5),top10Ids:ranked.slice(0,HOSTING_LIMIT).map(entry=>entry.work.id),total:ranked.length};
}

export function publicWorkDetail(store,idOrCode,viewerId=null,easyWriteAuthorId=null){
 const work=resolvePublishedWork(store,idOrCode);
 const metrics=publishedWorkMetrics(store,viewerId);
 const {byId}=metrics;
 const entry=work&&byId.get(work.id);
 if(!entry)throw invalid('作品不存在或未公开',404);
 const author=(store.users||[]).find(u=>u.id===work.authorId);
 const otherWorks=(store.creatorWorks||[])
  .filter(w=>w.authorId===work.authorId&&w.id!==work.id&&byId.has(w.id))
  .sort((a,b)=>String(b.approvedAt||b.updatedAt||'').localeCompare(a.approvedAt||a.updatedAt||''))
  .slice(0,4)
  .map(other=>publicWorkSummary(other,store,byId.get(other.id)));
 return {
  work:publicWorkFull(work,store,entry),
  author:publicWorkAuthor(store,author,viewerId,{easyWriteAuthorId,currentId:work.id,metrics}),
  versions:Array.isArray(work.versions)?work.versions:[],
  otherWorks
 };
}
