import {isPostReferences,referenceId} from './public-references.js';
export const communityTopics=[{id:'general',name:'通用交流'},{id:'practice',name:'经验分享'},{id:'tools',name:'工具使用'},{id:'question',name:'AI提问'},{id:'help',name:'求助帖'},{id:'works',name:'作品展示'},{id:'industry',name:'行业应用'}];
export const popularCommunityTags=['DeepSeek','Agent实战','Prompt技巧','AI编程','效率工具','模型评测','开源项目'];
export function communityQuery(route={}){return {q:route.q||'',topic:route.topic||'all',page:route.page||1,limit:route.limit||12,format:['text','illustrated'].includes(route.format)?route.format:'all',sort:['latest','hot','bookmarked'].includes(route.sort)?route.sort:'latest',tag:typeof route.tag==='string'?route.tag.trim():''};}
export function communityReturnRoute(route={}){return {view:'community',q:route.communityQ||undefined,topic:route.communityTopic||undefined,page:route.communityPage||undefined,limit:route.communityLimit||undefined,format:route.communityFormat||undefined,sort:route.communitySort||undefined,tag:route.communityTag||undefined};}
export function communityPostRoute(id,route={}){const q=communityQuery(route);return {view:'post',id,communityQ:q.q||undefined,communityTopic:q.topic==='all'?undefined:q.topic,communityPage:q.page,communityLimit:q.limit,communityFormat:q.format==='all'?undefined:q.format,communitySort:q.sort==='latest'?undefined:q.sort,communityTag:q.tag||undefined};}
export const communityKey=route=>{const q=communityQuery(route);return JSON.stringify({...q,page:String(q.page),limit:String(q.limit)});};
const id=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
const str=value=>typeof value==='string';
export function validCommunityVideo(video,scope='public'){
 return video?.kind==='video'&&id(video.id)&&video.url==='/api/'+scope+'/community/media/'+video.id&&
  ['video/mp4','video/webm'].includes(video.mimeType)&&Number.isSafeInteger(video.byteSize)&&video.byteSize>0&&video.byteSize<=25*1024*1024;
}
function validImage(x){return x&&id(x.id)&&x.url===`/api/public/community/media/${x.id}`&&str(x.alt)&&Number.isFinite(x.width)&&x.width>0&&Number.isFinite(x.height)&&x.height>0;}
export function validateCommunityPayload(data,{detail=false,postId}={}){
 const validProfile=profile=>profile===undefined||profile&&referenceId(profile.id)&&str(profile.displayName)&&profile.displayName.trim().length>0&&profile.displayName.length<=40;
 const validCount=v=>v===undefined||(Number.isSafeInteger(v)&&v>=0);
 const validFlag=v=>v===undefined||typeof v==='boolean';
 const validTags=v=>v===undefined||(Array.isArray(v)&&v.every(t=>typeof t==='string'&&t.length>0&&t.length<=20));
 const validItem=item=>item&&id(item.id)&&str(item.title)&&str(detail?item.body:item.excerpt)&&communityTopics.some(t=>t.id===item.topic)&&str(item.topicName)&&item.author&&id(item.author.id)&&str(item.author.name)&&(item.author.schoolId===undefined||str(item.author.schoolId))&&(item.author.schoolName===undefined||str(item.author.schoolName))&&validFlag(item.author.following)&&str(item.publishedAt)&&Number.isFinite(Date.parse(item.publishedAt))&&Array.isArray(item.images)&&item.images.every(validImage)&&(!item.video||validCommunityVideo(item.video)&&item.images.length<=1)&&typeof item.isTest==='boolean'&&validTags(item.tags)&&validCount(item.likeCount)&&validCount(item.bookmarkCount)&&validCount(item.commentCount)&&validFlag(item.liked)&&validFlag(item.bookmarked)&&validFlag(item.canDelete);
 if(detail&&data?.item?.references!==undefined&&!isPostReferences(data.item.references))throw Error('Invalid community references');
 if(data?.item?.author?.publicProfile&&(!referenceId(data.item.author.publicProfile.id)||typeof data.item.author.publicProfile.displayName!=='string'))throw Error('Invalid voluntary profile');
 if(!data||typeof data.revision!=='string'||(detail?[data.item]:Array.isArray(data.items)?data.items:[]).some(item=>item?.author&&!validProfile(item.author.publicProfile)))throw Error('Invalid community response');
 if(detail){if(!validItem(data.item)||postId&&data.item.id!==postId)throw Error('Invalid community post');}
 else if(!Array.isArray(data.items)||!data.items.every(validItem)||!Number.isSafeInteger(data.total)||data.total<0||!Number.isSafeInteger(data.page)||data.page<1||!Number.isSafeInteger(data.pageSize)||data.pageSize<1||!Array.isArray(data.topics)||!data.topics.every(t=>communityTopics.some(x=>x.id===t.id&&x.name===t.name)))throw Error('Invalid community feed');
 return data;
}
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).filter(key=>key!=='revision').sort().map(key=>[key,stable(value[key])])):value;
export const communitySignature=data=>JSON.stringify(stable(data));
