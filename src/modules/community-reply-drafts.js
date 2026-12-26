import {clientId} from './client-id.js';
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const valid=d=>d&&validId(d.ownerId)&&validId(d.postId)&&validId(d.id)&&typeof d.body==='string'&&d.body.length<=5000&&(d.imageIds===undefined||Array.isArray(d.imageIds)&&d.imageIds.length<=3&&d.imageIds.every(validId))&&Number.isSafeInteger(d.baseVersion)&&d.baseVersion>=0&&(d.replyTo===null||validId(d.replyTo));
export function newReplyDraft(ownerId,postId,replyTo=null){return {ownerId,postId,id:clientId(),body:'',baseVersion:0,replyTo};}
export function replyDraftFromOwned(item,ownerId){return {ownerId,postId:item.postId,id:item.id,body:item.body,...(item.imageIds?{imageIds:[...item.imageIds]}:{}),baseVersion:item.version,replyTo:item.replyToId??null};}
export function createReplyDraftStore({storage=()=>globalThis.localStorage}={}){
 const cache=new Map(),failed=new Set(),corrupt=new Set();
 const key=owner=>'mijie.communityReplyDrafts.'+owner+'.v1';
 function load(owner){if(!validId(owner))throw Error('回复草稿账号无效。');if(cache.has(owner))return cache.get(owner);let list=[];try{const raw=storage()?.getItem(key(owner));if(raw){const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw Error('invalid');list=parsed.filter(d=>valid(d)&&d.ownerId===owner);if(list.length!==parsed.length)corrupt.add(owner);}}catch{corrupt.add(owner);}cache.set(owner,list);return list;}
 function persist(owner,list){cache.set(owner,list);try{storage().setItem(key(owner),JSON.stringify(list));failed.delete(owner);return true;}catch{failed.add(owner);return false;}}
 return {get(owner,post){return structuredClone(load(owner).find(d=>d.postId===post)||null);},list(owner){return structuredClone(load(owner));},save(owner,d){if(!valid(d)||d.ownerId!==owner)throw Error('回复草稿与账号不一致或格式无效。');const old=load(owner),next=old.filter(x=>x.postId!==d.postId);if(next.length>=20)throw Error('本设备已有20份讨论草稿，请先在“我的回复”删除不需要的稿件。');const draft={...structuredClone(d),updatedAt:new Date().toISOString()};return {draft,persisted:persist(owner,[draft,...next])};},remove(owner,post){return persist(owner,load(owner).filter(d=>d.postId!==post));},failed:owner=>failed.has(owner),hadCorrupt:owner=>corrupt.has(owner)};
}
export function prepareReplyPublication(draft,status='published'){
 const base={actorId:draft.ownerId,postId:draft.postId,expectedVersion:draft.baseVersion,status,...(status==='published'?{body:draft.body.trim(),...(draft.imageIds?{imageIds:[...draft.imageIds]}:{}),replyToId:draft.replyTo}:{} )};
 const fingerprint=JSON.stringify(base),requestId=draft.requestFingerprint===fingerprint&&draft.requestId?draft.requestId:clientId();return {payload:{...base,requestId},fingerprint};
}
export function canFinalizeReply(sent,current,item){return sent.ownerId===current.ownerId&&sent.postId===current.postId&&sent.id===current.id&&sent.body===current.body&&JSON.stringify(sent.imageIds||[])===JSON.stringify(current.imageIds||[])&&JSON.stringify(sent.imageIds||[])===JSON.stringify(item.imageIds||[])&&sent.baseVersion===current.baseVersion&&sent.replyTo===current.replyTo&&item.id===sent.id&&item.authorId===sent.ownerId&&item.postId===sent.postId&&(item.replyToId??null)===sent.replyTo&&item.body===sent.body.trim()&&item.status==='published'&&item.isPublic===true&&[sent.baseVersion,sent.baseVersion+1].includes(item.version);}
