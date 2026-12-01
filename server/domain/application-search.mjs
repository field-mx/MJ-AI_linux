import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {publicApplications,applicationTaskTypes} from './applications.mjs';
import {industries} from './industries.mjs';
import {practiceCases,practiceInterval} from './ai-practices.mjs';
import {presentNews} from '../content/news-media.mjs';
import {publicContentStatus} from '../content/source-sync.mjs';

const sections=new Set(['recommended','industry','cases','solo','research']);
const defaultConfig=JSON.parse(readFileSync(new URL('../../config/application-search.json',import.meta.url),'utf8'));
const object=v=>Boolean(v&&typeof v==='object'&&!Array.isArray(v));
const str=(v,max=12000)=>typeof v==='string'&&v.length<=max;
const optionalText=(v,max)=>v==null||str(v,max);
const list=(v,max=40)=>v==null||Array.isArray(v)&&v.length<=max&&v.every(x=>str(x,1000));
const rows=v=>Array.isArray(v)?v.filter(object):[];
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(message,status=400,code='invalid_query')=>Object.assign(Error(message),{status,code});
const normalize=v=>String(v).normalize('NFKC').replace(/\s+/gu,' ').trim();
const fold=v=>normalize(v).toLowerCase();
const ordered=(values,directory)=>directory.map(x=>x.id).filter(id=>values.includes(id));
const unitTokens=s=>[...String(s||'').matchAll(/\p{Script=Han}|[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)];

function canonical(value){
 if(!str(value,3000)||/[\u0000-\u0020\u007f]/.test(value))return null;
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)return null;u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_|^(from|spm)$/i.test(key))u.searchParams.delete(key);return u.href;}catch{return null;}
}
function date(value,now){
 if(value==null)return{ok:true,value:null,time:null};
 if(!str(value,50))return{ok:false};
 const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(?:(\d{2})(?:\.\d{1,3})?)(Z|[+-]\d{2}:\d{2}))?$/.exec(value),time=Date.parse(value);
 if(!m||!Number.isFinite(time)||+m[2]<1||+m[2]>12||+m[3]<1||+m[3]>new Date(Date.UTC(+m[1],+m[2],0)).getUTCDate()||+(m[4]||0)>23||+(m[5]||0)>59||+(m[6]||0)>59||m[7]&&m[7]!=='Z'&&(+m[7].slice(1,3)>23||+m[7].slice(4)>59)||time>now+300000)return{ok:false};
 return{ok:true,value:value.length===10?value:new Date(time).toISOString(),time};
}
function dates(row,now,{guide=false}={}){
 const pub=date(row.publishedAt,now),updated=date(row.sourceUpdatedAt,now),curated=date(row.curatedAt??(guide?row.updatedAt:null),now);
 if(!pub.ok||!updated.ok||!curated.ok||pub.time!=null&&updated.time!=null&&updated.time<pub.time)return null;
 return{publishedAt:guide?null:pub.value,sourceUpdatedAt:updated.value,curatedAt:curated.value};
}
function configuration(value){
 if(!object(value)||!Array.isArray(value.sourceTypes)||!Array.isArray(value.topics)||!Array.isArray(value.sourceRules)||!Array.isArray(value.canonicalRules)||!Array.isArray(value.recordRules)||!value.sourceTypes.some(x=>object(x)&&x.id==='unknown')||!value.sourceTypes.some(x=>object(x)&&x.id==='editorial-guide'))throw fail('检索来源配置暂不可用',503,'invalid_configuration');
 const ids=new Set();for(const row of value.sourceTypes){if(!object(row)||!str(row.id,80)||!str(row.name,100)||ids.has(row.id)||typeof row.connected!=='boolean'||!Number.isSafeInteger(row.proximity)||row.proximity<0||row.proximity>10)throw fail('检索来源配置暂不可用',503,'invalid_configuration');ids.add(row.id);}
 if(value.topics.length!==2||!['solo-business','public-practice'].every(id=>value.topics.some(t=>object(t)&&t.id===id&&str(t.name,100))))throw fail('检索主题配置暂不可用',503,'invalid_configuration');
 const bad=()=>{throw fail('检索来源配置暂不可用',503,'invalid_configuration');};
 if(!str(value.scopeText)||!str(value.viewsReason)||!list(value.exclusions)||value.sourceTypes.some(t=>!optionalText(t.reason)))bad();
 for(const rule of value.sourceRules)if(!object(rule)||!str(rule.sourceId,160)||!str(rule.name,160)||!ids.has(rule.sourceType)||!object(rule.canonical)||!optionalText(rule.expectedAdapter,100)||!optionalText(rule.expectedAuthor,160)||!list(rule.canonical.hosts)||!list(rule.canonical.pathPrefixes)||!list(rule.canonical.exactUrls))bad();
 for(const rule of value.canonicalRules)if(!object(rule)||!Array.isArray(rule.sourceIds)||!list(rule.sourceIds)||!str(rule.name,160)||!ids.has(rule.sourceType)||!canonical(rule.canonicalUrl)||!optionalText(rule.nature))bad();
 for(const rule of value.recordRules)if(!object(rule)||!str(rule.id,160)||rule.kind!==undefined&&!['source_case','editorial_guide','news'].includes(rule.kind)||!Array.isArray(rule.topicIds)||rule.topicIds.some(id=>!value.topics.some(t=>t.id===id))||rule.canonicalUrl!==undefined&&!canonical(rule.canonicalUrl))bad();
 return value;
}
function queryOf(input,config){
 if(!object(input))throw fail('检索条件格式无效');
 const get=(key,max=100)=>{const v=input[key]??'';if(!str(v,max))throw fail('检索条件格式无效：'+key);return normalize(v);};
 const q=get('q',240),terms=fold(q).split(' ').filter(Boolean);if(terms.length>12||terms.some(x=>x.length>80))throw fail('请缩短关键词，最多使用12个检索词');
 const industry=get('industry'),task=get('task'),sourceType=get('sourceType'),topic=get('topic'),sort=get('sort')||'relevance',presentation=get('presentation',20);
 const section=get('section',20);
 if(presentation&&!['text','feed','section'].includes(presentation)||presentation==='section'&&!sections.has(section)||section&&presentation!=='section')throw fail('内容展示方式无效');
 for(const [name,value,directory]of[['行业',industry,industries],['任务',task,applicationTaskTypes],['来源类型',sourceType,config.sourceTypes],['主题',topic,config.topics]])if(value&&value!=='all'&&!directory.some(x=>x.id===value))throw fail(name+'筛选无效');
 if(sort==='views')throw fail(config.viewsReason||'没有同口径的浏览指标，暂不提供浏览量排序',400,'views_unavailable');
 if(!['relevance','newest'].includes(sort))throw fail('排序方式无效');
 const number=(key,defaultValue,max)=>{const v=input[key]??defaultValue;if(!(typeof v==='number'&&Number.isSafeInteger(v)||typeof v==='string'&&/^\d{1,8}$/.test(v)))throw fail('分页参数无效');const n=Number(v);if(n<1||n>max)throw fail('分页参数无效');return n;};
 return{q,industry:industry==='all'?'':industry,task:task==='all'?'':task,sourceType:sourceType==='all'?'':sourceType,topic:topic==='all'?'':topic,sort,...(presentation==='feed'?{presentation}:presentation==='section'?{presentation,section}:{}),page:number('page',1,10000),limit:Math.min(number('limit',15,50),['feed','section'].includes(presentation)?12:50)};
}
const uniqueRows=items=>{const counts=new Map();for(const row of rows(items))if(str(row.id,160))counts.set(row.id,(counts.get(row.id)||0)+1);return rows(items).filter(row=>str(row.id,160)&&counts.get(row.id)===1);};
function validApp(row,now){
 if(!str(row.id,160)||!row.id||!str(row.title,2000)||!row.title.trim()||row.kind!==undefined&&!['source_case','editorial_guide'].includes(row.kind)||row.published!==undefined&&typeof row.published!=='boolean'||row.editorial!==undefined&&typeof row.editorial!=='boolean')return false;
 if(['task','problem','inputExample','outputExample','resultScope','limitations','humanReviewNotes','sourceNature','classificationNote','sourceTitle','sourceExcerpt','sourceId','canonicalUrl'].some(k=>!optionalText(row[k])))return false;
 if(['industryIds','taskIds','aiAssistedSteps','relatedModelIds','evidenceUrls','topicIds'].some(k=>!list(row[k])))return false;
 if(row.canonicalUrl!=null&&!canonical(row.canonicalUrl)||row.evidenceUrls?.some(x=>!canonical(x)))return false;
 return Boolean(dates(row,now,{guide:row.kind!=='source_case'}));
}
export function validNews(row,now){
 if(!str(row.id,160)||!row.id||!str(row.sourceId,160)||!row.sourceId||!canonical(row.canonicalUrl)||!str(row.displayTitle,2000)||!row.displayTitle.trim()||row.published!==undefined&&typeof row.published!=='boolean'||row.editorial!==undefined&&typeof row.editorial!=='boolean')return false;
 if(['originalTitle','summary','capabilityHeadline','editorialInsight','category','authorName','dataMode','contentKind'].some(k=>!optionalText(row[k]))||['industryIds','taskIds','topicIds','tags','entityIds'].some(k=>!list(row[k])))return false;
 return Boolean(dates(row,now));
}
function scopeMatches(scope,url){
 if(!object(scope))return false;const u=new URL(url);
 if(Array.isArray(scope.exactUrls)&&scope.exactUrls.some(x=>canonical(x)===url))return true;
 return !u.port&&Array.isArray(scope.hosts)&&scope.hosts.includes(u.hostname)&&Array.isArray(scope.pathPrefixes)&&scope.pathPrefixes.some(p=>str(p,300)&&p.startsWith('/')&&u.pathname.startsWith(p));
}
function sourceRole(id,url,kind,config,registry){
 const unknown={sourceType:'unknown',name:'公开资料（来源角色待核）',nature:'公开文字索引，作者或机构角色尚未核实；不据此认定效果。'},source=registry.get(id);
 if(!source||source.permissionStatus!=='approved'||!canonical(source.endpoint))return unknown;
 const endpointHost=new URL(source.endpoint).hostname;
 const endpointMatches=r=>(!new URL(source.endpoint).port&&(r.canonical.hosts||[]).includes(endpointHost))||(r.canonical.exactUrls||[]).some(v=>canonical(v)&&new URL(v).origin===new URL(source.endpoint).origin);
 const rule=config.sourceRules.find(r=>object(r)&&r.sourceId===id&&config.sourceTypes.some(t=>t.id===r.sourceType)&&scopeMatches(r.canonical,url)&&(!r.expectedAdapter||source.adapter===r.expectedAdapter)&&(!r.expectedAuthor||source.author===r.expectedAuthor)&&endpointMatches(r));
 const metadata=kind==='news'&&source.adapter==='huggingface';
 if(metadata)return rule?.sourceType==='model-metadata'?{sourceType:rule.sourceType,name:rule.name,nature:'按配置组织账户查询的公开仓库元数据，创建和修改时间不是模型卡原发表；没有应用成效证据。'}:unknown;
 const exact=config.canonicalRules.find(r=>object(r)&&Array.isArray(r.sourceIds)&&r.sourceIds.includes(id)&&canonical(r.canonicalUrl)===url&&config.sourceTypes.some(t=>t.id===r.sourceType));
 if(exact&&(kind==='source_case'?canonical(source.endpoint)===url:Boolean(rule)&&source.kind==='news'))return{sourceType:exact.sourceType,name:exact.name,nature:exact.nature||config.sourceTypes.find(t=>t.id===exact.sourceType).reason};
 return rule?{sourceType:rule.sourceType,name:rule.name,nature:config.sourceTypes.find(t=>t.id===rule.sourceType)?.reason||unknown.nature}:unknown;
}
function safeCheck(check,now){
 if(!object(check))return null;const out={status:['ready','stale','unavailable','disabled'].includes(check.status)?check.status:null,lastCheckOutcome:['ready','content_issue','fetch_error'].includes(check.lastCheckOutcome)?check.lastCheckOutcome:null,needsCheck:check.needsCheck===true};
 for(const key of['lastAttemptAt','lastSuccessAt','lastContentChangeAt']){const d=date(check[key],now);out[key]=d.ok?d.value:null;}return out;
}
function newsChecks(snapshot,now){
 const states=rows(snapshot.sources).filter(s=>str(s.id,160)).map(s=>({id:s.id,name:'',kind:'news',status:['ready','stale','unavailable','disabled'].includes(s.status)?s.status:undefined,lastAttemptAt:date(s.lastAttemptAt,now).value,lastSuccessAt:date(s.lastSuccessAt,now).value,lastContentChangeAt:date(s.lastContentChangeAt,now).value,lastError:s.lastError?true:null}));
 return new Map(publicContentStatus({sources:states}).sources.map(s=>[s.id,{status:s.status||null,lastCheckOutcome:null,needsCheck:s.hasError,lastAttemptAt:s.lastAttemptAt,lastSuccessAt:s.lastSuccessAt,lastContentChangeAt:s.lastContentChangeAt}]));
}
function topicsFor(raw,item,config){
 const rule=config.recordRules.find(r=>object(r)&&r.id===item.id&&(!r.kind||r.kind===item.kind)&&(!r.canonicalUrl||canonical(r.canonicalUrl)===item.source?.url));
 // An explicit editorial array (including []) overrides the finite default map.
 const values=(raw.practice||raw.editorial===true)&&Object.hasOwn(raw,'topicIds')?raw.topicIds:rule?.topicIds||[];
 return ordered(Array.isArray(values)?values:[],config.topics);
}
function appRecords(snapshot,applicationConfig,status,config,registry,now,includePractices){
 const candidates=uniqueRows(snapshot.applications),badIds=new Set(rows(snapshot.applications).filter(r=>!candidates.includes(r)||!validApp(r,now)).map(r=>r.id));
 const applications=candidates.filter(r=>validApp(r,now)),cases=uniqueRows(applicationConfig.cases).filter(r=>validApp(r,now)&&!badIds.has(r.id));
 const practices=includePractices?practiceCases(snapshot).filter(r=>validApp(r,now)):[];
 const safe={applications,...(includePractices&&snapshot.practiceIndex?{practiceIndex:{...snapshot.practiceIndex,records:practices}}:{}),applicationSources:rows(snapshot.applicationSources).filter(s=>str(s.id,160)).map(s=>({id:s.id,...safeCheck(s,now)})),models:[],industries,applicationsRefresh:object(snapshot.applicationsRefresh)?snapshot.applicationsRefresh:undefined};
 const dto=publicApplications(safe,{cases,sources:rows(applicationConfig.sources)},status).items,rawById=new Map([...cases,...applications,...practices].map(x=>[x.id,x]));
 return dto.map(a=>{
  const raw=rawById.get(a.id),url=a.kind==='source_case'?canonical(a.source?.url):null;if(a.kind==='source_case'&&!url)return null;
  const role=a.practice?{sourceType:a.practice.role,name:a.practice.sourceName,nature:a.sourceNature}:a.kind==='editorial_guide'?{sourceType:'editorial-guide',name:'本站编辑',nature:'本站编辑的起步指南，输出为期望示例，不是实际交付或效果证明。'}:sourceRole(a.source.id,url,a.kind,config,registry);
  const d=dates({...raw,publishedAt:a.publishedAt,sourceUpdatedAt:a.sourceUpdatedAt,curatedAt:a.curatedAt},now,{guide:a.kind==='editorial_guide'});if(!d)return null;
  const item={id:a.id,kind:a.kind,title:a.title,titleNature:a.practice?.origin==='feed'?'来源原文短题':'本站整理标题',task:a.task,inputExample:a.inputExample,aiAssistedSteps:a.aiAssistedSteps,outputExample:a.outputExample,resultScope:a.resultScope,limitations:a.limitations,industryId:a.industryId,industryIds:a.industryIds,taskIds:a.taskIds,topicIds:[],sourceType:role.sourceType,sourceTypeLabel:config.sourceTypes.find(t=>t.id===role.sourceType).name,sourceNature:role.sourceType==='unknown'?role.nature:a.sourceNature||role.nature,source:{id:a.source?.id||'site-editorial',name:role.name,url,title:a.source?.title||null,excerpt:a.source?.excerpt||null,check:safeCheck(a.source?.check,now)},...d,annotationMayBeOutdated:a.annotationMayBeOutdated,needsCheck:a.needsCheck,...(a.practice?{practice:a.practice,classificationNote:a.classificationNote}:{}),views:null};
  item.topicIds=topicsFor(raw,item,config);return{item,titleQuoted:a.practice?.origin==='feed',fields:fieldsOf(item,config),raw};
 }).filter(Boolean);
}
function newsRecords(snapshot,applicationConfig,newsConfig,config,registry,now,feed=false){
 const checks=newsChecks(snapshot,now),records=[];
 for(const raw of uniqueRows(snapshot.news)){
  if(raw.published===false||!validNews(raw,now))continue;const configured=registry.get(raw.sourceId);if(configured&&configured.kind&&configured.kind!=='news')continue;
  const url=canonical(raw.canonicalUrl),d=dates(raw,now),metadata=configured?.adapter==='huggingface'||raw.category==='模型动态',role=sourceRole(raw.sourceId,url,'news',config,registry);
  const draft=rows(newsConfig.drafts).find(x=>object(x.source)&&x.source.id===raw.id&&x.source.canonicalUrl===raw.canonicalUrl&&x.source.displayTitle===(raw.originalTitle||raw.displayTitle)&&str(x.displayTitle,2000)&&str(x.summary));
  const publishedLoc=rows(newsConfig.localizations).find(x=>x.id===raw.id&&x.status==='approved'&&Boolean(x.publishedAt)&&str(x.displayTitle,2000)&&str(x.summary));
  const edited=Boolean(publishedLoc||draft);
  // Only an actually associated editorial overlay is given to the existing presenter.
  const n=presentNews(raw,{...newsConfig,drafts:draft?[draft]:[],localizations:publishedLoc?[publishedLoc]:[],productEntities:[]}),title=edited?n.displayTitle:raw.displayTitle;
  if(feed&&!n.cardEligible)continue;
  const isSourceExcerpt=raw.contentKind==='source_excerpt'&&configured?.adapter==='public-rss'&&!/^这篇报道围绕[\s\S]*介绍相关进展。可结合原文/.test(raw.summary||'');
  const item={id:raw.id,kind:'news',title,titleNature:edited?'本站整理标题':metadata?'仓库元数据短题':'来源原文短题',task:null,inputExample:null,aiAssistedSteps:[],outputExample:null,resultScope:null,limitations:null,industryId:null,industryIds:ordered(raw.industryIds||[],industries),taskIds:ordered(raw.taskIds||[],applicationTaskTypes),topicIds:[],sourceType:role.sourceType,sourceTypeLabel:config.sourceTypes.find(t=>t.id===role.sourceType).name,sourceNature:metadata?'公开模型仓库元数据，不是应用效果案例；仓库创建/修改不是原文发表。':role.nature,source:{id:raw.sourceId,name:role.name,url,title:edited?raw.originalTitle||raw.displayTitle:null,excerpt:isSourceExcerpt?raw.summary||null:null,check:safeCheck(checks.get(raw.sourceId),now)},publishedAt:metadata?null:d.publishedAt,curatedAt:raw.editorial===true?d.curatedAt:null,sourceUpdatedAt:metadata?null:d.sourceUpdatedAt,...(metadata?{metadataCreatedAt:d.publishedAt,metadataUpdatedAt:d.sourceUpdatedAt}:{}),annotationMayBeOutdated:false,needsCheck:n.needsReview===true,views:null};
  item.industryId=item.industryIds[0]||null;item.topicIds=topicsFor(raw,item,config);
  if(feed)item.infoMedia={id:raw.id,cover:n.cover,category:n.category,publishedAt:item.publishedAt};
  const fields=fieldsOf(item,config);fields.push([edited||!isSourceExcerpt?'编辑摘要':'资讯摘要',edited?n.summary:raw.summary||'',3]);if(raw.originalTitle)fields.push(['原文标题',raw.originalTitle,8]);records.push({item,titleQuoted:!edited,fields,raw});
 }
 return records;
}
function fieldsOf(item,config){
 return[['标题',item.title,12],['任务',item.task||'',10],['输入资料',item.inputExample||'',6],['方法',item.aiAssistedSteps.join(' '),6],['作者产出或期望示例',item.outputExample||'',8],['结果尺度',item.resultScope||'',4],['限制',item.limitations||'',4],['来源性质',item.sourceNature,2],['原文标题',item.source.title||'',8],['原文短摘要',item.source.excerpt||'',3],['行业',industries.filter(x=>item.industryIds.includes(x.id)).map(x=>x.name).join(' '),2],['任务类型',applicationTaskTypes.filter(x=>item.taskIds.includes(x.id)).map(x=>x.name).join(' '),2],['主题',config.topics.filter(x=>item.topicIds.includes(x.id)).map(x=>x.name).join(' '),2],['来源',item.source.name+' '+item.sourceTypeLabel,1]];
}
function groupRecords(records,config){
 const grouped=new Map();for(const record of records){const key=record.item.source.url?'url:'+record.item.source.url:'guide:'+record.item.id;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(record);}
 const priority={source_case:0,editorial_guide:1,news:2},compare=(a,b)=>a<b?-1:a>b?1:0;
 return [...grouped].map(([key,members])=>{
  members.sort((a,b)=>priority[a.item.kind]-priority[b.item.kind]||compare(a.item.id,b.item.id));const primary=members[0],item={...primary.item,groupId:(key.startsWith('url:')?'url_':'guide_')+hash(key).slice(0,24),industryIds:ordered(members.flatMap(m=>m.item.industryIds),industries),taskIds:ordered(members.flatMap(m=>m.item.taskIds),applicationTaskTypes),topicIds:ordered(members.flatMap(m=>m.item.topicIds),config.topics)};
  return{item,primary,members,fields:members.flatMap(m=>m.fields),proximity:config.sourceTypes.find(x=>x.id===item.sourceType).proximity,structure:item.kind==='source_case'?2:item.kind==='editorial_guide'?1:0};
 }).sort((a,b)=>compare(a.item.groupId,b.item.groupId));
}
function matchGroup(group,terms){
 const matched=new Set();let score=0;
 for(const term of terms){const hits=group.fields.filter(([,value])=>typeof value==='string'&&fold(value).includes(term));if(!hits.length)return null;score+=Math.max(...hits.map(x=>x[2]));for(const [label]of hits)matched.add(label);}
 return{...group,score,matchedFields:[...matched]};
}
function originalImageGroup(group){
 // Images may be shared only within the already verified canonical-URL group.
 // Text search keeps imageless sources; the image feed counts only illustrated groups.
 const pictured=group.members.find(({item})=>item.infoMedia?.cover?.src&&['source_image','project_image'].includes(item.infoMedia.cover.kind)&&!item.infoMedia.cover.generated);
 return pictured?{...group,item:{...group.item,infoMedia:pictured.item.infoMedia}}:null;
}
function quotedOutput(group){
 let budget=25;const take=value=>{if(!value)return null;const tokens=unitTokens(value);if(!tokens.length)return null;if(budget<1)return null;const end=Math.min(budget,tokens.length),text=tokens.length>budget?value.slice(0,tokens[end-1].index+tokens[end-1][0].length)+'…':value;budget-=end;return text;};
 const item={...group.item,source:{...group.item.source}};if(group.primary.titleQuoted)item.title=take(item.title)||'资讯原文（题目见出处）';item.source.title=take(item.source.title);item.source.excerpt=take(item.source.excerpt);
 if(item.infoMedia)item.infoMedia={...item.infoMedia,cover:{...item.infoMedia.cover,alt:item.title}};
 item.related=group.members.slice(1).map(m=>({id:m.item.id,kind:m.item.kind,title:m.titleQuoted?take(m.item.title)||'相关原记录（题目见详情）':m.item.title}));return item;
}

