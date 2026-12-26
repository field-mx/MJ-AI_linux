import {creatorProfile} from './creator-profile.mjs';
import {followedCommunityAuthorIds} from './follows.mjs';
import {createHash} from 'node:crypto';
import {normalizePostReferences} from './public-reference-types.mjs';
import {toPublicProvider} from './provider-public.mjs';
import {communityPlatformRole} from './community-editorial-identity.mjs';
import {isActiveCreator} from './creator-profile.mjs';

export const communityTopics=Object.freeze([
 {id:'general',name:'通用交流'},{id:'practice',name:'经验分享'},{id:'tools',name:'工具使用'},
 {id:'question',name:'AI提问'},{id:'help',name:'求助帖'},{id:'works',name:'作品展示'},{id:'industry',name:'行业应用'}
]);
export const communityLimits=Object.freeze({query:100,title:200,subtitle:60,body:20000,images:9,imageBytes:8*1024*1024,commentImageBytes:5*1024*1024,videoBytes:25*1024*1024,pageSize:12,maxPageSize:40,maxPage:10000,tags:5,tagLength:20});
const ids=/^[a-zA-Z0-9_-]{1,80}$/;
const tagChars=/^[\u4e00-\u9fff\p{L}\p{N}_-]{1,20}$/u;
const topics=new Map(communityTopics.map(topic=>[topic.id,topic.name]));
const mimeExtensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
export const communityMediaExtension=mimeType=>Object.hasOwn(mimeExtensions,mimeType)?mimeExtensions[mimeType]:null;
const invalid=(message='社区资料暂时无法读取，请稍后重试。',status=503)=>Object.assign(new Error(message),{status});
const missing=()=>invalid('帖子不存在或未公开。',404);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const validText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
export function normalizeCommunityTags(tags){
 if(tags===undefined||tags===null)return [];
 if(!Array.isArray(tags))throw invalid('话题标签格式无效。',400);
 const out=[],seen=new Set();
 for(const raw of tags){
  if(typeof raw!=='string')throw invalid('话题标签格式无效。',400);
  const cleaned=raw.trim().replace(/^#+/,'').trim();
  if(!cleaned)continue;
  if(cleaned.length>communityLimits.tagLength||!tagChars.test(cleaned))throw invalid('单个话题标签须为 1—20 字（支持中英文、数字、_、-）。',400);
  const key=cleaned.toLowerCase();
  if(seen.has(key))continue;
  seen.add(key);
  out.push(cleaned);
  if(out.length>communityLimits.tags)throw invalid('最多添加 5 个话题标签。',400);
 }
 return out;
}
function isRealOperator(store,userId){
 if(!userId||!Array.isArray(store?.users))return false;
 const u=store.users.find(x=>object(x)&&x.id===userId);
 return Boolean(u&&u.isAdmin&&!u.isDemo&&u.emailVerifiedAt&&!u.disabledAt);
}
export function communityLikeStats(store,viewerId=null){
 const postCounts=new Map(),replyCounts=new Map(),viewerPosts=new Set(),viewerReplies=new Set();
 for(const row of collection(store,'communityLikes')){
  if(row.targetType==='post'&&typeof row.targetId==='string'){
   postCounts.set(row.targetId,(postCounts.get(row.targetId)||0)+1);
   if(viewerId&&row.actorId===viewerId)viewerPosts.add(row.targetId);
  }else if(row.targetType==='reply'&&typeof row.targetId==='string'){
   replyCounts.set(row.targetId,(replyCounts.get(row.targetId)||0)+1);
   if(viewerId&&row.actorId===viewerId)viewerReplies.add(row.targetId);
  }
 }
 return {postCounts,replyCounts,viewerPosts,viewerReplies};
}
export function communityBookmarkStats(store,viewerId=null){
 const counts=new Map(),viewerBookmarks=new Set();
 for(const row of collection(store,'communityBookmarks')){
  if(typeof row.postId==='string'){
   counts.set(row.postId,(counts.get(row.postId)||0)+1);
   if(viewerId&&row.actorId===viewerId)viewerBookmarks.add(row.postId);
  }
 }
 return {counts,viewerBookmarks};
}
export function communityCommentCounts(store){
 const counts=new Map();
 for(const row of collection(store,'communityReplies')){
  if(row.status==='published'&&!row.moderationHidden&&!row.deletedAt&&typeof row.postId==='string'){
   counts.set(row.postId,(counts.get(row.postId)||0)+1);
  }
 }
 return counts;
}
function collection(store,key){const rows=store[key];if(rows===undefined)return[];if(!Array.isArray(rows)||rows.some(row=>!object(row)))throw invalid();return rows;}
function unique(rows){const seen=new Set();for(const row of rows){if(typeof row.id==='string'&&seen.has(row.id))throw invalid();seen.add(row.id);}return rows;}
function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))return false;
 const [y,m,d]=value.slice(0,10).split('-').map(Number),day=new Date(0);day.setUTCFullYear(y,m-1,d);day.setUTCHours(0,0,0,0);
 return day.toISOString().slice(0,10)===value.slice(0,10);
}
export function communityMediaRecord(row){
 if(!object(row)||typeof row.id!=='string'||typeof row.ownerId!=='string'||!ids.test(row.id)||!ids.test(row.ownerId)||!Object.hasOwn(mimeExtensions,row.mimeType)||!Number.isSafeInteger(row.byteSize)||row.byteSize<1||row.byteSize>communityLimits.imageBytes||!Number.isSafeInteger(row.width)||!Number.isSafeInteger(row.height)||row.width<1||row.height<1||row.width>20000||row.height>20000||row.width*row.height>80000000||row.status!=='ready'||row.alt!==undefined&&(typeof row.alt!=='string'||row.alt.length>200))return null;
 return {id:row.id,ownerId:row.ownerId,mimeType:row.mimeType,byteSize:row.byteSize,width:row.width,height:row.height,status:'ready',alt:row.alt?.trim()||'帖子配图'};
}
export const videoTypes=Object.freeze({'video/mp4':'mp4','video/webm':'webm'});
export function communityVideoRecord(row){
 if(!row||row.kind!=='video'||typeof row.id!=='string'||!ids.test(row.id)||typeof row.ownerId!=='string'||!ids.test(row.ownerId)||
    row.deletedAt||row.status!=='ready'||!Object.hasOwn(videoTypes,row.mimeType)||row.extension!==videoTypes[row.mimeType]||
    !Number.isSafeInteger(row.byteSize)||row.byteSize<1||row.byteSize>communityLimits.videoBytes)return null;
 const {id,ownerId,mimeType,byteSize,extension}=row;
 return {id,ownerId,mimeType,byteSize,extension,kind:'video',status:'ready'};
}
export function postVideo(media,post,scope='public'){
 if(!post.video)return null;
 const row=communityVideoRecord(media.find(item=>item.id===post.video.id));
 if(!row||row.ownerId!==post.authorId)return null;
 const {id,mimeType,byteSize,extension,kind}=row;
 return {id,mimeType,byteSize,extension,kind,url:'/api/'+scope+'/community/media/'+id};
}
const mediaRecord=communityMediaRecord;
function commentImage(store,ownerId,id){
 const matches=(store.communityMedia||[]).filter(row=>row.id===id);
 const candidate=matches.length===1&&!matches[0].deletedAt&&mediaRecord(matches[0]);
 return candidate&&candidate.ownerId===ownerId&&candidate.byteSize<=communityLimits.commentImageBytes?candidate:null;
}
export function checkedCommentImageIds(store,ownerId,imageIds){
 if(!Array.isArray(imageIds)||imageIds.length>3||new Set(imageIds).size!==imageIds.length||
    imageIds.some(id=>typeof id!=='string'||!ids.test(id)))throw invalid('评论最多附带 3 张不同的图片。',400);
 if(imageIds.some(id=>!commentImage(store,ownerId,id)))throw invalid('请使用本人上传、不超过 5 MB 的图片。',403);
 return [...imageIds];
}
export function commentImageFields(store,row,scope='public'){
 if(!Array.isArray(row.imageIds)||!row.imageIds.length||row.imageIds.length>3)return {};
 const images=row.imageIds.flatMap(id=>{
  const media=commentImage(store,row.authorId,id);
  if(!media)return [];
  return [{id,url:'/api/'+scope+'/community/media/'+id,width:media.width,height:media.height,alt:'评论图片'}];
 });
 return images.length?{images,...(scope==='me'?{imageIds:images.map(image=>image.id)}:{})}:{};
}
export function communityPostReferences(post){try{return normalizePostReferences(post.references??[]);}catch{throw invalid();}}
function authorPublicProfile(store,authorId){const profiles=(Array.isArray(store.providerPublicProfiles)?store.providerPublicProfiles:[]).filter(p=>p&&p.ownerId===authorId).map(p=>toPublicProvider(p,store)).filter(p=>p&&typeof p.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(p.id)&&validText(p.displayName,40));return profiles.length===1?{publicProfile:{id:profiles[0].id,displayName:profiles[0].displayName}}:{};}
function publicEditorialFields(post,author){
 const role=communityPlatformRole(author);if(!role)return {};
 const sourceLinks=(Array.isArray(post.sourceLinks)?post.sourceLinks:[]).slice(0,8).flatMap(entry=>{
  if(!validText(entry?.label,110)||!validText(entry?.url,2048))return [];
  try{const url=new URL(entry.url);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?[{label:entry.label,url:url.href}]:[];}catch{return [];}
 });
 return {editorial:true,automation:role==='bot',sourceLinks};
}
export function communityAvatarUrl(user){
 return user.avatarAt && /^[a-zA-Z0-9-]{1,64}$/.test(user.id) ? "/api/public/community/avatars/"+user.id+"?v="+encodeURIComponent(user.avatarAt) : null;
}
function published(store,viewerId=null){
 if(!object(store))throw invalid();
 const posts=unique(collection(store,'communityPosts')),media=unique(collection(store,'communityMedia')),users=collection(store,'users');
 const likes=communityLikeStats(store),bookmarks=communityBookmarkStats(store),comments=communityCommentCounts(store);
 const authorProfiles=new Map(),following=followedCommunityAuthorIds(store,viewerId);
 return posts.filter(post=>post.status==='published'&&post.visibility==='public'&&!post.moderationHidden&&!post.deletedAt).flatMap(post=>{
  const authors=users.filter(user=>user.id===post.authorId),author=authors.length===1?authors[0]:null;
  if(!author||author.disabledAt||typeof author.id!=='string'||!ids.test(author.id)||!validText(author.name,80)||author.isDemo&&post.isTest!==true)return[];
  const video=postVideo(media,post);
  if(typeof post.id!=='string'||typeof post.authorId!=='string'||!ids.test(post.id)||!ids.test(post.authorId)||!validText(post.title,communityLimits.title)||(!validText(post.body,communityLimits.body)&&!(video&&post.body===''))||!topics.has(post.topic)||!date(post.publishedAt)||!date(post.updatedAt)||!Number.isSafeInteger(post.version)||post.version<1||post.isTest!==undefined&&typeof post.isTest!=='boolean'||post.imageIds!==undefined&&(!Array.isArray(post.imageIds)||post.imageIds.length>communityLimits.images||post.imageIds.some(id=>typeof id!=='string'||!ids.test(id))||new Set(post.imageIds).size!==post.imageIds.length))throw invalid();
  const images=(post.imageIds||[]).flatMap(id=>{const item=mediaRecord(media.find(item=>item.id===id));return item&&item.ownerId===post.authorId?[{id:item.id,url:'/api/public/community/media/'+item.id,alt:item.alt,width:item.width,height:item.height}]:[];});
  const tags=Array.isArray(post.tags)?post.tags.filter(t=>typeof t==='string'&&t.trim()).slice(0,communityLimits.tags):[];
  if(!authorProfiles.has(author.id)){
   const {schoolId,schoolName}=creatorProfile(store,author);
   authorProfiles.set(author.id,{id:author.id,name:author.name,avatarUrl:communityAvatarUrl(author),schoolId,schoolName,following:following.has(author.id),...authorPublicProfile(store,author.id)});
  }
  return [{id:post.id,title:post.title,subtitle:validText(post.subtitle,communityLimits.subtitle)?post.subtitle:"",body:post.body,topic:post.topic,topicName:topics.get(post.topic),tags,images,...(video?{video:{...video,...(images[0]?{posterUrl:images[0].url}:{})}}:{}),references:communityPostReferences(post),...publicEditorialFields(post,author),author:authorProfiles.get(author.id),likeCount:likes.postCounts.get(post.id)||0,commentCount:comments.get(post.id)||0,bookmarkCount:bookmarks.counts.get(post.id)||0,publishedAt:post.publishedAt,updatedAt:post.updatedAt,version:post.version,isTest:post.isTest===true}];
 });
}
const revision=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function queryValues(query){
 if(!object(query))throw invalid('社区筛选条件无效。',400);
 const q=query.q??'',topic=query.topic||'all',sort=query.sort||'latest',rawTag=query.tag??'';
 if(typeof q!=='string'||q.length>communityLimits.query||typeof topic!=='string'||topic!=='all'&&!topics.has(topic))throw invalid('社区筛选条件无效。',400);
 if(typeof sort!=='string'||!['latest','hot','bookmarked'].includes(sort))throw invalid('社区排序方式无效。',400);
 if(typeof rawTag!=='string'||rawTag.trim().replace(/^#+/,'').trim().length>communityLimits.tagLength)throw invalid('社区标签筛选无效。',400);
 const tag=rawTag.trim().replace(/^#+/,'').trim().toLowerCase();
 const integer=(value,fallback,max)=>{if(value===undefined||value==='')return fallback;if(typeof value!=='string'&&typeof value!=='number'||!/^\d+$/.test(String(value)))throw invalid('社区分页条件无效。',400);const n=Number(value);if(!Number.isSafeInteger(n)||n<1||n>max)throw invalid('社区分页条件无效。',400);return n;};
 return {q:q.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase(),topic,sort,tag,page:integer(query.page,1,communityLimits.maxPage),limit:integer(query.limit,communityLimits.pageSize,communityLimits.maxPageSize)};
}
export function publicCommunityPosts(store,query={},viewerId=null,{includeEngagementTotal=false}={}){
 const {q,topic,sort,tag,page,limit}=queryValues(query),words=q.split(' ').filter(Boolean);
 if(query.format!==undefined&&!['illustrated','text','all'].includes(query.format))throw invalid('社区内容类型无效。',400);
 const likes=communityLikeStats(store,viewerId),bookmarks=communityBookmarkStats(store,viewerId);
 const selected=published(store,viewerId).filter(post=>{
  if(sort==='bookmarked'&&(!viewerId||!bookmarks.viewerBookmarks.has(post.id)))return false;
  if(query.format==='illustrated'&&!post.video&&post.images.length===0)return false;
  if(query.format==='text'&&(post.video||post.images.length>0))return false;
  if(topic!=='all'&&post.topic!==topic)return false;
  if(tag&&!post.tags.some(t=>t.toLowerCase()===tag))return false;
  const searchable=(post.title+' '+post.subtitle+' '+post.body+' '+post.tags.join(' ')).normalize('NFKC').toLowerCase();
  return words.every(word=>searchable.includes(word));
 }).sort((a,b)=>{
  const realA=Number(!a.editorial&&!a.automation),realB=Number(!b.editorial&&!b.automation);
  if(realB!==realA)return realB-realA;
  if(sort==='hot'){
   const scoreA=a.likeCount*2+a.commentCount*3+a.bookmarkCount*2;
   const scoreB=b.likeCount*2+b.commentCount*3+b.bookmarkCount*2;
   if(scoreB!==scoreA)return scoreB-scoreA;
  }
  return Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||(a.id<b.id?1:a.id>b.id?-1:0);
 });
 const items=selected.slice((page-1)*limit,page*limit).map(({body,...post})=>({...post,excerpt:Array.from(body.replace(/\s+/g,' ').trim()).slice(0,160).join(''),cover:post.images[0]||null,liked:Boolean(viewerId&&likes.viewerPosts.has(post.id)),bookmarked:Boolean(viewerId&&bookmarks.viewerBookmarks.has(post.id))}));
 const result={items,total:selected.length,page,pageSize:limit,topics:communityTopics.map(topic=>({...topic}))};
 if(includeEngagementTotal)result.engagementTotal=selected.reduce((total,post)=>total+post.likeCount+post.bookmarkCount,0);
 return {...result,revision:revision(result)};
}
export function publicCommunityCounts(store){
 const posts=published(store);
 return {publicPosts:posts.length,publicComments:posts.reduce((sum,post)=>sum+post.commentCount,0)};
}
export function publicCommunityAuthors(store){
 return new Map(published(store).filter(post=>!post.isTest&&!post.editorial).map(post=>[post.author.id, post.author]));
}
export function publicCommunityPost(store,id,viewerId=null){
 if(typeof id!=='string'||!ids.test(id))throw missing();
 const found=published(store,viewerId).find(post=>post.id===id);if(!found)throw missing();
 const likes=communityLikeStats(store,viewerId),bookmarks=communityBookmarkStats(store,viewerId);
 const item={...found,liked:Boolean(viewerId&&likes.viewerPosts.has(found.id)),bookmarked:Boolean(viewerId&&bookmarks.viewerBookmarks.has(found.id)),canDelete:Boolean(viewerId&&(found.author.id===viewerId||isRealOperator(store,viewerId)))};
 return {item,revision:revision(item)};
}
export function resolveCommunityMedia(store,id,publicComment=()=>false){
 if(typeof id!=='string'||!ids.test(id))throw missing();
 const row=collection(store,'communityMedia').find(media=>media.id===id&&!media.deletedAt);
 const video=communityVideoRecord(row);
 if(video){
  if(!published(store).some(post=>post.video?.id===id))throw missing();
  return video;
 }
 const media=mediaRecord(row);
 if(!media)throw missing();
 const posts=published(store);
 const inPost=posts.some(post=>post.images.some(image=>image.id===id));
 const inWork=collection(store,'creatorWorks').some(work=>work?.status==='published'&&!work.deletedAt&&(store.users||[]).some(user=>user.id===work.authorId&&isActiveCreator(user))&&Array.isArray(work.coverImages)&&work.coverImages.some(img=>img?.id===id));
 const inBanner=(store.creatorProfiles||[]).some(profile=>profile.userId===media.ownerId&&profile.bannerImageUrl==='/api/public/community/media/'+id)
  &&(store.users||[]).some(user=>user.id===media.ownerId&&isActiveCreator(user));
 if(!inPost&&!inWork&&!inBanner&&!publicComment(media))throw missing();
 return {...media,extension:mimeExtensions[media.mimeType]};
}

// Bounded format/container inspection, not a full image codec or arbitrary asset parser.
export function inspectCommunityImage(bytes){
 const bad=()=>{throw missing();};
 if(!Buffer.isBuffer(bytes)||bytes.length>communityLimits.imageBytes)bad();
 let width,height,type;
 if(bytes.length>=45&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){
  let offset=8,data=false,ended=false;
  while(offset+12<=bytes.length){const size=bytes.readUInt32BE(offset),kind=bytes.toString('ascii',offset+4,offset+8);if(size>bytes.length-offset-12)bad();
   if(offset===8){const depths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};if(kind!=='IHDR'||size!==13||!depths[bytes[offset+17]]?.includes(bytes[offset+16])||bytes[offset+18]!==0||bytes[offset+19]!==0||bytes[offset+20]>1)bad();width=bytes.readUInt32BE(offset+8);height=bytes.readUInt32BE(offset+12);type='image/png';}
   else if(kind==='IHDR')bad();
   if(kind==='IDAT'&&size>0)data=true;
   offset+=12+size;
   if(kind==='IEND'){if(size!==0||offset!==bytes.length||!data)bad();ended=true;break;}
  }
  if(!ended)bad();
 }else if(bytes.length>=26&&['GIF87a','GIF89a'].includes(bytes.toString('latin1',0,6))){
  width=bytes.readUInt16LE(6);height=bytes.readUInt16LE(8);type='image/gif';
  const tableBytes=flag=>flag&128?3*(2<<(flag&7)):0;
  let cursor=13+tableBytes(bytes[10]),frames=0;
  while(cursor<bytes.length-1){
   const code=bytes[cursor++];
   if(code===0x21)cursor++; // Extension label, then data sub-blocks.
   else if(code===0x2c){
    if(cursor+9>bytes.length)bad();
    const w=bytes.readUInt16LE(cursor+4),h=bytes.readUInt16LE(cursor+6);
    if(!w||!h||bytes.readUInt16LE(cursor)+w>width||bytes.readUInt16LE(cursor+2)+h>height)bad();
    cursor+=9+tableBytes(bytes[cursor+8]);
    if(cursor+2>bytes.length||bytes[cursor]<2||bytes[cursor]>8||!bytes[cursor+1])bad();
    cursor++;frames++;
   }else bad();
   while(cursor<bytes.length&&bytes[cursor])cursor+=1+bytes[cursor];
   if(cursor>=bytes.length)bad();
   cursor++;
  }
  if(!frames||cursor!==bytes.length-1||bytes[cursor]!==0x3b)bad();
 }else if(bytes.length>=16&&bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217){
  let offset=2,scan=false;
  while(offset+4<=bytes.length){if(bytes[offset++]!==255)bad();while(bytes[offset]===255)offset++;const marker=bytes[offset++];if(marker===217)break;
   if(marker===0||marker===216||marker>=208&&marker<=215)bad();
   if(offset+2>bytes.length)bad();const size=bytes.readUInt16BE(offset);if(size<2||offset+size>bytes.length)bad();
   if([192,193,194].includes(marker)){if(size<8)bad();height=bytes.readUInt16BE(offset+3);width=bytes.readUInt16BE(offset+5);type='image/jpeg';}
   if(marker===218){scan=true;break;}offset+=size;
  }
  if(!scan)bad();
 }else if(bytes.length>=26&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length){
  let offset=12,canvas=null;
  while(offset+8<=bytes.length){const kind=bytes.toString('ascii',offset,offset+4),size=bytes.readUInt32LE(offset+4),start=offset+8;if(size>bytes.length-start)bad();
   if(kind==='VP8X'&&size>=10)canvas=[bytes.readUIntLE(start+4,3)+1,bytes.readUIntLE(start+7,3)+1];
   if(kind==='VP8L'&&size>=5&&bytes[start]===47){const bits=bytes.readUInt32LE(start+1);width=(bits&16383)+1;height=((bits>>>14)&16383)+1;type='image/webp';}
   if(kind==='VP8 '&&size>=10&&bytes[start+3]===157&&bytes[start+4]===1&&bytes[start+5]===42){width=bytes.readUInt16LE(start+6)&16383;height=bytes.readUInt16LE(start+8)&16383;type='image/webp';}
   offset=start+size+(size%2);
  }
  if(offset!==bytes.length||canvas&&(canvas[0]!==width||canvas[1]!==height))bad();
 }
 if(!type||!mediaRecord({id:'inspection',ownerId:'inspection',mimeType:type,width,height,byteSize:bytes.length,status:'ready'}))bad();
 return {mimeType:type,width,height,byteSize:bytes.length};
}

export function validateCommunityImage(bytes,media){
 if(!mediaRecord(media))throw missing();
 const details=inspectCommunityImage(bytes);
 if(Object.keys(details).some(key=>details[key]!==media[key]))throw missing();
 return details;
}
