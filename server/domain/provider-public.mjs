import {directions} from './content-taxonomy.mjs';
import {randomUUID} from 'node:crypto';import {invalid} from './task-category.mjs';import {requireRealOperator} from '../security/production-policy.mjs';
const text=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw invalid('公开资料格式或长度不符合要求');return v.trim();};
const tags=v=>{if(!Array.isArray(v)||v.length>12)throw invalid('标签最多12项');return [...new Set(v.map(x=>text(x,30,true)))];};
const urls=v=>{if(!Array.isArray(v)||v.length>12)throw invalid('来源网址格式无效');return v.map(u=>{try{const url=new URL(u);if(url.protocol!=='https:')throw Error();return url.href;}catch{throw invalid('来源必须是HTTPS网址');}});};
export function toPublicProvider(profile,store){const owner=store.users.find(u=>u.id===profile?.ownerId);if(!profile?.published||!owner||!owner.email||owner.isDemo||owner.disabledAt)return null;const {id,displayName,headline,bio,skills,industries,updatedAt}=profile;return {id,displayName,headline,bio,skills:skills||[],industries:industries||[],updatedAt,dataMode:'live'};}
export function toPublicCase(record,store){
 if(!record?.published||record.consentRevokedAt)return null;const source=record.publishedSnapshot||record;
 if(!toPublicProvider((store.providerPublicProfiles||[]).find(p=>p.id===source.providerProfileId),store))return null;
 const {id,title,problem,approach,outcome,providerProfileId,modelIds,mediaAssetIds,evidenceUrls,updatedAt,applicationDirections}=source;
 return {id,title,problem,approach,outcome,providerProfileId,modelIds:modelIds||[],mediaAssetIds:mediaAssetIds||[],evidenceUrls:evidenceUrls||[],applicationDirections:applicationDirections||[],updatedAt,dataMode:'live'};
}
export function saveProviderProfile(store,userId,input,now){const owner=store.users.find(u=>u.id===userId);if(!owner||!owner.email||owner.isDemo||owner.disabledAt)throw invalid('示例或停用账号不能公开资料',403);store.providerPublicProfiles??=[];let p=store.providerPublicProfiles.find(p=>p.ownerId===userId);if(input.ownerId&&input.ownerId!==userId)throw invalid('只能编辑本人公开档案',403);if(input.published!==undefined&&typeof input.published!=='boolean')throw invalid('请选择是否公开');const next={displayName:text(input.displayName??p?.displayName??'',40,true),headline:text(input.headline??p?.headline??'',80),bio:text(input.bio??p?.bio??'',1000),skills:tags(input.skills??p?.skills??[]),industries:tags(input.industries??p?.industries??[]),published:input.published??p?.published??false,updatedAt:now};if(!p){p={id:'provider_'+randomUUID(),ownerId:userId,createdAt:now};store.providerPublicProfiles.push(p);}Object.assign(p,next);if(next.published)p.consentAt=now;return p;}
const caseFields=['id','title','problem','approach','outcome','providerProfileId','modelIds','mediaAssetIds','evidenceUrls','applicationDirections','updatedAt'];
const snapshotCase=r=>Object.fromEntries(caseFields.map(k=>[k,structuredClone(r[k]??(k.endsWith('Ids')||k==='applicationDirections'?[]:''))]));
function caseHistory(store,row,operatorId,action,now){store.publicCaseHistory??=[];store.publicCaseHistory.push({id:row.id+':'+row.revision,caseId:row.id,revision:row.revision,operatorId,action,at:now,status:row.status,snapshot:{...snapshotCase(row),consentBasis:row.consentBasis||'',renewalEvidence:row.renewalEvidence||null,consentRevokedAt:row.consentRevokedAt||null,consentRevocationBasis:row.consentRevocationBasis||null}});}
export function savePublicCase(store,{operatorId,id,expectedRevision,patch},now){
 requireRealOperator(store.users.find(u=>u.id===operatorId));store.publicCases??=[];let r=store.publicCases.find(r=>r.id===id);
 if((r?.revision||0)!==expectedRevision)throw invalid('案例版本已变更，请刷新',409);
 if(!r){r={id:id||'case_'+randomUUID(),revision:0,createdAt:now,published:false};store.publicCases.push(r);}
 if(r.published&&!r.publishedSnapshot)r.publishedSnapshot=snapshotCase(r);
 const next={...r};for(const k of ['title','problem','approach','outcome','consentBasis'])if(k in patch)next[k]=text(patch[k],k==='title'?100:1500);
 if('providerProfileId'in patch)next.providerProfileId=text(patch.providerProfileId,100,true);
 for(const k of ['modelIds','mediaAssetIds','applicationDirections'])if(k in patch){if(!Array.isArray(patch[k])||patch[k].length>12||patch[k].some(x=>typeof x!=='string'||x.length>100)||k==='applicationDirections'&&patch[k].some(id=>!directions.some(d=>d.id===id)))throw invalid('案例引用格式无效');next[k]=[...new Set(patch[k])];}
 if('evidenceUrls'in patch)next.evidenceUrls=urls(patch.evidenceUrls);
 if(patch.renewConsent===true){if(!r.consentRevokedAt||!next.consentBasis||next.consentBasis===r.consentBasis)throw invalid('续授权需新的明确授权材料');next.renewalEvidence={basis:next.consentBasis,declaredBy:operatorId,declaredAt:now,revokedAt:r.consentRevokedAt};}
 Object.assign(r,next,{authorId:r.authorId||operatorId,lastEditorId:operatorId,revision:r.revision+1,status:'draft',reviewedBy:null,reviewedRevision:null,updatedAt:now});caseHistory(store,r,operatorId,'save',now);return r;
}
export function publishPublicCase(store,{operatorId,id,expectedRevision,published,revocationBasis,action=published?'publish':'withdraw'},now){
 requireRealOperator(store.users.find(u=>u.id===operatorId));const r=(store.publicCases||[]).find(r=>r.id===id);if(!r)throw invalid('案例不存在',404);if(r.revision!==expectedRevision)throw invalid('案例版本已变更',409);
 const ready=()=>{if(r.consentRevokedAt&&(r.renewalEvidence?.basis!==r.consentBasis||r.renewalEvidence?.revokedAt!==r.consentRevokedAt))throw invalid('授权已撤销，需更新授权材料并重新审核',409);if(!r.title||!r.problem||!r.approach||!r.outcome||!r.consentBasis||!r.evidenceUrls?.length||!toPublicProvider((store.providerPublicProfiles||[]).find(p=>p.id===r.providerProfileId),store))throw invalid('需要真实公开服务者、完整案例、授权依据与公开材料',409);};
 if(action==='revoke-consent'){if(typeof revocationBasis!=='string'||revocationBasis.trim().length<10||revocationBasis.length>1500)throw invalid('请填写授权方撤销授权的依据');r.consentRevokedAt=now;r.consentRevocationBasis=revocationBasis.trim();r.published=false;r.status='withdrawn';}
 else if(action==='withdraw'){r.published=false;r.status='withdrawn';}
 else if(action==='submit'){if(!['draft','rejected','withdrawn'].includes(r.status))throw invalid('请先保存工作稿',409);ready();r.status='review';}
 else if(action==='approve'||action==='reject'){
  if(r.status!=='review')throw invalid('案例不在审核中',409);if([r.authorId,r.lastEditorId].includes(operatorId))throw invalid('不能审核本人案例',403);if(action==='approve')ready();r.status=action==='approve'?'approved':'rejected';r.reviewedBy=operatorId;r.reviewedRevision=r.revision+1;
 }else if(action==='publish'){
  if(r.status!=='approved'||r.reviewedRevision!==r.revision)throw invalid('必须发布同一已审核案例版本',409);if([r.authorId,r.lastEditorId].includes(operatorId))throw invalid('本人案例须由另一运营发布',403);ready();r.published=true;r.status='published';r.consentRevokedAt=null;r.publishedSnapshot=snapshotCase({...r,updatedAt:now});
 }else throw invalid('不支持的案例操作');
 r.revision++;r.updatedAt=now;caseHistory(store,r,operatorId,action,now);return r;
}
