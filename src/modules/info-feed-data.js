export const infoChannels=Object.freeze([
 {id:'recommended',name:'推荐'},
 {id:'cases',name:'AI应用案例',topic:'public-practice'},
 {id:'industry',name:'行业应用',sourceType:'editorial-guide'},
 {id:'solo',name:'个人AI创业',topic:'solo-business'},
 {id:'research',name:'研究资料',sourceType:'organization-author'}
]);
const fields=['q','industry','task','sourceType','topic','sort','page','limit'];
export function infoChannel(route={}){
 return infoChannels.find(channel=>channel.id===route.channel)||infoChannels.find(channel=>route.topic?channel.topic===route.topic:route.sourceType?channel.sourceType===route.sourceType:false)||infoChannels[0];
}
export function infoFeedQuery(route={}){
 const channel=infoChannel(route),query=Object.fromEntries(fields.filter(key=>route[key]!==undefined&&route[key]!==null&&route[key]!=='').map(key=>[key,route[key]]));
 if(channel.topic){query.topic=channel.topic;delete query.sourceType;}
 if(channel.sourceType){query.sourceType=channel.sourceType;delete query.topic;}
 return {...query,page:query.page||1,limit:query.limit||20};
}
export function infoFeedRoute(route={},changes={}){
 const next={view:'info',channel:infoChannel(route).id,...Object.fromEntries(fields.filter(key=>route[key]!==undefined).map(key=>[key,route[key]])),...changes};
 if(Object.hasOwn(changes,'channel')){delete next.topic;delete next.sourceType;}
 return next;
}
export const infoFeedKey=route=>JSON.stringify({channel:infoChannel(route).id,...Object.fromEntries(Object.entries(infoFeedQuery(route)).map(([key,value])=>[key,String(value)]))});
export function infoFeedDetail(item,route={}){
 const target=item.kind==='news'?{view:'article',id:item.id}:{view:'industry',id:item.industryId||item.industryIds?.[0],applicationId:item.id};
 if(!target.id)return null;
 return {...target,returnTo:'info-feed',feedChannel:infoChannel(route).id,...Object.fromEntries(fields.filter(key=>route[key]!==undefined).map(key=>['feed'+key[0].toUpperCase()+key.slice(1),route[key]]))};
}
export const infoItemKey=item=>item.groupId||item.kind+':'+item.id;
function validate(data){
 if(!data||!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||data.total<0||!Number.isSafeInteger(data.page)||data.page<1||!Number.isSafeInteger(data.pageSize)||data.pageSize<1||!data.meta||typeof data.meta.searchRevision!=='string')throw Error('Invalid public feed');
 if(data.items.some(item=>!item||typeof item.id!=='string'||!item.id||typeof item.title!=='string'||!['news','source_case','editorial_guide'].includes(item.kind)))throw Error('Invalid public card');
 if(new Set(data.items.map(infoItemKey)).size!==data.items.length)throw Error('Duplicate public feed item');
 if(!data.facets||!['industries','taskTypes'].every(key=>Array.isArray(data.facets[key])&&data.facets[key].every(row=>typeof row.id==='string'&&typeof row.name==='string')))throw Error('Invalid public filters');
 return data;
}
export async function loadInfoFeed(route,get){
 const query=infoFeedQuery(route);
 const data=validate(await get('/api/public/application-search',query)),unavailableKeys=[];let unavailable=0;
 const items=await Promise.all(data.items.map(async item=>{
  if(item.kind!=='news')return item;
  try{const result=await get('/api/public/news/'+encodeURIComponent(item.id));if(!result?.item||result.item.id!==item.id)throw Error('Invalid public media');return {...item,infoMedia:result.item};}
  catch(error){if(error.name==='AbortError')throw error;if(error.status===404){unavailable++;unavailableKeys.push(infoItemKey(item));return null;}return {...item,infoMediaError:true};}
 }));
 return {...data,items:items.filter(Boolean),query,unavailable,unavailableKeys};
}
export const infoFeedSignature=data=>JSON.stringify({items:data.items.map(item=>({id:infoItemKey(item),target:infoFeedDetail(item),title:item.title,task:item.task,output:item.outputExample,nature:item.sourceNature,source:{name:item.source?.name,url:item.source?.url,excerpt:item.source?.excerpt},sourceTypeLabel:item.sourceTypeLabel,kind:item.kind,needsCheck:item.needsCheck,outdated:item.annotationMayBeOutdated,cover:item.infoMedia?.cover,mediaError:item.infoMediaError,summary:item.infoMedia?.summary,publishedAt:Object.hasOwn(item,'publishedAt')?item.publishedAt:item.infoMedia?.publishedAt,category:item.infoMedia?.category})),total:data.total,page:data.page,pageSize:data.pageSize,hasError:data.meta?.hasError,unavailable:data.unavailable});
