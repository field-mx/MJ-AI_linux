import {newCommunityDraft} from './community-drafts.js';
import {readLocal,writeLocal} from './client-storage.js';
import {isPostReferences,referenceKey} from './public-references.js';
import {h} from './shared-ui.js';
const id=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
export function createCommunitySelectionStore({read=readLocal,write=writeLocal}={}){
 const cache=new Map(),failed=new Set(),key=owner=>'mijie.communitySourceSelection.'+owner+'.v1';
 return {get(owner){if(!id(owner))return null;if(!cache.has(owner)){const value=read(key(owner),null,true);cache.set(owner,value&&value.ownerId===owner&&id(value.postId)?value:null);}return cache.get(owner);},set(owner,postId){if(!id(owner)||!id(postId))throw Error('当前问题稿暂时无法选择。');const value={ownerId:owner,postId};cache.set(owner,value);const persisted=write(key(owner),value,true);persisted?failed.delete(owner):failed.add(owner);return persisted;},clear(owner){cache.set(owner,null);const persisted=write(key(owner),null,true);persisted?failed.delete(owner):failed.add(owner);return persisted;},failed:owner=>failed.has(owner)};
}
export function referencesFromContext(context){
 if(!context)return[];const refs=[],add=(kind,value)=>{if(typeof value==='string'&&value&&!refs.some(ref=>ref.kind===kind&&ref.id===value))refs.push({kind,id:value});};
 if(context.kind==='article')for(const value of context.ids||[])add('article',value);
 if(['model','compare'].includes(context.kind))for(const value of context.ids||[])add('model',value);
 if(context.applicationId)add('application',context.applicationId);else if(context.industryId)add('industry',context.industryId);return refs;
}
export function prepareCommunityQuestion(c,{references=[],goal='',forceNew=false}={}){
 const owner=c.user?.id;if(!id(owner)||!isPostReferences(references)||typeof goal!=='string'||goal.length>500)throw Error('问题背景格式无效，请重新选择。');
 const target=!forceNew&&c.communitySelections.get(owner),existing=target&&c.communityDrafts.get(owner,target.postId),draft=existing||{...newCommunityDraft(owner),topic:'question',body:goal.trim()};
 const merged=[...(draft.references||[])];for(const ref of references)if(!merged.some(x=>referenceKey(x)===referenceKey(ref)))merged.push({...ref});if(merged.length>8)throw Error('最多附带8份公开资料，请先回问题稿移除不需要的引用。');
 const saved=c.communityDrafts.save(owner,{...draft,references:merged});
 return {draft:saved.draft,persisted:saved.persisted,route:{view:'post-edit',id:saved.draft.id,...(saved.draft.baseVersion===0?{new:'1'}:{})},usedExisting:Boolean(existing)};
}
export function renderCommunitySelectionBanner(c){
 const owner=c.user?.id,target=owner&&c.communitySelections.get(owner),draft=target&&c.communityDrafts.get(owner,target.postId);if(!draft||!['info','article','industry','models','model','compare','market','task'].includes(c.route.view))return '';
 return `<aside class="community-source-selection" role="status"><strong>正在为本人问题稿选择公开资料</strong><p>${h(draft.title||'尚未填写标题')} · 选择资料会保留现有文字与配图。${c.communitySelections.failed(owner)?'本次选择仅在当前页内存，刷新可能无法接续；原问题稿不受影响。':''}</p><button type="button" class="secondary-button" data-action="community-return-to-draft">返回问题稿</button><button type="button" class="text-button" data-action="community-cancel-source">取消选择，保留原稿</button></aside>`;
}
