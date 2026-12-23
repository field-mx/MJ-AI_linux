import {taskIndustry,taskIndustryIds} from '../domain/task-industry.mjs';
import {resolvePurposeRankings} from '../domain/purpose-rankings.mjs';
import {publicContentStatus} from '../content/source-sync.mjs';
import {publicTimeline} from '../content/timeline.mjs';
import {publicLandscape} from '../domain/landscape.mjs';
import {companyAttribution,publicCompanies} from '../domain/companies.mjs';
import {publicCompanyDirections} from '../domain/company-directions.mjs';
import {publicApplications,resolveApplications} from '../domain/applications.mjs';
import {searchApplications} from '../domain/application-search.mjs';
import {projectArticleLikes} from '../domain/article-interactions.mjs';
import {buildComparisonMatrix} from '../domain/model-comparison.mjs';
import {normalizeJourneyContext,normalizeTaskSourceContext,validateJourneyContextRefs,validateTaskSourceContextRefs,publicJourneyRefs} from '../domain/journey-context.mjs';
import {rejectExampleReferences} from '../domain/portal-examples.mjs';
import {readFileSync} from 'node:fs';
import {presentNews,newsListCard} from '../content/news-media.mjs';
import {fetchAndExtractArticle} from '../content/article-extract.mjs';
import {fetchMarketChart} from '../content/market-quotes.mjs';
import {loadCapitalConfig} from '../content/learn-capital.mjs';
import {decodePathParam,requireSameOrigin} from '../security/http-guard.mjs';

const articleBlocksCache = new Map();
const articleExtractInFlight = new Map();

