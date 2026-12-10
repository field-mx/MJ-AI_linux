import {loadArticleInteractions} from '../modules/article-bookmarks.js';
import {renderArticleMobile} from '../modules/article-reader.js';
import {creatorIdentity} from '../modules/creator-link.js';
import {selectedArticle} from '../modules/learn-present-stories.js';
import {renderNewsBody,renderRelatedSource} from '../modules/news-body.js';
import {loadInfoFeedWindow} from '../modules/info-feed-stream.js';
import {infoFeedRestoreDepth} from '../modules/info-feed-state.js';
import {loadInfoRankings} from '../modules/info-ranking-preview.js';
import {renderInfoFeed} from './info-feed.js';
import {h,link,button,external,date,sourceFooter,empty,pageHeading,pager} from '../modules/shared-ui.js';
import {entityBadges,newsImage} from '../modules/news-card.js';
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
function cleanEditorialInsight(text){
 const value=String(text||'').trim();
 if(!value||/^应用看点由平台按原文主题整理/.test(value)||/^先确认它能帮助哪项具体工作/.test(value))return '';
 return value;
}
export async function renderArticle(route,c){
 const selection=selectedArticle(route.id),{item:n,meta}=selection?{item:selection,meta:null}:await c.get('/api/public/news/'+encodeURIComponent(route.id));c.context=selection?null:{kind:'article',ids:[n.id],title:'希望应用 '+n.displayTitle,description:'参考资讯：'+n.displayTitle+'\n请描述希望解决的问题和交付结果。',journeyContext:{version:2,articleIds:[n.id],goal:n.capabilityHeadline||''}};
 const insight=cleanEditorialInsight(n.editorialInsight);
 const hideOldTemplate=!n.aiBrief&&!n.extracted&&/^(?:这篇报道围绕|Hugging Face 官方技术资讯)/.test(String(n.summary||''));
 const brief=n.aiBrief;
 const ext=n.extracted;
 const contentBlock=brief?`<section class="article-brief"><h2>核心速览</h2><p class="rd-prose">${h(brief.tldr)}</p>${Array.isArray(brief.corePoints)&&brief.corePoints.length?`<h3>关键要点</h3><ul class="article-brief-points">${brief.corePoints.map(pt=>`<li>${h(pt)}</li>`).join('')}</ul>`:''}${brief.whyItMatters?`<h3>为什么值得关注</h3><p class="rd-prose">${h(brief.whyItMatters)}</p>`:''}${Array.isArray(brief.keyEntities)&&brief.keyEntities.length?`<div class="article-brief-entities">${brief.keyEntities.map(e=>`<span class="info-stream-badge">${h(e)}</span>`).join('')}</div>`:''}<p class="article-ai-note">以上为基于原文内容的 AI 简报整理，具体细节请核对原始出处。</p></section>`:ext?`<section class="article-extracted-body"><h2>原文要点</h2>${ext.lead?`<p class="rd-prose">${h(ext.lead)}</p>`:''}${Array.isArray(ext.highlights)&&ext.highlights.length?`<ul class="article-brief-points">${ext.highlights.map(pt=>`<li>${h(pt)}</li>`).join('')}</ul>`:''}<p class="article-ai-note">以上为原文正文核心摘录，完整内容请点击下方阅读原文。</p></section>`:Array.isArray(n.body)?`<p class="rd-prose">${h(n.summary)}</p>${renderNewsBody(n.body)}`:!hideOldTemplate?`<section><h2>内容摘要</h2><p class="rd-prose">${h(n.summary)}</p></section>`:'';
 const signal=c.abort?.signal;
 const available=error=>{if(error.name==='AbortError')throw error;return null;};
 const interactionPromise=selection?null:loadArticleInteractions(n.id,c.user,signal,c.get).catch(available);
 const identityPromise=c.mobileReaderEnabled&&!selection
  ?c.get('/api/public/references',{kind:'article',id:n.id,include:'author'}).then(async ({authorId})=>{
    if(!authorId)return null;
    const {creator,viewerState}=await c.get('/api/public/creators/'+encodeURIComponent(authorId));
    return creator?.id===authorId?{creator,following:Boolean(viewerState?.following)}:null;
   }).catch(available):null;
 const [interactions,identity]=await Promise.all([interactionPromise,identityPromise]);
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 const bookmarked=c.user?.isDemo?Boolean(c.isFavorite('article',n.id)):Boolean(interactions?.bookmarked);
 c.articleSnapshot={route,bookmarked,available:Boolean(interactions),selection:Boolean(selection)};
 const mobileContent=selection?contentBlock+renderRelatedSource(n.related):contentBlock;
 const sourceName=n.sourceName||meta?.sourceStates?.find(source=>source.id===n.sourceId)?.name||n.authorName||articleSourceHost(n.canonicalUrl);
 const mobile=renderArticleMobile({...n,sourceName},{
  identity,content:mobileContent,media:newsImage(n,{detail:true,showCaption:false}),
  interactions,user:c.user,closed:Boolean(selection)
 });
 const headingsBlock=Array.isArray(ext?.headings)&&ext.headings.length?`<section class="article-headings"><h2>原文结构大纲</h2><ul>${ext.headings.map(hd=>`<li>${h(hd)}</li>`).join('')}</ul></section>`:'';
 return `${mobile}<div class="article-layout" data-desktop-article><article class="article-main">${selection?link('返回现在',{view:'learn',section:'present'},'text-button'):applicationSearchReturn(route)?link('返回检索结果',applicationSearchReturn(route),'text-button'):button('返回资讯','back','','text-button')}<p class="portal-kicker">${h(n.category||'AI应用资讯')}</p><h1>${h(n.displayTitle)}</h1><p class="article-capability">${h(n.capabilityHeadline)}</p>${entityBadges(n.entities)}${n.needsReview?'<p class="portal-alert">原始来源与本站编辑存在差异，当前保留编辑内容</p>':''}<p class="portal-muted">${n.sourceName?h(n.sourceName)+' · ':''}${n.publicationTimeStatus==='future'?'来源日期（晚于当前时间，待核对）':'原始发布'} ${selection?h(n.publishedAt):date(n.publishedAt)} · ${external(n.canonicalUrl,'阅读原文全文 ↗')}</p>${n.authorUser?.id?'<p class="article-creator">'+creatorIdentity(n.authorUser)+'</p>':''}${newsImage(n,{detail:true})}${contentBlock}${headingsBlock}${!selection&&n.canonicalUrl?`<p class="article-read-original"><a class="primary-button" href="${h(n.canonicalUrl)}" target="_blank" rel="noopener noreferrer">阅读原文全文 ↗</a></p>`:''}${selection?`<p class="portal-muted">完整报道请见原始来源。</p>${renderRelatedSource(n.related)}<p>${external(n.canonicalUrl,'阅读原稿')}</p>`:''}${!brief&&insight?`<section><h2>对你的工作有什么启发？</h2><p class="rd-prose">${h(insight)}</p></section>`:''}${!selection?`<section class="portal-alert"><h2>下一步怎么做？</h2><p>需要进一步选型或落地，可从下方继续。</p><div class="portal-actions">${link('看看适合的AI',{view:'models',entityId:n.entities?.[0]?.id},'secondary-button')}${button('按这个想法整理任务草稿','publish','','primary-button')}${button('带这篇资讯到社区提问','community-compose',`data-kind="article" data-id="${h(n.id)}"`,'secondary-button')}${button(bookmarked?'取消收藏':'收藏报道','favorite',`data-kind="article" data-id="${h(n.id)}"`)}</div></section>${sourceFooter(meta,[n.sourceId])}`:''}</article><aside class="article-aside"><div class="rd-card"><span class="portal-kicker">让进展变成成果</span><h3>AI能帮你做的第一件事</h3><p>说说你的工作和希望的结果，逐步找到工具和帮手。</p>${link('整理我的需求',{view:'guide'},'primary-button')}</div></aside></div>`;
}
export async function renderIndustry(route,c){const data=await c.get('/api/public/industries/'+encodeURIComponent(route.id),{task:route.task,applicationId:route.applicationId}),i=data.item;c.industry=i;const detail=Boolean(route.applicationId),title=detail&&i.applications[0]?i.applications[0].title:i.name+' · AI 应用';return `${pageHeading(title,'看清任务、输入、产出和前提，再判断是否适合自己的工作。')}${detail&&i.applications[0]&&!i.applications[0].practice?newsImage({displayTitle:title},{detail:true,allowEditorial:true}):''}${renderApplications({items:i.applications,total:i.applications.length,industries:data.industries||[],taskTypes:data.taskTypes||[],meta:data.meta},route,{detailed:detail,heading:false})}${link('返回 AI 应用案例',applicationListRoute(route,data.meta),'text-button')}`;}
