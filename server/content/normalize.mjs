import {trustedNewsImage} from './news-media.mjs';
import {createHash} from 'node:crypto';
const id=(prefix,value)=>prefix+'_'+createHash('sha256').update(value).digest('hex').slice(0,20);
const date=v=>v&&!Number.isNaN(Date.parse(v))?new Date(v).toISOString():null;
const price=v=>v!==undefined&&v!==null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v)*1e6:null;
const regions={qwen:'CN',deepseek:'CN','z-ai':'CN',moonshotai:'CN',minimax:'CN',baidu:'CN',bytedance:'CN',tencent:'CN',xiaomi:'CN',alibaba:'CN',openai:'US',anthropic:'US',google:'US','meta-llama':'US',mistralai:'FR',cohere:'CA',perplexity:'US','x-ai':'US',nvidia:'US'};
export function normalizeOpenRouter(raw,source,now){
 if(!Array.isArray(raw.data)||!raw.data.length)throw Error('Invalid model catalog');
 const models=[],priceOffers=[];
 for(const item of raw.data){if(!item.id||!item.name)continue;const modelId=id('or',item.id),creator=item.id.split('/')[0],url='https://openrouter.ai/'+item.id;
  const evidence=[];
  if(/(?:coder|coding|code[-:/ ])/i.test(item.id+' '+item.name))evidence.push({capability:'coding',kind:'official_metadata',description:'提供商目录将该版本标为代码模型；不代表独立编程排名。',sourceUrl:url});
  if((item.architecture?.output_modalities||[]).includes('image'))evidence.push({capability:'image',kind:'official_metadata',description:'目录标注支持图像输出；画质和设计能力暂无同口径评分。',sourceUrl:url});
  if(/research/i.test(item.id+' '+item.name))evidence.push({capability:'research',kind:'official_metadata',description:'目录名称标注研究用途，结果仍需核验。',sourceUrl:url});
  models.push({id:modelId,sourceKey:item.id,displayName:item.name,creatorName:creator,creatorRegion:regions[creator]||null,versionLabel:item.id,configurationLabel:'OpenRouter 目录版本 '+item.id,description:'提供商公开模型目录。能力标签取自明确的目录元数据，具体适用性请查看官方说明。',contextWindow:item.context_length||null,accessModes:['api'],openness:item.hugging_face_id?'open_weights':'unknown',licenseUrl:item.hugging_face_id?'https://huggingface.co/'+item.hugging_face_id:null,officialUrl:url,capabilityEvidence:evidence,sourceRefs:[source.id],releasedAt:item.created?date(new Date(item.created*1000).toISOString()):null,verifiedAt:now,active:true});
  if((item.architecture?.output_modalities||[]).includes('text'))priceOffers.push({id:id('price',item.id),modelId,providerId:'openrouter',pricingMode:'api',currency:'USD',inputPerMillion:price(item.pricing?.prompt),outputPerMillion:price(item.pricing?.completion),isTrial:item.id.endsWith(':free'),officialPriceUrl:url,billingConditions:'USD/百万输入、输出 token；可能另收缓存、工具、图像等费用。:free 版本有额度和使用限制，不代表长期免费。',fetchedAt:now,sourceId:source.id});
 }
 if(!models.length)throw Error('No valid catalog rows');return {models,priceOffers};
}
export function normalizeHuggingFace(raw,source,now){
 if(!Array.isArray(raw)||!raw.length)throw Error('Invalid release metadata');
 const news=[...new Map(raw.filter(m=>m.id).map(m=>{const url='https://huggingface.co/'+m.id;return [url,{id:id('hf',m.id),displayTitle:m.id+' · 模型仓库动态',summary:'研发机构 '+(source.author||m.id.split('/')[0])+' 的公开模型仓库条目。'+(m.pipeline_tag?'任务类型：'+m.pipeline_tag+'。':'')+'本条为仓库元数据摘要，发布时间以原始条目创建时间为准；模型用途和许可请查看原文。',sourceId:source.id,canonicalUrl:url,category:'模型动态',industryIds:[],publishedAt:date(m.createdAt),sourceUpdatedAt:date(m.lastModified),fetchedAt:now,published:true,dataMode:'live_cache',originalLanguage:'en',tags:(m.tags||[]).slice(0,6)}];})).values()];
 if(!news.length)throw Error('No valid release rows');return {news};
}
export function normalizeFeed(xml,source,now){
 if(typeof xml!=='string'||/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<rss[\s>]/i.test(xml)||!/<\/rss>\s*$/i.test(xml.trim()))throw Error('Invalid RSS feed');
 const decode=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|apos);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[k])).trim();
 const field=(s,key)=>decode(s.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+key+'>','i'))?.[1]||'');
 const news=[];
 for(const item of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const title=field(item[1],'title'),url=field(item[1],'link');
  if(!title||!url.startsWith('https://huggingface.co/blog/'))continue;
  const imageTag=item[1].match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*>/i)?.[0]||'';const imageUrl=imageTag.match(/\burl=["']([^"']+)["']/i)?.[1]||item[1].match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1];const coverImageUrl=trustedNewsImage(imageUrl?.replace(/&amp;/g,'&'));
  const desc=field(item[1],'description');
  const summary=desc&&desc.length>20?desc.slice(0,220):`${title}（Hugging Face 官方技术资讯）`;
  news.push({coverImageUrl,id:id('blog',url),displayTitle:title,summary,editorialInsight:null,sourceId:source.id,canonicalUrl:url,category:'AI资讯',industryIds:[],publishedAt:date(field(item[1],'pubDate')),fetchedAt:now,published:true,dataMode:'live_cache',originalLanguage:'en'});
  if(news.length>=8)break;
 }
 if(!news.length)throw Error('Invalid or empty RSS feed');return {news:[...new Map(news.map(n=>[n.canonicalUrl,n])).values()]};
}
