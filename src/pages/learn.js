import {link} from '../modules/shared-ui.js';
import {renderTimeline} from './timeline.js';
import {renderCompanies} from './companies.js';
import {renderCompanyDirections} from './company-directions.js';

export async function renderLearn(route,c){
 const load=async(path,query)=>{try{return await c.get(path,query);}catch(error){if(error.name==='AbortError')throw error;return {items:[],meta:{hasError:true}};}};
 const query={scope:route.scope==='domestic'?'domestic':'global',company:route.company};
 const [timeline,companies,directions]=await Promise.all([!route.section||route.section==='past'?load('/api/public/timeline'):null,!route.section||route.section==='present'?load('/api/public/companies',query):null,!route.section||route.section==='future'?load('/api/public/companies/directions',query):null]);
 const renderFuture=()=>`<section class="learn-section"><p class="portal-kicker">将来</p><h2>公司想把AI带向哪里？</h2><p>不同公司的公开理念和目标，帮助我们理解它们选择的方向。这里区分官方自述与本站编辑概括；创办动机仅在有相应历史依据时收录。</p><p>愿景表达的是希望做到什么，不能当作已经具备的能力、商业承诺或保证实现的时间表。请结合具体型号与实际任务评测判断。</p>${renderCompanyDirections(directions,route)}${link('阅读应用与资讯',{view:'info'},'secondary-button')}</section>`;
 const renderPast=()=>`<section class="learn-section"><p class="portal-kicker">过去</p><h2>AI是怎样走到今天的？</h2><p>从提出问题、学习方法到今天的生成式工具，沿着关键事件理解技术如何发展。</p>${renderTimeline(timeline)}</section>`;
 const renderPresent=()=>`<section class="learn-section"><p class="portal-kicker">现在</p><h2>认识公司，再看具体模型的能力</h2><div class="learn-resource-grid"><article><h3>按任务查看AI榜单</h3><p>不同来源、测试和版本各自计分，不能把ECI、百分制或不同任务分数混成一个总分。</p>${link('查看AI榜单',{view:'rankings'},'secondary-button')}${link('看编程评测',{view:'rankings',dimension:'coding'},'text-button')}</article><article><h3>筛选具体型号与配置</h3><p>公司特点不能代替型号证据。结合能力、预算和使用方式筛选，再选择2–4个具体配置比较。</p>${link('浏览模型库',{view:'models'},'secondary-button')}${link('进入模型对比',{view:'compare'},'text-button')}</article></div>${renderCompanies(companies,route)}</section>`;
 const intro=`<header class="learn-intro"><p class="portal-kicker">认识 · 尝试 · 交流</p><h1>AI是什么？</h1><p>人工智能（AI）是一类让计算机从数据中学习规律，完成识别、预测或生成等任务的技术。它的表现取决于任务、模型和输入，也可能出错，需要核对重要结果。</p><p>从这里了解它的来路、现在的能力和不同公司的方向。你可以只阅读，也可以继续探索具体应用或参与协作。</p></header>`;
 const entries=`<nav class="learn-entry-grid" aria-label="探索觅解AI"><a data-route href="?view=learn&section=present"><span>01 · AI是什么</span><h2>先建立理解</h2><p>了解过去、现在与将来，查看模型能力的依据。</p><b>认识今天的AI ↗</b></a><a data-route href="?view=info"><span>02 · AI能做什么</span><h2>找到与你有关的用途</h2><p>阅读资讯和行业应用，判断工具与使用条件。</p><b>探索应用与资讯 ↗</b></a><a data-route href="?view=community"><span>03 · AI社区</span><h2>找到交流与协作的入口</h2><p>阅读公开讨论、交流AI经验，也可在需要时寻找任务协作。</p><b>进入AI社区 ↗</b></a></nav>`;
 return `${intro}${route.section?'':entries}<div class="learn-sections">${route.section?(route.section==='past'?renderPast():route.section==='present'?renderPresent():renderFuture()):[renderPast(),renderPresent(),renderFuture()].join('')}</div>${route.section?link('返回认知概览',{view:'learn'},'text-button'):''}`;
}
