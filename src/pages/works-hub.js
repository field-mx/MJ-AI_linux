import {creatorIdentity} from '../modules/creator-link.js';
import {h,link} from '../modules/shared-ui.js';
import {routeUrl} from '../modules/router.js';
import {workCategories,workTypes,workSubcategories,isWorkCategory,isWorkSub,isWorkType,workCategoryName,workSubName,workTypeName,mapLegacyIndustryToCategory} from '../modules/work-categories.js';

const pill=(label,route,active,count)=>`<a data-route class="works-hub-pill${active?' is-active':''}" href="${h(routeUrl(route))}"${active?' aria-current="page"':''}>${h(label)}${Number.isFinite(count)?`<span class="works-hub-pill-count">${h(count)}</span>`:''}</a>`;

export function worksHubQuery(route={}){
 const category=isWorkCategory(route.category)?route.category:'';
 const sub=category&&isWorkSub(category,route.sub)?route.sub:'';
 const type=isWorkType(route.type)?route.type:'all';
 const q=String(route.q||'').trim();
 return {category,sub,type,q};
}

const summaryOf=item=>item.summary||item.practice?.summary||item.task||item.problem||item.outputExample||item.classificationNote||'';
const natureOf=item=>item.practice?.sourceName||item.sourceNature||item.source?.title||'';
const detailIndustry=item=>item.industryIds?.[0]||item.industryId||'';
const normalizeCode=q=>{const m=/^\s*mj\s*:?\s*(\d{4})\s*\.?\s*(\d{5})\s*$/i.exec(String(q||''));return m?`MJ:${m[1]}.${m[2]}`:null;};
const searchTextOf=(item,mapped)=>[item.id,item.workCode,item.title,summaryOf(item),natureOf(item),item.classificationNote,...(Array.isArray(item.tags)?item.tags:[]),workCategoryName(mapped.category),workSubName(mapped.category,mapped.sub),workTypeName(mapped.type)].filter(Boolean).join(' ').toLowerCase();

function worksHubCard(row){
 const {item,category,sub,type,isCreatorWork}=row,industry=detailIndustry(item),summary=summaryOf(item),nature=natureOf(item);
 const detail=isCreatorWork?{view:'work',id:item.workCode||item.id}:(industry?{view:'industry',id:industry,applicationId:item.id}:null);
 const author=item.author||item.authorUser;
 const cover=isCreatorWork&&Array.isArray(item.coverImages)&&item.coverImages[0]?.url?`<img class="works-hub-card-cover" src="${h(item.coverImages[0].url)}" alt="${h(item.coverImages[0].alt||item.title)}" loading="lazy">`:'';
 return `<article class="works-hub-card${isCreatorWork?' is-creator-work':''}" data-works-card data-works-category="${h(category)}" data-works-sub="${h(sub)}" data-works-type="${h(type)}">
  ${cover}
  <p class="works-hub-card-tags">${item.workCode?`<span class="works-hub-tag work-code-mini">${h(item.workCode)}</span>`:''}<span class="works-hub-tag works-hub-tag-category">${h(workCategoryName(category))}</span><span class="works-hub-tag">${h(workSubName(category,sub))}</span><span class="works-hub-tag works-hub-tag-type">${h(workTypeName(type))}</span></p>
  <h3>${detail?link(item.title||'未命名应用资料',detail,'works-hub-card-title'):h(item.title||'未命名应用资料')}</h3>
  ${author?.id?'<p>'+creatorIdentity(author)+'</p>':''}
  ${summary?`<p class="works-hub-card-summary">${h(summary)}</p>`:''}
  ${nature?`<p class="works-hub-card-nature">${h(nature)}</p>`:''}
  <footer class="works-hub-card-footer">${detail?link('查看详情',detail,'text-button'):''}${link('去任务广场招募同类开发',{view:'market',...(industry?{industry}:{})},'secondary-button')}</footer>
 </article>`;
}

