import {h,link} from './shared-ui.js';
import {routeUrl} from './router.js';
import {infoRankingReturnRoute} from './info-ranking-context.js';

const knowledge=new Set(['learn']);
const workViews=new Set(['works','industry','market','task','publish','guide','examples']);
const communityViews=new Set(['community','info','article','post','post-edit','my-posts','my-replies','community-notifications','community-report','community-admin','rankings','models','model','compare']);
const infoViews=new Set(['info','article','rankings','models','model','compare']);
const plazaViews=new Set(['market','task','publish','guide','examples']);
const titles={'admin-console':'站长控制台',learn:'AI是什么',works:'AI 应用案例',info:'AI 资讯',article:'资讯详情',industry:'应用案例详情',rankings:'AI榜单',models:'模型库',model:'模型详情',compare:'模型对比',guide:'整理我的想法',examples:'使用示例',community:'AI社区',users:'用户搜索',friends:'我的好友',market:'任务广场',task:'任务详情',publish:'发布需求',creator:'个人 IP 主页',expert:'个人 IP 主页',case:'公开案例','provider-edit':'编辑个人 IP',rooms:'消息',orders:'我的订单',order:'交易合同',profile:'个人中心',editorial:'内容管理','trade-admin':'交易协调','direct-help':'向作者定向求助','my-helps':'我的求助','my-works':'我的 AI 作品','work-edit':'编辑 AI 作品'};
export function sectionFor(route){
 return knowledge.has(route.view)?'learn':workViews.has(route.view)?'works':communityViews.has(route.view)?'community':null;
}
export const sectionOrder=['learn','works','community'];
const worksHubViews=new Set(['works']);
export function sectionSlideDirection(from,to){
 const a=sectionOrder.indexOf(sectionFor(from)),b=sectionOrder.indexOf(sectionFor(to));
 if(a<0||b<0)return 0;
 if(a!==b)return Math.sign(b-a);
 if(sectionFor(to)==='works'&&['works','market'].includes(to.view)){
  return Number(worksHubViews.has(to.view))-Number(worksHubViews.has(from.view));
 }
 if(sectionFor(to)==='community'&&['info','community'].includes(to.view)){
  return Number(!infoViews.has(to.view))-Number(!infoViews.has(from.view));
 }
 return 0;
}
export function routeTitle(route){return ({'my-replies':'我的回复与草稿','community-notifications':'讨论通知','post-edit':'写帖子','my-posts':'我的帖子与草稿','community-report':'举报帖子','community-admin':'社区举报管理'})[route.view]|| (route.view==='post'?'帖子详情':route.view==='info'&&route.mode==='search'?'检索应用与资料':titles[route.view]||'觅解 AI');}
export function renderSectionNavigation(route){
 const section=sectionFor(route);if(!section||route.view==='learn')return '';
 const links=section==='works'
  ?[['AI 应用案例',{view:'works'},['works','industry'].includes(route.view)],['任务广场',{view:'market'},plazaViews.has(route.view)]]
  :[['AI 资讯',{view:'info'},infoViews.has(route.view)&&route.mode!=='search'],['AI 社区',{view:'community'},communityViews.has(route.view)&&!infoViews.has(route.view)]];
 const name=section==='learn'?'AI是什么':section==='works'?'AI能做什么':'AI社区',back=infoRankingReturnRoute(route);
 const rankingBack=!back&&['models','model','compare'].includes(route.view)?{view:'rankings'}:null;
 const infoBack=back||(route.view==='rankings'?{view:'info'}:null);
 const returnLink=infoBack
  ? `<a data-route href="${h(routeUrl(infoBack))}" class="info-ranking-return" aria-label="返回资讯" title="返回资讯"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg></a>`
  : rankingBack?link('返回 AI 榜单',rankingBack,'text-button ranking-section-return'):'';
 const createAction=route.view==='works'
  ? `<a class="primary-button section-nav-create" data-route href="?view=work-edit">+ 上传工具</a>`
  : route.view==='market'
  ? `<button type="button" class="primary-button section-nav-create" data-action="publish">+ 发布任务</button>`
  : '';
 return `<div class="section-nav-bar"><div class="section-nav-side is-left">${returnLink}</div><nav class="section-tabs section-tabs-${section}" aria-label="${h(name)}内导航">${links.map(([label,target,active])=>link(label,target,'section-tab'+(active?' is-active':'')).replace('<a ',active?'<a aria-current="page" ':'<a ')).join('')}</nav><div class="section-nav-side is-right">${createAction}</div></div>`;
}
