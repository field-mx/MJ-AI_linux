const local=src=>typeof src==='string'&&/^assets\/portal\/[\w/.-]+\.(svg|png|jpg|jpeg|webp)$/.test(src)&&!src.includes('..');
const https=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const publicFields=new Set(['id','sourceId','canonicalUrl','displayTitle','originalTitle','summary','capabilityHeadline','editorialInsight','authorName','authorUrl','category','industryIds','applicationIds','entityIds','tags','coverImageUrl','publishedAt','fetchedAt','sourceUpdatedAt','firstSeenAt','lastCheckedAt','lastChangedAt','published','locale','originalLanguage','dataMode','contentKind','needsReview','featuredOrder','aiBrief']);
const imageFields=new Set(['src','kind','articleUrl','originalTitle','originalImageUrl','width','height','sha256','fetchedAt','credit','rightsStatus']);
const imageCheckFields=new Set(['checkedAt','originalTitle','status']);
const pick=(value,fields)=>Object.fromEntries(Object.entries(value||{}).filter(([key])=>fields.has(key)));
// Discovery is separate from publication: a trusted host does not grant image rights.
export function trustedNewsImage(value){const url=https(value);if(!url)return null;const u=new URL(url);return u.hostname==='huggingface.co'||u.hostname.endsWith('.huggingface.co')?url:null;}
function approvedImage(asset){
 const r=asset?.rights;
 return local(asset?.src)&&['source_image','project_image'].includes(asset.kind)&&r?.status==='approved'&&r.license&&r.attribution&&https(r.sourceUrl)&&https(r.licenseUrl)&&/^assets\/portal\/source-images\/[\w.-]+\.txt$/.test(r.noticePath||'')&&/^[a-f0-9]{64}$/.test(r.sha256||'')&&!Number.isNaN(Date.parse(r.reviewedAt));
}
export function presentNews(news,config={}){
 const publicNews=pick(news,publicFields);
 if(news.sourceImage)publicNews.sourceImage=pick(news.sourceImage,imageFields);
 if(news.imageFetch)publicNews.imageFetch=pick(news.imageFetch,imageCheckFields);
 const publicationTimeStatus=news.publishedAt&&Number.isFinite(Date.parse(news.publishedAt))?(Date.parse(news.publishedAt)>Date.now()+5*60*1000?'future':'valid'):'unknown';
 const matches=s=>s?.canonicalUrl===news.canonicalUrl&&s?.originalTitle===(news.originalTitle||news.displayTitle);
 const draft=(config.drafts||[]).find(d=>d.source.id===news.id&&matches({canonicalUrl:d.source.canonicalUrl,originalTitle:d.source.displayTitle}));
 const publishedLoc=(config.localizations||[]).find(l=>l.id===news.id&&l.status==='approved'&&Boolean(l.publishedAt));
 const activeEdit=publishedLoc||draft;
 const media=config.mediaAssets||[],cover=media.find(a=>a.id===activeEdit?.coverAssetId&&local(a.src));
 const association=(config.sourceImages||[]).find(s=>s.newsId===news.id&&matches(s));
 const sourceCover=media.find(a=>a.id===association?.assetId&&approvedImage(a));
 const cached=news.sourceImage;
 const cachedCover=cached&&cached.articleUrl===news.canonicalUrl&&cached.originalTitle===(news.originalTitle||news.displayTitle)&&/^\/api\/public\/news-media\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(cached.src||'')&&cached.src.split('/').at(-1).split('.')[0]===cached.sha256&&https(cached.originalImageUrl)&&cached.width>=240&&cached.height>=120?{src:cached.src,width:cached.width,height:cached.height,alt:news.displayTitle,kind:'source_image',credit:cached.credit,sourceUrl:cached.originalImageUrl,articleUrl:cached.articleUrl,rightsStatus:cached.rightsStatus}:null;
 const text=`${news.displayTitle||''} ${news.summary||''} ${activeEdit?.capabilityHeadline||''}`.toLowerCase();
 const theme=/forecast|预测/.test(text)?'forecast':/image|vision|图片|图像|绘图|视频|多模态/.test(text)?'creative':/code|coder|coding|编程|开发|torch|工具/.test(text)?'code':/forecast|data|database|预测|数据|表格|成本|词表/.test(text)?'data':'research';
 const themeCover=media.find(a=>a.id===config.editorialCoverThemes?.[theme]&&local(a.src)&&a.kind==='editorial_cover');
 const editorial=cover||themeCover;
 const editorCover={src:editorial?.src||'assets/portal/default.svg',width:editorial?.width||800,height:editorial?.height||600,alt:editorial?.alt||'AI资讯编辑配图',kind:'editorial_cover',generated:editorial?.generated===true,credit:editorial?.generated?'AI生成编辑配图，非原报道照片':'本站编辑图解，非原报道照片'};
 const entities=(activeEdit?.entityIds||news.entityIds||[]).map(id=>config.productEntities?.find(e=>e.id===id)).filter(Boolean).map(e=>({id:e.id,name:e.name,logoUrl:media.find(a=>a.id===e.logoAssetId&&local(a.src))?.src||null}));
 const publicExtracted=news.extracted?{lead:news.extracted.lead||'',headings:Array.isArray(news.extracted.headings)?news.extracted.headings:[],highlights:Array.isArray(news.extracted.highlights)?news.extracted.highlights:[],...(Array.isArray(news.extracted.blocks)?{blocks:news.extracted.blocks}:{}),charCount:Number(news.extracted.charCount||0),extractedAt:news.extracted.extractedAt||null,version:news.extracted.version||1}:undefined;
 const aiBrief=!activeEdit&&news.aiBrief?news.aiBrief:undefined;
 return {...publicNews,needsReview:news.needsReview===true||Boolean(news.sourceConflict?.fields?.length),publicationTimeStatus,...((activeEdit||aiBrief||news.category==='模型动态')?{locale:'zh-CN'}:{}),...(aiBrief?{summary:aiBrief.tldr||publicNews.summary,editorialInsight:aiBrief.whyItMatters||publicNews.editorialInsight||null,aiBrief}:{}),...(publicExtracted?{extracted:publicExtracted}:{}),...(activeEdit?{originalTitle:news.originalTitle||news.displayTitle,displayTitle:activeEdit.displayTitle,summary:activeEdit.summary,capabilityHeadline:activeEdit.capabilityHeadline,editorialInsight:activeEdit.insightText||null}:{}),entities,...(draft?.featuredOrder!==undefined?{featuredOrder:draft.featuredOrder}:{}),cardCover:undefined,cardEligible:publicationTimeStatus!=='future'&&Boolean(cachedCover||sourceCover),cover:cachedCover||(sourceCover?{
  src:sourceCover.src,width:sourceCover.width,height:sourceCover.height,alt:sourceCover.alt||news.displayTitle,kind:sourceCover.kind,credit:sourceCover.rights.attribution,sourceUrl:sourceCover.rights.sourceUrl,license:sourceCover.rights.license,licenseUrl:sourceCover.rights.licenseUrl,noticePath:sourceCover.rights.noticePath
 }:editorCover)};
}

// Keep only data needed to display and attribute a list card. Details retain the full projection.
export function newsListCard(item){
 const {id,displayTitle,sourceId,sourceName,authorName,publishedAt,locale,dataMode,category,industryIds,entities,canonicalUrl,capabilityHeadline,cardEligible,cover}=item;
 const {src,width,height,kind,generated,credit,license,licenseUrl,noticePath,sourceUrl}=cover||{};
 return {id,displayTitle,sourceId,sourceName,authorName,publishedAt,locale,dataMode,category,industryIds,entities,canonicalUrl,capabilityHeadline,cardEligible,
  summary:Array.from(item.summary||'').slice(0,100).join(''),
  cover:{src,width,height,kind,generated,credit,license,licenseUrl,noticePath,sourceUrl:license?sourceUrl:undefined}};
}
