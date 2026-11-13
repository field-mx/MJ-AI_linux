import {h,link} from './shared-ui.js';
export const postReferenceKinds=['article','model','industry','application','task'];
export const referenceLabels={article:'资讯',model:'模型',industry:'行业',application:'应用资料',task:'公开任务',post:'社区讨论'};
export const referenceKey=ref=>ref.kind+':'+ref.id;
export const referenceId=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(value);
export function isPostReferences(refs){return Array.isArray(refs)&&refs.length<=8&&refs.every(ref=>ref&&typeof ref==='object'&&!Array.isArray(ref)&&Object.keys(ref).every(key=>['kind','id'].includes(key))&&postReferenceKinds.includes(ref.kind)&&referenceId(ref.id))&&new Set(refs.map(referenceKey)).size===refs.length;}
export function validatePublicReference(item,expected){
 if(!item||item.kind!==expected.kind||item.id!==expected.id||!referenceLabels[item.kind]||typeof item.title!=='string'||!item.title.trim()||item.title.length>2000||typeof item.archived!=='boolean'||typeof item.closed!=='boolean'||!item.route||typeof item.route!=='object'||Array.isArray(item.route))throw Error('公开资料暂时无法确认。');
 const route=item.route,views={article:'article',model:'model',industry:'industry',application:'industry',task:'task',post:'post'};
 if(route.view!==views[item.kind]||!referenceId(route.id)||Object.keys(route).some(key=>!['view','id','applicationId'].includes(key)))throw Error('公开资料地址暂时无法确认。');
 if(item.kind==='application'&&route.applicationId!==item.id)throw Error('应用资料地址暂时无法确认。');
 if(item.kind!=='application'&&('applicationId'in route||route.id!==item.id))throw Error('公开资料地址暂时无法确认。');
 return {kind:item.kind,id:item.id,title:item.title,route:{...route},archived:item.archived,closed:item.closed};
}
export async function readPublicReferences(refs,get,previous=[]){
 if(!Array.isArray(refs)||refs.length>30||refs.some(ref=>!ref||!referenceLabels[ref.kind]||!referenceId(ref.id)))throw Error('资料引用格式暂时无法确认。');
 const old=new Map(previous.map(ref=>[referenceKey(ref),ref]));
 return Promise.all(refs.map(async ref=>{try{const payload=await get('/api/public/references',{kind:ref.kind,id:ref.id}),item=validatePublicReference(payload.item,ref);return {...item,status:'available'};}catch(error){if(error.name==='AbortError')throw error;const status=[404,410].includes(error.status)?'unavailable':'read_error',saved=old.get(referenceKey(ref));return status==='read_error'&&saved?.title&&saved.route?{kind:ref.kind,id:ref.id,title:saved.title,route:saved.route,archived:saved.archived,closed:saved.closed,status}:{kind:ref.kind,id:ref.id,status};}}));
}
export function renderReferenceItems(refs,{editable=false}={}){
 return refs.map((ref,index)=>`<li data-public-reference="${h(referenceKey(ref))}"><span>${h(referenceLabels[ref.kind]||'资料')} ${index+1} · </span><span data-reference-label>${ref.title&&ref.route?link(ref.title,ref.route):`<span>${ref.status==='unavailable'?'当前不可公开读取':'暂时读取失败，尚未核验'}</span>`}</span>${ref.archived?'<small> · 历史归档</small>':''}${ref.closed?'<small> · 已关闭招募，公共历史资料</small>':''}<small data-reference-status>${ref.status==='read_error'?' · 本次读取失败，尚未重新核验'+(ref.title?'，保留上次公共名称':''):''}</small>${editable?` <button type="button" class="text-button" data-community-reference-remove data-kind="${h(ref.kind)}" data-id="${h(ref.id)}">移除这项引用</button>`:''}</li>`).join('');
}
export function renderPostReferences(refs){return refs.length?`<section class="community-public-references"><h2>作者附带的公开资料</h2><ul>${renderReferenceItems(refs)}</ul><p>资料只是讨论背景，不代表适用性、交付或成交证明。确认不可公开时移除旧名称和入口；读取失败时保留上次公共名称并标记未核验。</p></section>`:'';}
export const referenceSignature=refs=>JSON.stringify(refs.map(ref=>({kind:ref.kind,id:ref.id,status:ref.status,title:ref.title,route:ref.route,archived:ref.archived,closed:ref.closed})));
