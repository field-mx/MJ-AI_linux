import {h,link} from './shared-ui.js';
import {infoRankingReturnRoute} from './info-ranking-context.js';

const knowledge=new Set(['learn']);
const applications=new Set(['info','article','industry','guide','examples','rankings','models','model','compare']);
const collaboration=new Set(['community','post','post-edit','my-posts','my-replies','community-notifications','community-report','community-admin','market','task','publish','expert','case','provider-edit']);
const titles={learn:'AI是什么',info:'AI能做什么',article:'资讯详情',industry:'行业应用',rankings:'AI榜单',models:'模型库',model:'模型详情',compare:'模型对比',guide:'整理我的想法',examples:'使用示例',community:'AI社区',market:'任务广场',task:'任务详情',publish:'发布需求',expert:'服务者',case:'公开案例','provider-edit':'我的公开服务资料',rooms:'消息',orders:'我的订单',order:'交易合同',profile:'个人中心',editorial:'内容管理','trade-admin':'交易协调'};
export function sectionFor(route){
 return knowledge.has(route.view)?'learn':applications.has(route.view)?'info':collaboration.has(route.view)?'community':null;
}
const sectionOrder=['learn','info','community'];
const communityViews=new Set(['community','post','post-edit','my-posts','my-replies','community-notifications','community-report','community-admin']);
export function sectionSlideDirection(from,to){
 const a=sectionOrder.indexOf(sectionFor(from)),b=sectionOrder.indexOf(sectionFor(to));
 if(a<0||b<0)return 0;
 if(a!==b)return Math.sign(b-a);
 if(sectionFor(to)==='community'&&['community','market'].includes(to.view)){
  return Number(communityViews.has(to.view))-Number(communityViews.has(from.view));
 }
 return 0;
}
export function routeTitle(route){return ({'my-replies':'我的回复与草稿','community-notifications':'讨论通知','post-edit':'写帖子','my-posts':'我的帖子与草稿','community-report':'举报帖子','community-admin':'社区举报管理'})[route.view]|| (route.view==='post'?'帖子详情':route.view==='info'&&route.mode==='search'?'检索应用与资料':titles[route.view]||'觅解 AI');}
export function renderSectionNavigation(route){
 const section=sectionFor(route);if(!section||route.view==='learn')return '';
 const links=section==='info'
  ?[['应用与资讯',{view:'info'},['info','article','industry'].includes(route.view)&&route.mode!=='search'&&route.returnTo!=='application-search'],['检索资料',{view:'info',mode:'search'},route.mode==='search'||route.returnTo==='application-search'],['AI榜单',{view:'rankings'},route.view==='rankings'],['选工具',{view:'models'},['models','model','compare'].includes(route.view)],['整理我的想法',{view:'guide'},route.view==='guide']]
  :[['任务广场',{view:'market'},!communityViews.has(route.view)],['AI社区',{view:'community'},communityViews.has(route.view)]];
 const name=section==='learn'?'AI是什么':section==='info'?'AI能做什么':'AI社区',back=infoRankingReturnRoute(route);
 return `<div class="section-location"><span>${h(name)}</span>${section!=='community'&&route.view!==section?`<span aria-hidden="true">/</span><span>${h(routeTitle(route))}</span>`:''}</div><nav class="section-tabs section-tabs-${section}" aria-label="${h(name)}内导航">${links.map(([label,target,active])=>link(label,target,'section-tab'+(active?' is-active':'')).replace('<a ',active?'<a aria-current="page" ':'<a ')).join('')}</nav>${back?link('返回刚才的资讯',back,'text-button info-ranking-return'):''}`;
}