async function ensureArticleBlocks(article) {
  if (!article || Array.isArray(article.body) && article.body.length || (article.extracted?.blocks?.length && (article.extracted?.version || 0) >= 3)) return article;
  const cached = articleBlocksCache.get(article.id);
  if (cached) return { ...article, extracted: { ...article.extracted, ...cached } };
  const url = String(article.canonicalUrl || '');
  if (!/^https:\/\//i.test(url)) return article;
  let pending = articleExtractInFlight.get(article.id);
  if (!pending) {
    // DNS validation can wait independently of fetch's AbortSignal.
    const abort=new AbortController();
    let timer;
    const timeout=new Promise(resolve=>{
      timer=setTimeout(()=>{abort.abort();resolve(null);},4000);
      timer.unref();
    });
    pending = Promise.race([fetchAndExtractArticle(url,{signal:abort.signal}),timeout])
      .then(extracted => {
        if (extracted?.blocks?.length) {
          if (articleBlocksCache.size >= 200) articleBlocksCache.delete(articleBlocksCache.keys().next().value);
          articleBlocksCache.set(article.id, extracted);
        }
        return extracted;
      })
      .catch(() => null)
      .finally(() => {clearTimeout(timer);articleExtractInFlight.delete(article.id);});
    articleExtractInFlight.set(article.id, pending);
  }
  const extracted = await pending;
  return extracted?.blocks?.length ? { ...article, extracted: { ...article.extracted, ...extracted } } : article;
}
let warmQueue=[],warming=false;
export function warmLatestNews(news){
  warmQueue=news.filter(item=>item.published!==false).sort((a,b)=>String(b.publishedAt||'').localeCompare(a.publishedAt||'')).slice(0,8);
  if(warming)return;
  warming=true;
  const step=async()=>{
    if(!warmQueue.length){warming=false;return;}
    try{await ensureArticleBlocks(warmQueue.shift());}catch{/* A failed preview does not block the next article. */}
    setTimeout(step,100).unref();
  };
  setTimeout(step,250).unref();
}
const newsPresentation=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url),'utf8'));
import {createReadStream,existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {taskCategory,validateTask,invalid} from '../domain/task-category.mjs';
import {selectModels,resolveRankingSnapshot} from '../domain/model-selection.mjs';
import {resolveRankingDashboard} from '../domain/ranking-dashboard.mjs';
import {rankingRevision} from '../domain/ranking-revision.mjs';
export function toPublicTask(task,publisher){return {id:task.id,title:task.title,description:task.description,budget:task.budget,deadline:task.deadline,category:taskCategory(task),industryId:taskIndustry(task),tags:task.tags||[],status:task.status,createdAt:task.createdAt,context:task.context||null,journeyContext:publicJourneyRefs(task.journeyContext),publisher:{id:publisher?.id||task.buyerId,name:publisher?.name||'平台成员',hasAvatar:Boolean(publisher?.avatarAt),avatarAt:publisher?.avatarAt||null}};}
function pageOf(params){const page=Number(params.get('page')||1),limit=Number(params.get('limit')||12);if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(limit)||limit<1||limit>50)throw invalid('分页参数无效');return {page,limit};}
function paged(items,params,meta){const {page,limit}=pageOf(params);return {items:items.slice((page-1)*limit,page*limit),total:items.length,page,pageSize:limit,meta};}
function withNewsLikes(result,content,req,c){
 const ids=result.items.filter(item=>item.kind==='news').map(item=>item.id);
 if(!ids.length)return result;
 let project=()=>({likeCount:0});
 try{
  const store=c.readStore(),viewer=c.sessionUser(req,store);
  project=projectArticleLikes(store,viewer&&!viewer.disabledAt&&!viewer.isDemo?viewer.id:null,content,ids);
 }catch{ /* The public search remains readable if the business store is unavailable. */ }
 return {...result,items:result.items.map(item=>item.kind==='news'?{...item,...project(item.id)}:item)};
}
function publicTasks(store,params,ownId){
  const category=params.get('category')||'all',sort=params.get('sort')||'newest',industry=params.get('industry')||'all';
  if(industry!=='all'&&!taskIndustryIds.has(industry))throw invalid('任务行业筛选无效');
  if(!['all','quick','project','qa'].includes(category)||!['newest','budget_asc','budget_desc'].includes(sort))throw invalid('任务筛选无效');
  const q=(params.get('q')||'').trim().toLowerCase(),status=params.get('status')||'all';
  const min=params.has('minBudget')?Number(params.get('minBudget')):0,max=params.has('maxBudget')?Number(params.get('maxBudget')):Infinity;
  if(!Number.isFinite(min)||min<0||(max!==Infinity&&!Number.isFinite(max))||max<min)throw invalid('预算条件无效');
  return store.demands.filter(t=>t.visibility!=='direct'&&(ownId?t.buyerId===ownId&&(status==='all'||t.status===status):t.status==='matching')&&(industry==='all'||taskIndustry(t)===industry)&&(category==='all'||taskCategory(t)===category)&&t.budget>=min&&t.budget<=max&&q.split(/\s+/).every(word=>`${t.title} ${t.description} ${(t.tags||[]).join(' ')}`.toLowerCase().includes(word))).sort((a,b)=>sort==='newest'?String(b.createdAt||'').localeCompare(a.createdAt||''):(a.budget-b.budget)*(sort==='budget_desc'?-1:1)).map(t=>toPublicTask(t,store.users.find(u=>u.id===t.buyerId)));
}
// Model attribution and the semantic revision are public, query-independent
// projections. A new snapshot gets a fresh models array. Never retain a request,
// its user, or a response. Source status can age independently of the file.
const projections=new WeakMap();
function modelProjection(raw,config){
 const shared=Object.isFrozen(raw.models);
 let projection=shared?projections.get(raw.models):null;
 if(!projection||projection.config!==config||projection.companies!==raw.companies){
  const models=raw.models.map(model=>Object.freeze({
   ...model,...companyAttribution(model,config,raw),
   entityId:newsPresentation.creatorEntityMap?.[model.creatorName]||model.entityId||null
  }));
  projection={config,companies:raw.companies,models:Object.freeze(models)};
  if(shared)projections.set(raw.models,projection);
 }
 return projection;
}
function publicRankingRevision(content,projection){
 const state=JSON.stringify([Boolean(content.readError),content.sources]);
 if(projection.sourceState!==state||projection.rankings!==content.rankings||projection.prices!==content.priceOffers){
  projection.hash=rankingRevision(content);
  projection.sourceState=state;
  projection.rankings=content.rankings;
  projection.prices=content.priceOffers;
 }
 return projection.hash;
}

