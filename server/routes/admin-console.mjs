import { freemem, totalmem } from 'node:os';
import { statfsSync } from 'node:fs';
import { requireSameOrigin } from '../security/http-guard.mjs';
import { invalid } from '../domain/task-category.mjs';
import { isOwnerAdmin, previewAdminConfig, resolveEffectiveSearchConfig, publicApiConfig, saveAdminConfig, searchDataDir } from '../domain/admin-runtime-config.mjs';
import { createSearchCache } from '../domain/case-search-cache.mjs';
import { compileSearchPlan } from '../domain/case-search-query.mjs';
import { publishedWorkMetrics, publicWorkSummary, canRunOnPlatform } from '../domain/works.mjs';
import { publicCommunityCounts } from '../domain/community.mjs';
import { workCoverImages } from '../../src/modules/work-public-media.js';

function deployments(store) {
  const {ranked} = publishedWorkMetrics(store);
  const items = ranked.map(entry=>{
    const {work,starsCount,usesCount,rank,hostedEligible,canTryOnPlatform,deploymentMode} = entry;
    const {author,usedModels,modelCompanies} = publicWorkSummary(work,store,entry);
    return {id:work.id,workCode:work.workCode||'',title:work.title,authorName:author?.name||'',
      coverUrl:workCoverImages(work)[0]?.url||'',usedModels,modelCompanies,starsCount,usesCount,
      trialCount:entry.stats.demoClicks,points:entry.points,pointsRank:rank,starRank:rank,canRunOnPlatform:canRunOnPlatform(work),
      isPinned:deploymentMode==='pinned',hostedEligible,canTryOnPlatform,deploymentMode};
  });
  const current = new Set(items.filter(row=>row.isPinned).map(row=>row.id));
  const pinnedWorkIds = resolveEffectiveSearchConfig().caseDeployment.pinnedWorkIds.filter(id=>current.has(id));
  const pinnedCount = pinnedWorkIds.length;
  const autoCount = items.filter(row=>row.deploymentMode==='auto_top10').length;
  return {items,pinnedWorkIds,summary:{limit:10,pinnedCount,autoCount,activeCount:pinnedCount+autoCount}};
}

function totals(rows) {
  const sum = key=>rows.reduce((n,row)=>n+row[key],0);
  const totalQueries = sum('total_queries'), cacheHits = sum('cache_hits');
  return {totalQueries,cacheHits,hitRate:totalQueries ? cacheHits/totalQueries : 0,llmCalls:sum('llm_calls')};
}

function overview(store,cache,contractCount) {
  const {items,summary} = deployments(store);
  const users = store.users.filter(u=>!u.deletedAt&&!u.isSystem&&!u.isBot&&!u.communityPlatformRole);
  const now = Date.now();
  const live = (store.creatorWorks||[]).filter(w=>!w.deletedAt);
  const business = {
    totalUsers:users.length,formalUsers:users.filter(u=>!u.isDemo).length,
    newUsers7d:users.filter(u=>Date.parse(u.createdAt)>=now-7*86400000&&Date.parse(u.createdAt)<=now).length,
    publishedWorks:items.length,pendingWorks:live.filter(w=>w.status==='pending_review').length,
    draftWorks:live.filter(w=>w.status==='draft').length,
    totalTrials:items.reduce((sum,row)=>sum+row.trialCount,0),
    totalUses:items.reduce((sum,row)=>sum+row.usesCount,0),
    totalStars:items.reduce((sum,row)=>sum+row.starsCount,0),
    ...publicCommunityCounts(store),
    openTasks:(store.demands||[]).filter(d=>!d.deletedAt&&d.status==='matching').length,
    orders:(store.orders||[]).length+contractCount,
    topWorks:items.sort((a,b)=>b.trialCount-a.trialCount||b.starsCount-a.starsCount||b.usesCount-a.usesCount).slice(0,10)
  };
  const rows = cache.stats(now);
  const {enabled,preset,model,dailyLimit} = publicApiConfig().searchLlm;
  const search = {today:totals(rows.slice(0,1)),last7Days:totals(rows),
    daily:rows.map(row=>({day:row.day,...totals([row])})),
    llm:{enabled,preset,model,dailyLimit,used:rows[0].llm_calls}};
  const memoryTotal = totalmem();
  const disk = statfsSync(searchDataDir());
  const health = {memoryTotal,memoryUsed:memoryTotal-freemem(),rss:process.memoryUsage.rss(),
    uptimeSeconds:Math.floor(process.uptime()),diskFree:disk.bavail*disk.bsize};
  return {business,search,health,deployment:summary};
}

export async function testCompiler(patch,cache,fetchImpl) {
  const config = previewAdminConfig(patch);
  const start = performance.now();
  let usedLlm = false;
  const {zhKeywords,enKeywords,githubTopics} = await compileSearchPlan('把拍歪的数学讲义转成带公式的Markdown',{
    config,cache,fetchImpl,onCompiled:()=>{usedLlm=true;}
  });
  return {ok:usedLlm,latencyMs:Math.round(performance.now()-start),usedLlm,
    samplePlan:{zhKeywords,enKeywords,githubTopics},
    ...(!usedLlm?{error:'模型未返回有效检索词，请检查启用状态、配置和今日额度。'}:{})};
}

let cache;
export async function handleAdminConsole(req,res,url,c) {
  const check = () => {
    const store = c.readStore();
    if (!isOwnerAdmin(c.requireAuth(req,store))) throw invalid('仅限站长访问',403);
    return store;
  };
  let store = check();
  const send = data=>c.sendJson(res,200,data,{'cache-control':'private, no-store'});
  const route = url.pathname.slice('/api/admin/console/'.length);
  const methods = {overview:['GET'],'api-config':['GET','PUT'],'api-config/test':['POST'],deployments:['GET','PUT']};
  if (!Object.hasOwn(methods,route)) throw invalid('接口不存在',404);
  if (!methods[route].includes(req.method)) throw invalid('请求方式错误',405);
  let body;
  if (req.method!=='GET') {
    requireSameOrigin(req,url,c.siteOrigin,{requireJson:true});
    body = await c.readBody(req,16384);
    store = check();
    if (!body || typeof body!=='object' || Array.isArray(body)) throw invalid('请提交有效配置');
    const allowed = route==='deployments' ? ['pinnedWorkIds'] : ['searchLlm','externalSearch'];
    if (Object.keys(body).some(key=>!allowed.includes(key))) throw invalid('配置字段无效');
  }
  if (route==='api-config') {
    if (body) saveAdminConfig(body);
    return send(publicApiConfig());
  }
  if (route==='api-config/test') return send(await testCompiler(body,cache??=createSearchCache()));
  store = c.withStats(store);
  if (route==='overview') return send(overview(store,cache??=createSearchCache(),c.countContracts()));
  if (body) {
    if (!Array.isArray(body.pinnedWorkIds)||body.pinnedWorkIds.length>10) throw invalid('请选择不超过 10 个已发布案例');
    saveAdminConfig({caseDeployment:body},{publishedWorkIds:publishedWorkMetrics(store).byId.keys()});
  }
  return send(deployments(store));
}
