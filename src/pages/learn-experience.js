import {h,link,external} from '../modules/shared-ui.js';
import {renderPresentStories} from '../modules/learn-present-stories.js';
import {renderValuationOverview} from '../modules/learn-valuation-chart.js';
import {renderLearnCapital} from '../modules/learn-market.js';
import {renderEventTimeline,renderEventReader} from '../modules/learn-event-curve.js';
import {renderCompanyDirections} from './company-directions.js';
import {atlasLogo,renderCompanyAtlas} from '../modules/company-atlas.js';
export function renderEventDetail(event,items=[]){return renderEventReader(event,items);}
export function renderCompanyDetail(company,location){return `<header class="marker-card-heading"><span class="marker-card-logo" data-marker-card-logo>${atlasLogo(location,company.name)}</span><div><p class="learn-detail-date">${h([location?.country,location?.city].filter(Boolean).join(' · ')||'位置尚待核实')}</p><h2 id="learn-dialog-title">${h(company.name)}</h2></div></header><p>${h(company.summary||'暂无已核实简介')}</p><p>${h((company.features||[]).join(' · '))}</p><ul class="learn-company-models">${(company.products||[]).filter(p=>p.kind==='model-family').map(p=>`<li>${external(p.url,p.name)}</li>`).join('')}</ul>${location?`<p class="learn-fine">${h(location.basis)} · ${external(location.sourceUrl,'位置依据')}</p>`:''}<p>${company.modelCount>0?link('查看已收录型号',{view:'models',companyId:company.id},'text-button'):external((company.products||[]).find(p=>p.kind==='model-family')?.url,'官方模型资料')} ${link('公司理念与目标',{view:'learn',section:'future',company:company.id},'text-button')} ${external(company.officialUrl,'公司官网')}</p><p class="learn-fine">公司简介为依据公开材料的编辑整理；不代表具体型号能力。整理于 ${h(company.curatedAt||'日期未记录')}。</p>`;}
const map=renderCompanyAtlas;
function present(data,c){
 return `<header class="learn-now-heading"><h1 class="sr-only">现在：AI 公司、资本动态与资讯</h1><p>${h(c.user?.name||'AI原住民')}，从这里看看今天的AI。</p></header>${renderLearnCapital()}${map(data)}${renderPresentStories()}`;
}
function past(data){
 return `${renderEventTimeline(data.timeline)}<section class="learn-capital-overview" data-learn-capital-overview aria-label="AI公司市值与融资估值样本概览">${renderValuationOverview(data,{interactive:true})}</section>`;
}
function future(data,route){return `<section class="learn-future"><p class="learn-future-marker">将来</p><h1>AI 时代的下一页<br>在每个人手里</h1><div><p>你想用 AI 改变什么？</p>${link('从我的想法开始',{view:'guide'},'primary-button')}<span aria-hidden="true">↗</span></div>${link('阅读公司的公开理念与目标',{view:'learn',section:'future',panel:'directions'},'learn-future-source')}</section>${data.directions?`<section class="learn-direction-material"><h2>公司想把AI带向哪里？</h2><p>以下是有出处的愿景和编辑概括，不代表已实现能力或保证实现的时间表。</p>${renderCompanyDirections(data.directions,route)}</section>`:''}`;}
export function renderLearnExperience(data,route,c={}){return `<section class="learn-experience" data-learn-experience="${h(data.section)}">${data.section==='past'?past(data):data.section==='future'?future(data,route):present(data,c)}<p class="learn-read-notice${data.section==='present'?' sr-only':''}${data.failed.length?'':' is-quiet'}" role="status" data-learn-notice>${data.failed.length?'部分资料暂未读取，其他内容仍可浏览。':''}</p><dialog class="learn-dialog" data-learn-dialog aria-labelledby="${h(c.learnDialogTitleId||'learn-dialog-title')}"><button type="button" data-learn-close aria-label="关闭详情">×</button><div data-learn-dialog-body></div></dialog></section>`;}