export async function handleRedesign(req,res,url,c){
 const path=url.pathname,p=url.searchParams,q=Object.fromEntries(p);
 const companyConfig=c.companyConfig||{companies:[],sources:[]},applicationConfig=c.applicationConfig||{cases:[],sources:[]};
 const rawContent=c.readContent();
 const projection=/^\/api\/public\/(?:models|rankings)(?:\/|$)/.test(path)?modelProjection(rawContent,companyConfig):null;
 const content=projection?{...rawContent,models:projection.models,mediaAssets:newsPresentation.mediaAssets,productEntities:newsPresentation.productEntities}:rawContent;
 // Public information must survive faults in the unrelated private business store.
 const needsBusiness=!path.startsWith('/api/public/')||/^\/api\/public\/(tasks|avatar)(\/|$)/.test(path);
 const store=needsBusiness?c.readStore():null;
 const newsItem=n=>presentNews(n,{...newsPresentation,localizations:rawContent.newsLocalizations||[]});
 function metadata(){
  const selectedCompany=q.companyId?publicCompanies(rawContent,companyConfig,c.companyRefresh?.status(),{company:q.companyId}).items[0]:null;
  return {revision:content.revision,newsRefresh:c.newsRefresh?.status(rawContent),generatedAt:content.generatedAt,sourceStates:publicContentStatus(content).sources,newsCategories:[...new Set(content.news.map(n=>n.category).filter(Boolean))],readError:content.readError||null,...(q.companyId?{companyFilter:{id:q.companyId,name:selectedCompany?.name||null,known:Boolean(selectedCompany)}}:{})};
 }
 // Source configuration is internal. Expose the same allowlist in the
 // dashboard, purpose selector and footer, retaining computed dimensions.
 function sendRankings(result){
  const meta=metadata();
  const sources=new Map(meta.sourceStates.map(s=>[s.id,s]));
  const data={...result,revision:content.revision,rankingRevision:publicRankingRevision(content,projection),meta};
  if(result.availableSources)data.availableSources=result.availableSources.map(({id,dimensions})=>
   dimensions?{...sources.get(id),dimensions}:sources.get(id));
  if(result.boards)data.boards=result.boards.map(board=>({...board,source:sources.get(board.source.id)}));
  return send(data);
 }
 const send=data=>{c.sendJson(res,200,data,{'cache-control':'private, no-store'});return true;};
 if(path.startsWith('/api/public/')&&req.method==='GET'){
  if(path==='/api/public/content/status')return send(publicContentStatus(rawContent));
  if(path==='/api/public/timeline')return send(publicTimeline(rawContent,c.timelineConfig,c.timelineRefresh?.status(),Date.now(),c.newsSources));
  if(path==='/api/public/landscape'){if(c.landscapeRefresh?.status().scheduled)c.landscapeRefresh.trigger();return send(publicLandscape(rawContent,c.landscapeConfig,publicCompanies(rawContent,companyConfig,c.companyRefresh?.status()),c.landscapeRefresh?.status(),newsPresentation));}
  if(path==='/api/public/learn-capital/chart'){const symbolId=String(q.symbol||'').trim(),range=String(q.range||'month').trim();if(!['day','month','year','all'].includes(range))throw invalid('不支持的图表周期');const capitalConfig=loadCapitalConfig(),row=capitalConfig.symbols.find(s=>s.id===symbolId);if(!row)throw invalid('标的不存在',404);try{const chart=await fetchMarketChart(row,range);return send({symbol:row.id,range,currency:row.currency,...chart});}catch{return send({symbol:row.id,range,currency:row.currency,status:'unavailable',history:[]});}}
  if(path==='/api/public/companies')return send(publicCompanies(rawContent,companyConfig,c.companyRefresh?.status(),q));
  if(path==='/api/public/companies/directions')return send(publicCompanyDirections(rawContent,companyConfig,c.directionsRefresh?.status(),q));
  if(path==='/api/public/application-search')return send(withNewsLikes(searchApplications(rawContent,{applicationConfig,newsConfig:{...newsPresentation,localizations:rawContent.newsLocalizations||[]},sources:c.newsSources||[],searchConfig:c.applicationSearchConfig,applicationsStatus:c.applicationsRefresh?.status(),newsStatus:c.newsRefresh?.status(rawContent)},q),rawContent,req,c));
  if(path==='/api/public/applications')return send(publicApplications(rawContent,applicationConfig,c.applicationsRefresh?.status(),q));
  if(path.startsWith('/api/public/applications/')){const id=decodePathParam(path.slice('/api/public/applications/'.length),'应用地址格式无效');const data=publicApplications(rawContent,applicationConfig,c.applicationsRefresh?.status(),{id});if(!data.items.length)throw invalid('应用资料不存在或已撤回',404);return send({item:data.items[0],meta:data.meta,industries:data.industries,taskTypes:data.taskTypes});}
  if(path==='/api/public/config'){const downloads=Object.fromEntries([['ios',process.env.APP_IOS_URL],['android',process.env.APP_ANDROID_URL]].filter(([,u])=>{try{return new URL(u).protocol==='https:';}catch{return false;}}).map(([k,url])=>[k,{url,qrImageUrl:null}]));return send({appAvailable:Object.keys(downloads).length>0,downloads,siteUrl:process.env.PUBLIC_SITE_URL||null});}
  if(path==='/api/public/news'){let items=content.news.map(newsItem).filter(x=>x.published!==false&&x.cardEligible&&(!q.q||`${x.displayTitle} ${x.summary}`.toLowerCase().includes(q.q.toLowerCase()))&&(!q.category||x.category===q.category)&&(!q.industry||(x.industryIds||[]).includes(q.industry)));items.sort((a,b)=>String(b.publishedAt||'').localeCompare(a.publishedAt||''));if(q.sort==='recommended'){const fresh=items.filter(n=>n.contentKind==='source_excerpt'),curated=items.filter(n=>n.featuredOrder!==undefined).sort((a,b)=>a.featuredOrder-b.featuredOrder),seen=new Set();items=[...fresh.slice(0,2),...curated.slice(0,3),...items].filter(n=>!seen.has(n.id)&&seen.add(n.id));}const {revision,newsRefresh,generatedAt,newsCategories,readError}=metadata();
   const page=paged(items,p,{revision,newsRefresh,generatedAt,newsCategories,readError});
   return send({...page,items:page.items.map(newsListCard)});
  }
  if(path.startsWith('/api/public/news/')){const id=decodePathParam(path.slice(17),'资讯编号无效'),article=content.news.find(x=>x.id===id&&x.published!==false);if(!article)throw invalid('资讯不存在或已下架',404);const enriched=await ensureArticleBlocks(article);return send({item:newsItem(enriched),meta:metadata()});}
  if(path==='/api/public/models/compare'){const ids=[...new Set(String(q.ids||'').split(',').filter(Boolean))];if(ids.length<2||ids.length>4)throw invalid('请选择2—4个模型');const matrix=buildComparisonMatrix(content,ids);return send({items:matrix.models,invalidIds:matrix.invalidIds,matrix,meta:metadata()});}
  if(path==='/api/public/models'){const result=selectModels(content.models,content.priceOffers,content.rankings,q);return send(paged(result.items.map(m=>({...m,entities:(content.productEntities||[]).filter(e=>e.id===m.entityId).map(e=>({id:e.id,name:e.name,logoUrl:content.mediaAssets?.find(a=>a.id===e.logoAssetId)?.src||null}))})),p,metadata()));}
  if(path.startsWith('/api/public/models/')){const item=content.models.find(x=>x.id===decodePathParam(path.slice(19),'模型编号无效'));if(!item)throw invalid('模型不存在',404);return send({item:{...item,offers:content.priceOffers.filter(o=>o.modelId===item.id),rankings:content.rankings.filter(r=>r.entries.some(e=>e.modelId===item.id))},meta:metadata()});}
  if(path==='/api/public/rankings/purposes')return sendRankings(resolvePurposeRankings(content,q));
  if(path==='/api/public/rankings/status')return send({revision:content.revision,rankingRevision:publicRankingRevision(content,projection),generatedAt:content.generatedAt});
  if(path==='/api/public/rankings')return sendRankings({...(q.dashboard==='1'||q.sources!==undefined?resolveRankingDashboard(content,q):resolveRankingSnapshot(content,q)),scenarios:content.scenarios});
  if(path==='/api/public/industries')return send({items:content.industries.map(({id,name,description})=>({id,name,description})),meta:{revision:content.revision,hasError:Boolean(rawContent.readError)}});
  if(path.startsWith('/api/public/industries/')){const id=decodePathParam(path.slice(23),'行业编号无效'),industry=content.industries.find(x=>x.id===id);if(!industry)throw invalid('行业不存在',404);const data=publicApplications(rawContent,applicationConfig,c.applicationsRefresh?.status(),{industry:id,task:q.task,id:q.applicationId});return send({item:{id:industry.id,name:industry.name,description:industry.description,applications:data.items},meta:{...data.meta,sourceStates:publicContentStatus(rawContent).sources},industries:data.industries,taskTypes:data.taskTypes});}
  if(path==='/api/public/tasks/recommended'){const items=publicTasks(store,p);return send({items:items.slice(0,6),total:items.length,meta:metadata()});}
  if(path==='/api/public/tasks')return send(paged(publicTasks(store,p),p,metadata()));
  if(path.startsWith('/api/public/tasks/')){const task=store.demands.find(t=>t.id===decodePathParam(path.slice(18),'任务编号无效')&&t.visibility!=='direct');if(!task)throw invalid('任务不存在',404);return send({item:toPublicTask(task,store.users.find(u=>u.id===task.buyerId)),meta:metadata()});}
  if(path.startsWith('/api/public/avatar/')){const id=path.slice(19);if(!/^[\w-]{1,64}$/.test(id)||!store.demands.some(t=>t.buyerId===id))throw invalid('头像不存在',404);const file=join(c.avatarsDir,id+'.jpg');if(!existsSync(file))throw invalid('头像不存在',404);res.writeHead(200,{'content-type':'image/jpeg','x-content-type-options':'nosniff'});createReadStream(file).pipe(res);return true;}
  throw invalid('公开接口不存在',404);
 }
 if(path==='/api/admin/company-directions'){
  const operator=c.requireOperator(req);
  if(req.method==='GET')return send(c.directionsRefresh.listCandidates({state:q.state==='all'?'all':'pending'}));
  if(req.method!=='POST')throw invalid('不支持的方向处理操作',405);
  requireSameOrigin(req,url,c.siteOrigin,{requireJson:true,message:'处理操作需要来自本站'});
  const body=await c.readBody(req);return send(await c.directionsRefresh.reviewCandidate(body,c.requireOperator(req)));
 }
 const matches=path.match(/^\/api\/demands\/([^/]+)\/status$/);
 if(path==='/api/me/tasks'||path==='/api/me/orders'||(path==='/api/demands'&&req.method==='POST')||matches){
  const user=c.requireAuth(req,store);
  if(req.method==='GET'&&path==='/api/me/tasks')return send(paged(publicTasks(store,p,user.id),p,metadata()));
  if(req.method==='GET'&&path==='/api/me/orders')return send(paged(store.orders.filter(o=>[o.buyerId,o.sellerId].includes(user.id)&&(!q.status||q.status==='all'||o.status===q.status)),p,metadata()));
  if(req.method==='POST'&&path==='/api/demands'){
   requireSameOrigin(req,url,c.siteOrigin,{requireJson:true,message:'发布任务需要来自本站'});
   const body=await c.readBody(req),validated=validateTask(body);
   const safeContext=normalizeTaskSourceContext(body.context||null);
   rejectExampleReferences(body);const journeyContext=normalizeJourneyContext(body.journeyContext);
   const fingerprint=JSON.stringify({...validated,context:safeContext,...(journeyContext?{journeyContext}:{})});
   const task=c.mutateBusinessStore(fresh=>{const actor=c.requireAuth(req,fresh);if(body.ownerId&&body.ownerId!==actor.id)throw invalid('当前账号与草稿所属账号不一致，请返回原账号继续编辑',403);const old=body.requestId&&fresh.demands.find(t=>t.buyerId===actor.id&&t.requestId===body.requestId);if(old){if(old.requestFingerprint!==fingerprint)throw invalid('同一发布标识对应的内容已改变，请重新发布',409);return old;}
     const latest=c.readContent(),referenceContent={...latest,applications:resolveApplications(latest,applicationConfig).filter(a=>a.published!==false)};
     validateTaskSourceContextRefs(safeContext,referenceContent);validateJourneyContextRefs(journeyContext,referenceContent,fresh);
     const created={...validated,id:randomUUID(),buyerId:actor.id,status:'matching',createdAt:new Date().toISOString(),context:safeContext,journeyContext,...(body.requestId?{requestId:body.requestId,requestFingerprint:fingerprint}:{})};fresh.demands.unshift(created);return created;});
   c.sendJson(res,201,task);return true;
  }
  if(matches&&req.method==='PATCH'){requireSameOrigin(req,url,c.siteOrigin,{requireJson:true,message:'更新任务状态需要来自本站'});const demandId=decodePathParam(matches[1],'任务编号无效');const body=await c.readBody(req);if(body.status!=='closed')throw invalid('仅支持关闭招募');const task=c.mutateBusinessStore(fresh=>{const t=fresh.demands.find(t=>t.id===demandId);if(!t)throw invalid('任务不存在',404);if(t.buyerId!==user.id)throw invalid('只能管理自己的任务',403);t.status='closed';return t;});return send(task);}
 }
 return false;
}
