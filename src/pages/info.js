import {loadArticleInteractions} from '../modules/article-bookmarks.js';
import {renderArticleReader} from '../modules/article-reader.js';
import {creatorIdentity} from '../modules/creator-link.js';
import {selectedArticle} from '../modules/learn-present-stories.js';
import {renderNewsBody,renderRelatedSource} from '../modules/news-body.js';
import {loadInfoFeedWindow} from '../modules/info-feed-stream.js';
import {infoFeedRestoreDepth} from '../modules/info-feed-state.js';
import {loadInfoRankings} from '../modules/info-ranking-preview.js';
import {renderInfoFeed} from './info-feed.js';
import {h,link,button,pageHeading} from '../modules/shared-ui.js';
import {newsImage} from '../modules/news-card.js';
import {renderApplications,applicationListRoute} from './applications.js';
import {renderApplicationSearch} from './application-search.js';
import {applicationSearchReturn} from '../modules/application-search-context.js';
export async function renderInfo(route,c){
 if(route.mode==='search')return renderApplicationSearch(route,c);
 const signal=c.abort?.signal,get=(path,query)=>{if(signal?.aborted)throw Object.assign(new Error('Aborted'),{name:'AbortError'});return c.get(path,query);};
 const [payload,rankings]=await Promise.all([loadInfoFeedWindow(route,get,infoFeedRestoreDepth(route)).catch(error=>{if(error.name==='AbortError')throw error;return {items:[],total:0,page:Number(route.page)||1,pageSize:12,facets:{},meta:{hasError:true},readFailure:true};}),loadInfoRankings(get)]);
 c.infoFeedSnapshot={route,payload};
 c.infoRankingDashboard=rankings;
 return renderInfoFeed(payload,route,{rankingDashboard:c.infoRankingDashboard});
}
function articleSourceHost(value){
 try{return new URL(value).hostname;}catch{return '';}
}
function renderBlockSegments(b){
 if(Array.isArray(b?.segments)&&b.segments.length){
  return b.segments.map(s=>s?.bold?`<strong>${h(s.text||'')}</strong>`:h(s?.text||'')).join('');
 }
 return h(b?.text||'');
}
function renderFullArticleBlocks(n){
 const blocks=n.extracted?.blocks;
 if(Array.isArray(blocks)&&blocks.length){
  return blocks.map(b=>{
   if(b.type==='h2')return `<h2>${h(b.text)}</h2>`;
   if(b.type==='h3')return `<h3>${h(b.text)}</h3>`;
   if(b.type==='blockquote')return `<blockquote>${renderBlockSegments(b)}</blockquote>`;
   if(b.type==='ul'&&Array.isArray(b.items))return `<ul>${b.items.map(item=>`<li>${h(item)}</li>`).join('')}</ul>`;
   if(b.type==='img'&&/^https:\/\//i.test(b.src||''))return `<figure class="article-inline-figure"><img src="${h(b.src)}" alt="${h(b.alt||'')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>`;
   return `<p class="rd-prose">${renderBlockSegments(b)}</p>`;
  }).join('');
 }
 if(Array.isArray(n.body)&&n.body.length)return renderNewsBody(n.body);
 const parts=[];
 if(n.extracted?.lead)parts.push(`<p class="rd-prose">${h(n.extracted.lead)}</p>`);
 if(Array.isArray(n.extracted?.highlights)&&n.extracted.highlights.length){
  for(const pt of n.extracted.highlights)if(pt!==n.extracted.lead)parts.push(`<p class="rd-prose">${h(pt)}</p>`);
 }
 const summary=String(n.summary||'').trim();
 if(!parts.length&&summary&&!/^(?:这篇报道围绕|Hugging Face 官方技术资讯)/.test(summary)){
  parts.push(`<p class="rd-prose">${h(summary)}</p>`);
 }
 return parts.join('');
}

export async function renderArticle(route,c){
 const selection=selectedArticle(route.id),{item:n,meta}=selection?{item:selection,meta:null}:await c.get('/api/public/news/'+encodeURIComponent(route.id));c.context=selection?null:{kind:'article',ids:[n.id],title:'希望应用 '+n.displayTitle,description:'参考资讯：'+n.displayTitle+'\n请描述希望解决的问题和交付结果。',journeyContext:{version:2,articleIds:[n.id],goal:n.capabilityHeadline||''}};
 const bodyHtml=renderFullArticleBlocks(n);
 const signal=c.abort?.signal;
 const available=error=>{if(error.name==='AbortError')throw error;return null;};
 const interactionPromise=selection?null:loadArticleInteractions(n.id,c.user,signal,c.get).catch(available);
 const identityPromise=!selection
  ?c.get('/api/public/references',{kind:'article',id:n.id,include:'author'}).then(async ({authorId})=>{
    if(!authorId)return null;
    const {creator,viewerState}=await c.get('/api/public/creators/'+encodeURIComponent(authorId));
    return creator?.id===authorId?{creator,following:Boolean(viewerState?.following)}:null;
   }).catch(available):null;
 const [interactions,identity]=await Promise.all([interactionPromise,identityPromise]);
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 const bookmarked=c.user?.isDemo?Boolean(c.isFavorite('article',n.id)):Boolean(interactions?.bookmarked);
 c.articleSnapshot={route,bookmarked,available:Boolean(interactions),selection:Boolean(selection)};
 const contentHtml=selection?bodyHtml+renderRelatedSource(n.related):bodyHtml;
 const sourceName=n.sourceName||meta?.sourceStates?.find(source=>source.id===n.sourceId)?.name||n.authorName||articleSourceHost(n.canonicalUrl)||'AI 资讯';
 const backControl=selection?link('返回现在',{view:'learn',section:'present'},'text-button'):applicationSearchReturn(route)?link('返回检索结果',applicationSearchReturn(route),'text-button'):button('返回资讯','back','','text-button');
 const rawHighlights=Array.isArray(n.extracted?.highlights)?n.extracted.highlights.map(s=>String(s||'').trim()).filter(Boolean).slice(0,3):[];
 const highlights=rawHighlights.length>=2?rawHighlights:[];
 const charCount=Number(n.extracted?.charCount||0);
 return renderArticleReader({...n,sourceName,highlights,charCount,selection:Boolean(selection)},{
  identity,content:contentHtml,media:newsImage(n,{detail:true,showCaption:false,showCredit:false}),
  interactions,user:c.user,closed:Boolean(selection),backControl
 });
}
export async function renderIndustry(route,c){const data=await c.get('/api/public/industries/'+encodeURIComponent(route.id),{task:route.task,applicationId:route.applicationId}),i=data.item;c.industry=i;const detail=Boolean(route.applicationId),title=detail&&i.applications[0]?i.applications[0].title:i.name+' · AI 应用';return `${pageHeading(title,'看清任务、输入、产出和前提，再判断是否适合自己的工作。')}${detail&&i.applications[0]&&!i.applications[0].practice?newsImage({displayTitle:title},{detail:true,allowEditorial:true}):''}${renderApplications({items:i.applications,total:i.applications.length,industries:data.industries||[],taskTypes:data.taskTypes||[],meta:data.meta},route,{detailed:detail,heading:false})}${link('返回 AI 应用案例',applicationListRoute(route,data.meta),'text-button')}`;}
