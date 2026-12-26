import {readLocal,writeLocal} from './client-storage.js';
import {clientId} from './client-id.js';
import {communityTopics,validCommunityVideo} from './community-data.js';
import {isPostReferences,referenceKey} from './public-references.js';
const identifier=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
const clone=value=>structuredClone(value);
const key=ownerId=>`mijie.communityDrafts.${ownerId}.v1`;
const isTags=v=>Array.isArray(v)&&v.length<=5&&v.every(t=>typeof t==='string'&&t.trim().length>0&&t.trim().length<=20);
export function validCommunityDraft(d,ownerId){return d&&identifier(d.id)&&d.ownerId===ownerId&&identifier(ownerId)&&typeof d.title==='string'&&d.title.length<=200&&(d.subtitle===undefined||typeof d.subtitle==='string'&&d.subtitle.length<=60)&&typeof d.body==='string'&&d.body.length<=20000&&communityTopics.some(t=>t.id===d.topic)&&Array.isArray(d.images)&&d.images.length<=9&&(!d.video||validCommunityVideo(d.video,'me')&&d.images.length<=1)&&d.images.every(i=>i&&identifier(i.id))&&Number.isSafeInteger(d.baseVersion)&&d.baseVersion>=0&&(d.references===undefined||isPostReferences(d.references))&&(d.selectedReferences===undefined||isPostReferences(d.selectedReferences))&&(d.tags===undefined||isTags(d.tags));}
export function newCommunityDraft(ownerId,id=clientId()){return {id,ownerId,title:'',subtitle:'',body:'',topic:'general',tags:[],images:[],references:[],baseVersion:0,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};}
export function draftFromOwnedPost(item,ownerId){return {...newCommunityDraft(ownerId,item.id),title:item.title,subtitle:item.subtitle||"",body:item.body,topic:item.topic,tags:clone(item.tags||[]),images:clone(item.images||[]),...(item.video?{video:clone(item.video)}:{}),references:clone(item.references||[]),baseVersion:item.version};}
export function communityDraftContent(draft){return JSON.stringify({title:draft.title,subtitle:draft.subtitle||"",body:draft.body,topic:draft.topic,tags:draft.tags||[],imageIds:draft.images.map(i=>i.id),videoId:draft.video?.id||null,references:draft.references||[],selectedReferences:draft.selectedReferences||[]});}
export function mergeCommunityReferences(existing,selected){
 const merged=new Map(existing.map(ref=>[referenceKey(ref),ref]));
 for(const ref of selected)merged.set(referenceKey(ref),ref);
 if(merged.size>8)throw Error('最多发布 8 份公开资料，请移除一项带入的资料后重试。');
 return [...merged.values()];
}
export function prepareCommunityEditorPublication(draft,item){
 const published=item?.status==='published';
 const saved=published?item.references||[]:[];
 const selected=draft.selectedReferences||[];
 const expectedReferences=mergeCommunityReferences(saved,selected);
 const publication={...draft,references:expectedReferences};
 if(published&&expectedReferences.length===saved.length)delete publication.references;
 return {...prepareCommunityPublication(publication),expectedReferences};
}
export function prepareCommunityPublication(draft,status='published'){
 const payload={actorId:draft.ownerId,expectedVersion:draft.baseVersion,...(status==='published'?{title:draft.title.trim(),...((draft.subtitle!==undefined)?{subtitle:draft.subtitle.trim()}:{}),body:draft.body.trim(),topic:draft.topic,tags:clone(draft.tags||[]),imageIds:draft.images.map(i=>i.id),...(Object.hasOwn(draft,'video')?{videoId:draft.video?.id||null}:{}),...(Object.hasOwn(draft,'references')?{references:clone(draft.references)}:{})}:{}),status};
 const fingerprint=JSON.stringify(payload);
 return {payload:{...payload,requestId:draft.requestFingerprint===fingerprint&&identifier(draft.requestId)?draft.requestId:clientId()},fingerprint};
}
export function canFinalizeCommunityPublication(sent,current,item,{uploading=false,uploadSequence=0,sentUploadSequence=0,expectedReferences=sent.references||[]}={}){
 return Boolean(current&&item&&current.ownerId===sent.ownerId&&current.id===sent.id&&item.authorId===sent.ownerId&&item.id===sent.id&&current.baseVersion===sent.baseVersion&&communityDraftContent(current)===communityDraftContent(sent)&&item.title===sent.title.trim()&&(item.subtitle||"")===(sent.subtitle||"").trim()&&item.body===sent.body.trim()&&item.topic===sent.topic&&JSON.stringify(item.tags||[])===JSON.stringify(sent.tags||[])&&item.video?.id===sent.video?.id&&JSON.stringify(item.imageIds)===JSON.stringify(sent.images.map(i=>i.id))&&JSON.stringify(item.references||[])===JSON.stringify(expectedReferences)&&item.isPublic&&!uploading&&uploadSequence===sentUploadSequence);
}
export function createCommunityDraftStore({read=readLocal,write=writeLocal}={}){
 const cache=new Map(),failures=new Set(),corrupt=new Set();
 function rows(ownerId){
  if(!identifier(ownerId))throw Error('草稿账号无效');
  if(!cache.has(ownerId)){const saved=read(key(ownerId),[]);if(!Array.isArray(saved)){corrupt.add(ownerId);cache.set(ownerId,[]);}else{const valid=saved.filter(d=>validCommunityDraft(d,ownerId));if(valid.length!==saved.length)corrupt.add(ownerId);cache.set(ownerId,valid);}}
  return cache.get(ownerId);
 }
 function persist(ownerId){const ok=write(key(ownerId),rows(ownerId));if(ok)failures.delete(ownerId);else failures.add(ownerId);return ok;}
 return {
  list:ownerId=>clone(rows(ownerId)),get:(ownerId,id)=>clone(rows(ownerId).find(d=>d.id===id)||null),
  save(ownerId,draft){if(!validCommunityDraft(draft,ownerId))throw Error('草稿内容或所属账号无效');const data=rows(ownerId),index=data.findIndex(d=>d.id===draft.id);if(index<0&&data.length>=20)throw Error('当前设备已有20份草稿，请先在我的帖子中删除不需要的草稿');const next={...clone(draft),updatedAt:new Date().toISOString()};if(index<0)data.unshift(next);else data[index]=next;return {draft:clone(next),persisted:persist(ownerId)};},
  remove(ownerId,id){const data=rows(ownerId);cache.set(ownerId,data.filter(d=>d.id!==id));return persist(ownerId);},
  failed:ownerId=>failures.has(ownerId),hadCorrupt:ownerId=>corrupt.has(ownerId)
 };
}
