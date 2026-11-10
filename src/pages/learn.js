import {link} from '../modules/shared-ui.js';
import {renderTimeline} from './timeline.js';

const sections={
 present:()=>`<section class="learn-section"><p class="portal-kicker">现在</p><h2>认识今天的AI，先看能力与依据</h2><p>公司研发和提供产品，产品可能使用不同模型。模型适合做什么、使用条件和成本如何，可以结合具体任务和独立评测判断。</p><div class="learn-resource-grid"><article><h3>AI榜单</h3><p>保留各评测来源的原始指标，查看综合与专项能力。不同测试的分数不能直接混成一个总分。</p>${link('查看AI榜单',{view:'rankings'},'secondary-button')}</article><article><h3>模型库与对比</h3><p>按能力、预算和使用方式筛选模型，也可以选择2–4个模型查看差异。</p>${link('浏览模型库',{view:'models'},'secondary-button')}${link('进入模型对比',{view:'compare'},'text-button')}</article></div><p class="section-note">公司介绍正在整理；现有榜单、模型库与比较可继续使用。</p></section>`,
 future:()=>`<section class="learn-section"><p class="portal-kicker">将来</p><h2>公司想把AI带向哪里？</h2><p>不同公司的公开理念和目标，可以帮助我们理解它们选择的方向。愿景表达的是希望做到什么，不能当作已经具备的能力或保证实现的时间表。</p><p class="section-note">公司理念与目标资料正在核对，完成后将附原始出处。你现在也可以从应用资讯了解已公开的进展。</p>${link('阅读应用与资讯',{view:'info'},'secondary-button')}</section>`
};
export async function renderLearn(route,c){
 let timeline=null;
 if(!route.section||route.section==='past')try{timeline=await c.get('/api/public/timeline');}catch(error){if(error.name==='AbortError')throw error;timeline={items:[],meta:{hasError:true}};}
 const renderPast=()=>`<section class="learn-section"><p class="portal-kicker">过去</p><h2>AI是怎样走到今天的？</h2><p>从提出问题、学习方法到今天的生成式工具，沿着关键事件理解技术如何发展。</p>${renderTimeline(timeline)}</section>`;
 const intro=`<header class="learn-intro"><p class="portal-kicker">认识 · 尝试 · 交流</p><h1>AI是什么？</h1><p>人工智能（AI）是一类让计算机从数据中学习规律，完成识别、预测或生成等任务的技术。它的表现取决于任务、模型和输入，也可能出错，需要核对重要结果。</p><p>从这里了解它的来路、现在的能力和不同公司的方向。你可以只阅读，也可以继续探索具体应用或参与协作。</p></header>`;
 const entries=`<nav class="learn-entry-grid" aria-label="探索觅解AI"><a data-route href="?view=learn&section=present"><span>01 · AI是什么</span><h2>先建立理解</h2><p>了解过去、现在与将来，查看模型能力的依据。</p><b>认识今天的AI ↗</b></a><a data-route href="?view=info"><span>02 · AI能做什么</span><h2>找到与你有关的用途</h2><p>阅读资讯和行业应用，判断工具与使用条件。</p><b>探索应用与资讯 ↗</b></a><a data-route href="?view=community"><span>03 · AI社区</span><h2>找到交流与协作的入口</h2><p>浏览任务、发布需求、联系服务者；讨论区筹备中。</p><b>进入AI社区 ↗</b></a></nav>`;
 return `${intro}${route.section?'':entries}<div class="learn-sections">${route.section?(route.section==='past'?renderPast():sections[route.section]()):[renderPast(),sections.present(),sections.future()].join('')}</div>${route.section?link('返回认知概览',{view:'learn'},'text-button'):''}`;
}
