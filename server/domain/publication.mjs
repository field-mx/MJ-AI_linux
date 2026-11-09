import {timelineDate,timelineMetadata} from './timeline-content.mjs';
import {randomUUID} from 'node:crypto';import {requireRealOperator} from '../security/production-policy.mjs';import {autoClassification,validateClassification} from './content-taxonomy.mjs';
import {validateRelations} from './content-relations.mjs';
const fail=(text,status=400)=>Object.assign(Error(text),{status});
const fields={displayTitle:100,capabilityHeadline:80,summary:800,bodyText:18000,insightText:1500,authorName:100,rightsNote:1000,eventDate:30,evidenceUrl:1000,task:500,inputExample:1500,outputExample:1500,stepsText:6000,conditions:2000,effectEvidence:2000};
const https=value=>{try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;}catch{}throw fail('来源需为有效 HTTPS 地址');};
export function createPublicationService({store,readRaw,readUsers,presentSource=x=>x,relationOptions=()=>({tasks:[],cases:[],articles:[]}),canPost=()=>false,normalizeDiscussion=()=>null,onPostTransition=()=>{},now=()=>Date.now()}){
 const member=user=>{const current=readUsers().find(u=>u.id===user?.id);if(!current||!current.email||current.isDemo||current.disabledAt)throw fail('需要正常的正式账号',403);return current;};
 const actor=user=>requireRealOperator(member(user));
 function identity(id){return store.resolve(id)||store.alias('news',id)||store.alias('post',id);}
 function sourceFor(ident){return readRaw().news.find(n=>store.alias('news',n.id)?.contentId===ident.contentId)||null;}
 function get(id){
  const ident=identity(id);if(!ident)throw fail('稿件不存在',404);const saved=store.get('editorial',ident.contentId),classificationRow=store.get('classification',ident.contentId);if(saved){const selected=store.get('publication',ident.contentId)?.publishedBody||(saved.sourceKind==='source'?sourceFor(ident):null)||saved.workingBody;return {...saved,currentClassificationRevision:classificationRow?.revision||0,currentClassification:classificationRow?.value||autoClassification(selected),classificationConflict:(saved.classificationRevision||0)!==(classificationRow?.revision||0)};}
  if(ident.entityKind!=='news')throw fail('稿件不存在',404);const source=sourceFor(ident);if(!source)throw fail('来源不可用',404);const shown=presentSource(source);
  const classification=store.get('classification',ident.contentId)?.value||autoClassification(source);
  return {id:ident.contentId,legacyId:ident.legacyId,kind:'news',sourceKind:'source',source:{id:ident.legacyId,canonicalUrl:source.canonicalUrl,displayTitle:source.originalTitle||source.displayTitle,authorName:source.authorName||'',publishedAt:source.publishedAt||null},revision:0,classificationRevision:classificationRow?.revision||0,currentClassificationRevision:classificationRow?.revision||0,status:'pending',authorId:null,lastEditorId:null,publishedRevision:0,workingBody:{displayTitle:shown.displayTitle,summary:shown.summary||'',capabilityHeadline:shown.capabilityHeadline||'',insightText:shown.editorialInsight||'',bodyText:'',authorName:source.authorName||'',rightsNote:'公开来源，素材权利待逐项核对',...classification},updatedAt:source.fetchedAt||source.publishedAt||null};
 }
 function list(){const ids=new Set(store.list('editorial').map(r=>r.id));for(const source of readRaw().news){const ident=store.alias('news',source.id);if(ident)ids.add(ident.contentId);}return [...ids].map(id=>get(id)).filter(r=>r.kind!=='post');}
 function audit(row,user,action){store.put('editorialRevision',row.id+':'+row.revision,{...row,action,actorId:user.id});store.put('editorial',row.id,row);return row;}
 function save(user,{id,expectedRevision,expectedClassificationRevision,patch={},kind='news'}={},postAuthor=false){
  user=postAuthor?member(user):actor(user);let old=id?get(id):null;let ident=old?identity(old.id):null;
  if(!(postAuthor?['post']:['news','timeline']).includes(kind)||old&&old.kind!==kind)throw fail('稿件类型无效');
  if(!patch||typeof patch!=='object'||Array.isArray(patch))throw fail('稿件格式无效');
  if(postAuthor&&old&&old.authorId!==user.id)throw fail('只能编辑自己的帖子',403);
  if(postAuthor&&!old&&!canPost(user))throw fail('当前没有有效的社区发帖资格',403);
  if(postAuthor&&'discussionContext'in patch&&patch.discussionContext){const context=normalizeDiscussion(patch.discussionContext);patch={...patch,discussionContext:{kind:context.kind,id:context.id}};}
  return store.tx(()=>{
   if(!ident)ident=store.identity(kind,kind+'_'+randomUUID());
   const current=store.get('editorial',ident.contentId)||old;
   if((current?.revision||0)!==expectedRevision)throw fail('稿件已变更，请刷新后重试',409);
   const classRevision=store.get('classification',ident.contentId)?.revision||0;
   if((expectedClassificationRevision??current?.classificationRevision??classRevision)!==classRevision)throw fail('分类已被纠正，请刷新并重新保存审核',409);
   const body={...(current?.workingBody||{contentType:'news',applicationDirections:[],topic:null,tags:[]})};
   for(const [key,max] of Object.entries(fields))if(key in patch){if(typeof patch[key]!=='string'||patch[key].length>max)throw fail('稿件字段超出长度限制');body[key]=patch[key].trim();}
   if('contentType'in patch||'applicationDirections'in patch||'topic'in patch){const classification=validateClassification({...body,...patch});Object.assign(body,classification);}
   if('tags'in patch){if(!Array.isArray(patch.tags)||patch.tags.length>12||patch.tags.some(v=>typeof v!=='string'||v.length>30))throw fail('标签格式无效');body.tags=[...new Set(patch.tags.map(x=>x.trim()).filter(Boolean))];}
   for(const key of ['relatedTaskIds','relatedCaseIds','relatedArticleIds'])if(key in patch){if(!Array.isArray(patch[key])||patch[key].length>12||patch[key].some(id=>typeof id!=='string'||!id||id.length>120))throw fail('关联内容格式无效');body[key]=[...new Set(patch[key])];}
   if(postAuthor){if('postType'in patch){if(!['experience','work','question'].includes(patch.postType))throw fail('帖子类型无效');body.postType=patch.postType;}if('discussionContext'in patch)body.discussionContext=patch.discussionContext||null;}
   if('aiAssisted'in patch){if(typeof patch.aiAssisted!=='boolean')throw fail('请选择整理方式');body.aiAssisted=patch.aiAssisted;}
   if(kind==='timeline')Object.assign(body,timelineMetadata(patch));
   if(body.evidenceUrl)body.evidenceUrl=https(body.evidenceUrl);
   const row={...current,id:ident.contentId,legacyId:ident.legacyId,kind,classificationRevision:classRevision,sourceKind:current?.sourceKind||'original',authorId:current?.authorId||user.id,lastEditorId:user.id,source:current?.source||null,revision:(current?.revision||0)+1,status:'draft',reviewedBy:null,reviewedRevision:null,workingBody:body,createdAt:current?.createdAt||new Date(now()).toISOString(),updatedAt:new Date(now()).toISOString()};
   if(!store.get('publication',ident.contentId))store.put('publication',ident.contentId,{id:ident.contentId,status:'draft',origin:'editorial',revision:0});
   else {const state=store.get('publication',ident.contentId);if(state.status==='published'&&!state.publishedBody&&row.sourceKind==='source'){const raw=sourceFor(ident);if(raw)store.put('publication',ident.contentId,{...state,publishedBody:{...raw}});}}
   return audit(row,user,'save');
  });
 }
 function validateReady(row){const b=row.workingBody;if(!b.displayTitle||b.displayTitle.length<2||!b.summary||b.summary.length<(row.kind==='post'?10:20)||row.kind==='post'&&(!b.bodyText||b.bodyText.length<10)||!b.authorName||!b.rightsNote)throw fail('发布需要标题、至少20字摘要、作者和素材权利说明');
  if(['tutorial','work'].includes(b.contentType)&&['task','inputExample','outputExample','conditions',...(b.contentType==='tutorial'?['stepsText']:[])].some(key=>!b[key]))throw fail('教程/作品需要任务、输入、输出、条件；教程还需步骤');
  if(row.kind==='timeline'){timelineDate(b.eventDate);https(b.evidenceUrl);if(b.timelineCategory==='concept'&&b.dateRole!=='reference')throw fail('概念日期须注明参考资料');}
 }
 function transition(user,id,action,expectedRevision,postAuthor=false,moderationReason=null){
  user=postAuthor?member(user):actor(user);const old=get(id);
  if(postAuthor&&(old.kind!=='post'||old.authorId!==user.id||!['submit','withdraw'].includes(action)))throw fail('只能管理自己的帖子',403);
  if(old.kind==='post'&&!postAuthor&&(['reject','withdraw'].includes(action)||moderationReason!=null)&&(typeof moderationReason!=='string'||moderationReason.trim().length<2||moderationReason.length>500))throw fail('请填写具体的审核处理理由');
  if(old.kind==='post'&&['submit','approve','publish'].includes(action)){if(!canPost(readUsers().find(u=>u.id===old.authorId)))throw fail('作者发帖资格已失效，不能提交或发布',403);if(old.workingBody.discussionContext)normalizeDiscussion(old.workingBody.discussionContext);}
  if(['submit','approve','publish'].includes(action)&&['relatedTaskIds','relatedCaseIds','relatedArticleIds'].some(key=>old.workingBody[key]?.length))validateRelations(old.workingBody,relationOptions());
  return store.tx(()=>{
   const current=store.get('editorial',old.id)||old;if(current.revision!==expectedRevision)throw fail('稿件已变更，请刷新',409);
   if(['submit','approve','publish'].includes(action)&&(current.classificationRevision||0)!==(store.get('classification',old.id)?.revision||0))throw fail('分类已变更，请重新保存并审核',409);
   const row={...current,revision:current.revision+1,updatedAt:new Date(now()).toISOString()};
   if(row.kind==='post')row.moderationReason=postAuthor?null:moderationReason?.trim()||null;
   const publication=store.get('publication',row.id)||{id:row.id,status:'draft',revision:0};
   if(action==='submit'){if(!['draft','rejected','withdrawn'].includes(row.status))throw fail('当前稿件不能提交审核',409);validateReady(row);row.status='review';}
   else if(action==='approve'){if(row.status!=='review')throw fail('请先提交审核',409);if([row.authorId,row.lastEditorId].includes(user.id))throw fail('本人编写或修改的稿件须由另一正式运营审核',403);validateReady(row);row.status='approved';row.reviewedBy=user.id;row.reviewedRevision=row.revision;}
   else if(action==='reject'){if(row.status!=='review')throw fail('当前稿件不在审核中',409);if([row.authorId,row.lastEditorId].includes(user.id))throw fail('不能审核本人稿件',403);row.status='rejected';}
   else if(action==='publish'){
    if(row.status!=='approved'||current.reviewedRevision!==current.revision)throw fail('必须发布同一已审核版本',409);
    if([row.authorId,row.lastEditorId].includes(user.id))throw fail('本人稿件须由另一正式运营发布',403);validateReady(row);
    const b=row.workingBody,raw=row.sourceKind==='source'?sourceFor(identity(row.id)):null;const shown=raw?presentSource(raw):null;
    if(row.sourceKind==='source'&&!raw)throw fail('原始来源已不可用，请核对后重试',409);
    const publishedBody={id:row.legacyId,displayTitle:b.displayTitle,capabilityHeadline:b.capabilityHeadline||b.displayTitle,summary:b.summary,bodyText:b.bodyText||'',editorialInsight:b.insightText||'',authorName:b.authorName,rightsNote:b.rightsNote,tags:b.tags||[],contentType:b.contentType||'news',applicationDirections:b.applicationDirections||[],topic:b.topic||null,industryIds:raw?.industryIds||[],entityIds:shown?.entities?.map(e=>e.id)||raw?.entityIds||[],featuredOrder:shown?.featuredOrder,canonicalUrl:row.source?.canonicalUrl||b.evidenceUrl||null,originalTitle:row.source?.displayTitle||b.displayTitle,sourceImage:raw?.sourceImage||null,sourceId:raw?.sourceId||'platform',publishedAt:publication.publishedBody?.publishedAt||row.source?.publishedAt||new Date(now()).toISOString(),editorialUpdatedAt:new Date(now()).toISOString(),editorName:readUsers().find(u=>u.id===row.lastEditorId)?.name||'',reviewerName:readUsers().find(u=>u.id===row.reviewedBy)?.name||'',published:true,locale:'zh-CN',platformAuthored:row.kind!=='post'&&row.sourceKind==='original',editorialPublished:true,...(row.kind==='timeline'?{eventDate:b.eventDate,evidenceUrl:b.evidenceUrl,...timelineMetadata(b)}:{})};
    row.status='published';row.publishedRevision=row.revision;row.publishedAt=new Date(now()).toISOString();
    for(const key of ['task','inputExample','outputExample','stepsText','conditions','effectEvidence','aiAssisted','postType','discussionContext'])if(key in b)publishedBody[key]=b[key];
    store.put('relations',row.id,{id:row.id,taskIds:b.relatedTaskIds||[],caseIds:b.relatedCaseIds||[],articleIds:b.relatedArticleIds||[]});
    store.put('publication',row.id,{id:row.id,status:'published',origin:'editorial',revision:(publication.revision||0)+1,publishedRevision:row.revision,publishedBody});
    const previous=store.get('classification',row.id);row.classificationRevision=(previous?.revision||0)+1;store.put('classification',row.id,{id:row.id,value:validateClassification({applicationDirections:b.applicationDirections||[],contentType:b.contentType||'news',topic:b.topic||null}),revision:row.classificationRevision,operatorId:user.id,updatedAt:row.updatedAt});
   }else if(action==='withdraw'){row.status='withdrawn';store.put('publication',row.id,{...publication,status:'withdrawn',revision:(publication.revision||0)+1});}
   else throw fail('不支持的稿件操作');
   if(row.kind==='post')onPostTransition(row,action,user);
   return audit(row,user,action);
  });
 }
 return {get,list,save,savePost:(user,args)=>save(user,{...args,kind:'post'},true),transition,moderatePost:(user,id,action,revision,reason)=>transition(user,id,action,revision,false,reason),transitionPost:(user,id,action,revision)=>transition(user,id,action,revision,true),history:id=>store.list('editorialRevision').filter(r=>r.id===id),timeline:()=>store.list('publication').filter(p=>p.status==='published'&&store.resolve(p.id)?.entityKind==='timeline').map(p=>({contentId:p.id,...p.publishedBody}))};
}