function sectionIncludes(item,section){
 switch(section){
  case 'cases':return item.kind==='source_case'&&item.topicIds.includes('public-practice');
  case 'solo':return item.topicIds.includes('solo-business');
  case 'research':return item.practice?.type==='research'||!item.practice&&item.kind==='source_case'&&(item.industryIds.includes('research')||item.taskIds.includes('research'));
  default:return true;
 }
}

export function searchApplications(snapshot,{applicationConfig={cases:[],sources:[]},newsConfig={},sources=[],applicationsStatus,newsStatus,now=Date.now(),searchConfig=defaultConfig}={},query={}){
 const config=configuration(searchConfig),q=queryOf(query,config),at=typeof now==='function'?now():typeof now==='string'?Date.parse(now):now;if(!Number.isFinite(at))throw fail('检索时间暂不可用',503,'invalid_clock');
 if(!object(snapshot))throw fail('公开资料暂不可读取',503,'invalid_snapshot');
 if(['news','applications','sources','applicationSources'].some(k=>snapshot[k]!==undefined&&!Array.isArray(snapshot[k])))throw fail('公开资料暂不可读取',503,'invalid_snapshot');
 if(!object(applicationConfig)||!object(newsConfig)||!Array.isArray(sources)||['cases','sources'].some(k=>applicationConfig[k]!==undefined&&!Array.isArray(applicationConfig[k]))||newsConfig.drafts!==undefined&&!Array.isArray(newsConfig.drafts))throw fail('检索来源配置暂不可用',503,'invalid_configuration');
 const registry=new Map([...rows(sources),...rows(applicationConfig.sources)].filter(s=>str(s.id,160)).map(s=>[s.id,s]));
 const isFeed=q.presentation==='feed',isSection=q.presentation==='section';
 const records=[...appRecords(snapshot,applicationConfig,applicationsStatus,config,registry,at,!isFeed),...(isSection?[]:newsRecords(snapshot,applicationConfig,newsConfig,config,registry,at,isFeed))];
 const allGroups=groupRecords(records,config),groups=isFeed?allGroups.map(originalImageGroup).filter(Boolean):isSection?allGroups.filter(g=>sectionIncludes(g.item,q.section)):allGroups,terms=fold(q.q).split(' ').filter(Boolean);
 const facets={industries:industries.map(({id,name})=>({id,name,indexedCount:groups.filter(g=>g.item.industryIds.includes(id)).length})),taskTypes:applicationTaskTypes.map(({id,name})=>({id,name,indexedCount:groups.filter(g=>g.item.taskIds.includes(id)).length})),sourceTypes:config.sourceTypes.map(({id,name,connected})=>{const indexedCount=groups.filter(g=>g.item.sourceType===id).length;return{id,name,indexedCount,availability:indexedCount?'available':connected?'no_records':'not_connected'};}),topics:config.topics.map(({id,name,description})=>{const indexedCount=groups.filter(g=>g.item.topicIds.includes(id)).length;return{id,name,description,indexedCount,availability:indexedCount?'available':'no_records'};})};
 const selected=groups.filter(g=>(!q.industry||g.item.industryIds.includes(q.industry))&&(!q.task||g.item.taskIds.includes(q.task))&&(!q.sourceType||g.item.sourceType===q.sourceType)&&(!q.topic||g.item.topicIds.includes(q.topic))).map(g=>matchGroup(g,terms)).filter(Boolean);
 const compare=(a,b)=>a<b?-1:a>b?1:0,time=g=>g.item.publishedAt?Date.parse(g.item.publishedAt):-Infinity;
 const sectionPriority=g=>g.item.practice?1:0;
 selected.sort((a,b)=>(q.sort==='relevance'?b.score-a.score||(isSection?sectionPriority(b)-sectionPriority(a):0)||b.proximity-a.proximity||b.structure-a.structure:0)||(time(b)===time(a)?0:time(b)>time(a)?1:-1)||compare(a.item.id,b.item.id));
 if(isSection&&q.sort==='relevance'&&!terms.length){
  const editorial=selected.filter(g=>g.item.practice?.origin==='seed').slice(0,3);
  const chosen=new Set(editorial);
  selected.splice(0,selected.length,...editorial,...selected.filter(group=>!chosen.has(group)));
 }
 const items=selected.slice((q.page-1)*q.limit,q.page*q.limit).map(g=>({...quotedOutput(g),matchedFields:g.matchedFields,sortReasons:[...(terms.length?['关键词命中：'+g.matchedFields.join('、')]:[]),q.sort==='newest'?'按原始发表日期排列，未知日期后置。':terms.length?'先按关键词相关程度，再按来源接近程度与资料结构排列。':'未限定关键词，按来源接近程度与资料结构排列。',config.sourceTypes.find(t=>t.id===g.item.sourceType).reason||'来源角色保持明确。',g.item.kind==='source_case'?'按作者资料整理，以当前披露的输入、方法和尺度为准；缺失保持未知，非本站实测。':g.item.kind==='editorial_guide'?'编辑指南提供起步步骤，输出是期望示例。':'资讯原文索引未补造任务方法或效果。',g.item.publishedAt?'原始发表日期：'+g.item.publishedAt:'原始发表日期未知，不以检查、仓库或整理日期冒充。']}));
 const relevantIds=new Set([...records.map(r=>r.item.source.id),...rows(sources).filter(s=>s.kind==='news').map(s=>s.id),...rows(applicationConfig.sources).map(s=>s.id)]),stateError=[...rows(snapshot.sources),...rows(snapshot.applicationSources)].some(s=>relevantIds.has(s.id)&&Boolean(s.lastError));
 const practiceStates=snapshot.practiceIndex?.sources||[];
 const hasPracticeError=Boolean(snapshot.practiceReadError||practiceStates.some(source=>source.status!=='ready'));
 const hasError=Boolean(snapshot.readError||(isSection?hasPracticeError:!isFeed&&snapshot.practiceReadError)||applicationsStatus?.lastError||newsStatus?.lastError||snapshot.applicationsRefresh?.lastError||snapshot.newsRefresh?.lastError||stateError);
 const coverage={scopeText:config.scopeText,exclusions:config.exclusions||[],indexedCount:groups.length,indexedRecords:records.length,sourceCaseCount:records.filter(r=>r.item.kind==='source_case').length,editorialGuideCount:records.filter(r=>r.item.kind==='editorial_guide').length,newsCount:records.filter(r=>r.item.kind==='news').length,countMeaning:'总数按当前公开原文链接或编辑指南归组，不是客户交付数量或使用量。',groupingText:'同一原文优先展示结构化应用，来源类别按主记录计数和筛选；关联记录保留原ID，关键词可命中组内公开字段。'};
 const meta={query:q,coverage,...(isSection?{practice:{intervalSeconds:practiceInterval/1000,lastCheckedAt:snapshot.practiceIndex?.lastCheckedAt||null,lastContentChangeAt:snapshot.practiceIndex?.lastContentChangeAt||null,sourceCount:practiceStates.length}}:{}),metrics:{views:{available:false,reason:config.viewsReason}},sort:{effective:q.sort,reason:q.sort==='newest'?'按原始发表日期排列，未知日期后置，以稳定ID打破平局；不使用检查或整理时间。':'每个关键词均需命中公开字段；先看关键词相关程度，再看来源接近程度、资料结构和原始发表日期，最后以稳定ID打破平局。'},hasError};
 meta.searchRevision=hash({query:q,index:groups.map(g=>({item:(()=>{const item=quotedOutput(g);if(item.practice&&item.source.check){const {status,lastCheckOutcome,needsCheck}=item.source.check;item.source.check={status,lastCheckOutcome,needsCheck};}return item;})(),fields:g.fields})),policy:config,facets,coverage,sort:meta.sort,metrics:meta.metrics,hasError});
 return{items,total:selected.length,page:q.page,pageSize:q.limit,facets,meta};
}
