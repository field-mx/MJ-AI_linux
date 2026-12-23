import { createHash } from 'node:crypto';
import { invalid } from './task-category.mjs';
import { resolveEffectiveSearchConfig } from './admin-runtime-config.mjs';
import { createSearchCache, createRateLimiter } from './case-search-cache.mjs';
import { normalizeQuery, compileSearchPlan } from './case-search-query.mjs';
import { siteResults, curatedResults, githubResults, spaceResults, webSearchResults } from './case-search-adapters.mjs';
import { publicWorkHttps } from '../../src/modules/work-link-policy.js';
import { clientAddress } from '../security/request-context.mjs';

function canonical(url) {
  const parsed = new URL(url,'https://mijie.work');
  for (const key of [...parsed.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(key)) parsed.searchParams.delete(key);
  parsed.searchParams.sort();
  parsed.hash = '';
  return parsed.href.replace(/\/$/,'').toLowerCase();
}

function merge(rows,secrets) {
  const seen = new Set();
  return rows.filter(item => {
    if (!item.title || (item.source!=='site' && !publicWorkHttps(item.url))) return false;
    const id = canonical(item.url);
    if (seen.has(id)) return false;
    const raw = JSON.stringify(item);
    if (secrets.some(s=>raw.includes(s))) return false;
    seen.add(id);
    return true;
  });
}

export function createCaseSearch({cache=createSearchCache(),fetchImpl=fetch}={}) {
  return async ({query,scope='all',readSite}) => {
    query = normalizeQuery(query);
    if (!query || !['all','site','open_source','closed_source'].includes(scope)) throw invalid('请输入有效搜索词和范围');
    const config = resolveEffectiveSearchConfig();
    const ext = config.externalSearch;
    const secrets = [config.searchLlm.apiKey,ext.githubToken,ext.webSearchApiKey].filter(Boolean);
    if (secrets.some(s=>query.includes(s))) throw invalid('搜索词无效');
    const key = createHash('sha256').update(JSON.stringify(['v3',scope,query,config.searchLlm,ext])).digest('hex');
    const cached = cache.get(key);
    cache.recordQuery(Boolean(cached));
    const plan = cached?.plan ?? await compileSearchPlan(query,{config,cache,fetchImpl});
    const open = scope==='all'||scope==='open_source';
    const closed = scope==='all'||scope==='closed_source';
    const tasks = {};
    if (scope==='all'||scope==='site') tasks.site = Promise.resolve().then(()=>siteResults(readSite(),query,plan));
    if (!cached) {
      if (open) {
        // GitHub combines words with AND. Avoid overconstraining formula OCR with literal translations.
        const formulaOcr = /手写|图片|照片|扫描|识别|ocr/i.test(query) && /公式|latex/i.test(query);
        const asciiTerms = [...new Set(
          (plan.enKeywords||[])
            .filter(term=>typeof term==='string'&&/^[a-z0-9][a-z0-9 .+#_-]*$/i.test(term.trim()))
            .map(term=>term.trim().toLowerCase())
        )];
        const hasValidEn = plan.hasEnglishTerms!==false && asciiTerms.length>0 && !/^MJ:\d{4}\.\d{5}$/i.test(query);
        if (hasValidEn) {
          const enWords = [...new Set(asciiTerms.slice(0,3).join(' ').split(/\s+/).filter(Boolean))].slice(0,5);
          const pureEnQuery = enWords.join(' ');
          const residual = Array.isArray(plan.residualZh) ? plan.residualZh.filter(Boolean) : [];
          const primaryQuery = formulaOcr ? 'latex ocr' : (residual.length ? `${residual[0]} ${enWords.slice(0,3).join(' ')}` : pureEnQuery);
          const fallbackQuery = formulaOcr ? 'latex' : (residual.length ? pureEnQuery : enWords[0]);
          const requireLanguage = /[\p{Script=Han}]/u.test(query);
          tasks.github = githubResults(primaryQuery,ext,fetchImpl,{fallbackQuery,requireLanguage});
          tasks.huggingface = spaceResults(formulaOcr?'latex':asciiTerms[0],fetchImpl);
        }
      }
      if (closed) {
        tasks.curated = Promise.resolve().then(()=>curatedResults(query,plan));
        tasks.web = webSearchResults(query,ext,fetchImpl);
      }
    }
    const settled = await Promise.allSettled(Object.values(tasks));
    const degradedSources = [...(cached?.degradedSources || [])];
    let local = [];
    const external = [...(cached?.external || [])];
    Object.keys(tasks).forEach((name,i)=>{
      const result = settled[i];
      if (result.status==='rejected') degradedSources.push(name);
      else if (name==='site') local = result.value;
      else external.push(...result.value);
    });
    const safeExternal = merge(external,secrets);
    const queriedExternal = open || closed;
    const hasExternalDegradation = degradedSources.some(s=>s!=='site');
    if (!cached && (!queriedExternal || (safeExternal.length>0 && !hasExternalDegradation))) {
      cache.set(key,{plan,external:safeExternal,degradedSources:[]});
    }
    const items = merge([...local,...safeExternal],secrets);
    const keywords = {zhKeywords:plan.zhKeywords,enKeywords:plan.enKeywords};
    if (secrets.some(s=>JSON.stringify(keywords).includes(s))) keywords.zhKeywords = keywords.enKeywords = [];
    return {query,scope,keywords,cacheHit:Boolean(cached),items,total:items.length,degradedSources};
  };
}

const checkRate = createRateLimiter({trustCloudflare:false});
let service;
export function publicCaseSearch(req,url,user,readSite) {
  checkRate({socket:{remoteAddress:clientAddress(req)}},user?.isDemo ? null : user);
  service ??= createCaseSearch();
  return service({query:url.searchParams.get('q'),scope:url.searchParams.get('scope')??'all',readSite});
}
