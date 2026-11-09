// Curated timeline metadata. Dates retain the precision of the cited source.
export const timelineCategories={tech:'关键技术',concept:'AI 概念',model:'公司与模型'};
export const visualKinds=['network','vision','retrieval','diffusion','multimodal','agent','dialogue','writing','code','protein','video','chess','go','quiz','phone'];
const invalid=message=>Object.assign(Error(message),{status:400});
export function timelineDate(value){
 if(typeof value!=='string'||!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value))throw invalid('请核对事件真实日期（年、年月或年月日）');
 const [year,month,day]=value.split('-').map(Number);
 if(year<1900||year>9999||month!==undefined&&(month<1||month>12)||day!==undefined&&(day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate()))throw invalid('请核对事件真实日期');
 return {value,precision:day!==undefined?'day':month!==undefined?'month':'year'};
}
function https(value){try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;}catch{}throw invalid('来源需为有效 HTTPS 地址');}
const texts={organization:100,significance:800,publicMeaning:800,milestoneTag:30,limitations:800,dateNote:500,sourceTitle:300,sourcePublisher:120,coverageTitle:300,coveragePublisher:120,verifiedAt:10};
export function timelineMetadata(patch){
 const out={};
 for(const [key,max] of Object.entries(texts))if(key in patch){if(typeof patch[key]!=='string'||patch[key].length>max)throw invalid('大事记字段无效');out[key]=patch[key].trim();}
 if('timelineCategory'in patch){if(!Object.hasOwn(timelineCategories,patch.timelineCategory))throw invalid('大事记类别无效');out.timelineCategory=patch.timelineCategory;}
 if('dateRole'in patch){if(!['event','reference'].includes(patch.dateRole))throw invalid('日期口径无效');out.dateRole=patch.dateRole;}
 if('visualKind'in patch){if(!visualKinds.includes(patch.visualKind))throw invalid('示意图类别无效');out.visualKind=patch.visualKind;}
 if('visualSteps'in patch){if(!Array.isArray(patch.visualSteps)||patch.visualSteps.length!==3||patch.visualSteps.some(s=>typeof s!=='string'||!s.trim()||s.length>20))throw invalid('示意图需要三个20字以内的说明');out.visualSteps=patch.visualSteps.map(s=>s.trim());}
 if(out.verifiedAt)timelineDate(out.verifiedAt);
 if('coverageUrl'in patch){if(typeof patch.coverageUrl!=='string'||patch.coverageUrl.length>1000)throw invalid('报道链接无效');out.coverageUrl=patch.coverageUrl?https(patch.coverageUrl):'';}
 return out;
}
export function validateTimelineCatalog(catalog,{today=new Date().toISOString().slice(0,10)}={}){
 if(catalog?.schemaVersion!==1||!Array.isArray(catalog.entries)||!catalog.entries.length)throw invalid('目录结构无效');
 timelineDate(catalog.verifiedThrough);if(catalog.verifiedThrough.length!==10||catalog.verifiedThrough>today)throw invalid('核验日期无效');
 const ids=new Set();
 const entries=catalog.entries.map(entry=>{
  if(!/^[a-z0-9][a-z0-9-]{0,90}$/.test(entry.id)||ids.has(entry.id))throw invalid('目录身份重复或无效');ids.add(entry.id);
  timelineDate(entry.eventDate);if(entry.eventDate>catalog.verifiedThrough)throw invalid('事件日期晚于核验日期');
  for(const [key,min,max] of [['displayTitle',2,100],['summary',20,800],['significance',1,800],['limitations',1,800],['sourceTitle',1,300],['sourcePublisher',1,120],['dateNote',1,500],['organization',1,100]])if(typeof entry[key]!=='string'||entry[key].length<min||entry[key].length>max)throw invalid('目录字段无效：'+key+' / '+entry.id);
  const metadata=timelineMetadata({...entry,timelineCategory:entry.category,dateRole:entry.dateRole||'event',verifiedAt:catalog.verifiedThrough});
  if(metadata.timelineCategory==='concept'&&metadata.dateRole!=='reference')throw invalid('概念日期须注明参考资料');
  if(!metadata.visualKind||!metadata.visualSteps)throw invalid('目录缺少示意说明');
  if(catalog.curation==='public-milestones-v1'&&(entry.eventDate<'1990'||entry.category==='concept'||!metadata.coverageUrl||!metadata.coverageTitle||!metadata.coveragePublisher||!metadata.publicMeaning||!metadata.milestoneTag))throw invalid('大众里程碑须在1990年起，并提供公众传播资料与意义说明');
  return {...metadata,id:entry.id,eventDate:entry.eventDate,displayTitle:entry.displayTitle,summary:entry.summary,evidenceUrl:https(entry.evidenceUrl)};
 });
 return {...catalog,entries};
}
// This explicit, user-authorized import never impersonates a human CMS reviewer.
// Existing identities are skipped, including withdrawn records and manual drafts.
export function importTimelineCatalog(store,catalog,{apply=false,replaceCurated=false,authorization,now=new Date().toISOString()}={}){
 const validated=validateTimelineCatalog(catalog),result={created:0,skipped:0,apply};
 if(replaceCurated){result.retired=0;result.preservedEdited=0;}
 if(apply&&(!authorization||typeof authorization!=='string'))throw invalid('显式导入须记录用户授权依据');
 const run=()=>{
  for(const entry of validated.entries){
   const legacyId='catalog_'+entry.id;if(store.alias('timeline',legacyId)){result.skipped++;continue;}
   result.created++;if(!apply)continue;
   const ident=store.identity('timeline',legacyId);const {id:catalogId,...metadata}=entry;
   const body={...metadata,authorName:'觅解AI · 公开资料整理（AI辅助）',rightsNote:'基于所列原始资料的中文概述；来源及品牌权利归各权利人。示意图为本站绘制，不是实验或模型真实输出。',aiAssisted:true,contentType:'news',applicationDirections:[],tags:[]};
   const provenance={mode:'user_authorized_catalog',catalogId,verifiedAt:validated.verifiedThrough,authorization,verification:'AI辅助检索一手资料；代码和目录另经独立审查；不代表人工实测或运营逐条审核'};
   const row={id:ident.contentId,legacyId,kind:'timeline',sourceKind:'curated_catalog',source:null,authorId:null,lastEditorId:null,reviewedBy:null,reviewedRevision:null,revision:1,publishedRevision:1,status:'published',classificationRevision:0,workingBody:body,provenance,createdAt:now,updatedAt:now,publishedAt:now};
   store.put('editorial',row.id,row);store.put('editorialRevision',row.id+':1',{...row,action:'catalog_import',actorId:null});
   store.put('publication',row.id,{id:row.id,status:'published',origin:'user_authorized_catalog',revision:1,publishedRevision:1,publishedBody:{...body,id:legacyId,publishedAt:now,provenance}});
  }
  if(replaceCurated){
   const active=new Set(validated.entries.map(e=>e.id));
   for(const row of store.list('editorial')){
    if(row.kind!=='timeline'||row.sourceKind!=='curated_catalog'||row.provenance?.mode!=='user_authorized_catalog'||active.has(row.provenance.catalogId))continue;
    const state=store.get('publication',row.id);if(state?.status!=='published')continue;
    // A precise guard protects all manual drafts, edits, approvals and withdrawals.
    const untouched=row.status==='published'&&row.revision===1&&row.publishedRevision===1&&!row.authorId&&!row.lastEditorId&&!row.reviewedBy&&!store.get('classification',row.id)&&state.origin==='user_authorized_catalog'&&state.revision===1&&state.publishedRevision===1&&store.get('editorialRevision',row.id+':1')?.action==='catalog_import';
    if(!untouched){result.preservedEdited++;continue;}
    result.retired++;if(!apply)continue;
    const retired={...row,status:'withdrawn',revision:2,updatedAt:now,retirement:{reason:'user_requested_editorial_reselection',authorization,at:now}};
    store.put('editorial',row.id,retired);store.put('editorialRevision',row.id+':2',{...retired,action:'catalog_reselection_withdraw',actorId:null});
    store.put('publication',row.id,{...state,status:'withdrawn',revision:state.revision+1});
   }
  }return result;
 };
 return apply?store.tx(run):run();
}
export function queryTimeline(items,params){
 const year=params.get('year')||'',category=params.get('category')||'',organization=params.get('organization')||'',q=(params.get('q')||'').trim(),sort=params.get('sort')||'desc';
 if(year&&!/^\d{4}$/.test(year)||category&&!Object.hasOwn(timelineCategories,category)||organization.length>100||q.length>100||!['asc','desc'].includes(sort))throw invalid('大事记筛选条件无效');
 const availableYears=[...new Set(items.map(x=>x.eventDate.slice(0,4)))].sort().reverse();
 const organizations=[...new Set(items.map(x=>x.organization).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh'));
 const categories=Object.entries(timelineCategories).map(([id,name])=>({id,name,count:items.filter(x=>x.timelineCategory===id).length}));
 const verifiedThrough=items.map(x=>x.verifiedAt||'').sort().at(-1)||null;
 const matched=items.filter(x=>(!year||x.eventDate.startsWith(year))&&(!category||x.timelineCategory===category)&&(!organization||x.organization===organization)&&(!q||[x.displayTitle,x.summary,x.organization,x.significance].join(' ').toLocaleLowerCase().includes(q.toLocaleLowerCase()))).sort((a,b)=>(sort==='asc'?1:-1)*a.eventDate.localeCompare(b.eventDate)||a.contentId.localeCompare(b.contentId));
 const page=Number(params.get('page')||1),pageSize=12;
 if(!Number.isSafeInteger(page)||page<1||page>10000)throw invalid('分页无效');
 return {items:params.has('page')?matched.slice((page-1)*pageSize,page*pageSize):matched,total:matched.length,page,pageSize,availableYears,organizations,categories,verifiedThrough};
}
