import {h} from './shared-ui.js';
import {routeUrl} from './router.js';
import {publicWorkHttps} from './work-link-policy.js';

const examples=['手写公式转 LaTeX','PDF 表格批量提取','论文文献综述整理','照片转高清扫描件'];
const scopes={all:'全部',site:'站内案例',open_source:'开源项目',closed_source:'闭源工具'};

export function caseSearchBox(q=''){
 return `<div class="case-search-box">
  <form id="works-hub-filters" class="works-hub-search" method="get" action="/" role="search">
   <input type="hidden" name="view" value="works">
   <label class="works-hub-search-label" for="works-hub-q">搜索案例名称、场景或 MJ: 编号</label>
   <input id="works-hub-q" name="q" type="search" maxlength="200" autocomplete="off" value="${h(q)}" placeholder="描述你想解决的问题，或输入工具名">
   <button type="submit" class="primary-button">搜索</button>
  </form>
  ${q?'':`<nav class="case-examples" aria-label="搜索示例">${examples.map(example=>`<a data-route data-case-example href="${h(routeUrl({view:'works',q:example}))}">${h(example)}</a>`).join('')}</nav>`}
 </div>`;
}

export function caseLoading(q){
 return `<section class="works-hub" data-case-loading role="status"><h1>正在搜索「${h(q)}」</h1>
  <div class="case-grid" aria-hidden="true">${'<div class="case-skeleton"></div>'.repeat(6)}</div></section>`;
}

function externalCard(item){
 const {source,title,url,language,license,likes,starsCount,pushedAt}=item;
 const open=source==='github'||source==='huggingface';
 const label=source==='github'?'GitHub 开源':source==='huggingface'?(item.running?'HF 在线可运行':'HF Space'):source==='web'?'网页结果':'闭源工具';
 const date=pushedAt&&Number.isFinite(Date.parse(pushedAt))?new Date(pushedAt).toISOString().slice(0,10):'';
 const meta=[Number.isFinite(starsCount)?'★ '+starsCount:null,Number.isFinite(likes)?likes+' Likes':null,language,
   license==='NOASSERTION'?'':license,date?'更新于 '+date:''].filter(Boolean);
 const target=publicWorkHttps(url);
 const homepage=publicWorkHttps(item.homepage);
 const out=(href,name)=>`<a href="${h(href)}" target="_blank" rel="noopener noreferrer">${name} ↗</a>`;
 return `<article class="case-result" data-case-group="${open?'open_source':'closed_source'}">
  <div><span class="works-hub-tag">${label}</span></div>
  <h3>${h(title)}</h3>
  ${item.summary?`<p>${h(item.summary)}</p>`:''}
  <footer>${meta.length?`<div>${meta.map(h).join(' · ')}</div>`:''}
   ${out(target,source==='github'?'查看代码':source==='huggingface'?'打开空间':'访问网站')}
   ${homepage&&homepage!==target?out(homepage,'项目主页'):''}
  </footer>
 </article>`;
}

export async function renderCaseSearch(query,c,renderLocal){
 const head=`<section class="works-hub case-search" data-works-hub data-case-search>
  <header class="works-hub-head"><h1>应用案例搜索</h1>
   <a data-route data-case-clear href="?view=works">清除搜索</a></header>${caseSearchBox(query)}`;
 let data;
 try{data=await c.get('/api/public/case-search?'+new URLSearchParams({q:query,scope:'all'}));}
 catch(error){
  if(error.name==='AbortError')throw error;
  const message=error.status===429?'搜索过于频繁，请稍后再试。':error.status===400?'请输入 1 至 200 字的搜索词。':'暂时无法读取搜索结果。';
  return head+`<div class="works-hub-empty" role="status">${message}<button type="button" data-action="retry" class="secondary-button">重试</button></div></section>`;
 }
 const items=data.items||[];
 const local=items.filter(x=>x.source==='site');
 const external=items.filter(x=>['github','huggingface','curated','web'].includes(x.source)&&publicWorkHttps(x.url));
 const open=external.filter(x=>x.source==='github'||x.source==='huggingface');
 const counts={all:local.length+external.length,site:local.length,open_source:open.length,closed_source:external.length-open.length};
 const seen=new Set();
 const terms=[...(data.keywords?.zhKeywords||[]),...(data.keywords?.enKeywords||[])].filter(term=>{
  const key=term.normalize('NFKC').toLowerCase();
  if(seen.has(key))return false;
  seen.add(key);
  return true;
 });
 return head+`
  ${terms.length?`<div class="case-terms">检索词 ${terms.map(x=>`<span class="works-hub-tag">${h(x)}</span>`).join('')}</div>`:''}
  <div class="case-scopes" role="group" aria-label="筛选来源">${Object.entries(scopes).map(([key,label])=>
    `<button type="button" class="works-hub-pill" data-case-scope="${key}" data-count="${counts[key]}" aria-pressed="${key==='all'}">${label}（${counts[key]}）</button>`).join('')}</div>
  ${local.length?`<section data-case-site><h2>觅解站内匹配案例</h2>${renderLocal(local)}</section>`:''}
  ${external.length?`<section data-case-external><h2>全网工具与项目</h2><div class="case-grid">${external.map(externalCard).join('')}</div></section>`:''}
  <p data-case-empty role="status" ${counts.all?'hidden':''}>没有找到匹配结果，试试其他关键词或来源。</p>
  <div class="case-handoff">没找到完全趁手的工具，或开源项目不会部署？
   <button type="button" data-case-publish data-action="case-search-publish">去任务广场找人定制 / 帮部署 →</button>
  </div>
 </section>`;
}

export function mountCaseSearch(hub,signal){
 const controls=hub.querySelectorAll('[data-case-scope]');
 for(const control of controls)control.addEventListener('click',()=>{
  const scope=control.dataset.caseScope;
  for(const other of controls)other.setAttribute('aria-pressed',String(other===control));
  const local=hub.querySelector('[data-case-site]'),external=hub.querySelector('[data-case-external]');
  if(local)local.hidden=scope!=='all'&&scope!=='site';
  if(external){
   external.hidden=scope==='site'||control.dataset.count==='0';
   for(const card of external.querySelectorAll('[data-case-group]'))card.hidden=scope!=='all'&&card.dataset.caseGroup!==scope;
  }
  hub.querySelector('[data-case-empty]').hidden=control.dataset.count!=='0';
 },{signal});
}
