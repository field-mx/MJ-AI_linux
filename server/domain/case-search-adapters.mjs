import { readFileSync } from 'node:fs';
import { publicWorkHttps } from '../../src/modules/work-link-policy.js';
import { easyWriteTool } from '../../src/modules/builtin-tools.js';
import { publishedWorkMetrics, publicWorkSummary } from './works.mjs';

const tools = JSON.parse(readFileSync(new URL('../../config/curated-closed-tools.json',import.meta.url)));
const text = (value,max=450) => typeof value === 'string' ? value.trim().slice(0,max) : '';
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

function rank(rows,query,plan) {
  const terms = [...new Set([query,...plan.zhKeywords,...plan.enKeywords,...plan.githubTopics].map(x=>x.toLowerCase()))];
  return rows.map(row => {
    const {keywords,...item} = row;
    const title = item.title.toLowerCase();
    const body = [item.summary,...keywords].join(' ').toLowerCase();
    const score = terms.reduce((sum,term) => sum + (title===term ? 20 : title.includes(term) ? 6 : body.includes(term) ? 2 : 0),0);
    return {item,score};
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score).map(x=>x.item);
}

export function siteResults({store,applications=[]},query,plan) {
  function project(work,kind,description='') {
    const {id,title,summary,workCode,usedModels,modelCompanies,canTryOnPlatform,starsCount,starRank,deploymentMode} = work;
    return {id,title,summary,workCode,usedModels,modelCompanies,canTryOnPlatform,starsCount,starRank,deploymentMode,
      category:work.category,subCategory:work.subCategory,type:work.type,author:work.author,
      coverImages:work.coverImages,demoVideo:work.demoVideo,source:'site',kind,url:'/?view=work&id='+encodeURIComponent(workCode||id),
      keywords:[workCode,description,work.author?.name,...(work.tags||[]),...(modelCompanies||[]),...(usedModels||[]).map(x=>x.model)]};
  }
  const rows = [project(easyWriteTool,'builtin')];
  for (const entry of publishedWorkMetrics(store).ranked) {
    rows.push(project(publicWorkSummary(entry.work,store,entry),'work',entry.work.description));
  }
  for (const item of applications) {
    rows.push(project({id:item.id,title:item.title,summary:item.problem||item.task||item.practice?.summary||''},'application',item.sourceTitle));
  }
  return rank(rows,query,plan);
}

export function curatedResults(query,plan) {
  return rank(tools.map(({title,url,keywords}) => ({id:url,source:'curated',title,url,keywords,summary:keywords[0]})),query,plan);
}

async function json(fetchImpl,url,options={}) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_,reject) => {
    timer = setTimeout(() => {controller.abort(); reject(new Error('Timeout'));},3000);
  });
  try {
    const load = async () => {
      const res = await fetchImpl(url,{...options,signal:controller.signal,redirect:'error'});
      if (!res.ok) throw new Error('Unavailable');
      return res.json();
    };
    return await Promise.race([load(),timeout]);
  } finally { clearTimeout(timer); }
}

export async function githubResults(q,config,fetchImpl) {
  const headers = {Accept:'application/vnd.github+json','User-Agent':'Mijie-Case-Search'};
  if (config.githubToken) headers.Authorization = 'Bearer '+config.githubToken;
  const data = await json(fetchImpl,'https://api.github.com/search/repositories?'+new URLSearchParams({q,per_page:10}),{headers});
  return data.items.slice(0,10).flatMap(repo=>{
    const url = publicWorkHttps(repo?.html_url);
    if (!url || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/i.test(url)) return [];
    return [{source:'github',id:url,title:text(repo.full_name||repo.name,180)||url.slice(19),url,
      summary:text(repo.description),homepage:publicWorkHttps(repo.homepage),starsCount:count(repo.stargazers_count),
      language:text(repo.language,50),license:text(repo.license?.spdx_id||repo.license?.name,80),pushedAt:text(repo.pushed_at,40)}];
  });
}

export async function spaceResults(q,fetchImpl) {
  const params = new URLSearchParams({search:q,sort:'likes',direction:-1,limit:10});
  const data = await json(fetchImpl,'https://huggingface.co/api/spaces?'+params);
  return data.slice(0,10).flatMap(space=>{
    const id = text(space?.id,200);
    if (!/^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(id)) return [];
    return [{source:'huggingface',id,title:text(space.cardData?.title,180)||id,url:'https://huggingface.co/spaces/'+id,
      summary:text(space.cardData?.short_description||space.description),likes:count(space.likes),
      running:space.runtime?.stage==='RUNNING'}];
  }).sort((a,b)=>Number(b.running)-Number(a.running)||b.likes-a.likes);
}

export async function webSearchResults(query,config,fetchImpl) {
  const {webSearchProvider:provider,webSearchApiKey:key} = config;
  if (!key || !['brave','tavily'].includes(provider)) return [];
  const rows = provider==='tavily'
    ? (await json(fetchImpl,'https://api.tavily.com/search',{method:'POST',
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({query,max_results:8,include_answer:false})})).results
    : (await json(fetchImpl,'https://api.search.brave.com/res/v1/web/search?'+new URLSearchParams({q:query,count:8}),
      {headers:{'X-Subscription-Token':key,Accept:'application/json'}})).web.results;
  return rows.slice(0,8).map(row=>({source:'web',id:publicWorkHttps(row.url),url:publicWorkHttps(row.url),
    title:text(row.title,180),summary:text(row.description||row.content)}));
}
