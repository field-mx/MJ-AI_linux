export const postReferenceKinds=Object.freeze(['article','model','industry','application','task']);
export const publicReferenceKinds=Object.freeze([...postReferenceKinds,'post']);
const invalid=()=>Object.assign(Error('公开资料引用格式无效。'),{status:400});
export function normalizePublicReference(value,{allowPost=false}={}){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['kind','id'].includes(k))||!(allowPost?publicReferenceKinds:postReferenceKinds).includes(value.kind)||typeof value.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(value.id))throw invalid();
 return {kind:value.kind,id:value.id};
}
export function normalizePostReferences(value){
 if(!Array.isArray(value)||value.length>8)throw invalid();
 const result=value.map(v=>normalizePublicReference(v)),keys=result.map(v=>v.kind+':'+v.id);
 if(new Set(keys).size!==keys.length)throw invalid();return result;
}