export function renderWorksHubCards(rows){
 if(!rows.length)return '<p class="works-hub-empty" role="status">当前筛选条件下暂无已收录的案例。</p>';
 return `<div class="works-hub-grid">${rows.map(worksHubCard).join('')}</div>`;
}

 export async function renderWorksHub(route={},c={}){
 const query=worksHubQuery(route);
 let appItems=[],workItems=[],readFailure=false;
 const [worksRes,appsRes]=await Promise.allSettled([
  c.get('/api/public/works?pageSize=50'),
  c.get('/api/public/applications')
 ]);
 if(worksRes.status==='rejected'&&worksRes.reason?.name==='AbortError')throw worksRes.reason;
 if(appsRes.status==='rejected'&&appsRes.reason?.name==='AbortError')throw appsRes.reason;
 if(worksRes.status==='fulfilled'&&Array.isArray(worksRes.value?.items))workItems=worksRes.value.items;
 if(appsRes.status==='fulfilled'&&Array.isArray(appsRes.value?.items))appItems=appsRes.value.items;
 if(worksRes.status==='rejected'&&appsRes.status==='rejected')readFailure=true;
 const workRows=workItems.map(item=>{
  const mapped={category:isWorkCategory(item.category)?item.category:'office',sub:isWorkSub(item.category,item.subCategory)?item.subCategory:(workSubcategories(item.category)[0]?.id||'doc'),type:isWorkType(item.type)&&item.type!=='all'?item.type:'case'};
  return {item,isCreatorWork:true,...mapped,searchText:searchTextOf(item,mapped)};
 });
 const appRows=appItems.map(item=>{const mapped=mapLegacyIndustryToCategory(item);return {item,isCreatorWork:false,...mapped,searchText:searchTextOf(item,mapped)};});
 const rows=[...workRows,...appRows];
 const codeQuery=normalizeCode(query.q);
 const searched=codeQuery
  ?rows.filter(row=>row.item.workCode===codeQuery||row.searchText.includes(query.q.toLowerCase()))
  :(query.q?rows.filter(row=>row.searchText.includes(query.q.toLowerCase())):rows);
 const categoryCounts=new Map(workCategories.map(category=>[category.id,0]));
 const typeCounts=new Map(workTypes.map(type=>[type.id,0]));
 for(const row of searched){
  categoryCounts.set(row.category,(categoryCounts.get(row.category)||0)+1);
  if((!query.category||row.category===query.category)&&(!query.sub||row.sub===query.sub))typeCounts.set(row.type,(typeCounts.get(row.type)||0)+1);
 }
 const visible=searched.filter(row=>(!query.category||row.category===query.category)&&(!query.sub||row.sub===query.sub)&&(query.type==='all'||row.type===query.type));
 const base={view:'works',...(query.q?{q:query.q}:{})};
 const withType={...base,...(query.type!=='all'?{type:query.type}:{})};
 const clearSearch={view:'works',...(query.category?{category:query.category}:{}),...(query.sub?{sub:query.sub}:{}),...(query.type!=='all'?{type:query.type}:{})};
 const categoryPills=[pill('全部',withType,!query.category,searched.length),...workCategories.map(category=>pill(category.name,{...withType,category:category.id},query.category===category.id,categoryCounts.get(category.id)||0))].join('');
 const subs=query.category?workSubcategories(query.category):[];
 const subPills=subs.length?[pill('全部',{...withType,category:query.category},!query.sub,searched.filter(row=>row.category===query.category).length),...subs.map(sub=>pill(sub.name,{...withType,category:query.category,sub:sub.id},query.sub===sub.id,searched.filter(row=>row.category===query.category&&row.sub===sub.id).length))].join(''):'';
 const typeBase={...base,...(query.category?{category:query.category}:{}),...(query.sub?{sub:query.sub}:{})};
 const typePills=workTypes.map(type=>pill(type.name,{...typeBase,type:type.id},query.type===type.id,type.id==='all'?searched.filter(row=>(!query.category||row.category===query.category)&&(!query.sub||row.sub===query.sub)).length:typeCounts.get(type.id)||0)).join('');
 const scope=[query.category?workCategoryName(query.category):'',query.sub?workSubName(query.category,query.sub):'',query.type!=='all'?workTypeName(query.type):''].filter(Boolean).join(' · ');
 return `<section class="works-hub" data-works-hub>
  <header class="works-hub-head">
   <div class="works-hub-head-copy"><p class="portal-kicker">AI 能做什么</p><h1>AI 应用案例</h1><p class="works-hub-lede">按 6 大场景浏览已经公开的 AI 应用案例，找到可以直接参考的做法。</p></div>
   <div class="works-hub-actions">${link('去任务广场公开招募',{view:'market'},'primary-button')}${link('上架我的 AI 作品',{view:'work-edit'},'secondary-button')}${c.user?link('我的作品',{view:'my-works'},'text-button'):''}</div>
  </header>
  <form id="works-hub-filters" class="works-hub-search" method="get" action="/">
   <input type="hidden" name="view" value="works">${query.category?`<input type="hidden" name="category" value="${h(query.category)}">`:''}${query.sub?`<input type="hidden" name="sub" value="${h(query.sub)}">`:''}${query.type!=='all'?`<input type="hidden" name="type" value="${h(query.type)}">`:''}
   <label class="works-hub-search-label" for="works-hub-q">搜索应用案例</label>
   <input id="works-hub-q" name="q" type="search" maxlength="100" autocomplete="off" value="${h(query.q)}" placeholder="搜索案例名称、场景或 MJ: 编号">
   <button type="submit" class="secondary-button">搜索</button>
   ${query.q?link('清除搜索',clearSearch,'text-button'):''}
  </form>
  <nav class="works-hub-categories" aria-label="AI 应用场景">${categoryPills}</nav>
  ${subPills?`<nav class="works-hub-subs" aria-label="${h(workCategoryName(query.category))}细分场景">${subPills}</nav>`:''}
  <nav class="works-hub-types" aria-label="作品类型">${typePills}</nav>
  <p class="works-hub-status" role="status">${readFailure?'本次读取未完成，请重新读取。':`${scope?scope+' · ':''}共 ${visible.length} 个案例`}</p>
  <div data-works-results>${readFailure?'<div class="works-hub-empty"><strong>应用案例暂时读取失败</strong><p>请稍后重新读取。</p><button type="button" class="secondary-button" data-action="retry">重新读取</button></div>':renderWorksHubCards(visible)}</div>
 </section>`;
}
