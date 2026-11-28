import {createHash,randomUUID} from 'node:crypto';
import {lstatSync,mkdirSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {canonicalPracticeUrl,practiceUrlKey,practiceTypes,practiceIndustryNames} from '../domain/ai-practices.mjs';
import {communityLimits,communityTopics,validateCommunityImage} from '../domain/community.mjs';
import {COMMUNITY_BOT_ID,COMMUNITY_EDITORIAL_ID,communityPlatformRole} from '../domain/community-editorial-identity.mjs';

const dayMs=86_400_000, maxAge=3*dayMs;
const hash=value=>createHash('sha256').update(value).digest('hex');
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const tidy=(value,max)=>Array.from(String(value||'').replace(/\s+/g,' ').trim()).slice(0,max).join('');
const titles=new Set(communityTopics.map(t=>t.id));
const shanghaiDay=ms=>new Date(ms+8*60*60*1000).toISOString().slice(0,10);
const textKey=title=>title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const imageSpec=image=>image&&typeof image.file==='string'&&/^[a-z0-9][a-z0-9-]{0,70}\.png$/i.test(image.file)&&text(image.alt,200);
const editorialId=id=>typeof id==='string'&&/^editorial-[a-z0-9][a-z0-9-]{0,69}$/.test(id);
const sourceProject=index=>new Map((index||[]).map(s=>[s.id,s.name]));
const skipSubjects=/博彩|彩票|未证实|传言|越狱|绕过.{0,12}(?:审核|安全|检测)|渗透|网络攻击|军用|武器|炸弹|病原|生物安全|\b(?:jailbreak|offensive cyber|malware|exploit development|military|weapon|pathogen|bioweapon)\b/i;
const substantiveNews=/agent|模型|\bAI\b|编码|编程|智能|算法|大模型|base model|benchmark|generative|llm|模型评测|工作流/i;
const botPostId=day=>'mijie-daily-'+day;
function editorialNews(){
 try{return new Map(JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url),'utf8')).drafts.map(d=>[d.source.canonicalUrl,d]));}
 catch{return new Map();}
}
// Reuse reviewed paraphrases exactly where provenance matches. Otherwise require a short complete source sentence with an actionable detail, not a tag or a restated headline.
const reportedDetail=/例如|具体|步骤|通过|利用|接入|调用|发布了?|支持了?|对比了?|采用|减少|超过|节省|识别|完成|\d+(?:\.\d+)?\s?(?:%|次|项|分|分钟|小时|条|个)/;
const genericLead=/^(?:本文|这篇|这里|点击|了解|欢迎|我们将|在本文中|值得一提|可结合|敬请)|报名从速|报名入口|适用场景和使用条件|原文链接|相关教程/;
function shortTakeaway({kind,summary,authorSummary,title}){
 if(authorSummary&&/[\u3400-\u9fff]/.test(authorSummary)&&(kind!=='practice'||reportedDetail.test(authorSummary))){
  const reviewed=tidy(authorSummary,210),sentence=reviewed.match(/[^。！？]+[。！？]/g)?.find(x=>x.length>=12&&x.length<=78);
  if(sentence)return {label:'要点',text:sentence};
  if(reviewed.length<=78&&reviewed.length>=18)return {label:'要点',text:reviewed};
 }
 const bullets=tidy(summary,480).match(/[^。！？]+[。！？]/g)||[];
 const heading=textKey(title);
 for(const bullet of bullets){
  const clean=bullet.trim();
  if(clean.length<18||clean.length>52||!/[\u3400-\u9fff]/.test(clean)||!reportedDetail.test(clean)||genericLead.test(clean)||skipSubjects.test(clean)||heading.includes(textKey(clean)))continue;
  return {label:'原文短摘',text:'「'+clean+'」'};
 }
 return null;
}

export function validateEditorialConfig(config){
 if(!config||!Array.isArray(config.posts)||config.posts.length>40||!imageSpec(config.dailyImage))throw Error('Invalid community editorial configuration');
 const used=new Set();
 for(const post of config.posts){
  if(!editorialId(post?.id)||used.has(post.id)||!titles.has(post.topic)||!text(post.title,communityLimits.title)||!text(post.body,communityLimits.body)||post.subtitle!==undefined&&post.subtitle!==''&&!text(post.subtitle,communityLimits.subtitle)||post.image!==undefined&&!imageSpec(post.image)||!Array.isArray(post.sources)||post.sources.length<1||post.sources.length>8)throw Error('Invalid community editorial post: '+(post?.id||'unknown'));
  const urls=new Set();
  for(const {label,url} of post.sources){
   const key=practiceUrlKey(url);if(!text(label,110)||!key||urls.has(key))throw Error('Invalid community editorial source: '+post.id);urls.add(key);
  }
  used.add(post.id);
 }
 return config;
}
const sources=(links=[])=>links.map(({label,url})=>({label:label.trim(),url:canonicalPracticeUrl(url)}));
const practiceAngles={
 commerce:'如果要借鉴，先拿少量真实商品验证分类边界，再比较人工返工量。',
 marketing:'如果要借鉴，先用一条旧素材盲评，把事实准确和改稿次数分开记录。',
 software:'如果要借鉴，先用非生产项目的小任务实测，把测试结果和人工复核时间一起记下来。',
 manufacturing:'如果要借鉴，先离线测试两批样品，分别统计漏判和误判，再考虑接入现有流程。',
 education:'如果要借鉴，先从可公开材料开始，看引用能否点回原文，敏感文档暂不上传。',
 research:'如果要借鉴，先复做一个小样本，确认数据范围、对照和可查来源。',
};
function angle(item){
 if(item.kind==='practice')return practiceAngles[item.industry]||'如果要借鉴，先挑一个现成小任务，对照原有流程，记下实际省了哪一步。';
 if(item.kind==='release')return '原文是发布方公告。我会先看版本、开通范围和用量限制，再决定值得拿哪项任务试。';
 if(/评测|基准|benchmark|evaluat/i.test(item.title))return '看到新分数，我会先核对测试集、模型版本和对照；不同条件下的数字不直接比较。';
 return '先顺着原文看实际发布或演示了什么，再区分可用功能、试验结果和作者判断。';
}
function digestCandidates(snapshot,now){
 const names=sourceProject(snapshot.sources),localNews=editorialNews(),result=[];
 const add=(row,{kind,title,date,source,summary='',authorSummary='',industry,type,primary=false})=>{
  const url=canonicalPracticeUrl(row.canonicalUrl),timestamp=Date.parse(date),clean=tidy(title,110),key=textKey(clean);
  if(!url||!text(source,220)||!Number.isFinite(timestamp)||timestamp>now||timestamp<now-maxAge||key.length<6||skipSubjects.test(clean+' '+tidy(summary,500)))return;
  const takeaway=shortTakeaway({kind,title:clean,summary,authorSummary});if(!takeaway)return;
  result.push({kind,title:clean,takeaway,primary,timestamp,url,urlKey:practiceUrlKey(url),key,source:tidy(source,55),industry,type,host:new URL(url).hostname.replace(/^www\./,'')});
 };
 for(const row of snapshot.practiceIndex?.records||[]){
  if(row.published!==true||row.practice?.origin!=='feed'||!Object.hasOwn(practiceTypes,row.practice.type))continue;
  add(row,{kind:'practice',title:row.title,date:row.publishedAt,source:row.practice.sourceName,summary:row.sourceExcerpt||'',authorSummary:row.practice.summary,industry:row.industryId,type:row.practice.type,primary:row.practice.role==='organization-author'});
 }
 for(const row of snapshot.timeline||[]){
  if(row.published!==true||row.kind!=='official-release'||row.sourceConflict?.fields?.length||!row.sourceSnapshot?.publishedAt||row.sourceSnapshot.url!==row.canonicalUrl)continue;
  add(row,{kind:'release',title:row.title,date:row.sourceSnapshot.publishedAt,source:row.sourceName,summary:row.sourceSnapshot.excerpt,primary:true});
 }
 for(const row of snapshot.news||[]){
  if(row.published!==true||row.dataMode!=='live_cache'||row.needsReview||row.sourceConflict?.fields?.length||!substantiveNews.test(row.displayTitle+' '+row.summary))continue;
  const draft=localNews.get(row.canonicalUrl);
  const reviewed=draft?.source.id===row.id&&draft.source.displayTitle===(row.originalTitle||row.displayTitle);
  if(reviewed)add(row,{kind:'news',title:draft.displayTitle,date:row.publishedAt,source:names.get(row.sourceId)||row.authorName,authorSummary:draft.summary});
 }
 return result.sort((a,b)=>b.timestamp-a.timestamp||a.url.localeCompare(b.url));
}
export function planDailyCommunityPost(snapshot,posts,now=Date.now()){
 const date=shanghaiDay(now),id=botPostId(date);
 if(posts.some(post=>post.id===id))return {status:'already-published',date};
 if(snapshot.readError)return {status:'content-unavailable',date};
 const existing=posts.filter(post=>[COMMUNITY_BOT_ID,COMMUNITY_EDITORIAL_ID].includes(post.authorId)),usedUrl=new Set(existing.flatMap(p=>(p.sourceLinks||[]).map(x=>practiceUrlKey(x.url)))),usedTitle=new Set(existing.flatMap(p=>p.digestSourceKeys||[])),candidates=digestCandidates(snapshot,now),selected=[];
 for(const item of candidates){
  if(usedUrl.has(item.urlKey)||usedTitle.has(item.key)||selected.some(other=>other.urlKey===item.urlKey||other.key===item.key||other.host===item.host))continue;
  selected.push(item);if(selected.length===2)break;
 }
 if(selected.length<2&&!selected.some(item=>item.primary))return {status:'not-enough-new-sources',date,qualifiedSources:selected.length};
 const one=selected.length===1;
 const body=[
  '早上好，我是觅解编辑部的整理机器人。我从最近的公开材料里挑了'+(one?'一条':'两条')+'，顺手记下值得核对的细节。',
  ...selected.map((item,index)=>[
   (index+1)+'｜'+item.title,
   '出处：'+item.source+'，'+shanghaiDay(item.timestamp)+(item.kind==='practice'?' · '+(practiceIndustryNames[item.industry]||'实际应用')+' / '+practiceTypes[item.type]:item.kind==='release'?' · 发布方公告':' · 公开报道'),
   item.takeaway.label+'：'+item.takeaway.text,
   angle(item),
  ].join('\n')),
  (one?'你会拿它去试哪项任务？':'你更想拿哪条去试试？')+'如果已用过，欢迎说说做成了什么、哪里还需要人来把关。',
 ].join('\n\n');
 return {status:'ready',date,post:{id,topic:'general',title:'AI 早读｜'+Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日的'+(one?'一条':'两条')+'新资料',subtitle:'公开来源小结，附阅读建议',body,sources:selected.map(item=>({label:item.source+' · 原文',url:item.url})),digestSourceKeys:selected.map(item=>item.key)}};
}
function readArtwork(spec,assetDir,ownerId,at){
 if(!spec)return null;
 const path=join(assetDir,spec.file),info=lstatSync(path);
 if(!info.isFile()||info.size>communityLimits.imageBytes||info.size<45)throw Error('Invalid community editorial artwork: '+spec.file);
 const bytes=readFileSync(path),contentHash=hash(bytes);
 const media={ownerId,id:'mijie-art-'+hash(ownerId+'\0'+contentHash+'\0'+spec.alt).slice(0,30),mimeType:'image/png',width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),byteSize:bytes.length,status:'ready',alt:spec.alt,contentHash,createdAt:at};
 try{validateCommunityImage(bytes,media);}catch{throw Error('Invalid community editorial PNG: '+spec.file);}
 return {media,bytes};
}
function saveArtwork(dir,{media,bytes}){
 mkdirSync(dir,{recursive:true,mode:0o700});
 const path=join(dir,media.id+'.png'),tmp=path+'.'+randomUUID()+'.tmp';
 try{
  try{const stat=lstatSync(path);if(!stat.isFile()||stat.size!==bytes.length||hash(readFileSync(path))!==media.contentHash)throw Error('Existing community artwork differs: '+media.id);return;}
  catch(error){if(error.code!=='ENOENT')throw error;}
  writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});
  renameSync(tmp,path);
 }finally{try{unlinkSync(tmp);}catch(error){if(error.code!=='ENOENT')throw error;}}
}
const collections=(store,key)=>{const value=store[key];if(value===undefined)return[];if(!Array.isArray(value)||value.some(x=>!x||typeof x!=='object'))throw Error('Invalid community collection: '+key);return value;};
function knownAuthor(users,id){
 const matches=users.filter(u=>u.id===id);
 if(matches.length>1||matches.length===1&&(!communityPlatformRole(matches[0])||matches[0].email||matches[0].passwordHash||matches[0].passwordSalt))throw Error('Reserved community editorial identity is occupied');
 return matches[0];
}
function knownPost(posts,{id},authorId){
 const matches=posts.filter(p=>p.id===id);
 if(matches.length>1||matches.length===1&&matches[0].authorId!==authorId)throw Error('Reserved community editorial post is occupied: '+id);
 return Boolean(matches.length);
}
export function runCommunityEditorial({mode,readStore,readContent,mutateBusinessStore,config,assetDir,mediaDir,now=Date.now()}){
 const {posts:seeds,dailyImage}=validateEditorialConfig(config);
 const store=readStore(),record=collections(store,'communityPosts');
 const daily=mode==='seed'?null:planDailyCommunityPost(readContent(),record,now);
 if(mode==='dry-run')return daily?.post?{status:daily.status,date:daily.date,postId:daily.post.id,sources:daily.post.sources.length}:daily;
 if(mode!=='seed'&&mode!=='daily')throw Error('Invalid community editorial mode');
 if(daily&&!daily.post)return daily;
 const seed=mode==='seed',authorId=seed?COMMUNITY_EDITORIAL_ID:COMMUNITY_BOT_ID,at=new Date(now).toISOString();
 const next=(seed?seeds:[{...daily.post,image:dailyImage}]).filter(post=>!knownPost(record,post,authorId));
 if(!next.length)return {status:'unchanged',added:0};
 knownAuthor(collections(store,'users'),authorId);
 const ready=next.map(post=>({post,art:readArtwork(post.image,assetDir,authorId,at)}));
 return mutateBusinessStore(fresh=>{
  const users=collections(fresh,'users'),posts=collections(fresh,'communityPosts'),media=collections(fresh,'communityMedia');
  const author=knownAuthor(users,authorId);
  const eligible=ready.filter(({post})=>!knownPost(posts,post,authorId));
  for(const {art} of eligible)if(art){
   const matches=media.filter(m=>m.id===art.media.id);
   if(matches.length>1||matches.length===1&&(matches[0].ownerId!==authorId||matches[0].contentHash!==art.media.contentHash||matches[0].status!=='ready'))throw Error('Reserved community artwork is occupied');
   saveArtwork(mediaDir,art);
   if(!matches.length)media.push(art.media);
  }
  if(!author)users.push({id:authorId,name:seed?'觅解编辑部':'觅解早读',communityPlatformRole:seed?'editorial':'bot',email:null,createdAt:at});
  for(const {post,art} of eligible)posts.push({
   id:post.id,authorId,title:post.title,subtitle:post.subtitle||'',body:post.body,topic:post.topic,imageIds:art?[art.media.id]:[],references:[],
   sourceLinks:sources(post.sources),...(post.digestSourceKeys?{digestSourceKeys:post.digestSourceKeys}:{}),
   status:'published',visibility:'public',createdAt:at,publishedAt:at,updatedAt:at,version:1,isTest:false,
  });
  fresh.users=users;fresh.communityPosts=posts;fresh.communityMedia=media;
  return {status:'published',added:eligible.length,postIds:eligible.map(({post})=>post.id),...(daily?{date:daily.date}:{})};
 });
}
